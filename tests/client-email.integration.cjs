"use strict";
const backendRequire = require("node:module").createRequire(require("node:path").resolve(__dirname, "../functions/package.json"));

const assert = require("node:assert/strict");
const crypto = require("node:crypto");

if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099"
) {
  throw new Error("EMULADORES ISOLADOS OBRIGATORIOS");
}

const {
  initializeApp,
  deleteApp
} = backendRequire("firebase-admin/app");

const {
  getFirestore,
  FieldValue
} = backendRequire("firebase-admin/firestore");

const {
  getAuth
} = backendRequire("firebase-admin/auth");

const {
  HttpsError
} = backendRequire("firebase-functions/v2/https");

const {
  createClientEmailCallable
} = require("../functions/client-email");

const app = initializeApp({
  projectId: "demo-totempark-email-rc3"
});

const db = getFirestore(app);
const authAdmin = getAuth(app);

let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log("APROVADO:", name);
}

async function main() {

  const master = await authAdmin.createUser({
    email: "master@example.test",
    password: "Synthetic123!"
  });

  const client = await authAdmin.createUser({
    email: "cliente-a@example.test",
    password: "Synthetic123!",
    emailVerified: true
  });

  await authAdmin.createUser({
    email: "ocupado@example.test",
    password: "Synthetic123!"
  });

  const clientRef = db.doc(`clients/${client.uid}`);

  await clientRef.set({
    uid: client.uid,
    email: client.email,
    name: "Cliente sintetico",
    accountStatus: "active",
    financialMode: "active",
    activeContractId: "contract-test"
  });

  await clientRef.collection("screens").doc("screen-test").set({
    name: "Tela preservada"
  });

  await clientRef.collection("contracts").doc("contract-test").set({
    amountCents: 9900,
    status: "active"
  });

  const masterAuth = {
    uid: master.uid,
    token: { email: master.email }
  };

  const clientAuth = {
    uid: client.uid,
    token: { email: client.email }
  };

  const callable = createClientEmailCallable({
    onCall: (options, handler) => handler,
    HttpsError,
    db,
    authAdmin,
    FieldValue,
    isMaster: async request =>
      request.auth?.token?.email === master.email
  });

  function payload(oldEmail, newEmail) {
    return {
      clientId: client.uid,
      oldEmail,
      newEmail,
      idempotencyKey: crypto.randomUUID()
    };
  }

  const invoke = (data, auth = masterAuth) =>
    callable({ auth, data });

  const emailA = "cliente-a@example.test";
  const emailB = "cliente-b@example.test";

  await test("Bloqueia usuario nao autorizado", async () => {
    await assert.rejects(
      () => invoke(payload(emailA, emailB), clientAuth),
      error => error.code === "permission-denied"
    );
  });

  await test("Bloqueia email invalido", async () => {
    await assert.rejects(
      () => invoke(payload(emailA, "invalido")),
      error => error.code === "invalid-argument"
    );
  });

  await test("Bloqueia email duplicado", async () => {
    await assert.rejects(
      () => invoke(payload(emailA, "ocupado@example.test")),
      error => error.code === "already-exists"
    );
  });

  await test("Protege email administrativo", async () => {
    await assert.rejects(
      () => invoke(payload(emailA, master.email)),
      error => error.code === "permission-denied"
    );
  });

  await test("Bloqueia identidade divergente", async () => {
    await assert.rejects(
      () => invoke(payload("errado@example.test", emailB)),
      error => error.code === "failed-precondition"
    );
  });

  const firstOperation = payload(emailA, emailB);

  await test("Altera email no Auth e Firestore", async () => {

    const result = await invoke(firstOperation);

    assert.equal(result.status, "completed");

    const identity = await authAdmin.getUser(client.uid);
    const stored = await clientRef.get();

    assert.equal(identity.email, emailB);
    assert.equal(identity.uid, client.uid);
    assert.equal(stored.get("email"), emailB);
    assert.equal(stored.get("uid"), client.uid);
    assert.equal(identity.emailVerified, false);
  });

  await test("Retentativa nao duplica operacao", async () => {
    const result = await invoke(firstOperation);
    assert.equal(result.repeated, true);
  });

  await test("Permite retornar ao email anterior", async () => {
    const result = await invoke(payload(emailB, emailA));
    assert.equal(result.status, "completed");
    assert.equal((await authAdmin.getUser(client.uid)).email, emailA);
  });

  await test("Permite nova alteracao A para B", async () => {
    const result = await invoke(payload(emailA, emailB));
    assert.equal(result.status, "completed");
    assert.equal((await clientRef.get()).get("email"), emailB);
  });

  await test("Preserva contrato e telas", async () => {

    const stored = await clientRef.get();

    assert.equal(stored.get("financialMode"), "active");
    assert.equal(stored.get("activeContractId"), "contract-test");

    assert.equal(
      (await clientRef.collection("contracts")
        .doc("contract-test").get()).get("amountCents"),
      9900
    );

    assert.equal(
      (await clientRef.collection("screens")
        .doc("screen-test").get()).get("name"),
      "Tela preservada"
    );
  });

  await test("Registra auditoria das tres alteracoes", async () => {

    const audit = await db.collection("identityLifecycleAudit")
      .where("clientId", "==", client.uid).get();

    assert.equal(audit.size, 3);
  });

  await test("Senha original funciona no novo email", async () => {

    const response = await fetch(
      "http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailB,
          password: "Synthetic123!",
          returnSecureToken: true
        })
      }
    );

    const result = await response.json();

    assert.equal(response.ok, true);
    assert.equal(result.localId, client.uid);
  });


  const emailC = "cliente-c@example.test";
  const emailD = "cliente-d@example.test";

  let pendingData;
  let pendingId;
  let failAfterAuth = true;

  const hash = value => crypto.createHash("sha256")
    .update(String(value)).digest("hex");

  const lockRef = db.doc(
    "clientEmailLocks/" + hash(client.uid)
  );

  const faultAuth = {
    getUser: async (...args) => authAdmin.getUser(...args),
    getUserByEmail: async (...args) =>
      authAdmin.getUserByEmail(...args),

    updateUser: async (...args) => {
      const result = await authAdmin.updateUser(...args);

      if (failAfterAuth) {
        failAfterAuth = false;
        throw new Error("synthetic-network-failure");
      }

      return result;
    }
  };

  const faultCallable = createClientEmailCallable({
    onCall: (options, handler) => handler,
    HttpsError,
    db,
    authAdmin: faultAuth,
    FieldValue,
    isMaster: async request =>
      request.auth?.token?.email === master.email
  });

  await test("Falha apos Auth preserva operacao recuperavel", async () => {
    pendingData = payload(emailB, emailC);

    await assert.rejects(
      () => faultCallable({
        auth:masterAuth,
        data:pendingData
      }),
      error => error.message === "email-reconciliation-required"
    );

    assert.equal(
      (await authAdmin.getUser(client.uid)).email,
      emailC
    );

    assert.equal(
      (await clientRef.get()).get("email"),
      emailB
    );

    const lock = await lockRef.get();

    assert.equal(lock.exists, true);

    pendingId = lock.get("operationId");

    const operation = await db.doc(
      "clientEmailOperations/" + pendingId
    ).get();

    assert.equal(operation.get("status"), "prepared");
  });

  await test("Bloqueia operacao enquanto lease esta ativo", async () => {
    await assert.rejects(
      () => invoke(payload(emailB, emailC)),
      error => error.code === "aborted"
    );
  });

  await test("Bloqueia outro destino durante reconciliacao", async () => {
    await assert.rejects(
      () => invoke(payload(emailB, emailD)),
      error => error.code === "aborted"
    );

    assert.equal(
      (await authAdmin.getUser(client.uid)).email,
      emailC
    );
  });

  await test("Recupera operacao com nova chave do navegador", async () => {
    // Expira somente o lease sintetico, sem alterar
    // a duracao configurada na implementacao real.
    await lockRef.update({
      leaseUntil: Date.now() - 1000
    });

    const recovery = payload(emailB, emailC);

    assert.notEqual(
      recovery.idempotencyKey,
      pendingData.idempotencyKey
    );

    const result = await invoke(recovery);

    assert.equal(result.status, "completed");

    assert.equal(
      (await clientRef.get()).get("email"),
      emailC
    );

    assert.equal(
      (await authAdmin.getUser(client.uid)).email,
      emailC
    );

    assert.equal((await lockRef.get()).exists, false);
  });

  await test("Recuperacao conclui operacao original e libera reservas", async () => {
    const operation = await db.doc(
      "clientEmailOperations/" + pendingId
    ).get();

    assert.equal(operation.get("status"), "completed");

    for (const email of [emailB, emailC]) {
      const reservation = await db.doc(
        "identityEmailReservations/" + hash(email)
      ).get();

      assert.equal(reservation.exists, false);
    }

    const audit = await db.collection("identityLifecycleAudit")
      .where("clientId", "==", client.uid).get();

    assert.equal(audit.size, 4);
  });

  await test("Bloqueia cliente em exclusao", async () => {
    await clientRef.update({
      lifecycleStatus:"deletion_pending"
    });

    try {
      await assert.rejects(
        () => invoke(payload(emailC, emailD)),
        error => error.code === "failed-precondition"
      );

      assert.equal(
        (await authAdmin.getUser(client.uid)).email,
        emailC
      );

      assert.equal((await lockRef.get()).exists, false);

    } finally {
      await clientRef.update({
        lifecycleStatus:"active"
      });
    }
  });

  await test("Alteracoes concorrentes nao criam identidades diferentes", async () => {
    const results = await Promise.allSettled([
      invoke(payload(emailC, emailD)),
      invoke(payload(emailC, "cliente-e@example.test"))
    ]);

    assert.equal(
      results.filter(r => r.status === "fulfilled").length,
      1
    );

    assert.equal(
      results.filter(r => r.status === "rejected").length,
      1
    );

    const identity = await authAdmin.getUser(client.uid);
    const stored = await clientRef.get();

    assert.equal(identity.email, stored.get("email"));
    assert.equal(identity.uid, client.uid);
    assert.equal((await lockRef.get()).exists, false);
  });

  await test("Recuperacao e concorrencia preservam contrato e telas", async () => {
    const stored = await clientRef.get();

    assert.equal(stored.get("uid"), client.uid);
    assert.equal(stored.get("financialMode"), "active");
    assert.equal(stored.get("activeContractId"), "contract-test");

    assert.equal(
      (await clientRef.collection("contracts")
        .doc("contract-test").get()).get("amountCents"),
      9900
    );

    assert.equal(
      (await clientRef.collection("screens")
        .doc("screen-test").get()).get("name"),
      "Tela preservada"
    );
  });


  const beforeFailure = (await clientRef.get()).get("email");
  const occupiedEmail = "ocupado@example.test";
  const unavailableEmail = "lab-failed-destination@example.test";

  const rejectionAuth = {
    getUser: async (...args) => authAdmin.getUser(...args),
    getUserByEmail: async (...args) =>
      authAdmin.getUserByEmail(...args),

    updateUser: async () => {
      throw Object.assign(
        new Error("synthetic-duplicate-rejection"),
        { code:"auth/email-already-exists" }
      );
    }
  };

  const rejectionCallable = createClientEmailCallable({
    onCall: (options, handler) => handler,
    HttpsError,
    db,
    authAdmin: rejectionAuth,
    FieldValue,
    isMaster: async request =>
      request.auth?.token?.email === master.email
  });

  const rejectedOperation = payload(
    beforeFailure, unavailableEmail
  );

  const rejectedId = hash(JSON.stringify([
    client.uid,
    beforeFailure,
    unavailableEmail,
    rejectedOperation.idempotencyKey
  ]));

  await test("Rejeicao definitiva preserva identidade original", async () => {
    await assert.rejects(
      () => rejectionCallable({
        auth:masterAuth,
        data:rejectedOperation
      }),
      error => error.code === "already-exists"
    );

    assert.equal(
      (await authAdmin.getUser(client.uid)).email,
      beforeFailure
    );

    assert.equal(
      (await clientRef.get()).get("email"),
      beforeFailure
    );
  });

  await test("Rejeicao definitiva libera somente reservas proprias", async () => {
    const operation = await db.doc(
      "clientEmailOperations/" + rejectedId
    ).get();

    assert.equal(operation.get("status"), "failed");
    assert.equal((await lockRef.get()).exists, false);

    for (const email of [beforeFailure, unavailableEmail]) {
      const reservation = await db.doc(
        "identityEmailReservations/" + hash(email)
      ).get();

      assert.equal(reservation.exists, false);
    }

    const audit = await db.doc(
      "identityLifecycleAudit/email-" + rejectedId
    ).get();

    assert.equal(audit.exists, false);
  });

  await test("Nova alteracao funciona apos rejeicao definitiva", async () => {
    const destination = "lab-after-rejection@example.test";

    const result = await invoke(
      payload(beforeFailure, destination)
    );

    assert.equal(result.status, "completed");

    assert.equal(
      (await authAdmin.getUser(client.uid)).email,
      destination
    );

    assert.equal(
      (await clientRef.get()).get("email"),
      destination
    );

    assert.equal(
      (await authAdmin.getUserByEmail(occupiedEmail)).email,
      occupiedEmail
    );

    assert.equal((await lockRef.get()).exists, false);
  });

  console.log("\nRESULTADO: " + passed + "/23 APROVADOS");


}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.terminate();
    await deleteApp(app);
  });
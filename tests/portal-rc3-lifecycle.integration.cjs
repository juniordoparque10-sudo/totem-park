"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");

const requireFunctions = createRequire(
  require("node:path").resolve("functions/package.json")
);

const { initializeApp, deleteApp } =
  requireFunctions("firebase-admin/app");

const { getFirestore, FieldValue, FieldPath } =
  requireFunctions("firebase-admin/firestore");

const { getAuth } =
  requireFunctions("firebase-admin/auth");

const {
  createFirestoreBillingRepository
} = require("../functions/billing/repository");

const {
  createBillingService
} = require("../functions/billing/service");

const {
  createClientOnboarding
} = require("../functions/billing/onboarding");

const {
  createClientDeletionService
} = require("../functions/billing/client-deletion");

const {
  createClientEmailCallable
} = require("../functions/client-email");

const projectId = "demo-totempark-email-rc3";

if (
  process.env.GCLOUD_PROJECT !== projectId ||
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099"
) {
  throw new Error("AMBIENTE NAO AUTORIZADO");
}

const app = initializeApp({ projectId });

const db = getFirestore(app);
const auth = getAuth(app);

const repository = createFirestoreBillingRepository(
  db, FieldValue, FieldPath
);

const secret = "synthetic-lab-preview-secret";

const billingService = createBillingService({
  repository,
  previewSecret: secret
});

const onboard = createClientOnboarding({
  authAdmin: auth,
  repository,
  billingService,
  secret
});

const deletion = createClientDeletionService({
  authAdmin: auth,
  repository,
  secret,
  isProtectedIdentity: async identity =>
    identity.email === "master@example.test"
});

const digest = value =>
  crypto.createHash("sha256").update(value).digest("hex");

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("APROVADO:", name);
  } catch (error) {
    failed++;
    console.error("FALHOU:", name, error);
  }
}

async function run() {

  const master = await auth.createUser({
    email: "master@example.test",
    password: "Synthetic123!"
  });

  const actor = {
    uid: master.uid,
    email: master.email
  };

  const request = data => ({
    auth: {
      uid: master.uid,
      token: { email: master.email }
    },
    data
  });

  const changeEmail = createClientEmailCallable({
    onCall: (_, handler) => handler,
    HttpsError,
    db,
    authAdmin: auth,
    FieldValue,
    isMaster: async req =>
      req.auth?.token?.email === master.email
  });

  const oldEmail = "lifecycle-a@example.test";
  const newEmail = "lifecycle-b@example.test";

  function onboardingInput(email) {
    return {
      email,
      password: "Synthetic123!",
      idempotencyKey: crypto.randomUUID(),
      clientData: {
        name: "Cliente sintetico RC3",
        status: "Ativo",
        screensLimit: 5
      },
      financial: {
        planKey: "basico",
        planName: "Basico",
        billingPeriod: "monthly",
        startDate: "2026-11-01",
        endDate: "2027-11-01",
        firstDueDate: "2026-12-01",
        firstCompetence: "2026-12",
        billingAnchorDay: 1,
        amountCents: 4990
      }
    };
  }

  let created;
  let clientId;
  let clientRef;
  let lockRef;
  let contractId;

  // Establish the real onboarding fixture.

  const input = onboardingInput(oldEmail);

  await test("Cadastro financeiro real", async () => {

    created = await onboard(actor, input);

    clientId = created.clientId;
    clientRef = db.doc("clients/" + clientId);

    lockRef = db.doc(
      "clientEmailLocks/" + digest(clientId)
    );

    const client = await clientRef.get();

    assert.equal(client.get("uid"), created.uid);
    assert.equal(client.get("email"), oldEmail);
    assert.equal(client.get("financialMode"), "active");

    contractId = client.get("activeContractId");

    assert.ok(contractId);
    assert.equal(
      (await clientRef.collection("contracts").doc(contractId).get()).exists,
      true
    );
  });

  if (!clientId || !contractId) {
    throw new Error("Fixture principal nao criada.");
  }

  await test("Cadastro repetido preserva a identidade", async () => {

    const repeated = await onboard(actor, input);

    assert.equal(repeated.clientId, clientId);
    assert.equal(repeated.uid, created.uid);
  });

  await test("Reserva impede outro cadastro", async () => {

    const marker = "synthetic-email-operation";

    await repository.claimEmailReservation(newEmail, marker);

    try {
      await assert.rejects(
        () => onboard(actor, onboardingInput(newEmail)),
        /identity-email-busy/
      );
    } finally {
      await repository.releaseEmailReservation(newEmail, marker);
    }
  });

  await test("Reserva impede alteracao de email", async () => {

    const marker = "synthetic-onboarding";

    await repository.claimEmailReservation(newEmail, marker);

    try {
      await assert.rejects(
        () => changeEmail(request({
          clientId,
          oldEmail,
          newEmail,
          idempotencyKey: crypto.randomUUID()
        })),
        /identity-email-busy/
      );

      assert.equal(
        (await auth.getUser(created.uid)).email,
        oldEmail
      );
    } finally {
      await repository.releaseEmailReservation(newEmail, marker);
    }
  });

  await test("Exclusao bloqueada durante operacao de email", async () => {

    const preview = await deletion.previewPermanentDeletion(
      actor, { clientId }
    );

    await lockRef.set({
      operationId: "synthetic-pending-operation",
      attempt: crypto.randomUUID(),
      leaseUntil: Date.now() + 120000
    });

    try {
      await assert.rejects(
        () => deletion.confirmPermanentDeletion(actor, {
          previewToken: preview.previewToken,
          confirmation: "EXCLUIR PERMANENTEMENTE"
        }),
        /identity-email-busy/
      );

      assert.equal(
        (await auth.getUser(created.uid)).email,
        oldEmail
      );

      assert.notEqual(
        (await clientRef.get()).get("lifecycleStatus"),
        "deletion_pending"
      );

    } finally {
      await lockRef.delete();
    }
  });

  await test("Reserva de terceiro nao pode ser sobrescrita", async () => {

    const ref = db.doc(
      "identityEmailReservations/" + digest(oldEmail)
    );

    const preview = await deletion.previewPermanentDeletion(
      actor, { clientId }
    );

    await ref.set({
      status: "deleting",
      operationId: "another-synthetic-operation"
    });

    try {
      await assert.rejects(
        () => deletion.confirmPermanentDeletion(actor, {
          previewToken: preview.previewToken,
          confirmation: "EXCLUIR PERMANENTEMENTE"
        }),
        /identity-email-busy/
      );

      assert.equal(
        (await ref.get()).get("operationId"),
        "another-synthetic-operation"
      );

    } finally {
      await ref.delete();
    }
  });

  const stalePreview = await deletion.previewPermanentDeletion(
    actor, { clientId }
  );

  await test("Alteracao real de email preserva UID e contrato", async () => {

    const result = await changeEmail(request({
      clientId,
      oldEmail,
      newEmail,
      idempotencyKey: crypto.randomUUID()
    }));

    assert.equal(result.status, "completed");

    const client = await clientRef.get();

    assert.equal(client.get("uid"), created.uid);
    assert.equal(client.get("email"), newEmail);
    assert.equal(client.get("activeContractId"), contractId);

    assert.equal(
      (await auth.getUser(created.uid)).email,
      newEmail
    );
  });

  await test("Previa antiga de exclusao perde validade", async () => {

    await assert.rejects(
      () => deletion.confirmPermanentDeletion(actor, {
        previewToken: stalePreview.previewToken,
        confirmation: "EXCLUIR PERMANENTEMENTE"
      }),
      /preview-mismatch|client-identity-changed/
    );
  });

  await test("Login vinculado nao pode ser removido como orfao", async () => {

    await assert.rejects(
      () => deletion.previewOrphanRemoval(
        actor, { email: newEmail }
      ),
      /identity-still-linked/
    );
  });

  await test("Exclusao real conserva historico financeiro", async () => {

    const preview = await deletion.previewPermanentDeletion(
      actor, { clientId }
    );

    const result = await deletion.confirmPermanentDeletion(actor, {
      previewToken: preview.previewToken,
      confirmation: "EXCLUIR PERMANENTEMENTE"
    });

    assert.equal(result.status, "completed");

    const client = await clientRef.get();

    assert.equal(
      client.get("accountStatus"),
      "permanently_deleted"
    );

    assert.equal(client.get("uid"), null);
    assert.equal(client.get("email"), null);

    assert.equal(
      (await clientRef.collection("contracts").doc(contractId).get()).exists,
      true
    );

    await assert.rejects(
      () => auth.getUser(created.uid),
      error => error.code === "auth/user-not-found"
    );

    assert.equal(
      (await db.doc(
        "identityEmailReservations/" + digest(newEmail)
      ).get()).exists,
      false
    );
  });

  await test("Email liberado permite novo cadastro independente", async () => {

    const recreated = await onboard(
      actor, onboardingInput(newEmail)
    );

    assert.notEqual(recreated.uid, created.uid);
    assert.notEqual(recreated.clientId, clientId);

    assert.equal(
      (await clientRef.get()).get("accountStatus"),
      "permanently_deleted"
    );
  });

  await test("Remocao real de login orfao", async () => {

    const orphan = await auth.createUser({
      email: "orphan@example.test",
      password: "Synthetic123!"
    });

    const preview = await deletion.previewOrphanRemoval(
      actor, { email: orphan.email }
    );

    const result = await deletion.confirmOrphanRemoval(actor, {
      previewToken: preview.previewToken,
      confirmation: "REMOVER LOGIN ORFAO"
    });

    assert.equal(result.status, "completed");

    await assert.rejects(
      () => auth.getUser(orphan.uid),
      error => error.code === "auth/user-not-found"
    );
  });

  console.log("\n=== RESULTADO CICLO DE VIDA RC3 ===");
  console.log("Aprovados:", passed);
  console.log("Falhas:", failed);
  console.log("Total:", passed + failed);

  if (failed || passed !== 12) {
    process.exitCode = 1;
  }
}

run()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.terminate();
    await deleteApp(app);
  });

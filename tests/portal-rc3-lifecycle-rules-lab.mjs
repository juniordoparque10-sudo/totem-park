import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  initializeApp,
  deleteApp
} from "firebase/app";

import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer
} from "firebase/firestore";

import {
  getAuth,
  connectAuthEmulator,
  signInWithEmailAndPassword
} from "firebase/auth";

const require = createRequire(
  new URL("../functions/package.json", import.meta.url)
);

const adminApp = require("firebase-admin/app");
const adminFirestore = require("firebase-admin/firestore");
const adminAuth = require("firebase-admin/auth");

const project = "demo-totempark-identity-rc3";

if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099" ||
  process.env.GCLOUD_PROJECT !== project
) {
  throw new Error("AMBIENTE NAO AUTORIZADO");
}

const admin = adminApp.initializeApp({ projectId:project });
const db = adminFirestore.getFirestore(admin);
const auth = adminAuth.getAuth(admin);

const apps = [];

let passed = 0;
let failed = 0;

async function context(name, email) {

  const app = initializeApp({
    projectId:project,
    apiKey:"demo-api-key",
    authDomain:project + ".firebaseapp.com"
  }, name);

  apps.push(app);

  const clientAuth = getAuth(app);
  const clientDb = getFirestore(app);

  connectAuthEmulator(
    clientAuth,
    "http://127.0.0.1:19099",
    { disableWarnings:true }
  );

  connectFirestoreEmulator(
    clientDb, "127.0.0.1", 18080
  );

  if (email) {
    await signInWithEmailAndPassword(
      clientAuth,
      email,
      "Synthetic123!"
    );
  }

  return clientDb;
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("APROVADO:", name);
  } catch (error) {
    failed++;
    console.error("FALHOU:", name, error.message);
  }
}

async function denied(fn) {
  await assert.rejects(
    fn,
    error => error.code === "permission-denied"
  );
}

try {

  const master = await auth.createUser({
    email:"master@example.test",
    password:"Synthetic123!"
  });

  const owner = await auth.createUser({
    email:"owner@example.test",
    password:"Synthetic123!"
  });

  const outsider = await auth.createUser({
    email:"outsider@example.test",
    password:"Synthetic123!"
  });

  await db.doc("settings/masterAccess").set({
    emails:[master.email]
  });

  await db.doc("clients/identity-test").set({
    uid:owner.uid,
    email:owner.email,
    name:"Cliente sintetico",
    accountStatus:"active",
    lifecycleRevision:1
  });

  // Matching email must not override a different UID.
  await db.doc("clients/uid-priority-test").set({
    uid:owner.uid,
    email:outsider.email,
    name:"Teste prioridade UID",
    accountStatus:"active"
  });

  await db.doc("clients/legacy-test").set({
    email:outsider.email,
    name:"Cliente legado",
    accountStatus:"active"
  });

  await db.doc(
    "clients/identity-test/screens/test-screen"
  ).set({
    name:"Tela preservada"
  });

  const m = await context("master", master.email);
  const o = await context("owner", owner.email);
  const x = await context("outsider", outsider.email);
  const g = await context("guest");

  const client = firestore =>
    doc(firestore, "clients", "identity-test");

  console.log("\n=== TESTES DE IDENTIDADE RC3 ===");

  await test("Master edita nome", () =>
    updateDoc(client(m), { name:"Master atualizado" })
  );

  await test("Proprietario edita nome", () =>
    updateDoc(client(o), { name:"Owner atualizado" })
  );

  await test("Master nao altera email diretamente", () =>
    denied(() => updateDoc(client(m), {
      email:"novo@example.test"
    }))
  );

  await test("Proprietario nao altera email diretamente", () =>
    denied(() => updateDoc(client(o), {
      email:"novo@example.test"
    }))
  );

  await test("Master nao altera UID diretamente", () =>
    denied(() => updateDoc(client(m), {
      uid:outsider.uid
    }))
  );

  await test("Proprietario nao altera UID diretamente", () =>
    denied(() => updateDoc(client(o), {
      uid:outsider.uid
    }))
  );

  await test("Master nao altera revisao de identidade", () =>
    denied(() => updateDoc(client(m), {
      lifecycleRevision:99
    }))
  );

  await test("Proprietario nao altera revisao", () =>
    denied(() => updateDoc(client(o), {
      lifecycleRevision:99
    }))
  );

  await test("Usuario externo nao edita cliente", () =>
    denied(() => updateDoc(client(x), {
      name:"Alteracao indevida"
    }))
  );

  await test("Visitante nao edita cliente", () =>
    denied(() => updateDoc(client(g), {
      name:"Alteracao indevida"
    }))
  );

  await test("Email coincidente nao substitui UID", () =>
    denied(() => updateDoc(
      doc(x, "clients", "uid-priority-test"),
      { name:"Alteracao indevida" }
    ))
  );

  await test("UID correto prevalece sobre email divergente", () =>
    updateDoc(
      doc(o, "clients", "uid-priority-test"),
      { name:"UID autorizado" }
    )
  );

  await test("Cliente legado sem UID continua funcional", () =>
    updateDoc(
      doc(x, "clients", "legacy-test"),
      { name:"Legado atualizado" }
    )
  );

  const internalCollections = [
    "clientEmailOperations",
    "clientDeletionOperations",
    "clientEmailLocks",
    "identityEmailReservations",
    "identityLifecycleAudit"
  ];

  for (const collection of internalCollections) {

    await db.doc(collection + "/test-existing").set({
      status:"original"
    });

    await test("Master nao cria " + collection, () =>
      denied(() => setDoc(
        doc(m, collection, "test-new"),
        { status:"indevido" }
      ))
    );

    await test("Master nao modifica " + collection, () =>
      denied(() => updateDoc(
        doc(m, collection, "test-existing"),
        { status:"indevido" }
      ))
    );

    await test("Master nao exclui " + collection, () =>
      denied(() => deleteDoc(
        doc(m, collection, "test-existing")
      ))
    );

    await test("Cliente nao consulta " + collection, () =>
      denied(() => getDocFromServer(
        doc(o, collection, "test-existing")
      ))
    );
  }

  await test("Proprietario continua gerenciando tela", () =>
    updateDoc(
      doc(o, "clients", "identity-test", "screens", "test-screen"),
      { name:"Tela atualizada" }
    )
  );

  await test("Proprietario continua gerenciando playlist", () =>
    setDoc(
      doc(o, "clients", "identity-test", "playlists", "test-playlist"),
      { name:"Playlist sintetica" }
    )
  );

  await test("Admin SDK continua autorizado a atualizar identidade", async () => {

    await db.doc("clients/identity-test").update({
      email:"backend@example.test",
      lifecycleRevision:2
    });

    const snapshot = await db.doc("clients/identity-test").get();

    assert.equal(snapshot.get("email"), "backend@example.test");
    assert.equal(snapshot.get("uid"), owner.uid);
    assert.equal(snapshot.get("lifecycleRevision"), 2);
  });

  await test("Master continua consultando auditoria", async () => {

    const snapshot = await getDocFromServer(
      doc(m, "identityLifecycleAudit", "test-existing")
    );

    assert.equal(snapshot.exists(), true);
  });

  await test("Master nao cria cliente diretamente", () =>
    denied(() => setDoc(
      doc(m, "clients", "direct-create-test"),
      {
        name:"Cadastro indevido",
        uid:outsider.uid,
        email:outsider.email
      }
    ))
  );

  await test("Master nao exclui cliente diretamente", () =>
    denied(() => deleteDoc(client(m)))
  );

  await test("Proprietario nao cria cliente diretamente", () =>
    denied(() => setDoc(
      doc(o, "clients", "owner-create-test"),
      { name:"Cadastro indevido" }
    ))
  );

  await test("Proprietario nao exclui cliente diretamente", () =>
    denied(() => deleteDoc(client(o)))
  );

  await test("Admin SDK preserva cadastro e exclusao", async () => {
    const ref = db.doc("clients/backend-lifecycle-test");

    await ref.create({
      name:"Cliente sintetico",
      accountStatus:"active"
    });

    assert.equal((await ref.get()).exists, true);

    await ref.delete();

    assert.equal((await ref.get()).exists, false);
  });

  console.log("\n=== RESULTADO FINAL ===");
  console.log("Aprovados:", passed);
  console.log("Falhas:", failed);
  console.log("Total:", passed + failed);

  if (failed || passed !== 42) {
    process.exitCode = 1;
  }

} finally {

  await Promise.all(
    apps.map(app => deleteApp(app))
  );

  await db.terminate();
  await adminApp.deleteApp(admin);
}

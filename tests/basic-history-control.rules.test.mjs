import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc
} from "firebase/firestore";

const projectId = "demo-totem-basic-history";

if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18093" ||
  process.env.GCLOUD_PROJECT !== projectId ||
  process.env.GOOGLE_CLOUD_PROJECT !== projectId
) {
  throw new Error("EMULADOR ISOLADO OBRIGATORIO");
}

const env = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: "127.0.0.1",
    port: 18093,
    rules: readFileSync("firestore.rules", "utf8")
  }
});

const path = "basicHistoryControl/collector";

await env.withSecurityRulesDisabled(async context => {
  const db = context.firestore();

  await setDoc(doc(db, path), {
    enabled: false,
    targets: []
  });

  await setDoc(doc(db, "settings/masterAccess"), {
    emails: ["basic-master@example.test"]
  }, { merge: true });
});

const master = env.authenticatedContext(
  "master-test",
  { email: "basic-master@example.test" }
).firestore();

const visitor = env.unauthenticatedContext().firestore();

const outsider = env.authenticatedContext(
  "outside-test",
  { email: "outsider@example.test" }
).firestore();

test("01 - Visitante nao le configuracao", async () => {
  await assertFails(getDoc(doc(visitor, path)));
});

test("02 - Usuario externo nao le configuracao", async () => {
  await assertFails(getDoc(doc(outsider, path)));
});

test("03 - Master nao le configuracao privada", async () => {
  await assertFails(getDoc(doc(master, path)));
});

test("04 - Master nao ativa coletor", async () => {
  await assertFails(
    updateDoc(doc(master, path), { enabled: true })
  );
});

test("05 - Master nao exclui configuracao", async () => {
  await assertFails(deleteDoc(doc(master, path)));
});

test("06 - Backend pode configurar coletor", async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();

    await assertSucceeds(
      setDoc(doc(db, path), {
        enabled: false,
        targets: []
      })
    );

    const snapshot = await getDoc(doc(db, path));

    assert.equal(snapshot.data().enabled, false);
  });
});

test.after(async () => {
  await env.cleanup();
});
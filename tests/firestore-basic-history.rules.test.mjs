import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";

import {
  doc,
  collection,
  getDoc,
  getDocs,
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
  throw new Error("Emulador isolado obrigatorio");
}

const env = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: "127.0.0.1",
    port: 18093,
    rules: readFileSync(
      "firestore.rules", "utf8"
    )
  }
});

const clientId = `basic-rules-${Date.now()}`;
const screenId = "screen-a";

const path =
  `clients/${clientId}/screens/${screenId}/telemetryBasicDaily/2026-11-27`;

const masterEmail = "basic-master@example.test";
const ownerEmail = "basic-owner@example.test";

const master = env.authenticatedContext(
  "basic-master",
  { email: masterEmail }
).firestore();

const owner = env.authenticatedContext(
  "basic-owner",
  { email: ownerEmail }
).firestore();

const outsider = env.authenticatedContext(
  "basic-outsider",
  { email: "other@example.test" }
).firestore();

const player = env.authenticatedContext(
  "basic-player"
).firestore();

const visitor = env.unauthenticatedContext().firestore();

await env.withSecurityRulesDisabled(async context => {
  const db = context.firestore();

  await setDoc(doc(db, "settings/masterAccess"), {
    emails: [masterEmail]
  });

  await setDoc(doc(db, `clients/${clientId}`), {
    uid: "basic-owner",
    email: ownerEmail,
    accountStatus: "active"
  });

  await setDoc(
    doc(db, `clients/${clientId}/screens/${screenId}`),
    { name: "LAB" }
  );

  await setDoc(doc(db, "playerDeviceBindings/basic-player"), {
    uid: "basic-player",
    clientId,
    screenId,
    deviceId: "lab-device",
    status: "ACTIVE"
  });

  await setDoc(doc(db, path), {
    schemaVersion: 1,
    clientId,
    screenId,
    dateKey: "2026-11-27",
    observedSlots: 1
  });
});

test("01 - Master consulta historico", async () => {
  const result = await assertSucceeds(
    getDoc(doc(master, path))
  );

  assert.equal(result.exists(), true);
});

test("02 - Proprietario consulta historico", async () => {
  await assertSucceeds(getDoc(doc(owner, path)));
});

test("03 - Outro cliente nao consulta", async () => {
  await assertFails(getDoc(doc(outsider, path)));
});

test("04 - Player vinculado nao consulta", async () => {
  await assertFails(getDoc(doc(player, path)));
});

test("05 - Visitante nao consulta", async () => {
  await assertFails(getDoc(doc(visitor, path)));
});

test("06 - Master nao cria historico", async () => {
  await assertFails(
    setDoc(doc(master, path.replace(
      "2026-11-27", "2026-11-28"
    )), { observedSlots: 99 })
  );
});

test("07 - Master nao altera historico", async () => {
  await assertFails(
    updateDoc(doc(master, path), {
      observedSlots: 99
    })
  );
});

test("08 - Master nao exclui historico", async () => {
  await assertFails(deleteDoc(doc(master, path)));
});

test("09 - Proprietario nao altera historico", async () => {
  await assertFails(
    updateDoc(doc(owner, path), {
      observedSlots: 99
    })
  );
});

test("10 - Player nao grava historico", async () => {
  await assertFails(
    setDoc(doc(player, path), {
      observedSlots: 99
    })
  );
});

test("11 - Master lista documentos diarios", async () => {
  const ref = collection(
    master,
    `clients/${clientId}/screens/${screenId}/telemetryBasicDaily`
  );

  await assertSucceeds(getDocs(ref));
});

test("12 - Cliente externo nao lista documentos", async () => {
  const ref = collection(
    outsider,
    `clients/${clientId}/screens/${screenId}/telemetryBasicDaily`
  );

  await assertFails(getDocs(ref));
});

test("13 - Backend consegue atualizar historico", async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();

    await updateDoc(doc(db, path), {
      observedSlots: 2
    });
  });

  const result = await getDoc(doc(master, path));

  assert.equal(result.data().observedSlots, 2);
});

test("14 - Cliente em exclusao nao consulta", async () => {
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(
      doc(context.firestore(), `clients/${clientId}`),
      { lifecycleStatus: "deletion_pending" }
    );
  });

  await assertFails(getDoc(doc(owner, path)));
  await assertSucceeds(getDoc(doc(master, path)));
});

test.after(async () => {
  await env.cleanup();
});
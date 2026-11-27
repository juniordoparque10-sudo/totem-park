"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const projectId = "demo-totem-basic-history";

if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18093" ||
  process.env.GCLOUD_PROJECT !== projectId ||
  process.env.GOOGLE_CLOUD_PROJECT !== projectId
) {
  throw new Error("EMULADOR ISOLADO OBRIGATORIO");
}

const { initializeApp, deleteApp } =
  require("firebase-admin/app");

const { getFirestore } =
  require("firebase-admin/firestore");

const {
  persistBasicObservation,
  dailyPath
} = require("./repository");

const {
  classifyBasicObservation
} = require("./domain");

const app = initializeApp({ projectId });
const db = getFirestore(app);

const clientId = `basic-protection-${Date.now()}`;
const clientRef = db.doc(`clients/${clientId}`);

const now = Date.now();

const options = {
  requireOperationalClient: true
};

function makeScreen(id) {
  return {
    id,
    clientId,
    connectedDeviceId: "device-original",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        clientId,
        screenId: id,
        deviceId: "device-original"
      },
      session: {
        lastHeartbeatAt: now
      }
    }
  };
}

async function prepare(id) {
  await clientRef.set({
    accountStatus: "active",
    lifecycleStatus: "active"
  });

  const screen = makeScreen(id);
  const ref = clientRef.collection("screens").doc(id);

  await ref.set(screen);

  return { screen, ref };
}

async function persist(screen) {
  return persistBasicObservation(
    db,
    screen,
    classifyBasicObservation(screen, now),
    now,
    options
  );
}

async function verifyNoHistory(screen) {
  const snapshot = await db.doc(
    dailyPath(screen, now)
  ).get();

  assert.equal(snapshot.exists, false);
}

test("01 - Cliente operacional permite persistencia", async () => {
  const { screen } = await prepare("operational");

  const result = await persist(screen);

  assert.equal(result.changed, true);

  const history = await db.doc(
    dailyPath(screen, now)
  ).get();

  assert.equal(history.exists, true);
});

test("02 - Cliente removido bloqueia observacao anterior", async () => {
  const { screen } = await prepare("deleted-client");

  await clientRef.delete();

  const result = await persist(screen);

  assert.equal(result.skipped, true);
  assert.equal(result.changed, false);

  await verifyNoHistory(screen);
});

test("03 - Tela removida bloqueia persistencia", async () => {
  const { screen, ref } = await prepare("deleted-screen");

  await ref.delete();

  const result = await persist(screen);

  assert.equal(result.skipped, true);

  await verifyNoHistory(screen);
});

test("04 - Dispositivo substituido bloqueia observacao antiga", async () => {
  const { screen, ref } = await prepare("changed-device");

  await ref.update({
    connectedDeviceId: "device-replacement"
  });

  const result = await persist(screen);

  assert.equal(result.skipped, true);
  assert.equal(result.reason, "target-changed");

  await verifyNoHistory(screen);
});

test("05 - Exclusao pendente bloqueia persistencia", async () => {
  const { screen } = await prepare("pending-deletion");

  await clientRef.update({
    lifecycleStatus: "deletion_pending"
  });

  const result = await persist(screen);

  assert.equal(result.skipped, true);

  await verifyNoHistory(screen);
});

test("06 - Mudanca de schema bloqueia persistencia", async () => {
  const { screen, ref } = await prepare("changed-schema");

  await ref.update({
    "telemetry.schemaVersion": 4
  });

  const result = await persist(screen);

  assert.equal(result.skipped, true);

  await verifyNoHistory(screen);
});

test.after(async () => {
  try {
    await db.recursiveDelete(clientRef);
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
});
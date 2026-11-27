"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18093" ||
  process.env.GCLOUD_PROJECT !== "demo-totem-basic-history" ||
  process.env.GOOGLE_CLOUD_PROJECT !== "demo-totem-basic-history"
) {
  throw new Error("EMULADOR ISOLADO OBRIGATORIO");
}

const { initializeApp, deleteApp } =
  require("firebase-admin/app");

const { getFirestore } =
  require("firebase-admin/firestore");

const {
  normalizeTargets,
  collectBasicHistory
} = require("./collector");

const { dailyPath } = require("./repository");

const app = initializeApp({
  projectId: "demo-totem-basic-history"
});

const db = getFirestore(app);

const clientId = `collector-lab-${Date.now()}`;

const NOW = Date.parse(
  "2026-11-27T11:00:00-03:00"
);

function target(screenId) {
  return { clientId, screenId };
}

async function seed(screenId, ageMs, schema = 5) {
  const deviceId = `device-${screenId}`;

  await db.doc(
    `clients/${clientId}/screens/${screenId}`
  ).set({
    connectedDeviceId: deviceId,
    telemetry: {
      schemaVersion: schema,
      profile: "BASIC",
      identity: {
        clientId,
        screenId,
        deviceId
      },
      session: {
        lastHeartbeatAt: new Date(NOW - ageMs)
      }
    }
  });
}

async function collect(targets, time = NOW) {
  return collectBasicHistory(
    db,
    targets,
    { clock: () => time }
  );
}

async function readHistory(screenId) {
  return db.doc(dailyPath({
    clientId,
    id: screenId
  }, NOW)).get();
}

test("01 - Lista vazia nao gera leituras", async () => {
  const result = await collect([]);

  assert.equal(result.screenReads, 0);
  assert.equal(result.saved, 0);
});

test("02 - Alvos duplicados eliminados", () => {
  const result = normalizeTargets([
    target("duplicate"),
    target("duplicate")
  ]);

  assert.equal(result.length, 1);
});

test("03 - Identidade invalida rejeitada", () => {
  assert.throws(() =>
    normalizeTargets([target("invalid/path")])
  );
});

test("04 - Limite de coleta respeitado", () => {
  assert.throws(() =>
    normalizeTargets(
      Array.from({ length: 101 }, (_, i) =>
        target(`screen-${i}`)
      )
    ),
    /Target limit exceeded/
  );
});

test("05 - Coleta online real", async () => {
  await seed("online", 1000);

  const result = await collect([target("online")]);

  assert.equal(result.saved, 1);
  assert.equal(result.states.ONLINE, 1);
  assert.equal(result.screenReads, 1);

  const saved = await readHistory("online");

  assert.equal(saved.data().counts.ONLINE, 1);
});

test("06 - Coleta offline real", async () => {
  await seed("offline", 120000);

  const result = await collect([target("offline")]);

  assert.equal(result.saved, 1);
  assert.equal(result.states.OFFLINE, 1);
});

test("07 - Tela legada ignorada", async () => {
  await seed("legacy", 1000, 4);

  const result = await collect([target("legacy")]);

  assert.equal(result.unsupported, 1);
  assert.equal(result.saved, 0);

  assert.equal(
    (await readHistory("legacy")).exists,
    false
  );
});

test("08 - Tela inexistente nao gera historico", async () => {
  const result = await collect([target("missing")]);

  assert.equal(result.missing, 1);
  assert.equal(result.saved, 0);
});

test("09 - Repeticao exata nao duplica registro", async () => {
  await seed("repeat", 1000);

  await collect([target("repeat")]);

  const result = await collect([target("repeat")]);

  assert.equal(result.saved, 0);
  assert.equal(result.unchanged, 1);

  const saved = await readHistory("repeat");

  assert.equal(saved.data().observedSlots, 1);
});

test("10 - Novo intervalo preserva observacoes", async () => {
  await seed("next-slot", 1000);

  await collect([target("next-slot")]);

  await collect(
    [target("next-slot")],
    NOW + 300000
  );

  const saved = await readHistory("next-slot");

  assert.equal(saved.data().observedSlots, 2);
  assert.equal(saved.data().counts.ONLINE, 1);
  assert.equal(saved.data().counts.OFFLINE, 1);
});

test("11 - Somente telas autorizadas sao coletadas", async () => {
  await seed("selected", 1000);
  await seed("not-selected", 1000);

  const result = await collect([
    target("selected")
  ]);

  assert.equal(result.screenReads, 1);

  assert.equal(
    (await readHistory("selected")).exists,
    true
  );

  assert.equal(
    (await readHistory("not-selected")).exists,
    false
  );
});

test("12 - Falha individual nao interrompe outras telas", async () => {
  const fake = {
    doc(path) {
      if (path.endsWith("/failure")) {
        return {
          async get() {
            throw new Error("simulated-read-failure");
          }
        };
      }

      return db.doc(path);
    },
    runTransaction(callback) {
      return db.runTransaction(callback);
    }
  };

  await seed("healthy", 1000);

  const result = await collectBasicHistory(
    fake,
    [
      target("failure"),
      target("healthy")
    ],
    { clock: () => NOW }
  );

  assert.equal(result.failed, 1);
  assert.equal(result.saved, 1);
});

test("13 - Identidade divergente gera UNKNOWN", async () => {
  await seed("wrong-device", 1000);

  await db.doc(
    `clients/${clientId}/screens/wrong-device`
  ).update({
    "telemetry.identity.deviceId": "other-device"
  });

  const result = await collect([
    target("wrong-device")
  ]);

  assert.equal(result.states.UNKNOWN, 1);

  const saved = await readHistory("wrong-device");

  assert.equal(saved.data().classifiedSlots, 0);
  assert.equal(saved.data().onlineSampleRate, null);
});

test.after(async () => {
  await db.terminate();
  await deleteApp(app);
});
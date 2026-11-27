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
  dailyPath,
  persistBasicObservation
} = require("./repository");

const app = initializeApp({
  projectId: "demo-totem-basic-history"
});

const db = getFirestore(app);

const runId = `lab-${Date.now()}`;

const at = Date.parse(
  "2026-11-27T08:00:00-03:00"
);

function screen(id) {
  return {
    clientId: runId,
    id
  };
}

function observation(time, state = "ONLINE") {
  return {
    state,
    deviceId: "lab-device",
    heartbeatAtMs: time - 1000,
    observedAtMs: time
  };
}

async function persist(s, time, state = "ONLINE") {
  return persistBasicObservation(
    db,
    s,
    observation(time, state),
    time
  );
}

async function read(s, time = at) {
  const snapshot = await db.doc(
    dailyPath(s, time)
  ).get();

  assert.ok(snapshot.exists);

  return snapshot.data();
}

test("01 - Persistencia real no Firestore", async () => {
  const s = screen("real-write");

  await persist(s, at);

  const saved = await read(s);

  assert.equal(saved.observedSlots, 1);
  assert.equal(saved.counts.ONLINE, 1);
  assert.equal(saved.clientId, runId);
});

test("02 - Repeticao simultanea idempotente", async () => {
  const s = screen("duplicate");

  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      persist(s, at)
    )
  );

  const saved = await read(s);

  assert.equal(saved.observedSlots, 1);

  assert.equal(
    results.filter(r => r.changed).length,
    1
  );
});

test("03 - Intervalos simultaneos sem perda", async () => {
  const s = screen("concurrency");

  await Promise.all([
    persist(s, at),
    persist(s, at + 300000),
    persist(s, at + 600000, "OFFLINE"),
    persist(s, at + 900000)
  ]);

  const saved = await read(s);

  assert.equal(saved.observedSlots, 4);
  assert.equal(saved.counts.ONLINE, 3);
  assert.equal(saved.counts.OFFLINE, 1);
});

test("04 - Observacao mais recente prevalece", async () => {
  const s = screen("latest");

  await Promise.all([
    persist(s, at + 1000, "ONLINE"),
    persist(s, at + 2000, "ATTENTION"),
    persist(s, at + 3000, "OFFLINE")
  ]);

  const saved = await read(s);

  assert.equal(saved.observedSlots, 1);
  assert.equal(saved.counts.OFFLINE, 1);
  assert.equal(saved.counts.ONLINE, 0);
});

test("05 - Dias independentes", async () => {
  const s = screen("midnight");

  const before = Date.parse(
    "2026-11-27T23:59:00-03:00"
  );

  const after = Date.parse(
    "2026-11-28T00:01:00-03:00"
  );

  await persist(s, before);
  await persist(s, after, "OFFLINE");

  const first = await read(s, before);
  const second = await read(s, after);

  assert.equal(first.dateKey, "2026-11-27");
  assert.equal(second.dateKey, "2026-11-28");
  assert.equal(first.counts.ONLINE, 1);
  assert.equal(second.counts.OFFLINE, 1);
});

test("06 - Telas independentes", async () => {
  const a = screen("screen-a");
  const b = screen("screen-b");

  await Promise.all([
    persist(a, at),
    persist(b, at, "OFFLINE")
  ]);

  assert.equal((await read(a)).counts.ONLINE, 1);
  assert.equal((await read(b)).counts.OFFLINE, 1);
});

test("07 - Clientes independentes", async () => {
  const a = screen("same-screen");

  const b = {
    id: a.id,
    clientId: `${runId}-other`
  };

  await Promise.all([
    persist(a, at),
    persist(b, at, "OFFLINE")
  ]);

  assert.equal((await read(a)).counts.ONLINE, 1);
  assert.equal((await read(b)).counts.OFFLINE, 1);
});

test("08 - Lacunas permanecem desconhecidas", async () => {
  const s = screen("gap");

  await persist(s, at);
  await persist(s, at + 1800000);

  const saved = await read(s);

  assert.equal(saved.observedSlots, 2);
  assert.equal(saved.missingSlots, 286);
});

test("09 - Timestamp de expiracao persistido", async () => {
  const s = screen("expiration");

  await persist(s, at);

  const saved = await read(s);

  assert.equal(
    saved.expiresAt.toMillis(),
    saved.expiresAtMs
  );
});

test("10 - Historico legado preservado", async () => {
  const s = screen("legacy");

  const base =
    `clients/${s.clientId}/screens/${s.id}`;

  const legacy = db.doc(`${base}/telemetryDaily/2026-11-27`);

  const archive = db.doc(
    `${base}/telemetryMigrationArchives/schema4-before-build26`
  );

  await legacy.set({ marker: "legacy-preserved" });
  await archive.set({ marker: "archive-preserved" });

  await persist(s, at);

  assert.deepEqual(
    (await legacy.get()).data(),
    { marker: "legacy-preserved" }
  );

  assert.deepEqual(
    (await archive.get()).data(),
    { marker: "archive-preserved" }
  );
});

test.after(async () => {
  await db.terminate();
  await deleteApp(app);
});
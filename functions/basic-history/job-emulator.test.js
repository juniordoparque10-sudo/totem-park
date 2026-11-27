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
  runBasicHistoryJob,
  CONFIG_PATH
} = require("./job");

const { dailyPath } = require("./repository");
const { dayInfo } = require("./daily");

const app = initializeApp({ projectId });
const db = getFirestore(app);

const clientId = "basic-visual-lab";

const targets = [
  { clientId, screenId: "lab-recepcao" },
  { clientId, screenId: "lab-vertical" },
  { clientId, screenId: "lab-atendimento" }
];

const config = db.doc(CONFIG_PATH);

const NOW = Date.now();

async function configure(enabled, selected = targets) {
  await config.set({
    enabled,
    targets: selected
  });
}

async function run(at = NOW) {
  return runBasicHistoryJob(db, {
    clock: () => at
  });
}

async function readHistory(target, at = NOW) {
  return db.doc(dailyPath({
    clientId: target.clientId,
    id: target.screenId
  }, at)).get();
}

test("01 - Job desativado nao consulta telas", async () => {
  await configure(false);

  const result = await run();

  assert.equal(result.status, "DISABLED");
  assert.equal(result.screenReads, 0);
  assert.equal(result.saved, 0);
});

test("02 - Job ativo consulta somente tres telas", async () => {
  await configure(true);

  const result = await run();

  console.log("RELATORIO DA COLETA:", JSON.stringify(result));

  assert.equal(result.status, "COMPLETED");
  assert.equal(result.requested, 3);
  assert.equal(result.screenReads, 3);
  assert.equal(result.failed, 0);
  assert.equal(result.persistenceAttempts, 3);
});

test("03 - Historico anterior preservado", async () => {
  for (const target of targets) {
    const snapshot = await readHistory(target);

    assert.ok(snapshot.exists);

    const payload = snapshot.data();

    assert.equal(payload.clientId, clientId);
    assert.equal(payload.screenId, target.screenId);
    assert.ok(payload.observedSlots > 1);
  }
});

test("04 - Repeticao do ciclo nao duplica gravacoes", async () => {
  const result = await run();

  assert.equal(result.saved, 0);
  assert.equal(result.unchanged, 3);
});

test("05 - Nova coleta registra novo intervalo", async () => {
  const before = await readHistory(targets[0]);

  const nextTime = NOW + 300000;

  const result = await run(nextTime);

  assert.equal(result.saved, 3);

  const after = await readHistory(
    targets[0],
    nextTime
  );

  const slot = String(dayInfo(nextTime).slot);

  assert.equal(
    after.data().slots[slot].observedAtMs,
    nextTime
  );

  if (before.id === after.id) {
    assert.equal(
      after.data().observedSlots,
      before.data().observedSlots + 1
    );
  }
});

test("06 - Desativacao interrompe novas coletas", async () => {
  await configure(false);

  const result = await run(NOW + 600000);

  assert.equal(result.status, "DISABLED");
  assert.equal(result.screenReads, 0);
  assert.equal(result.saved, 0);
});

test.after(async () => {
  try {
    await configure(false);
    console.log("COLETOR LAB DESATIVADO");
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
});
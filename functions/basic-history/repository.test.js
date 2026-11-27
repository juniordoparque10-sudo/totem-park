"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  dailyPath,
  persistBasicObservation
} = require("./repository");

const screen = {
  id: "screen-a",
  clientId: "client-a"
};

const at = Date.parse(
  "2026-11-27T11:00:00-03:00"
);

const online = {
  state: "ONLINE",
  deviceId: "device-a",
  heartbeatAtMs: at - 1000
};

function fakeDb() {
  const docs = new Map();

  const stats = {
    reads: 0,
    writes: 0,
    transactions: 0
  };

  return {
    docs,
    stats,

    doc(path) {
      return { path };
    },

    async runTransaction(callback) {
      stats.transactions++;

      const pending = [];

      const result = await callback({
        async get(ref) {
          stats.reads++;

          return {
            exists: docs.has(ref.path),
            data: () => docs.get(ref.path)
          };
        },

        set(ref, data) {
          pending.push([ref.path, data]);
        }
      });

      for (const [path, data] of pending) {
        stats.writes++;
        docs.set(path, data);
      }

      return result;
    }
  };
}

test("01 - Caminho isolado do historico BASIC", () => {
  assert.equal(
    dailyPath(screen, at),
    "clients/client-a/screens/screen-a/telemetryBasicDaily/2026-11-27"
  );
});

test("02 - Identidade invalida rejeitada", () => {
  assert.throws(() =>
    dailyPath({
      id: "screen/a",
      clientId: "client-a"
    }, at)
  );
});

test("03 - Primeira observacao persistida", async () => {
  const db = fakeDb();

  const result = await persistBasicObservation(
    db, screen, online, at
  );

  assert.equal(result.changed, true);
  assert.equal(db.stats.writes, 1);
  assert.equal(db.docs.size, 1);
});

test("04 - Repeticao nao gera nova gravacao", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at
  );

  const result = await persistBasicObservation(
    db, screen, online, at
  );

  assert.equal(result.changed, false);
  assert.equal(db.stats.writes, 1);
  assert.equal(db.stats.reads, 2);
});

test("05 - Novo intervalo preserva anteriores", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at
  );

  await persistBasicObservation(
    db, screen,
    { state: "OFFLINE", deviceId: "device-a" },
    at + 300000
  );

  const saved = db.docs.get(
    dailyPath(screen, at)
  );

  assert.equal(saved.observedSlots, 2);
  assert.equal(saved.counts.ONLINE, 1);
  assert.equal(saved.counts.OFFLINE, 1);
  assert.equal(db.docs.size, 1);
});

test("06 - Retentativa antiga nao sobrescreve", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at + 1000
  );

  const result = await persistBasicObservation(
    db, screen,
    { state: "OFFLINE" },
    at
  );

  assert.equal(result.changed, false);

  const saved = db.docs.get(
    dailyPath(screen, at)
  );

  assert.equal(saved.counts.ONLINE, 1);
  assert.equal(saved.counts.OFFLINE, 0);
});

test("07 - Dias diferentes geram documentos independentes", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at
  );

  await persistBasicObservation(
    db, screen, online, at + 86400000
  );

  assert.equal(db.docs.size, 2);
});

test("08 - Telas diferentes nao misturam dados", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at
  );

  await persistBasicObservation(
    db,
    { id: "screen-b", clientId: "client-a" },
    online,
    at
  );

  assert.equal(db.docs.size, 2);
});

test("09 - Expiracao possui data compativel com TTL", async () => {
  const db = fakeDb();

  await persistBasicObservation(
    db, screen, online, at
  );

  const saved = db.docs.get(
    dailyPath(screen, at)
  );

  assert.ok(saved.expiresAt instanceof Date);

  assert.equal(
    saved.expiresAt.getTime(),
    saved.expiresAtMs
  );
});

test("10 - Falha de transacao propagada", async () => {
  const db = fakeDb();

  db.runTransaction = async () => {
    throw new Error("transaction-failed");
  };

  await assert.rejects(
    persistBasicObservation(
      db, screen, online, at
    ),
    /transaction-failed/
  );

  assert.equal(db.docs.size, 0);
});

test("11 - Identidade persistida divergente rejeitada", async () => {
  const db = fakeDb();

  db.docs.set(dailyPath(screen, at), {
    clientId: "client-b",
    screenId: "screen-a",
    dateKey: "2026-11-27"
  });

  await assert.rejects(
    persistBasicObservation(
      db, screen, online, at
    ),
    /identity mismatch/
  );

  assert.equal(db.stats.writes, 0);
});

test("12 - Estado invalido nao gera gravacao", async () => {
  const db = fakeDb();

  await assert.rejects(
    persistBasicObservation(
      db, screen,
      { state: "INVALID" },
      at
    )
  );

  assert.equal(db.stats.writes, 0);
});
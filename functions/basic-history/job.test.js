"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  runBasicHistoryJob,
  CONFIG_PATH
} = require("./job");

function fakeDb(config, clientData = {}) {
  const reads = [];

  return {
    reads,

    doc(path) {
      return {
        async get() {
          reads.push(path);

          if (path === CONFIG_PATH) {
            return {
              exists: config !== null,
              data: () => config
            };
          }

          if (path.startsWith("clients/") && path.split("/").length === 2) {
            return {
              exists: clientData !== null,
              data: () => clientData
            };
          }

          return { exists: false };
        }
      };
    }
  };
}

test("01 - Configuracao ausente: desativado", async () => {
  const db = fakeDb(null);

  const result = await runBasicHistoryJob(db);

  assert.equal(result.status, "DISABLED");
  assert.equal(result.screenReads, 0);
  assert.deepEqual(db.reads, [CONFIG_PATH]);
});

test("02 - Flag desativada: nenhuma tela consultada", async () => {
  const db = fakeDb({
    enabled: false,
    targets: [{ clientId: "a", screenId: "b" }]
  });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.status, "DISABLED");
  assert.equal(result.screenReads, 0);
});

test("03 - Flag precisa ser booleana", async () => {
  const db = fakeDb({
    enabled: "true",
    targets: []
  });

  assert.equal(
    (await runBasicHistoryJob(db)).status,
    "DISABLED"
  );
});

test("04 - Ativo sem telas", async () => {
  const db = fakeDb({
    enabled: true,
    targets: []
  });

  assert.equal(
    (await runBasicHistoryJob(db)).status,
    "NO_TARGETS"
  );

  assert.equal(db.reads.length, 1);
});

test("05 - Limite piloto de cinco telas", async () => {
  const db = fakeDb({
    enabled: true,
    targets: Array.from(
      { length: 6 },
      (_, i) => ({
        clientId: "client-a",
        screenId: `screen-${i}`
      })
    )
  });

  await assert.rejects(
    runBasicHistoryJob(db),
    /Pilot target limit exceeded/
  );

  assert.equal(db.reads.length, 1);
});

test("06 - Identidade invalida rejeitada", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{
      clientId: "invalid/path",
      screenId: "screen-a"
    }]
  });

  await assert.rejects(
    runBasicHistoryJob(db),
    /Invalid target identity/
  );
});

test("07 - Consulta somente alvos autorizados", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{
      clientId: "client-a",
      screenId: "screen-a"
    }]
  });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.status, "COMPLETED");
  assert.equal(result.screenReads, 1);
  assert.equal(result.missing, 1);

  assert.deepEqual(db.reads, [
    CONFIG_PATH,
    "clients/client-a",
    "clients/client-a/screens/screen-a"
  ]);
});

test("08 - Alvos duplicados nao duplicam consumo", async () => {
  const target = {
    clientId: "client-a",
    screenId: "screen-a"
  };

  const db = fakeDb({
    enabled: true,
    targets: [target, target, target]
  });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.screenReads, 1);
});

test("09 - Cliente inexistente nao gera coleta", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{ clientId: "client-a", screenId: "screen-a" }]
  }, null);

  const result = await runBasicHistoryJob(db);

  assert.equal(result.screenReads, 0);
  assert.equal(result.clientReads, 1);
  assert.equal(result.skippedClients, 1);
});

test("10 - Cliente em exclusao nao gera coleta", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{ clientId: "client-a", screenId: "screen-a" }]
  }, { lifecycleStatus: "deletion_pending" });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.screenReads, 0);
  assert.equal(result.skippedClients, 1);
});

test("11 - Cliente excluido nao gera coleta", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{ clientId: "client-a", screenId: "screen-a" }]
  }, { lifecycleStatus: "permanently_deleted" });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.screenReads, 0);
  assert.equal(result.skippedClients, 1);
});

test("12 - Validacao comercial pendente nao gera coleta", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [{ clientId: "client-a", screenId: "screen-a" }]
  }, { accountStatus: "pending_commercial_validation" });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.screenReads, 0);
  assert.equal(result.skippedClients, 1);
});

test("13 - Duas telas do mesmo cliente geram uma verificacao do cliente", async () => {
  const db = fakeDb({
    enabled: true,
    targets: [
      { clientId: "client-a", screenId: "screen-a" },
      { clientId: "client-a", screenId: "screen-b" }
    ]
  });

  const result = await runBasicHistoryJob(db);

  assert.equal(result.clientReads, 1);
  assert.equal(result.screenReads, 2);
  assert.equal(result.skippedClients, 0);
});

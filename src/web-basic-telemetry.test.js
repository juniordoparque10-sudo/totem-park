import test from "node:test";
import assert from "node:assert/strict";

import {
  hasValidWebBinding,
  buildWebBasicTelemetry,
  createWebBasicHeartbeat,
} from "./web-basic-telemetry.js";

const identity = {
  uid: "player-uid",
  clientId: "client-a",
  screenId: "screen-a",
  deviceId: "web-device",
};

const binding = {
  ...identity,
  status: "ACTIVE",
};

test("Web BASIC aceita apenas vinculo correspondente", () => {
  assert.equal(
    hasValidWebBinding({ ...identity, binding }),
    true
  );

  for (const field of Object.keys(identity)) {
    assert.equal(
      hasValidWebBinding({
        ...identity,
        binding: { ...binding, [field]: "other" },
      }),
      false
    );
  }
});

test("Web BASIC rejeita vinculo revogado ou ausente", () => {
  assert.equal(
    hasValidWebBinding({
      ...identity,
      binding: { ...binding, status: "REVOKED" },
    }),
    false
  );

  assert.equal(
    hasValidWebBinding({ ...identity, binding: null }),
    false
  );
});

test("Web BASIC gera Schema 5 com identidade explicita", () => {
  const payload = buildWebBasicTelemetry({
    ...identity,
    sessionId: "session-a",
    heartbeatAt: "2026-11-28T12:00:00.000Z",
  });

  assert.equal(payload.schemaVersion, 5);
  assert.equal(payload.profile, "BASIC");
  assert.equal(payload.installation.platform, "WEB");
  assert.equal(payload.installation.versionName, "Versão Web");
  assert.equal(payload.installation.versionCode, null);
  assert.equal(payload.identity.deviceId, "web-device");
  assert.equal(payload.session.sessionId, "session-a");
});

test("Web BASIC nao inclui telemetria pesada", () => {
  const payload = buildWebBasicTelemetry({
    ...identity,
    sessionId: "session-a",
    heartbeatAt: new Date(),
  });

  for (const field of [
    "activity", "traffic", "events",
    "counters", "transitions", "outbox",
  ]) {
    assert.equal(field in payload, false);
  }
});

test("Web BASIC rejeita identidade incompleta", () => {
  assert.throws(
    () => buildWebBasicTelemetry({}),
    /INVALID_WEB_BASIC_IDENTITY/
  );
});

test("Web BASIC rejeita heartbeat ausente", () => {
  assert.throws(
    () => buildWebBasicTelemetry({
      ...identity,
      sessionId: "session-a",
    }),
    /INVALID_WEB_BASIC_HEARTBEAT/
  );
});

test("Heartbeat bloqueia envio sem autorizacao", async () => {
  let writes = 0;

  const heartbeat = createWebBasicHeartbeat({
    canSend: () => false,
    send: async () => { writes++; },
  });

  assert.equal((await heartbeat.tick()).status, "BLOCKED");
  assert.equal(writes, 0);
});

test("Heartbeat respeita intervalo minimo", async () => {
  let clock = 1000;
  let writes = 0;

  const heartbeat = createWebBasicHeartbeat({
    now: () => clock,
    canSend: () => true,
    send: async () => { writes++; },
  });

  assert.equal((await heartbeat.tick()).status, "SENT");
  assert.equal((await heartbeat.tick()).status, "THROTTLED");

  clock += 15000;

  assert.equal((await heartbeat.tick()).status, "SENT");
  assert.equal(writes, 2);
});

test("Heartbeat impede gravacoes simultaneas", async () => {
  let finish;
  let writes = 0;

  const heartbeat = createWebBasicHeartbeat({
    canSend: () => true,
    send: () => {
      writes++;
      return new Promise(resolve => { finish = resolve; });
    },
  });

  const first = heartbeat.tick();

  assert.equal((await heartbeat.tick()).status, "BUSY");
  assert.equal(writes, 1);

  finish();

  assert.equal((await first).status, "SENT");
});

test("Heartbeat permite recuperacao apos falha", async () => {
  let clock = 1000;
  let fail = true;

  const heartbeat = createWebBasicHeartbeat({
    now: () => clock,
    canSend: () => true,
    send: async () => {
      if (fail) throw new Error("network");
    },
  });

  assert.equal((await heartbeat.tick()).status, "FAILED");
  assert.equal((await heartbeat.tick()).status, "THROTTLED");

  clock += 15000;
  fail = false;

  assert.equal((await heartbeat.tick()).status, "SENT");
});

test("Heartbeat encerrado nao inicia novas gravacoes", async () => {
  let writes = 0;

  const heartbeat = createWebBasicHeartbeat({
    canSend: () => true,
    send: async () => { writes++; },
  });

  heartbeat.stop();

  assert.equal((await heartbeat.tick()).status, "STOPPED");
  assert.equal(writes, 0);
});

test("Heartbeat tolera pequenas variacoes do temporizador Web", async () => {
  let clock = 100000;
  let sends = 0;

  const heartbeat = createWebBasicHeartbeat({
    intervalMs: 15000,
    now: () => clock,
    canSend: () => true,
    send: async () => { sends++; },
  });

  assert.equal((await heartbeat.tick()).status, "SENT");

  clock += 5000;
  assert.equal((await heartbeat.tick()).status, "THROTTLED");

  clock += 9995;
  assert.equal((await heartbeat.tick()).status, "SENT");

  assert.equal(sends, 2);

  heartbeat.stop();
});

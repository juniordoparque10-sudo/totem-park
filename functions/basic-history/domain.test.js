"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  timestampMs,
  classifyBasicObservation
} = require("./domain");

const NOW = Date.parse("2026-11-27T15:00:00Z");

function screen(ageMs = 0) {
  return {
    id: "screen-a",
    clientId: "client-a",
    connectedDeviceId: "device-a",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        clientId: "client-a",
        screenId: "screen-a",
        deviceId: "device-a"
      },
      session: {
        lastHeartbeatAt: NOW - ageMs
      }
    }
  };
}

test("01 - Heartbeat atual: ONLINE", () => {
  assert.equal(
    classifyBasicObservation(screen(), NOW).state,
    "ONLINE"
  );
});

test("02 - 44 segundos: ONLINE", () => {
  assert.equal(
    classifyBasicObservation(screen(44000), NOW).state,
    "ONLINE"
  );
});

test("03 - 45 segundos: ATTENTION", () => {
  assert.equal(
    classifyBasicObservation(screen(45000), NOW).state,
    "ATTENTION"
  );
});

test("04 - 89 segundos: ATTENTION", () => {
  assert.equal(
    classifyBasicObservation(screen(89000), NOW).state,
    "ATTENTION"
  );
});

test("05 - 90 segundos: OFFLINE", () => {
  assert.equal(
    classifyBasicObservation(screen(90000), NOW).state,
    "OFFLINE"
  );
});

test("06 - Heartbeat antigo: OFFLINE", () => {
  assert.equal(
    classifyBasicObservation(screen(3600000), NOW).state,
    "OFFLINE"
  );
});

test("07 - Identidade de outro cliente: UNKNOWN", () => {
  const value = screen();
  value.telemetry.identity.clientId = "client-b";

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("08 - Identidade de outra tela: UNKNOWN", () => {
  const value = screen();
  value.telemetry.identity.screenId = "screen-b";

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("09 - Dispositivo divergente: UNKNOWN", () => {
  const value = screen();
  value.telemetry.identity.deviceId = "device-b";

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("10 - Schema legado nao entra no BASIC", () => {
  const value = screen();
  value.telemetry.schemaVersion = 4;

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("11 - Heartbeat ausente: UNKNOWN", () => {
  const value = screen();
  delete value.telemetry.session.lastHeartbeatAt;

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("12 - Heartbeat invalido: UNKNOWN", () => {
  const value = screen();
  value.telemetry.session.lastHeartbeatAt = "invalid";

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "UNKNOWN"
  );
});

test("13 - Heartbeat futuro excessivo: UNKNOWN", () => {
  assert.equal(
    classifyBasicObservation(screen(-60000), NOW).state,
    "UNKNOWN"
  );
});

test("14 - Pequena divergencia de relogio", () => {
  const result = classifyBasicObservation(
    screen(-2000),
    NOW
  );

  assert.equal(result.state, "ONLINE");
  assert.equal(result.ageMs, 0);
});

test("15 - Timestamp Firestore", () => {
  assert.equal(
    timestampMs({
      seconds: 1795791600,
      nanoseconds: 250000000
    }),
    1795791600250
  );
});

test("16 - Timestamp ISO", () => {
  assert.equal(
    timestampMs("2026-11-27T15:00:00Z"),
    NOW
  );
});

test("17 - Dispositivo ativo alternativo", () => {
  const value = screen();
  delete value.connectedDeviceId;
  value.activeDeviceId = "device-a";

  assert.equal(
    classifyBasicObservation(value, NOW).state,
    "ONLINE"
  );
});

test("18 - Observacao preserva horario e identidade", () => {
  const result = classifyBasicObservation(
    screen(15000),
    NOW
  );

  assert.equal(result.heartbeatAtMs, NOW - 15000);
  assert.equal(result.observedAtMs, NOW);
  assert.equal(result.deviceId, "device-a");
  assert.equal(result.ageMs, 15000);
});
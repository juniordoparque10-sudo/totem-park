"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  dayInfo,
  mergeDailyObservation,
  SLOTS_PER_DAY
} = require("./daily");

const screen = {
  id: "screen-a",
  clientId: "client-a"
};

const at = Date.parse("2026-11-27T11:00:00-03:00");

function observation(state = "ONLINE", deviceId = "device-a") {
  return { state, deviceId };
}

function merge(existing, time, state = "ONLINE") {
  return mergeDailyObservation(
    existing,
    screen,
    observation(state),
    time
  );
}

test("01 - Dia civil brasileiro", () => {
  const result = dayInfo(
    Date.parse("2026-11-28T01:59:59Z")
  );

  assert.equal(result.dateKey, "2026-11-27");
});

test("02 - Virada da meia-noite", () => {
  const result = dayInfo(
    Date.parse("2026-11-28T03:00:00Z")
  );

  assert.equal(result.dateKey, "2026-11-28");
  assert.equal(result.slot, 0);
});

test("03 - Primeira observacao", () => {
  const result = merge(null, at);

  assert.equal(result.changed, true);
  assert.equal(result.document.counts.ONLINE, 1);
  assert.equal(result.document.observedSlots, 1);
  assert.equal(result.document.missingSlots, 287);
});

test("04 - Repeticao idempotente", () => {
  const first = merge(null, at).document;
  const repeated = merge(first, at);

  assert.equal(repeated.changed, false);
  assert.deepEqual(repeated.document, first);
});

test("05 - Observacao atrasada no mesmo intervalo", () => {
  const first = merge(null, at + 1000).document;
  const repeated = merge(first, at);

  assert.equal(repeated.changed, false);
});

test("06 - Observacao mais recente no mesmo intervalo", () => {
  const first = merge(null, at).document;
  const next = merge(first, at + 1000, "OFFLINE").document;

  assert.equal(next.observedSlots, 1);
  assert.equal(next.counts.ONLINE, 0);
  assert.equal(next.counts.OFFLINE, 1);
});

test("07 - Novo intervalo", () => {
  const first = merge(null, at).document;
  const next = merge(first, at + 300000).document;

  assert.equal(next.observedSlots, 2);
  assert.equal(next.counts.ONLINE, 2);
});

test("08 - Lacuna nao inventa observacoes", () => {
  const first = merge(null, at).document;
  const next = merge(first, at + 1800000).document;

  assert.equal(next.observedSlots, 2);
  assert.equal(next.missingSlots, 286);
});

test("09 - Interrupcao observada", () => {
  const first = merge(null, at).document;
  const next = merge(first, at + 300000, "OFFLINE").document;

  assert.equal(next.counts.ONLINE, 1);
  assert.equal(next.counts.OFFLINE, 1);
  assert.equal(next.onlineSampleRate, 0.5);
});

test("10 - UNKNOWN excluido da taxa online", () => {
  const first = merge(null, at).document;
  const next = merge(first, at + 300000, "UNKNOWN").document;

  assert.equal(next.observedSlots, 2);
  assert.equal(next.classifiedSlots, 1);
  assert.equal(next.onlineSampleRate, 1);
});

test("11 - Somente UNKNOWN sem taxa inventada", () => {
  const result = merge(null, at, "UNKNOWN").document;

  assert.equal(result.onlineSampleRate, null);
});

test("12 - Identidade de outra tela rejeitada", () => {
  const first = merge(null, at).document;

  assert.throws(() =>
    mergeDailyObservation(
      first,
      { id: "screen-b", clientId: "client-a" },
      observation(),
      at + 300000
    )
  );
});

test("13 - Dias diferentes nao misturados", () => {
  const first = merge(null, at).document;

  assert.throws(() =>
    merge(first, at + 86400000)
  );
});

test("14 - Dia completo limitado a 288 intervalos", () => {
  let current = null;

  const start = Date.parse("2026-11-27T00:00:00-03:00");

  for (let i = 0; i < SLOTS_PER_DAY; i++) {
    current = merge(
      current,
      start + i * 300000
    ).document;
  }

  assert.equal(current.observedSlots, 288);
  assert.equal(current.missingSlots, 0);
  assert.equal(current.counts.ONLINE, 288);
});

test("15 - Estado invalido rejeitado", () => {
  assert.throws(() => merge(null, at, "INVALID"));
});

test("16 - Dispositivo preservado por observacao", () => {
  const first = merge(null, at).document;

  const next = mergeDailyObservation(
    first,
    screen,
    observation("ONLINE", "device-b"),
    at + 300000
  ).document;

  const values = Object.values(next.slots);

  assert.equal(values[0].deviceId, "device-a");
  assert.equal(values[1].deviceId, "device-b");
});

test("17 - Retencao de 180 dias apos o dia registrado", () => {
  const result = merge(null, at).document;

  assert.equal(
    result.expiresAtMs - result.dayStartMs,
    181 * 86400000
  );
});

test("18 - Documento anterior nao sofre mutacao", () => {
  const first = merge(null, at).document;
  const before = JSON.stringify(first);

  merge(first, at + 300000);

  assert.equal(JSON.stringify(first), before);
});
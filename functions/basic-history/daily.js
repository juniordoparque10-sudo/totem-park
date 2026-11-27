"use strict";

const SLOT_MS = 5 * 60 * 1000;
const SLOTS_PER_DAY = 288;
const RETENTION_DAYS = 180;
const OFFSET_MS = -3 * 60 * 60 * 1000;

const STATES = new Set([
  "ONLINE",
  "ATTENTION",
  "OFFLINE",
  "UNKNOWN"
]);

function dayInfo(atMs) {
  if (!Number.isFinite(atMs) || atMs <= 0) {
    throw new Error("Invalid observation timestamp");
  }

  const local = new Date(atMs + OFFSET_MS);
  const dateKey = local.toISOString().slice(0, 10);

  const startMs =
    Date.parse(dateKey + "T00:00:00Z") - OFFSET_MS;

  const slot = Math.floor((atMs - startMs) / SLOT_MS);

  return { dateKey, startMs, slot };
}

function mergeDailyObservation(
  existing,
  screen,
  observation,
  observedAtMs
) {
  if (
    !screen?.id ||
    !screen?.clientId ||
    !STATES.has(observation?.state)
  ) {
    throw new Error("Invalid observation");
  }

  const { dateKey, startMs, slot } =
    dayInfo(observedAtMs);

  if (
    existing && (
      existing.clientId !== screen.clientId ||
      existing.screenId !== screen.id ||
      existing.dateKey !== dateKey
    )
  ) {
    throw new Error("Daily document identity mismatch");
  }

  const slots = { ...(existing?.slots || {}) };
  const previous = slots[String(slot)];

  if (
    previous &&
    previous.observedAtMs >= observedAtMs
  ) {
    return { changed: false, document: existing };
  }

  slots[String(slot)] = {
    state: observation.state,
    observedAtMs,
    heartbeatAtMs:
      Number.isFinite(observation.heartbeatAtMs)
        ? observation.heartbeatAtMs
        : null,
    deviceId: observation.deviceId || null
  };

  const counts = {
    ONLINE: 0,
    ATTENTION: 0,
    OFFLINE: 0,
    UNKNOWN: 0
  };

  for (const value of Object.values(slots)) {
    if (STATES.has(value.state)) {
      counts[value.state]++;
    }
  }

  const valid =
    counts.ONLINE +
    counts.ATTENTION +
    counts.OFFLINE;

  const document = {
    schemaVersion: 1,
    profile: "BASIC_HISTORY",
    clientId: screen.clientId,
    screenId: screen.id,
    dateKey,
    dayStartMs: startMs,
    intervalMs: SLOT_MS,
    slots,
    counts,
    observedSlots: Object.keys(slots).length,
    classifiedSlots: valid,
    missingSlots:
      SLOTS_PER_DAY - Object.keys(slots).length,
    onlineSampleRate:
      valid > 0 ? counts.ONLINE / valid : null,
    updatedAtMs: Math.max(
      existing?.updatedAtMs || 0,
      observedAtMs
    ),
    expiresAtMs:
      startMs + (RETENTION_DAYS + 1) * 86400000
  };

  return { changed: true, document };
}

module.exports = {
  SLOT_MS,
  SLOTS_PER_DAY,
  RETENTION_DAYS,
  dayInfo,
  mergeDailyObservation
};
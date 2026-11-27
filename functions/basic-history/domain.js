"use strict";

const ONLINE_MS = 45000;
const ATTENTION_MS = 90000;
const MAX_CLOCK_SKEW_MS = 5000;

function timestampMs(value) {
  if (value == null) return 0;

  if (typeof value.toMillis === "function") {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "number") {
    return value;
  }

  if (typeof value.seconds === "number") {
    return value.seconds * 1000 +
      Math.floor(Number(value.nanoseconds || 0) / 1000000);
  }

  if (typeof value === "string") {
    return Date.parse(value);
  }

  return 0;
}

function classifyBasicObservation(screen, now = Date.now()) {
  const telemetry = screen?.telemetry;
  const identity = telemetry?.identity || {};
  const deviceId =
    screen?.connectedDeviceId || screen?.activeDeviceId;

  if (
    !screen?.id ||
    !screen?.clientId ||
    !deviceId ||
    Number(telemetry?.schemaVersion) !== 5 ||
    telemetry?.profile !== "BASIC" ||
    identity.screenId !== screen.id ||
    identity.clientId !== screen.clientId ||
    identity.deviceId !== deviceId
  ) {
    return {
      state: "UNKNOWN",
      reason: "invalid-or-unsupported-identity"
    };
  }

  const heartbeat = timestampMs(
    telemetry.session?.lastHeartbeatAt
  );

  if (
    !Number.isFinite(now) ||
    !Number.isFinite(heartbeat) ||
    heartbeat <= 0 ||
    heartbeat > now + MAX_CLOCK_SKEW_MS
  ) {
    return {
      state: "UNKNOWN",
      reason: "invalid-heartbeat"
    };
  }

  const ageMs = Math.max(0, now - heartbeat);

  const state = ageMs < ONLINE_MS
    ? "ONLINE"
    : ageMs < ATTENTION_MS
      ? "ATTENTION"
      : "OFFLINE";

  return {
    state,
    heartbeatAtMs: heartbeat,
    observedAtMs: now,
    ageMs,
    deviceId
  };
}

module.exports = {
  ONLINE_MS,
  ATTENTION_MS,
  timestampMs,
  classifyBasicObservation
};
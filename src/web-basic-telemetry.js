export const WEB_BASIC_INTERVAL_MS = 15000;

export function hasValidWebBinding({
  binding,
  uid,
  clientId,
  screenId,
  deviceId,
} = {}) {
  return Boolean(
    uid && clientId && screenId && deviceId &&
    binding?.status === "ACTIVE" &&
    binding.uid === uid &&
    binding.clientId === clientId &&
    binding.screenId === screenId &&
    binding.deviceId === deviceId
  );
}

export function buildWebBasicTelemetry({
  clientId,
  screenId,
  deviceId,
  sessionId,
  heartbeatAt,
  startedAt,
  activeType = "",
  version = "RC3.2",
} = {}) {
  if (!clientId || !screenId || !deviceId || !sessionId) {
    throw new Error("INVALID_WEB_BASIC_IDENTITY");
  }

  if (heartbeatAt == null) {
    throw new Error("INVALID_WEB_BASIC_HEARTBEAT");
  }

  return {
    schemaVersion: 5,
    profile: "BASIC",
    identity: {
      clientId,
      screenId,
      deviceId,
    },
    installation: {
      platform: "WEB",
      versionName: "Versão Web",
      versionCode: null,
      webRelease: version,
    },
    session: {
      sessionId,
      startedAt: startedAt || null,
      lastHeartbeatAt: heartbeatAt,
    },
    playback: {
      activeType: String(activeType || ""),
    },
  };
}

export function createWebBasicHeartbeat({
  intervalMs = WEB_BASIC_INTERVAL_MS,
  now = Date.now,
  canSend,
  send,
} = {}) {
  let pending = false;
  let stopped = false;
  let lastAttemptAt = null;

  async function tick() {
    if (stopped) return { status: "STOPPED" };
    if (pending) return { status: "BUSY" };
    if (!canSend?.()) return { status: "BLOCKED" };

    const time = now();

    if (
      lastAttemptAt !== null &&
      time - lastAttemptAt < intervalMs - Math.min(250, intervalMs * 0.02)
    ) {
      return { status: "THROTTLED" };
    }

    pending = true;
    lastAttemptAt = time;

    try {
      await send();
      return { status: "SENT" };
    } catch (error) {
      return { status: "FAILED", error };
    } finally {
      pending = false;
    }
  }

  return {
    tick,
    stop() {
      stopped = true;
    },
  };
}
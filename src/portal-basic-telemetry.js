export const isBasicTelemetry = (telemetry) =>
  Number(telemetry?.schemaVersion) === 5 &&
  telemetry?.profile === "BASIC";

export function isBasicIdentityValid(screen = {}) {
  const telemetry = screen?.telemetry;
  if (!isBasicTelemetry(telemetry)) return false;

  const identity = telemetry.identity || {};
  const deviceId =
    screen.connectedDeviceId || screen.activeDeviceId;

  return Boolean(
    screen.id &&
    screen.clientId &&
    deviceId &&
    identity.screenId === screen.id &&
    identity.clientId === screen.clientId &&
    identity.deviceId === deviceId
  );
}

export function basicHeartbeatMs(screen = {}) {
  if (!isBasicIdentityValid(screen)) return 0;

  const value = screen.telemetry.session?.lastHeartbeatAt;

  const ms = typeof value?.toMillis === "function"
    ? value.toMillis()
    : typeof value === "number"
      ? value
      : typeof value?.seconds === "number"
        ? value.seconds * 1000
        : Date.parse(value || "");

  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

export function basicReportedVersion(screen = {}) {
  if (!isBasicIdentityValid(screen)) return null;

  const installation = screen.telemetry.installation || {};

  const versionName =
    String(installation.versionName || "").trim() || null;

  const versionCode =
    installation.versionCode != null &&
    Number.isInteger(Number(installation.versionCode)) &&
    Number(installation.versionCode) > 0
      ? Number(installation.versionCode)
      : null;

  return { versionName, versionCode };
}
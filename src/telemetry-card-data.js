import { isBasicTelemetry, isBasicIdentityValid, basicReportedVersion } from "./portal-basic-telemetry.js";
import { isOperationalHeartbeatFresh } from "./operational-telemetry.js";

const SOURCE_GROUPS = Object.freeze({
  LOCAL:{ key:"local", label:"Local", className:"local" },
  REMOTE:{ key:"remote", label:"Remota", className:"internet" },
  FALLBACK:{ key:"fallback", label:"Fallback", className:"fallback" },
  MIXED:{ key:"mixed", label:"Híbrida", className:"mixed" },
  TEMPLATE:{ key:"template", label:"Template", className:"template" },
  UNKNOWN:{ key:"unknown", label:"Não medida", className:"unknown" },
});

const numeric = (value) => value !== null && value !== undefined && Number.isFinite(Number(value));

export function formatSessionStartedAt(value) {
  if (!value) return "Não informado";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Não informado";
  return date.toLocaleString("pt-BR", { day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit" });
}

function nativeVersion(screen = {}, now = Date.now()) {
  screen = screen || {};

  if (isBasicTelemetry(screen.telemetry)) {
    return basicReportedVersion(screen)
      || { versionName: null, versionCode: null };
  }
  const capability = screen.capabilities;
  const boundDeviceId =
    screen.connectedDeviceId || screen.activeDeviceId;

  if (
    capability?.platform === "WEB" &&
    boundDeviceId &&
    capability.deviceId === boundDeviceId
  ) {
    return {
      versionName: "Versão Web",
      versionCode: null,
    };
  }

  const telemetryVersionName = screen?.telemetry?.app?.versionName || null;
  const telemetryVersionCode = screen?.telemetry?.app?.versionCode;
  const hasTelemetryVersion = Boolean(telemetryVersionName) || numeric(telemetryVersionCode);
  const useFreshTelemetry = hasTelemetryVersion;
  const legacyVersionName = screen.playerVersionName || screen.versionName || screen.nativeAppVersion
    || screen.appVersion || screen.playerAppVersion || null;
  const legacyVersionCode = screen.playerVersionCode ?? screen.versionCode;
  const capabilityVersionCode = screen?.capabilities?.platform === "ANDROID"
    && [
      "br.com.parksolutions.totempark.player.rcsecurelink",
      "br.com.parksolutions.totempark",
    ].includes(screen?.capabilities?.packageName)
    && (
      !screen?.capabilities?.deviceId ||
      screen.capabilities.deviceId === screen.connectedDeviceId
    )
    ? screen.capabilities.versionCode
    : null;
  const versionName = useFreshTelemetry
    ? telemetryVersionName
    : legacyVersionName || telemetryVersionName || screen?.telemetry?.session?.appVersion || null;
  const rawCode = useFreshTelemetry
    ? telemetryVersionCode
    : legacyVersionCode ?? capabilityVersionCode ?? telemetryVersionCode;
  const versionCode = numeric(rawCode) ? Number(rawCode) : null;
  return { versionName:versionName ? String(versionName) : null, versionCode };
}

function parsedVersionParts(versionName) {
  const text = String(versionName || "");
  const release = text.match(/(?:^|[-_.])v(\d+)(?:[-_.]|$)/i);
  if (release) return [Number(release[1])];
  const semantic = text.match(/\d+(?:\.\d+)+/);
  return semantic ? semantic[0].split(".").map(Number) : [];
}

function compareVersionInfo(left, right) {
  if (left.versionCode !== null || right.versionCode !== null) {
    if (left.versionCode === null) return -1;
    if (right.versionCode === null) return 1;
    if (left.versionCode !== right.versionCode) return left.versionCode - right.versionCode;
  }
  const leftParts = parsedVersionParts(left.versionName);
  const rightParts = parsedVersionParts(right.versionName);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference) return difference;
  }
  return String(left.versionName || "").localeCompare(String(right.versionName || ""), "pt-BR", { numeric:true });
}

export const reportedAppVersion = (screen = {}, now = Date.now()) => {
  screen = screen || {};
  const { versionName, versionCode } = nativeVersion(screen, now);
  if (versionName) return versionCode !== null ? `${versionName} (${versionCode})` : versionName;
  return versionCode !== null ? `VersionCode ${versionCode}` : null;
};

export function isSchema4Traffic(screen = {}) {
  return Number(screen?.telemetry?.schemaVersion) === 4 && Boolean(screen?.telemetry?.traffic);
}

export function isCurrentTelemetryScreen(screen = {}) {
  return screen.portalStatus === "ONLINE";
}

function operationalTimestampMs(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000 + Number(value.nanoseconds || 0) / 1000000;
  if (typeof value === "number") return value;
  return Date.parse(value || "");
}

function getReportedSourceGroup(screen = {}) {
  const basic = isBasicTelemetry(screen.telemetry);

  if (basic) {
    if (!isBasicIdentityValid(screen)) return SOURCE_GROUPS.UNKNOWN;

    const startedAt = operationalTimestampMs(screen.telemetry?.session?.startedAt);
    const reportedAt = operationalTimestampMs(screen.lastMediaUpdateAt);

    if (!Number.isFinite(startedAt) ||
        !Number.isFinite(reportedAt) ||
        startedAt <= 0 ||
        reportedAt < startedAt) {
      return SOURCE_GROUPS.UNKNOWN;
    }
  }

  const raw = String(
    screen.currentMediaSource ||
    (basic ? "" : screen.telemetry?.current?.currentMediaSource) ||
    (basic ? "" : screen.telemetry?.current?.mediaSource) ||
    ""
  ).trim().toUpperCase();

  const aliases = {
    CACHE_LOCAL: "LOCAL",
    CACHE: "LOCAL",
    INTERNET: "REMOTE",
    INTERNET_FALLBACK: "FALLBACK",
  };

  return SOURCE_GROUPS[aliases[raw] || raw]
    || SOURCE_GROUPS.UNKNOWN;
}

export function getCurrentSourceGroup(screen = {}) {
  if (!isCurrentTelemetryScreen(screen)) {
    return SOURCE_GROUPS.UNKNOWN;
  }

  const reported = getReportedSourceGroup(screen);

  // Template identifies content, not a measured network origin.
  return reported.key === "template"
    ? SOURCE_GROUPS.UNKNOWN
    : reported;
}

export function getPlaybackPresentation(screen = {}) {
  const basic = isBasicTelemetry(screen.telemetry);

  const basicValid = basic &&
    Boolean(basicReportedVersion(screen));

  const rawType = String(
    screen.nowPlayingType ||
    (
      basic
        ? (
            basicValid &&
            String(screen.telemetry?.playback?.activeType || "")
              .toUpperCase().includes("TEMPLATE")
              ? screen.telemetry.playback.activeType
              : ""
          )
        : (
            screen.currentItemType ||
            screen.telemetry?.current?.currentItemType ||
            ""
          )
    )
  ).trim().toUpperCase();

  const reported = getReportedSourceGroup(screen);

  const template = rawType.includes("TEMPLATE")
    || reported.key === "template";

  const source = reported.key === "template"
    ? SOURCE_GROUPS.UNKNOWN
    : reported;

  const historical =
    source.key !== "unknown" &&
    !isCurrentTelemetryScreen(screen);

  return {
    contentType: template
      ? "Template"
      : rawType
        ? "M\u00eddia"
        : "N\u00e3o informado",

    originKey: source.key,

    originLabel: historical
      ? `${source.label} (ultimo registro)`
      : source.label,

    originClassName: source.className,

    originHistorical: historical,
  };
}

export function getPlaybackBadge(screen = {}) {
  const playback = getPlaybackPresentation(screen);

  // Content classification takes precedence only in the UI.
  // Measured origin remains independent.
  if (playback.contentType === "Template") {
    return {
      key: "template",
      label: "Template",
      className: "template",
    };
  }

  return {
    key: playback.originKey,
    label: playback.originLabel,
    className: playback.originClassName,
  };
}

export function getCacheFailureDiagnostic(screen = {}) {
  if (isBasicTelemetry(screen.telemetry)) {
    return {
      instrumented: false,
      mode: null,
      count: null,
      codes: [],
      label: "N\u00e3o instrumentado",
    };
  }
  const mode = String(screen?.cacheFailureMode || "").toLowerCase();
  const count = screen?.cacheFailureCount;
  const rawCodes = screen?.cacheFailureCodes;
  const valid = ["none", "item", "pipeline"].includes(mode)
    && Number.isInteger(count) && count >= 0
    && Array.isArray(rawCodes);
  if (!valid) return { instrumented:false, mode:null, count:null, codes:[], label:"Não instrumentado" };
  const codes = rawCodes.filter((code) => typeof code === "string" && code.trim()).slice(0, 5);
  const label = mode === "none"
    ? "Nenhuma falha"
    : mode === "pipeline"
      ? "Falha geral de preparação"
      : `${count} ${count === 1 ? "falha individual" : "falhas individuais"}`;
  return { instrumented:true, mode, count, codes, label };
}

export function aggregateCurrentPlaybackOrigins(screens = []) {
  const counts = { local:0, remote:0, fallback:0, template:0, mixed:0, unknown:0 };
  let total = 0;
  for (const screen of screens) {
    if (!isCurrentTelemetryScreen(screen)) continue;
    counts[getCurrentSourceGroup(screen).key] += 1;
    total += 1;
  }
  return { counts, total };
}

export function aggregateSchema4Traffic(screens = []) {
  const totals = {
    currentSchema4Screens:0, networkScreens:0, downloadedScreens:0, reusedScreens:0, avoidedScreens:0, cacheRateScreens:0,
    appInternetReceivedBytes:0, appInternetSentBytes:0, appInternetTotalBytes:0, mediaDownloadedBytes:0, localMediaReusedBytes:0, trafficAvoidedBytes:0, cacheHits:0, cacheMisses:0,
  };
  for (const screen of screens) {
    if (!isCurrentTelemetryScreen(screen) || !isSchema4Traffic(screen)) continue;
    const traffic = screen.telemetry.traffic;
    totals.currentSchema4Screens += 1;
    if (traffic.networkMeasurementSupported === true && numeric(traffic.appInternetReceivedBytes) && numeric(traffic.appInternetSentBytes)) {
      totals.networkScreens += 1;
      totals.appInternetReceivedBytes += Number(traffic.appInternetReceivedBytes);
      totals.appInternetSentBytes += Number(traffic.appInternetSentBytes);
    }
    if (numeric(traffic.mediaDownloadedBytes)) {
      totals.downloadedScreens += 1; totals.mediaDownloadedBytes += Number(traffic.mediaDownloadedBytes);
    }
    if (numeric(traffic.localMediaReusedBytes)) {
      totals.reusedScreens += 1; totals.localMediaReusedBytes += Number(traffic.localMediaReusedBytes);
    }
    if (numeric(traffic.trafficAvoidedBytes)) {
      totals.avoidedScreens += 1; totals.trafficAvoidedBytes += Number(traffic.trafficAvoidedBytes);
    }
    if (numeric(traffic.cachePlaybackHits) && numeric(traffic.remotePlaybackCount) && numeric(traffic.fallbackPlaybackCount)) {
      totals.cacheRateScreens += 1;
      totals.cacheHits += Number(traffic.cachePlaybackHits);
      totals.cacheMisses += Number(traffic.remotePlaybackCount) + Number(traffic.fallbackPlaybackCount);
    }
  }
  totals.appInternetTotalBytes = totals.appInternetReceivedBytes + totals.appInternetSentBytes;
  return totals;
}

export function getReportedCacheStatus(screen = {}) {
  if (isBasicTelemetry(screen.telemetry) && !isBasicIdentityValid(screen)) return "";

  const status = String(screen.cacheStatus || "").trim().toLowerCase();
  return ["pronto", "preparando", "parcial", "erro"].includes(status) ? status : "";
}

export function getReportedCacheCounts(screen = {}) {
  if (!getReportedCacheStatus(screen)) return null;

  const valid = (value) =>
    value !== null && value !== undefined &&
    String(value).trim() !== "" &&
    Number.isInteger(Number(value)) && Number(value) >= 0;

  if (!valid(screen.cachedItems) || !valid(screen.totalCacheableItems)) return null;

  return {
    cached: Number(screen.cachedItems),
    total: Number(screen.totalCacheableItems),
  };
}

export function getTelemetryCardData(screens = [], now = Date.now()) {
  let activeTimeMs = 0;
  let activeScreens = 0;
  let cacheItems = 0;
  let cacheScreens = 0;
  let cacheOfflineScreens = 0;
  let latestVersionScreen = null;
  const versionCounts = new Map();

  for (const screen of screens) {
    const active = Number(screen?.telemetry?.session?.uptimeSeconds) * 1000;
    if (!isBasicTelemetry(screen?.telemetry) && Number(screen?.telemetry?.schemaVersion) >= 3 && screen?.telemetry?.session?.uptimeSeconds != null && Number.isFinite(active)
      && isCurrentTelemetryScreen(screen) && isOperationalHeartbeatFresh(screen.telemetry, now)) {
      activeTimeMs += Math.max(0, active); activeScreens += 1;
    }
    const cacheStatus = getReportedCacheStatus(screen);
    const cached = Number(screen?.cachedItems);
    if (cacheStatus && screen?.cachedItems != null && String(screen.cachedItems).trim() !== "" && Number.isFinite(cached) && cached >= 0) {
      cacheItems += Math.max(0, cached); cacheScreens += 1;
      if (!isCurrentTelemetryScreen(screen)) cacheOfflineScreens += 1;
    }
    const version = reportedAppVersion(screen, now);
    if (version) {
      versionCounts.set(version, (versionCounts.get(version) || 0) + 1);
      if (!latestVersionScreen || compareVersionInfo(nativeVersion(screen, now), nativeVersion(latestVersionScreen, now)) > 0) latestVersionScreen = screen;
    }
  }

  const installed = [...versionCounts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "pt-BR", { numeric:true }))[0] || null;
  const latestVersion = reportedAppVersion(latestVersionScreen, now);
  return {
    activeTimeMs, activeScreens, cacheItems, cacheScreens, cacheOfflineScreens, latestVersionScreen,
    versionCount:latestVersion ? versionCounts.get(latestVersion) || 0 : 0,
    mostInstalledVersion:installed?.[0] || null,
    mostInstalledCount:installed?.[1] || 0,
  };
}

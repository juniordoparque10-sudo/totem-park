import test from "node:test";
import assert from "node:assert/strict";
import { aggregateCurrentPlaybackOrigins, aggregateSchema4Traffic, getCacheFailureDiagnostic, getCurrentSourceGroup, getPlaybackPresentation, getTelemetryCardData, isSchema4Traffic, reportedAppVersion } from "./telemetry-card-data.js";

test("V5 active time follows checkpoints without treating legacy display time as active time", () => {
  const now = Date.parse("2026-10-24T15:00:00.000Z");
  const v5 = { portalStatus:"ONLINE", telemetry: { schemaVersion: 3, session: { uptimeSeconds: 60, lastHeartbeatAt:"2026-10-24T14:59:50.000Z" } } };
  const legacy = { telemetry: { schemaVersion: 2, counters: { displayTimeMs: 900_000 } } };
  assert.equal(getTelemetryCardData([v5, legacy], now).activeTimeMs, 60_000);
  v5.telemetry.session.uptimeSeconds = 120;
  assert.equal(getTelemetryCardData([v5, legacy], now).activeTimeMs, 120_000);
  assert.equal(getTelemetryCardData([legacy]).activeScreens, 0);
});

test("legacy transfer fields are not presented as schema 4 media downloads", () => {
  const auxiliaryAsset = { portalStatus:"ONLINE", lastMediaDownloadAt:"2026-09-28T01:25:27Z", lastMediaDownloadBytes:277_173, telemetry:{ schemaVersion:3 } };
  assert.equal(isSchema4Traffic(auxiliaryAsset), false);
  assert.equal(aggregateSchema4Traffic([auxiliaryAsset]).downloadedScreens, 0);
});

test("cache reports item count without inferring byte size", () => {
  const screens = [
    { cacheStatus: "pronto", cachedItems: 13, cacheSizeBytes: 0 },
    { cacheStatus: "pronto", cachedItems: 16, cacheSizeBytes: 0 },
    { cacheStatus: "pronto", cachedItems: 2, cacheSizeBytes: 0 },
    { cacheStatus: "pronto", cachedItems: 2, cacheSizeBytes: 0 },
    { cacheStatus: "pronto", cachedItems: 4, cacheSizeBytes: 0 },
    { cacheStatus: "pronto", cachedItems: 4, cacheSizeBytes: 0 },
  ];
  assert.equal(getTelemetryCardData(screens).cacheItems, 41);
  assert.equal(getTelemetryCardData(screens.slice(0, 2)).cacheItems, 29);
  assert.equal(getTelemetryCardData([{ cachedItems: 99 }]).cacheScreens, 0);
});

test("latest and most installed versions are independent", () => {
  const v16 = Array.from({ length:5 }, (_, index) => ({ id:`v16-${index}`, playerVersionName:"1.0.0-v16-field-release-candidate", playerVersionCode:16 }));
  const v30 = { id:"v30", playerVersionName:"1.0.0-v30-traffic-telemetry-final-rc", playerVersionCode:30 };
  const data = getTelemetryCardData([...v16, v30]);
  assert.equal(data.latestVersionScreen?.id, "v30");
  assert.equal(data.versionCount, 1);
  assert.equal(data.mostInstalledVersion, "1.0.0-v16-field-release-candidate (16)");
  assert.equal(data.mostInstalledCount, 5);
  assert.equal(reportedAppVersion({ telemetry: { session: { appVersion: "stale-v16" } }, appVersion: "v17" }), "v17");
  assert.equal(reportedAppVersion({ appVersion: "fallback", playerAppVersion: "older" }), "fallback");
  assert.equal(reportedAppVersion({ telemetry: { session: { appVersion: "stale-v16" } }, playerVersionName: "1.0.0-v17", playerVersionCode: 17 }), "1.0.0-v17 (17)");
  assert.equal(reportedAppVersion({ playerAppVersion: "older" }), "older");
  assert.equal(getTelemetryCardData([{}]).latestVersionScreen, null);
});

test("fresh operational telemetry version outranks stale legacy screen version", () => {
  const now = Date.parse("2026-10-24T15:00:00.000Z");
  const screen = {
    playerVersionName:"1.0.0-v63-experimental",
    playerVersionCode:63,
    telemetry:{
      schemaVersion:4,
      session:{ lastHeartbeatAt:"2026-10-24T14:59:45.000Z" },
      app:{ versionName:"1.0.0-v65-lite-recovery-r1", versionCode:65 },
    },
  };
  assert.equal(reportedAppVersion(screen, now), "1.0.0-v65-lite-recovery-r1 (65)");
});

test("reported operational version persists after heartbeat expires", () => {
  const now = Date.parse("2026-10-24T15:00:00.000Z");

  const screen = {
    playerVersionName: "1.0.0-v63-experimental",
    playerVersionCode: 63,
    telemetry: {
      schemaVersion: 4,
      session: {
        lastHeartbeatAt: "2026-10-24T14:50:00.000Z",
      },
      app: {
        versionName: "1.0.0-v65-lite-recovery-r1",
        versionCode: 65,
      },
    },
  };

  assert.equal(
    reportedAppVersion(screen, now),
    "1.0.0-v65-lite-recovery-r1 (65)"
  );

  assert.equal(
    reportedAppVersion(
      { ...screen, portalStatus: "OFFLINE" },
      now + 86400000
    ),
    "1.0.0-v65-lite-recovery-r1 (65)"
  );

  assert.equal(
    reportedAppVersion({
      playerVersionName: screen.playerVersionName,
      playerVersionCode: screen.playerVersionCode,
    }, now),
    "1.0.0-v63-experimental (63)"
  );
});

test("Android capability is the final version fallback but never outranks fresh telemetry", () => {
  const now = Date.parse("2026-10-24T15:00:00.000Z");
  const capability = { platform:"ANDROID", packageName:"br.com.parksolutions.totempark.player.rcsecurelink", versionCode:69 };
  assert.equal(reportedAppVersion({ capabilities:capability }, now), "VersionCode 69");
  assert.equal(reportedAppVersion({ capabilities:{ ...capability, packageName:"wrong" } }, now), null);
  assert.equal(reportedAppVersion({ capabilities:capability, telemetry:{ schemaVersion:4, session:{ lastHeartbeatAt:"2026-10-24T14:59:50.000Z" }, app:{ versionName:"fresh", versionCode:70 } } }, now), "fresh (70)");
});

test("active time accepts only a fresh online schema 4 session", () => {
  const now = Date.parse("2026-10-24T15:00:00.000Z");
  const fresh = { portalStatus:"ONLINE", telemetry:{ schemaVersion:4, session:{ uptimeSeconds:600, lastHeartbeatAt:"2026-10-24T14:59:50.000Z" } } };
  const stale = { portalStatus:"ONLINE", telemetry:{ schemaVersion:4, session:{ uptimeSeconds:9999, lastHeartbeatAt:"2026-10-24T14:00:00.000Z" } } };
  const offline = { portalStatus:"OFFLINE", telemetry:{ schemaVersion:4, session:{ uptimeSeconds:9999, lastHeartbeatAt:"2026-10-24T14:59:50.000Z" } } };
  assert.deepEqual(getTelemetryCardData([fresh,stale,offline], now).activeTimeMs, 600_000);
});

test("schema 4 aggregation preserves absence and excludes stale screens", () => {
  const valid = { portalStatus:"ONLINE", telemetry:{ schemaVersion:4, traffic:{ networkMeasurementSupported:true, appInternetReceivedBytes:100, appInternetSentBytes:25, mediaDownloadedBytes:20, localMediaReusedBytes:80, trafficAvoidedBytes:80, cachePlaybackHits:158, remotePlaybackCount:1, fallbackPlaybackCount:1 } } };
  const absent = { portalStatus:"ONLINE", telemetry:{ schemaVersion:4, traffic:{ networkMeasurementSupported:true, appInternetReceivedBytes:null } } };
  const schema3 = { portalStatus:"ONLINE", telemetry:{ schemaVersion:3, traffic:{ appInternetReceivedBytes:999 } } };
  const stale = { portalStatus:"OFFLINE", telemetry:{ schemaVersion:4, traffic:{ networkMeasurementSupported:true, appInternetReceivedBytes:999 } } };
  const result = aggregateSchema4Traffic([valid, absent, schema3, stale]);
  assert.equal(result.currentSchema4Screens, 2);
  assert.equal(result.networkScreens, 1);
  assert.equal(result.appInternetReceivedBytes, 100);
  assert.equal(result.appInternetSentBytes, 25);
  assert.equal(result.appInternetTotalBytes, 125);
  assert.equal(result.cacheHits, 158);
  assert.equal(result.cacheMisses, 2);
});

test("traffic aggregation preserves RX and TX while exposing their sum", () => {
  const result = aggregateSchema4Traffic([{ portalStatus:"ONLINE", telemetry:{ schemaVersion:4, traffic:{
    networkMeasurementSupported:true,
    appInternetReceivedBytes:100,
    appInternetSentBytes:25,
  } } }]);
  assert.equal(result.appInternetReceivedBytes, 100);
  assert.equal(result.appInternetSentBytes, 25);
  assert.equal(result.appInternetTotalBytes, 125);
});

test("cache failure diagnostics preserve missing data and validate existing fields", () => {
  assert.deepEqual(getCacheFailureDiagnostic({}), {
    instrumented:false, mode:null, count:null, codes:[], label:"Não instrumentado",
  });
  assert.deepEqual(getCacheFailureDiagnostic({ cacheFailureMode:"none", cacheFailureCount:0, cacheFailureCodes:[] }), {
    instrumented:true, mode:"none", count:0, codes:[], label:"Nenhuma falha",
  });
  assert.deepEqual(getCacheFailureDiagnostic({ cacheFailureMode:"item", cacheFailureCount:2, cacheFailureCodes:["HTTP_404", "TIMEOUT"] }), {
    instrumented:true, mode:"item", count:2, codes:["HTTP_404", "TIMEOUT"], label:"2 falhas individuais",
  });
  assert.deepEqual(getCacheFailureDiagnostic({ cacheFailureMode:"pipeline", cacheFailureCount:8, cacheFailureCodes:["FILESYSTEM_UNAVAILABLE"] }), {
    instrumented:true, mode:"pipeline", count:8, codes:["FILESYSTEM_UNAVAILABLE"], label:"Falha geral de preparação",
  });
  assert.equal(getCacheFailureDiagnostic({ cacheFailureMode:"none", cacheFailureCount:null }).instrumented, false);
});

test("content type stays separate from effective playback origin", () => {

  const cases = [
    ["TEMPLATE_V2", "TEMPLATE", "Template", "unknown", "N\u00e3o medida", "unknown"],
    ["TEMPLATE_V1", "UNKNOWN", "Template", "unknown", "N\u00e3o medida", "unknown"],
    ["", "TEMPLATE", "Template", "unknown", "N\u00e3o medida", "unknown"],
    ["", "", "N\u00e3o informado", "unknown", "N\u00e3o medida", "unknown"],
    ["VIDEO", "LOCAL", "M\u00eddia", "local", "Local", "local"],
    ["IMAGE", "REMOTE", "M\u00eddia", "remote", "Remota", "internet"],
    ["VIDEO", "FALLBACK", "M\u00eddia", "fallback", "Fallback", "fallback"],
    ["VIDEO", "MIXED", "M\u00eddia", "mixed", "H\u00edbrida", "mixed"],
    ["TEMPLATE_V2", "LOCAL", "Template", "local", "Local", "local"],
  ];

  for (const [
    type,
    source,
    contentType,
    originKey,
    originLabel,
    originClassName,
  ] of cases) {

    const screen = {
      portalStatus: "ONLINE",
      telemetry: {
        current: {
          currentItemType: type,
          currentMediaSource: source,
        },
      },
    };

    assert.deepEqual(
      getPlaybackPresentation(screen),
      {
        contentType,
        originKey,
        originLabel,
        originClassName,
        originHistorical: false,
      }
    );
  }

  const offline = getPlaybackPresentation({
    portalStatus: "OFFLINE",
    currentItemType: "VIDEO",
    currentMediaSource: "LOCAL",
  });

  assert.equal(offline.originKey, "local");
  assert.equal(offline.originHistorical, true);
  assert.match(offline.originLabel, /registro/);
});

test("current media source uses the complete schema 4 grouping", () => {
  for (const [source,key] of [["LOCAL","local"],["REMOTE","remote"],["FALLBACK","fallback"],["TEMPLATE","unknown"],["MIXED","mixed"],["UNKNOWN","unknown"]]) {
    assert.equal(getCurrentSourceGroup({ portalStatus:"ONLINE", telemetry:{ current:{ currentMediaSource:source } } }).key, key);
  }
  assert.equal(getCurrentSourceGroup({ portalStatus:"OFFLINE", telemetry:{ current:{ currentMediaSource:"LOCAL" } } }).key, "unknown");
});

test("playback origin chart considers only online screens and keeps unknown online origins", () => {
  const result = aggregateCurrentPlaybackOrigins([
    { portalStatus:"ONLINE", currentMediaSource:"LOCAL" },
    { portalStatus:"ONLINE", currentMediaSource:"UNKNOWN" },
    { portalStatus:"OFFLINE", currentMediaSource:"LOCAL" },
    ...Array.from({ length:8 }, () => ({ portalStatus:"OFFLINE" })),
  ]);

  assert.deepEqual(result, {
    counts:{ local:1, remote:0, fallback:0, template:0, mixed:0, unknown:1 },
    total:2,
  });
  assert.deepEqual(aggregateCurrentPlaybackOrigins([{ portalStatus:"OFFLINE", currentMediaSource:"LOCAL" }]), {
    counts:{ local:0, remote:0, fallback:0, template:0, mixed:0, unknown:0 },
    total:0,
  });
});


test("RC32: identifica Player Web com dispositivo correspondente", () => {
  assert.equal(reportedAppVersion({
    connectedDeviceId: "web-device",
    capabilities: {
      platform: "WEB",
      deviceId: "web-device",
    },
  }), "Versão Web");
});

test("RC32: rejeita capacidade Web de dispositivo anterior", () => {
  assert.equal(reportedAppVersion({
    connectedDeviceId: "android-device",
    capabilities: {
      platform: "WEB",
      deviceId: "old-web-device",
    },
    playerVersionName: "Android",
    playerVersionCode: 22,
  }), "Android (22)");
});

test("RC32: nao presume Web quando plataforma desconhecida", () => {
  assert.equal(reportedAppVersion({
    connectedDeviceId: "unknown-device",
  }), null);
});

test("RC32: capacidade Web sem vinculo nao identifica versao", () => {
  assert.equal(reportedAppVersion({
    capabilities: {
      platform: "WEB",
      deviceId: "web-device",
    },
  }), null);
});

test("RC32: preserva identificacao Android BASIC", () => {
  assert.equal(reportedAppVersion({
    id: "screen",
    clientId: "client",
    connectedDeviceId: "android-device",
    capabilities: {
      platform: "WEB",
      deviceId: "old-web-device",
    },
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen",
        clientId: "client",
        deviceId: "android-device",
      },
      installation: {
        versionName: "Build 26",
        versionCode: 22,
      },
    },
  }), "Build 26 (22)");
});

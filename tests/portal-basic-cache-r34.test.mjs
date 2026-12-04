import test from "node:test";
import assert from "node:assert/strict";

import {
  getReportedCacheStatus,
  getReportedCacheCounts,
  getCurrentSourceGroup,
  getPlaybackPresentation,
  getPlaybackBadge,
  getTelemetryCardData,
  getCacheFailureDiagnostic,
  aggregateSchema4Traffic,
  aggregateCurrentPlaybackOrigins,
} from "../src/telemetry-card-data.js";

const startedAt = "2026-12-04T13:00:00Z";
const reportedAt = "2026-12-04T13:01:00Z";

function basic(overrides = {}) {
  return {
    id: "screen",
    clientId: "client",
    connectedDeviceId: "device",
    portalStatus: "ONLINE",
    nowPlayingType: "VIDEO",
    currentMediaSource: "LOCAL",
    lastMediaUpdateAt: reportedAt,
    cacheStatus: "pronto",
    cachedItems: 4,
    totalCacheableItems: 4,
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen",
        clientId: "client",
        deviceId: "device",
      },
      installation: {
        versionName: "Build 26",
        versionCode: 22,
      },
      session: { startedAt },
    },
    ...overrides,
  };
}

test("BASIC: valid local playback", () => {
  assert.equal(getCurrentSourceGroup(basic()).key, "local");
});

test("BASIC: source aliases", () => {
  for (const [source, expected] of [
    ["CACHE", "local"],
    ["CACHE_LOCAL", "local"],
    ["REMOTE", "remote"],
    ["INTERNET", "remote"],
    ["FALLBACK", "fallback"],
    ["INTERNET_FALLBACK", "fallback"],
    ["MIXED", "mixed"],
  ]) {
    assert.equal(
      getCurrentSourceGroup(basic({
        currentMediaSource: source,
      })).key,
      expected
    );
  }
});

test("BASIC: ready cache does not imply local playback", () => {
  assert.equal(
    getCurrentSourceGroup(basic({
      currentMediaSource: "REMOTE",
    })).key,
    "remote"
  );
});

test("BASIC: missing source remains unknown", () => {
  assert.equal(
    getCurrentSourceGroup(basic({
      currentMediaSource: "",
    })).key,
    "unknown"
  );
});

test("BASIC: previous session source is rejected", () => {
  assert.equal(
    getCurrentSourceGroup(basic({
      lastMediaUpdateAt: "2026-12-04T12:00:00Z",
    })).key,
    "unknown"
  );
});

test("BASIC: missing source timestamp is rejected", () => {
  assert.equal(
    getCurrentSourceGroup(basic({
      lastMediaUpdateAt: null,
    })).key,
    "unknown"
  );
});

test("BASIC: mismatched device is rejected", () => {
  const screen = basic({ connectedDeviceId: "other" });
  assert.equal(getCurrentSourceGroup(screen).key, "unknown");
  assert.equal(getReportedCacheStatus(screen), "");
  assert.equal(getReportedCacheCounts(screen), null);
});

test("BASIC: template badge does not invent network origin", () => {
  const screen = basic({
    nowPlayingType: "TEMPLATE_V2",
    currentMediaSource: "TEMPLATE",
  });
  assert.equal(getPlaybackBadge(screen).key, "template");
  assert.equal(getCurrentSourceGroup(screen).key, "unknown");
});

test("BASIC: reported cache is visible", () => {
  assert.equal(getReportedCacheStatus(basic()), "pronto");
  assert.deepEqual(getReportedCacheCounts(basic()), {
    cached: 4,
    total: 4,
  });
});

test("BASIC: partial cache is visible", () => {
  const screen = basic({
    cacheStatus: "parcial",
    cachedItems: 2,
  });
  assert.equal(getReportedCacheStatus(screen), "parcial");
  assert.deepEqual(getReportedCacheCounts(screen), {
    cached: 2,
    total: 4,
  });
});

test("BASIC: missing counts do not become zero", () => {
  assert.equal(
    getReportedCacheCounts(basic({
      cachedItems: null,
    })),
    null
  );
});

test("BASIC: cache aggregate includes reported items", () => {
  const data = getTelemetryCardData([
    basic(),
    basic({ portalStatus: "OFFLINE" }),
  ]);
  assert.equal(data.cacheItems, 8);
  assert.equal(data.cacheScreens, 2);
  assert.equal(data.cacheOfflineScreens, 1);
});

test("BASIC: offline origin remains historical", () => {
  const screen = basic({ portalStatus: "OFFLINE" });
  assert.equal(getCurrentSourceGroup(screen).key, "unknown");
  assert.equal(getPlaybackPresentation(screen).originHistorical, true);
  assert.equal(aggregateCurrentPlaybackOrigins([screen]).total, 0);
});

test("BASIC: advanced traffic remains unmeasured", () => {
  const totals = aggregateSchema4Traffic([basic()]);
  assert.equal(totals.networkScreens, 0);
  assert.equal(totals.downloadedScreens, 0);
  assert.equal(totals.cacheRateScreens, 0);
});

test("BASIC: advanced failure diagnostics are not invented", () => {
  assert.equal(
    getCacheFailureDiagnostic(basic()).instrumented,
    false
  );
});
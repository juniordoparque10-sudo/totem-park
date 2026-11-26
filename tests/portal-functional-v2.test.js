import test from "node:test";
import assert from "node:assert/strict";

import {
  getPortalLastSignalMs,
  getPortalScreenStatus,
} from "../src/portal-status.js";

import { screenStatus } from "../src/telemetry-v1.js";

import {
  reportedAppVersion,
  isSchema4Traffic,
} from "../src/telemetry-card-data.js";

import {
  getPlaylistNavigationCapability,
  getPlaylistNavigationCommand,
} from "../src/player-remote-capability.js";

const now = Date.now();

function basicScreen(heartbeat = now) {
  return {
    id: "screen-1",
    clientId: "client-1",
    connectedDeviceId: "device-1",
    playerVersionName: "V70",
    playerVersionCode: 70,
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        clientId: "client-1",
        screenId: "screen-1",
        deviceId: "device-1",
      },
      installation: {
        versionName: "Build26",
        versionCode: 22,
      },
      session: {
        lastHeartbeatAt: new Date(heartbeat).toISOString(),
      },
      connection: { state: "ONLINE" },
    },
  };
}

test("BASIC uses version reported by installation", () => {
  assert.equal(
    reportedAppVersion(basicScreen(), now),
    "Build26 (22)"
  );
});

test("BASIC preserves version while offline", () => {
  const screen = basicScreen(now - 600000);

  assert.equal(getPortalScreenStatus(screen, now), "OFFLINE");
  assert.equal(reportedAppVersion(screen, now), "Build26 (22)");
});

test("BASIC does not inherit old version when identity differs", () => {
  const screen = basicScreen();

  screen.telemetry.identity.deviceId = "other-device";

  assert.equal(reportedAppVersion(screen, now), null);
  assert.equal(getPortalLastSignalMs(screen), 0);
});

test("BASIC heartbeat is recognized", () => {
  assert.equal(getPortalScreenStatus(basicScreen(), now), "ONLINE");
});

test("legacy communication remains available", () => {
  const screen = {
    connectedDeviceId: "legacy",
    lastSeenAt: now - 10000,
  };

  assert.equal(getPortalScreenStatus(screen, now), "ONLINE");
});

test("legacy offline app version remains reported", () => {
  assert.equal(
    reportedAppVersion({
      playerVersionName: "V16",
      playerVersionCode: 16,
    }, now),
    "V16 (16)"
  );
});

test("last telemetry app version does not expire", () => {
  assert.equal(
    reportedAppVersion({
      playerVersionName: "V58",
      telemetry: {
        schemaVersion: 4,
        app: { versionName: "V70", versionCode: 70 },
      },
    }, now),
    "V70 (70)"
  );
});

test("BASIC must not count as schema 4 traffic", () => {
  const screen = basicScreen();

  screen.telemetry.traffic = { mediaDownloadedBytes: 1000 };

  assert.equal(isSchema4Traffic(screen), false);
});

test("legacy dashboard uses the same status threshold", () => {
  const screen = basicScreen(now - 95000);

  assert.equal(getPortalScreenStatus(screen, now), "OFFLINE");
  assert.equal(screenStatus(screen, now), "OFFLINE");
});

test("navigation depends on reported capability", () => {
  const screen = basicScreen();

  screen.capabilities = {
    platform: "ANDROID",
    deviceId: "device-1",
    playlistItemNavigation: true,
    versionCode: 22,
  };

  assert.equal(getPlaylistNavigationCapability(screen).supported, true);
  assert.deepEqual(
    getPlaylistNavigationCommand("next", screen),
    { type: "nextMedia" }
  );
  assert.deepEqual(
    getPlaylistNavigationCommand("previous", screen),
    { type: "previousMedia" }
  );
});

test("navigation rejects capability from another device", () => {
  const screen = basicScreen();

  screen.capabilities = {
    platform: "ANDROID",
    deviceId: "other-device",
    playlistItemNavigation: true,
  };

  assert.equal(getPlaylistNavigationCapability(screen).supported, false);
});

test("navigation is not assumed when capability is absent", () => {
  assert.equal(
    getPlaylistNavigationCapability(basicScreen()).supported,
    false
  );
});

test("BASIC ignores residual advanced cache", async () => {
  const {
    getTelemetryCardData,
    getCacheFailureDiagnostic,
  } = await import("../src/telemetry-card-data.js");

  const screen = {
    portalStatus: "ONLINE",
    cacheStatus: "pronto",
    cachedItems: 99,
    cacheFailureMode: "item",
    cacheFailureCount: 3,
    cacheFailureCodes: ["TIMEOUT"],
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
    },
  };

  assert.equal(getTelemetryCardData([screen]).cacheScreens, 0);
  assert.equal(getTelemetryCardData([screen]).cacheItems, 0);
  assert.equal(getCacheFailureDiagnostic(screen).instrumented, false);
});

test("official Android capability supports version fallback", async () => {
  const { reportedAppVersion } =
    await import("../src/telemetry-card-data.js");

  const screen = {
    connectedDeviceId: "official-device",
    capabilities: {
      platform: "ANDROID",
      packageName: "br.com.parksolutions.totempark",
      versionCode: 70,
      deviceId: "official-device",
    },
  };

  assert.equal(reportedAppVersion(screen), "VersionCode 70");

  assert.equal(
    reportedAppVersion({
      ...screen,
      connectedDeviceId: "different-device",
    }),
    null
  );
});

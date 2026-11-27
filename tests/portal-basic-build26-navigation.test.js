import test from "node:test";
import assert from "node:assert/strict";

import {
  getPlaylistNavigationCapability,
  getPlaylistNavigationCommand,
} from "../src/player-remote-capability.js";

function basic26() {
  return {
    id: "screen1",
    clientId: "client1",
    connectedDeviceId: "device1",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen1",
        clientId: "client1",
        deviceId: "device1",
      },
      installation: {
        packageName:
          "br.com.parksolutions.totempark.player.basicv5",
        versionCode: 22,
        versionName:
          "5.0.0-totempark-build26-assisted-setup-visual-candidate",
        buildTimestamp:
          "2026-11-25T19:11:30.9840239Z",
      },
    },
  };
}

test("official BASIC 26 supports navigation", () => {
  const screen = basic26();

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    true
  );

  assert.deepEqual(
    getPlaylistNavigationCommand("previous", screen),
    { type: "previousMedia" }
  );

  assert.deepEqual(
    getPlaylistNavigationCommand("next", screen),
    { type: "nextMedia" }
  );
});

test("stale capability does not block verified BASIC 26", () => {
  const screen = basic26();

  screen.capabilities = {
    platform: "WEB",
    deviceId: "old-device",
    playlistItemNavigation: true,
  };

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    true
  );
});

test("different connected device is rejected", () => {
  const screen = basic26();
  screen.connectedDeviceId = "different-device";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("unbound BASIC is rejected", () => {
  const screen = basic26();
  delete screen.connectedDeviceId;
  screen.activeDeviceId = "device1";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("different screen identity is rejected", () => {
  const screen = basic26();
  screen.telemetry.identity.screenId = "different-screen";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("different client identity is rejected", () => {
  const screen = basic26();
  screen.telemetry.identity.clientId = "different-client";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("unknown builds are not automatically enabled", () => {
  const screen = basic26();
  screen.telemetry.installation.versionCode = 23;

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("different package is rejected", () => {
  const screen = basic26();
  screen.telemetry.installation.packageName = "other.app";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("different build timestamp is rejected", () => {
  const screen = basic26();
  screen.telemetry.installation.buildTimestamp = "";

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("explicit capability denial is preserved", () => {
  const screen = basic26();

  screen.capabilities = {
    platform: "ANDROID",
    deviceId: "device1",
    playlistItemNavigation: false,
  };

  assert.equal(
    getPlaylistNavigationCapability(screen).supported,
    false
  );
});

test("existing WEB and Android capabilities remain supported", () => {
  for (const platform of ["WEB", "ANDROID"]) {
    assert.equal(
      getPlaylistNavigationCapability({
        connectedDeviceId: "device1",
        capabilities: {
          platform,
          deviceId: "device1",
          playlistItemNavigation: true,
        },
      }).supported,
      true
    );
  }
});

test("unsupported directions remain blocked", () => {
  assert.equal(
    getPlaylistNavigationCommand("unknown", basic26()),
    null
  );
});
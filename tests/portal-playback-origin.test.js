import test from "node:test";
import assert from "node:assert/strict";

import {
  getPlaybackPresentation,
  getPlaybackBadge,
  getCurrentSourceGroup,
  aggregateCurrentPlaybackOrigins,
} from "../src/telemetry-card-data.js";

test("legacy local origin is preserved", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentMediaSource: "LOCAL",
    currentItemType: "IMAGE",
  };

  assert.equal(getPlaybackPresentation(screen).originKey, "local");
  assert.equal(getCurrentSourceGroup(screen).key, "local");
});

test("remote origin is not inferred from video type", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentItemType: "VIDEO",
  };

  assert.equal(getPlaybackPresentation(screen).originKey, "unknown");
});

test("template type does not override measured source", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentItemType: "TEMPLATE_V2",
    currentMediaSource: "LOCAL",
  };

  const result = getPlaybackPresentation(screen);

  assert.equal(result.contentType, "Template");
  assert.equal(result.originKey, "local");
});

test("template alone is not a measured origin", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentMediaSource: "TEMPLATE",
  };

  assert.equal(getPlaybackPresentation(screen).contentType, "Template");
  assert.equal(getPlaybackPresentation(screen).originKey, "unknown");
});

test("offline source is marked historical", () => {
  const screen = {
    portalStatus: "OFFLINE",
    currentMediaSource: "LOCAL",
  };

  const result = getPlaybackPresentation(screen);

  assert.equal(result.originKey, "local");
  assert.equal(result.originHistorical, true);
  assert.equal(getCurrentSourceGroup(screen).key, "unknown");
});

test("offline source does not count as current playback", () => {
  const result = aggregateCurrentPlaybackOrigins([{
    portalStatus: "OFFLINE",
    currentMediaSource: "REMOTE",
  }]);

  assert.equal(result.total, 0);
  assert.equal(result.counts.remote, 0);
});

test("BASIC does not inherit legacy origin", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentMediaSource: "LOCAL",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
    },
  };

  assert.equal(getPlaybackPresentation(screen).originKey, "unknown");
});

test("legacy reported source aliases remain supported", () => {
  const screen = {
    portalStatus: "ONLINE",
    telemetry: {
      current: {
        mediaSource: "CACHE_LOCAL",
      },
    },
  };

  assert.equal(getCurrentSourceGroup(screen).key, "local");
});

test("fallback remains separate from remote", () => {
  const screen = {
    portalStatus: "ONLINE",
    currentMediaSource: "INTERNET_FALLBACK",
  };

  assert.equal(getCurrentSourceGroup(screen).key, "fallback");
});

test("legacy nowPlayingType identifies a template", () => {
  const screen = {
    portalStatus: "ONLINE",
    nowPlayingType: "Template",
    currentMediaSource: "UNKNOWN",
  };

  assert.equal(getPlaybackPresentation(screen).contentType, "Template");
  assert.equal(getPlaybackBadge(screen).key, "template");
});

test("template badge takes priority regardless of measured origin", () => {
  for (const source of [
    "LOCAL", "REMOTE", "UNKNOWN", "TEMPLATE", "MIXED", "FALLBACK"
  ]) {
    for (const status of ["ONLINE", "ATTENTION", "OFFLINE"]) {
      const screen = {
        portalStatus: status,
        currentItemType: "TEMPLATE_V2",
        currentMediaSource: source,
      };

      assert.deepEqual(getPlaybackBadge(screen), {
        key: "template",
        label: "Template",
        className: "template",
      });
    }
  }
});

test("template presentation does not change measured origin", () => {
  const screen = {
    portalStatus: "ONLINE",
    nowPlayingType: "Template",
    currentMediaSource: "LOCAL",
  };

  assert.equal(getPlaybackBadge(screen).key, "template");
  assert.equal(getCurrentSourceGroup(screen).key, "local");
  assert.equal(getPlaybackPresentation(screen).originKey, "local");
});

test("legacy current content outranks old telemetry type", () => {
  const screen = {
    portalStatus: "ONLINE",
    nowPlayingType: "Video",
    currentMediaSource: "LOCAL",
    telemetry: {
      current: {
        currentItemType: "TEMPLATE_V2",
      },
    },
  };

  assert.equal(getPlaybackBadge(screen).key, "local");
});

test("ordinary media preserves the reported playback origin", () => {
  for (const [source, key] of [
    ["LOCAL", "local"],
    ["REMOTE", "remote"],
    ["FALLBACK", "fallback"],
    ["MIXED", "mixed"],
    ["UNKNOWN", "unknown"],
  ]) {
    const screen = {
      portalStatus: "ONLINE",
      nowPlayingType: "Video",
      currentMediaSource: source,
    };

    assert.equal(getPlaybackBadge(screen).key, key);
  }
});

test("valid BASIC template remains recognizable without origin measurement", () => {
  const screen = {
    id: "screen1",
    clientId: "client1",
    connectedDeviceId: "device1",
    portalStatus: "ONLINE",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen1",
        clientId: "client1",
        deviceId: "device1",
      },
      installation: {
        versionName: "Build26",
        versionCode: 22,
      },
      playback: {
        activeType: "TEMPLATE_V2",
      },
    },
  };

  assert.equal(getPlaybackBadge(screen).key, "template");
  assert.equal(getCurrentSourceGroup(screen).key, "unknown");

  assert.equal(getPlaybackBadge({
    ...screen,
    connectedDeviceId: "other-device",
  }).key, "unknown");
});

test("template name alone never invents content classification", () => {
  const screen = {
    portalStatus: "ONLINE",
    nowPlayingTitle: "Mercado Premium",
  };

  assert.equal(getPlaybackBadge(screen).key, "unknown");
});


test("BASIC playlist mode preserves reported template content", () => {
  const screen = {
    id: "screen1",
    clientId: "client1",
    connectedDeviceId: "device1",
    portalStatus: "OFFLINE",
    nowPlayingTitle: "Mercado Premium",
    nowPlayingType: "Template market-premium",
    currentMediaSource: "TEMPLATE",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen1",
        clientId: "client1",
        deviceId: "device1",
      },
      installation: {
        versionName: "Build26",
        versionCode: 22,
      },
      playback: {
        activeType: "PLAYLIST",
      },
    },
  };

  assert.equal(getPlaybackBadge(screen).key, "template");
  assert.equal(getPlaybackPresentation(screen).contentType, "Template");
  assert.equal(getPlaybackPresentation(screen).originKey, "unknown");

  assert.equal(getPlaybackBadge({
    ...screen,
    connectedDeviceId: "different-device",
  }).key, "template");

  assert.equal(getPlaybackBadge({
    ...screen,
    nowPlayingType: "Video",
  }).key, "unknown");

  assert.equal(getPlaybackPresentation({
    ...screen,
    nowPlayingType: "",
  }).contentType, "N\u00e3o informado");
});


test("BASIC screen document reports template independently of stale identity", () => {
  const screen = {
    id: "screen1",
    clientId: "client1",
    connectedDeviceId: "current-device",
    portalStatus: "ONLINE",
    nowPlayingTitle: "Smart Lobby",
    nowPlayingType: "Template smart-lobby",
    currentMediaSource: "TEMPLATE",
    telemetry: {
      schemaVersion: 5,
      profile: "BASIC",
      identity: {
        screenId: "screen1",
        clientId: "client1",
        deviceId: "old-device",
      },
      playback: {
        activeType: "PLAYLIST",
      },
    },
  };

  assert.equal(getPlaybackBadge(screen).key, "template");
  assert.equal(getPlaybackPresentation(screen).contentType, "Template");

  assert.equal(getCurrentSourceGroup(screen).key, "unknown");

  assert.equal(getPlaybackBadge({
    ...screen,
    nowPlayingType: "Video",
  }).key, "unknown");

  assert.equal(getPlaybackBadge({
    ...screen,
    nowPlayingType: "",
  }).key, "unknown");
});

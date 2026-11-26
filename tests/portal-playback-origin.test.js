import test from "node:test";
import assert from "node:assert/strict";

import {
  getPlaybackPresentation,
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
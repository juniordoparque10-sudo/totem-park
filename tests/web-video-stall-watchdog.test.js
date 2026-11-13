import assert from "node:assert/strict";
import test from "node:test";

import { createWebVideoStallWatchdog } from "../src/web-video-stall-watchdog.js";

function createClock() {
  let currentMs = 0;
  let nextId = 1;
  const timers = new Map();

  return {
    now: () => currentMs,
    setTimeout(callback, delay) {
      const id = nextId++;
      timers.set(id, { callback, at: currentMs + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    advance(milliseconds) {
      const target = currentMs + milliseconds;
      while (true) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.at <= target)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        timers.delete(id);
        currentMs = timer.at;
        timer.callback();
      }
      currentMs = target;
    },
  };
}

function createFixture() {
  const clock = createClock();
  let visible = true;
  const recoveries = [];
  const skips = [];
  const diagnostics = [];
  const watchdog = createWebVideoStallWatchdog({
    now: clock.now,
    setTimeoutFn: clock.setTimeout,
    clearTimeoutFn: clock.clearTimeout,
    isVisible: () => visible,
    onResume: (details) => recoveries.push(details),
    onSkip: (details) => skips.push(details),
    onDiagnostic: (event, details) => diagnostics.push({ event, details }),
  });
  return {
    clock,
    watchdog,
    recoveries,
    skips,
    diagnostics,
    setVisible(value) {
      visible = value;
      watchdog.handleVisibilityChange();
    },
  };
}

test("progresso real cancela o watchdog sem interferir no video normal", () => {
  const fixture = createFixture();
  const video = { currentTime: 12 };
  fixture.watchdog.observeStall({ video, executionId: 7, itemId: "media-1", reason: "waiting" });
  fixture.clock.advance(5_000);
  video.currentTime = 12.5;
  fixture.watchdog.observeProgress({ video, executionId: 7 });
  fixture.clock.advance(60_000);
  assert.equal(fixture.recoveries.length, 0);
  assert.equal(fixture.skips.length, 0);
});

test("video travado recebe uma retomada e depois um unico avanco", () => {
  const fixture = createFixture();
  const video = { currentTime: 4 };
  fixture.watchdog.observeStall({ video, executionId: 8, itemId: "media-2", reason: "stalled" });
  fixture.watchdog.observeStall({ video, executionId: 8, itemId: "media-2", reason: "waiting" });
  fixture.clock.advance(19_999);
  assert.equal(fixture.recoveries.length, 0);
  fixture.clock.advance(1);
  assert.equal(fixture.recoveries.length, 1);
  fixture.clock.advance(10_000);
  assert.equal(fixture.skips.length, 1);
  fixture.clock.advance(60_000);
  assert.equal(fixture.recoveries.length, 1);
  assert.equal(fixture.skips.length, 1);
});

test("progresso depois da retomada impede o avanco", () => {
  const fixture = createFixture();
  const video = { currentTime: 20 };
  fixture.watchdog.observeStall({ video, executionId: 9, itemId: "media-3", reason: "waiting" });
  fixture.clock.advance(20_000);
  video.currentTime = 20.4;
  fixture.watchdog.observeProgress({ video, executionId: 9 });
  fixture.clock.advance(10_000);
  assert.equal(fixture.recoveries.length, 1);
  assert.equal(fixture.skips.length, 0);
});

test("troca de midia invalida timers e callbacks antigos", () => {
  const fixture = createFixture();
  const oldVideo = { currentTime: 1 };
  const newVideo = { currentTime: 2 };
  fixture.watchdog.observeStall({ video: oldVideo, executionId: 10, itemId: "old", reason: "waiting" });
  fixture.watchdog.observeStall({ video: newVideo, executionId: 11, itemId: "new", reason: "waiting" });
  fixture.clock.advance(20_000);
  assert.deepEqual(fixture.recoveries.map(({ itemId }) => itemId), ["new"]);
  fixture.watchdog.cancel({ video: newVideo, executionId: 11, reason: "media-change" });
  fixture.clock.advance(20_000);
  assert.equal(fixture.skips.length, 0);
});

test("pagina oculta pausa os dois prazos e retoma somente ao ficar visivel", () => {
  const fixture = createFixture();
  const video = { currentTime: 3 };
  fixture.watchdog.observeStall({ video, executionId: 12, itemId: "media-4", reason: "waiting" });
  fixture.clock.advance(5_000);
  fixture.setVisible(false);
  fixture.clock.advance(120_000);
  assert.equal(fixture.recoveries.length, 0);
  fixture.setVisible(true);
  fixture.clock.advance(15_000);
  assert.equal(fixture.recoveries.length, 1);
  fixture.clock.advance(2_000);
  fixture.setVisible(false);
  fixture.clock.advance(120_000);
  assert.equal(fixture.skips.length, 0);
  fixture.setVisible(true);
  fixture.clock.advance(8_000);
  assert.equal(fixture.skips.length, 1);
});

test("diagnostico nao inclui src url ou token", () => {
  const fixture = createFixture();
  const video = { currentTime: 0, src: "https://private.invalid/video.mp4?token=secret" };
  fixture.watchdog.observeStall({ video, executionId: 13, itemId: "media-safe", reason: "waiting" });
  fixture.clock.advance(30_000);
  const serialized = JSON.stringify(fixture.diagnostics);
  assert.doesNotMatch(serialized, /private\.invalid|secret|src|url|token/i);
});

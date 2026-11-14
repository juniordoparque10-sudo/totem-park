import assert from "node:assert/strict";
import test from "node:test";

import { createWebVideoEndedFallback } from "../src/web-video-ended-fallback.js";

function createClock() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(callback) {
      const id = nextId++;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    flush() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach((callback) => callback());
    },
  };
}

function createFixture() {
  const clock = createClock();
  const advances = [];
  const fallback = createWebVideoEndedFallback({
    setTimeoutFn: clock.setTimeout,
    clearTimeoutFn: clock.clearTimeout,
  });
  return { clock, fallback, advances };
}

test("video finalizado sem onEnded efetivo avanca uma unica vez", () => {
  const fixture = createFixture();
  const video = { currentTime: 10.005333, duration: 10.005333, ended: true };

  fixture.fallback.observe({ video, executionId: 41, onEnded: () => fixture.advances.push(41) });
  fixture.fallback.observe({ video, executionId: 41, onEnded: () => fixture.advances.push(41) });
  fixture.clock.flush();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, [41]);
});

test("onEnded normal e fallback concorrente preservam avanco unico", () => {
  const fixture = createFixture();
  const video = { currentTime: 10, duration: 10, ended: true };

  fixture.fallback.observe({ video, executionId: 42, onEnded: () => fixture.advances.push("fallback") });
  assert.equal(fixture.fallback.claim({ video, executionId: 42 }), true);
  fixture.advances.push("native-ended");
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, ["native-ended"]);
  assert.equal(fixture.fallback.claim({ video, executionId: 42 }), false);
});

test("callback de video anterior e cancelado na troca de execucao", () => {
  const fixture = createFixture();
  const oldVideo = { currentTime: 10, duration: 10, ended: true };
  const currentVideo = { currentTime: 0, duration: 8, ended: false };

  fixture.fallback.observe({ video: oldVideo, executionId: 43, onEnded: () => fixture.advances.push("old") });
  fixture.fallback.cancel({ reason: "media-change" });
  fixture.fallback.observe({ video: currentVideo, executionId: 44, onEnded: () => fixture.advances.push("current") });
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, []);
});

test("pause remoto antes do fim nao agenda avanco", () => {
  const fixture = createFixture();
  const video = { currentTime: 4, duration: 10, ended: false };

  fixture.fallback.observe({ video, executionId: 45, onEnded: () => fixture.advances.push(45) });
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, []);
});

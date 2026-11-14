import assert from "node:assert/strict";
import test from "node:test";

import { createWebVideoEndedFallback } from "../src/web-video-ended-fallback.js";
import { subscribePlayerRuntimeWake } from "../src/player-runtime-recovery.js";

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
    get size() {
      return timers.size;
    },
  };
}

function createFixture({ isVisible = () => true } = {}) {
  const clock = createClock();
  const advances = [];
  const fallback = createWebVideoEndedFallback({
    setTimeoutFn: clock.setTimeout,
    clearTimeoutFn: clock.clearTimeout,
    isVisible,
  });
  return { clock, fallback, advances };
}

function createVideo({ withFrameCallback = true } = {}) {
  let nextFrameId = 1;
  const frameCallbacks = new Map();
  const video = {
    currentTime: 0,
    duration: 10.005333,
    ended: false,
    paused: false,
  };
  if (withFrameCallback) {
    video.requestVideoFrameCallback = (callback) => {
      const id = nextFrameId++;
      frameCallbacks.set(id, callback);
      return id;
    };
    video.cancelVideoFrameCallback = (id) => frameCallbacks.delete(id);
  }
  return {
    video,
    flushFrame() {
      const pending = [...frameCallbacks.values()];
      frameCallbacks.clear();
      pending.forEach((callback) => callback(0, { mediaTime:video.currentTime }));
    },
  };
}

function createRuntimeWakeFixture() {
  let visible = true;
  const fixture = createFixture({ isVisible:() => visible });
  const windowListeners = new Map();
  const documentListeners = new Map();
  const windowObject = {
    addEventListener:(name, handler) => windowListeners.set(name, handler),
    removeEventListener:(name) => windowListeners.delete(name),
  };
  const documentObject = {
    get visibilityState() {
      return visible ? "visible" : "hidden";
    },
    addEventListener:(name, handler) => documentListeners.set(name, handler),
    removeEventListener:(name) => documentListeners.delete(name),
  };
  const stop = subscribePlayerRuntimeWake(() => fixture.fallback.handleVisibilityChange(), windowObject, documentObject);
  return {
    ...fixture,
    setVisible(value) {
      visible = value;
    },
    wake(name) {
      const listener = windowListeners.get(name) || documentListeners.get(name);
      assert.equal(typeof listener, "function");
      listener();
    },
    stop,
  };
}

test("focus revalida video terminado oculto sem novo visibilitychange", () => {
  const fixture = createRuntimeWakeFixture();
  const { video } = createVideo({ withFrameCallback:false });
  fixture.fallback.start({ video, executionId:405, onEnded:() => fixture.advances.push(405) });
  fixture.setVisible(false);
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.setVisible(true);
  fixture.wake("focus");
  fixture.clock.flush();
  assert.deepEqual(fixture.advances, [405]);
  fixture.stop();
});

test("pageshow revalida video terminado sem eventos de midia", () => {
  const fixture = createRuntimeWakeFixture();
  const { video } = createVideo({ withFrameCallback:false });
  fixture.fallback.start({ video, executionId:406, onEnded:() => fixture.advances.push(406) });
  fixture.setVisible(false);
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.setVisible(true);
  fixture.wake("pageshow");
  fixture.clock.flush();
  assert.deepEqual(fixture.advances, [406]);
  fixture.stop();
});

test("focus seguido de pageshow preserva uma confirmacao e um avanco", () => {
  const fixture = createRuntimeWakeFixture();
  const { video } = createVideo({ withFrameCallback:false });
  fixture.fallback.start({ video, executionId:407, onEnded:() => fixture.advances.push(407) });
  fixture.setVisible(false);
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.setVisible(true);
  fixture.wake("focus");
  fixture.wake("pageshow");
  fixture.wake("resume");
  fixture.wake("online");
  fixture.clock.flush();
  fixture.wake("focus");
  fixture.clock.flush();
  assert.deepEqual(fixture.advances, [407]);
  fixture.stop();
});

test("retomada nao avanca video que ainda esta reproduzindo", () => {
  const fixture = createRuntimeWakeFixture();
  const { video } = createVideo({ withFrameCallback:false });
  fixture.fallback.start({ video, executionId:408, onEnded:() => fixture.advances.push(408) });
  fixture.setVisible(false);
  video.currentTime = 5;
  fixture.setVisible(true);
  fixture.wake("focus");
  fixture.clock.flush();
  assert.deepEqual(fixture.advances, []);
  fixture.stop();
});

test("monitor detecta ended sem onEnded onPause ou onTimeUpdate", () => {
  const fixture = createFixture();
  const { video } = createVideo();

  fixture.fallback.start({ video, executionId: 40, onEnded:() => fixture.advances.push(40) });
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.clock.flush();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, [40]);
});

test("monitor detecta ended quando o ultimo callback de quadro nao chega", () => {
  const fixture = createFixture();
  const { video, flushFrame } = createVideo();

  fixture.fallback.start({ video, executionId: 401, onEnded:() => fixture.advances.push(401) });
  flushFrame();
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.clock.flush();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, [401]);
});

test("monitor sem requestVideoFrameCallback detecta ended", () => {
  const fixture = createFixture();
  const { video } = createVideo({ withFrameCallback:false });

  fixture.fallback.start({ video, executionId: 402, onEnded:() => fixture.advances.push(402) });
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.clock.flush();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, [402]);
});

test("monitor suspenso por visibilidade revalida ended ao retornar", () => {
  let visible = false;
  const fixture = createFixture({ isVisible:() => visible });
  const { video } = createVideo({ withFrameCallback:false });

  fixture.fallback.start({ video, executionId: 403, onEnded:() => fixture.advances.push(403) });
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.clock.flush();
  assert.deepEqual(fixture.advances, []);

  visible = true;
  fixture.fallback.handleVisibilityChange();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, [403]);
});

test("pausa intencional cancela monitor antes do termino", () => {
  const fixture = createFixture();
  const { video } = createVideo({ withFrameCallback:false });

  fixture.fallback.start({ video, executionId: 404, onEnded:() => fixture.advances.push(404) });
  fixture.fallback.cancel({ reason:"playback-paused" });
  video.currentTime = video.duration;
  video.ended = true;
  video.paused = true;
  fixture.clock.flush();
  fixture.clock.flush();

  assert.deepEqual(fixture.advances, []);
  assert.equal(fixture.clock.size, 0);
});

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

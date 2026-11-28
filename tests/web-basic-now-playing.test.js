import test from "node:test";
import assert from "node:assert/strict";
import {
  createWebNowPlayingState,
} from "../src/web-basic-now-playing.js";

test("Stores only the latest playback state", () => {
  const state = createWebNowPlayingState();

  for (let index = 1; index <= 3; index++) {
    state.capture({
      scope: "client/screen",
      executionKey: String(index),
      payload: { nowPlayingIndex: index },
      now: index * 1000,
    });
  }

  const result = state.read("client/screen");

  assert.equal(result.nowPlayingIndex, 3);
  assert.equal(result.lastMediaUpdateAt.getTime(), 3000);
});

test("Preserves the anchor for the same playback execution", () => {
  const state = createWebNowPlayingState();

  state.capture({
    scope: "client/screen",
    executionKey: "execution-1",
    payload: { nowPlayingIndex: 1 },
    now: 1000,
  });

  state.capture({
    scope: "client/screen",
    executionKey: "execution-1",
    payload: {
      nowPlayingIndex: 1,
      currentMediaSource: "cache",
    },
    now: 5000,
  });

  const result = state.read("client/screen");

  assert.equal(result.lastMediaUpdateAt.getTime(), 1000);
  assert.equal(result.currentMediaSource, "cache");
});

test("Does not mix different screens", () => {
  const state = createWebNowPlayingState();

  state.capture({
    scope: "client/screen-a",
    executionKey: "execution-1",
    payload: { nowPlayingIndex: 1 },
    now: 1000,
  });

  assert.equal(state.read("client/screen-b"), null);
});

test("Clears old playback information", () => {
  const state = createWebNowPlayingState();

  state.capture({
    scope: "client/screen",
    executionKey: "execution-1",
    payload: { nowPlayingIndex: 1 },
    now: 1000,
  });

  state.clear();

  assert.equal(state.read("client/screen"), null);
});

test("Repeated heartbeat reads preserve the playback anchor", () => {
  const state = createWebNowPlayingState();

  state.capture({
    scope: "client/screen",
    executionKey: "execution-1",
    payload: { nowPlayingIndex: 1 },
    now: 1000,
  });

  for (let i = 0; i < 10; i++) {
    assert.equal(
      state.read("client/screen").lastMediaUpdateAt.getTime(),
      1000
    );
  }
});

test("New playback execution resets the anchor", () => {
  const state = createWebNowPlayingState();

  state.capture({
    scope: "client/screen",
    executionKey: "execution-1",
    payload: { nowPlayingIndex: 1 },
    now: 1000,
  });

  state.capture({
    scope: "client/screen",
    executionKey: "execution-2",
    payload: { nowPlayingIndex: 1 },
    now: 20000,
  });

  assert.equal(
    state.read("client/screen").lastMediaUpdateAt.getTime(),
    20000
  );
});
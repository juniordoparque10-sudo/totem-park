import test from "node:test";
import assert from "node:assert/strict";
import { createPortalMonitoring } from "../src/portal-monitoring.js";

function fixture(initial = "visible", enabled = true) {
  const events = new EventTarget();
  events.visibilityState = initial;

  const counters = {
    opened: 0,
    closed: 0,
    guards: [],
  };

  const controller = createPortalMonitoring({
    visibility: events,
    enabled,
    subscribe({ isCurrent }) {
      counters.opened++;
      counters.guards.push(isCurrent);
      return () => counters.closed++;
    },
  });

  function changeVisibility(value) {
    events.visibilityState = value;
    events.dispatchEvent(new Event("visibilitychange"));
  }

  return { counters, controller, changeVisibility };
}

test("visible monitoring starts immediately", () => {
  const f = fixture();
  assert.equal(f.counters.opened, 1);
  assert.equal(f.controller.isActive(), true);
  f.controller.dispose();
});

test("hidden page opens no listener", () => {
  const f = fixture("hidden");
  assert.equal(f.counters.opened, 0);
  f.controller.dispose();
});

test("hiding page stops monitoring", () => {
  const f = fixture();
  f.changeVisibility("hidden");
  assert.equal(f.counters.closed, 1);
  assert.equal(f.controller.isActive(), false);
  f.controller.dispose();
});

test("returning to page resumes monitoring", () => {
  const f = fixture();
  f.changeVisibility("hidden");
  f.changeVisibility("visible");
  assert.equal(f.counters.opened, 2);
  assert.equal(f.controller.isActive(), true);
  f.controller.dispose();
});

test("repeated visibility events do not duplicate listeners", () => {
  const f = fixture();
  f.changeVisibility("visible");
  f.changeVisibility("visible");
  assert.equal(f.counters.opened, 1);
  f.controller.dispose();
});

test("disabled monitoring never starts", () => {
  const f = fixture("visible", false);
  assert.equal(f.counters.opened, 0);
  f.controller.dispose();
});

test("leaving monitoring scope closes listener", () => {
  const f = fixture();
  f.controller.setEnabled(false);
  assert.equal(f.counters.closed, 1);
  f.controller.dispose();
});

test("returning to monitoring scope reopens listener", () => {
  const f = fixture();
  f.controller.setEnabled(false);
  f.controller.setEnabled(true);
  assert.equal(f.counters.opened, 2);
  f.controller.dispose();
});

test("dispose prevents reopening and duplicate cleanup", () => {
  const f = fixture();
  f.controller.dispose();
  f.controller.dispose();
  f.changeVisibility("hidden");
  f.changeVisibility("visible");
  assert.equal(f.counters.opened, 1);
  assert.equal(f.counters.closed, 1);
});

test("stale callbacks are invalidated after scope changes", () => {
  const f = fixture();
  const oldGuard = f.counters.guards[0];

  assert.equal(oldGuard(), true);

  f.changeVisibility("hidden");
  assert.equal(oldGuard(), false);

  f.changeVisibility("visible");
  assert.equal(oldGuard(), false);
  assert.equal(f.counters.guards[1](), true);

  f.controller.dispose();
  assert.equal(f.counters.guards[1](), false);
});

test("subscription failure is reported and releases state", () => {
  let reported = false;

  const controller = createPortalMonitoring({
    visibility: null,
    subscribe() {
      throw new Error("subscription failed");
    },
    onError() {
      reported = true;
    },
  });

  assert.equal(reported, true);
  assert.equal(controller.isActive(), false);
  controller.dispose();
});
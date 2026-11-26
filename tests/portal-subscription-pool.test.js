import test from "node:test";
import assert from "node:assert/strict";
import {
  createPortalSubscriptionPool
} from "../src/portal-subscription-pool.js";

function fixture() {
  const opened = [];
  const closed = [];
  const guards = [];

  const pool = createPortalSubscriptionPool({
    subscribe(key, isCurrent) {
      opened.push(key);
      guards.push({ key, isCurrent });
      return () => closed.push(key);
    },
  });

  return { pool, opened, closed, guards };
}

test("opens only requested clients", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  assert.deepEqual(f.opened, ["a", "b"]);
  assert.equal(f.pool.size(), 2);
  f.pool.dispose();
});

test("same clients do not reopen listeners", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  f.pool.reconcile(["a", "b"]);
  assert.equal(f.opened.length, 2);
  assert.equal(f.closed.length, 0);
  f.pool.dispose();
});

test("reordering clients preserves listeners", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  f.pool.reconcile(["b", "a"]);
  assert.equal(f.opened.length, 2);
  assert.equal(f.closed.length, 0);
  f.pool.dispose();
});

test("new client opens only one listener", () => {
  const f = fixture();
  f.pool.reconcile(["a"]);
  f.pool.reconcile(["a", "b"]);
  assert.deepEqual(f.opened, ["a", "b"]);
  assert.equal(f.closed.length, 0);
  f.pool.dispose();
});

test("removed client closes only its listener", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  f.pool.reconcile(["b"]);
  assert.deepEqual(f.closed, ["a"]);
  assert.deepEqual(f.pool.keys(), ["b"]);
  f.pool.dispose();
});

test("client selection limits monitoring", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b", "c"]);
  f.pool.reconcile(["b"]);
  assert.deepEqual(f.closed, ["a", "c"]);
  assert.deepEqual(f.pool.keys(), ["b"]);
  f.pool.dispose();
});

test("empty scope closes all listeners", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  f.pool.reconcile([]);
  assert.equal(f.pool.size(), 0);
  assert.equal(f.closed.length, 2);
  f.pool.dispose();
});

test("duplicate targets are ignored", () => {
  const f = fixture();
  f.pool.reconcile(["a", "a", "b"]);
  assert.equal(f.opened.length, 2);
  f.pool.dispose();
});

test("removed subscription rejects stale callbacks", () => {
  const f = fixture();
  f.pool.reconcile(["a"]);
  const oldGuard = f.guards[0].isCurrent;

  assert.equal(oldGuard(), true);

  f.pool.reconcile([]);
  f.pool.reconcile(["a"]);

  assert.equal(oldGuard(), false);
  assert.equal(f.guards[1].isCurrent(), true);

  f.pool.dispose();
});

test("dispose closes listeners only once", () => {
  const f = fixture();
  f.pool.reconcile(["a", "b"]);
  f.pool.dispose();
  f.pool.dispose();
  f.pool.reconcile(["c"]);
  assert.equal(f.closed.length, 2);
  assert.equal(f.opened.length, 2);
  assert.equal(f.pool.size(), 0);
});

test("failed subscription does not remain registered", () => {
  const errors = [];

  const pool = createPortalSubscriptionPool({
    subscribe() {
      throw new Error("failed");
    },
    onError(error, key) {
      errors.push(key);
    },
  });

  pool.reconcile(["a"]);

  assert.equal(pool.size(), 0);
  assert.deepEqual(errors, ["a"]);

  pool.dispose();
});
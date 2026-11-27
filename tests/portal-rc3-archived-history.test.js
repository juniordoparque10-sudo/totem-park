import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  mergeTelemetryActivityEvents,
  buildTelemetryActivityPeriods
} from "../src/telemetry-activity-history.js";

const range = { startMs:0, endMs:10000 };
const screen = { id:"s1", clientId:"c1" };

const first = {
  id:"e1", screenId:"s1",
  state:"ACTIVE", atMs:1000, domain:"playback"
};

const last = {
  id:"e2", screenId:"s1",
  state:"IDLE", atMs:5000, domain:"playback"
};

test("archived events restore the existing timeline", () => {
  const events = mergeTelemetryActivityEvents(
    screen, [], [first,last], range
  );
  assert.equal(events.length, 2);
  assert.equal(
    buildTelemetryActivityPeriods(events, range)[0].durationMs,
    4000
  );
});

test("same event in three sources is counted only once", () => {
  const live = {
    ...screen,
    telemetry:{ activity:{ events:[first,last] } }
  };

  const events = mergeTelemetryActivityEvents(
    live, [first,last], [first,last], range
  );

  assert.equal(events.length, 2);
  assert.equal(buildTelemetryActivityPeriods(events, range).length, 1);
});

test("other screen and client events are rejected", () => {
  const events = mergeTelemetryActivityEvents(
    screen, [], [
      { ...first, screenId:"s2" },
      { ...last, clientId:"c2" }
    ], range
  );
  assert.equal(events.length, 0);
});

test("events outside the selected range are ignored", () => {
  const events = mergeTelemetryActivityEvents(
    screen, [], [first, {...last, atMs:20000}], range
  );
  assert.equal(events.length, 1);
  assert.equal(buildTelemetryActivityPeriods(events, range).length, 0);
});

test("merge never mutates archived records", () => {
  const archive = [first,last];
  const before = JSON.stringify(archive);
  mergeTelemetryActivityEvents(screen, [first], archive, range);
  assert.equal(JSON.stringify(archive), before);
});

test("timeline reads only when expanded", () => {
  const source = readFileSync(
    new URL("../src/TelemetryDashboard.jsx", import.meta.url), "utf8"
  );
  assert.match(source, /if \(!activityExpanded\) return undefined/);
  assert.match(source, /completedActivityKey/);
  assert.match(source, /readTelemetryTimeline/);
});

test("timeline has no session collection query or write", () => {
  const source = readFileSync(
    new URL("../src/telemetry-history-reader.js", import.meta.url), "utf8"
  );
  const body = source.slice(source.indexOf(
    "export async function readTelemetryTimeline"
  ));
  assert.match(body, /telemetryMigrationArchives/);
  assert.match(body, /schema4-before-build26/);
  assert.doesNotMatch(body, /telemetrySessions|onSnapshot|setDoc|updateDoc|deleteDoc/);
});

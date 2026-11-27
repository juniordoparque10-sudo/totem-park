import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../src/TelemetryDashboard.jsx", import.meta.url), "utf8");
const reader = readFileSync(new URL("../src/telemetry-history-reader.js", import.meta.url), "utf8");

test("historical dashboard stays separate from current session and supports required filters", () => {
  assert.match(dashboard, />Sessão atual</);
  assert.match(dashboard, />Histórico do período</);
  assert.match(dashboard, /value="today"/);
  assert.match(dashboard, /value="7d"/);
  assert.match(dashboard, /value="30d"/);
  assert.match(dashboard, /value="custom"/);
  assert.match(dashboard, /Permissão insuficiente/);
  assert.match(dashboard, /Sem histórico no período/);
});

test("history reader is read-only and connects daily summaries, sessions and events", () => {
  assert.match(reader, /"telemetryDaily"/);
  assert.match(reader, /\bgetDocs\b/);
  assert.doesNotMatch(reader, /\bsetDoc\b|\baddDoc\b|\bupdateDoc\b|\bdeleteDoc\b/);
  assert.match(reader, /telemetrySessions/);
  assert.match(reader, /telemetryEvents/);
});

test("history aggregation preserves absence and deduplicates session identifiers", async () => {
  const { aggregateHistoricalDaily } = await import("../src/telemetry-history-dashboard.js");
  const result = aggregateHistoricalDaily([
    { dateKey:"2026-10-28", clientId:"c", screenId:"s", sessionIds:["same"], sessionCount:1 },
    { dateKey:"2026-10-29", clientId:"c", screenId:"s", sessionIds:["same", "new"], sessionCount:2 },
  ], ["2026-10-28", "2026-10-29"]);
  assert.equal(result.totals.sessionCount, 2);
  assert.equal(result.totals.internetRxBytes, null);
  assert.equal(result.totals.internetTxBytes, null);
  assert.equal(result.totals.internetTotalBytes, null);
});

test("heartbeats do not change the historical query identity", async () => {
  const { telemetryHistoryQueryKey } = await import("../src/telemetry-history-query.js");
  const range = { start:"2026-10-25", end:"2026-10-31" };
  const first = telemetryHistoryQueryKey([{ clientId:"client-a", id:"screen-a", lastSeenAt:1 }], range);
  const heartbeat = telemetryHistoryQueryKey([{ clientId:"client-a", id:"screen-a", lastSeenAt:2, telemetry:{ session:{ lastHeartbeatAt:2 } } }], range);
  assert.equal(heartbeat, first);
  assert.notEqual(telemetryHistoryQueryKey([{ clientId:"client-a", id:"screen-b" }], range), first);
});

test("dashboard keeps historical content stable while live snapshots change", () => {
  assert.match(dashboard, /const historicalQueryKey = useMemo/);
  assert.match(dashboard, /\[historicalQuery,\s*historicalQueryKey,\s*historyScopeReady\]/);
  assert.match(dashboard, /JSON\.parse\(historicalQueryKey\)/);
  assert.match(dashboard, /completedHistoryKey\.current === historicalQueryKey/);
  assert.doesNotMatch(dashboard, /setHistoryState\(\(current\) => \(\{ \.\.\.current, status:"loading" \}\)\)/);
});

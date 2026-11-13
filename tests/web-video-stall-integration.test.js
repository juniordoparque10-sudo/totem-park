import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("Player Web conecta waiting e stalled ao watchdog sem habilita-lo no Android", () => {
  assert.match(app, /createWebVideoStallWatchdog/);
  assert.match(app, /if \(!isNativeApp\(\) &&[\s\S]{0,400}observeStall/);
  assert.match(app, /onWaiting=\{[\s\S]{0,500}observeWebVideoStall\([\s\S]{0,120}"waiting"/);
  assert.match(app, /onStalled=\{[\s\S]{0,500}observeWebVideoStall\([\s\S]{0,120}"stalled"/);
});

test("progresso termino erro e troca de execucao cancelam callbacks antigos", () => {
  assert.match(app, /onTimeUpdate=\{[\s\S]{0,700}observeWebVideoProgress/);
  assert.match(app, /onEnded=\{[\s\S]{0,450}cancelWebVideoStall/);
  assert.match(app, /onError=\{[\s\S]{0,450}cancelWebVideoStall/);
  assert.match(app, /webVideoStallWatchdogRef\.current\?\.cancel\(\{ reason:\s*"media-change" \}\)/);
});

test("visibilidade pausa o watchdog e desmontagem o encerra", () => {
  assert.match(app, /visibilitychange[\s\S]{0,500}handleVisibilityChange/);
  assert.match(app, /webVideoStallWatchdogRef\.current\?\.dispose\(\)/);
});

test("retomada e avanco validam a execucao ativa e usam o fluxo existente", () => {
  assert.match(app, /resume:\(\{ video, executionId[\s\S]{0,500}isCurrentPlaybackExecution[\s\S]{0,500}video\.play\(\)/);
  assert.match(app, /skip:\(\{ executionId[\s\S]{0,500}isCurrentPlaybackExecution[\s\S]{0,500}skipFailedMedia\(\)/);
});

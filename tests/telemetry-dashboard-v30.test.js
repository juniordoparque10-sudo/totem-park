import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../src/TelemetryDashboard.jsx", import.meta.url), "utf8");

test("both donuts share one component and keep auxiliary text outside the center", () => {
  assert.equal((dashboard.match(/<Donut /g) || []).length, 2);
  assert.match(dashboard, /telemetry-donut-caption/);
  assert.doesNotMatch(dashboard, /<div><strong>\{centerValue\}<\/strong><span>/);
  assert.match(dashboard, /caption="Com origem informada"/);
  assert.match(dashboard, /caption="Telas monitoradas"/);
});

test("schema 4 traffic summary replaces the obsolete V1 message", () => {
  assert.match(dashboard, /Resumo de tráfego — schema 4 atual/);
  assert.match(dashboard, /Internet total do aplicativo \(RX \+ TX\)/);
  assert.match(dashboard, /Recebido \(RX\)/);
  assert.match(dashboard, /Enviado \(TX\)/);
  assert.match(dashboard, /metrics\.appInternetTotalBytes/);
  assert.doesNotMatch(dashboard, /appInternetReceivedBytes:values\.appInternetTotalBytes/);
  assert.doesNotMatch(dashboard, /Telemetria Operacional V1 não mede tráfego de mídia/);
});

test("screen table names media downloads and separates content type from effective origin", () => {
  assert.match(dashboard, /Downloads de mídia<\/span>/);
  assert.doesNotMatch(dashboard, /Tráfego reportado<\/span>/);
  assert.match(dashboard, /Tipo de conteúdo/);
  assert.match(dashboard, /Origem efetiva/);
  assert.match(dashboard, /Origem efetiva atual/);
  assert.match(dashboard, /Remota \(fallback\)/);
  assert.match(dashboard, /Híbrida/);
  assert.doesNotMatch(dashboard, /<option value="template">Template<\/option>/);
  assert.doesNotMatch(dashboard, /label:"Template"/);
});

test("cache diagnostics reuse the existing failure card and detail grid", () => {
  assert.match(dashboard, /getCacheFailureDiagnostic/);
  assert.match(dashboard, /Modo de falha do cache/);
  assert.match(dashboard, /Códigos de falha/);
  assert.doesNotMatch(dashboard, /title === "Falhas de mídia" \? EMPTY/);
});

test("media download card does not claim an unavailable individual timestamp", () => {
  assert.match(dashboard, /Downloads de mídia acumulados/);
  assert.match(dashboard, /timestamp individual não disponível/);
  assert.doesNotMatch(dashboard, /title="Última transferência"/);
});

test("preserves the existing Firebase listeners and operational integrations", () => {
  assert.equal((dashboard.match(/\bonSnapshot\s*\(/g) || []).length, 0);
  assert.equal((dashboard.match(/\bsubscribeWhileVisible\s*\(/g) || []).length, 4);
  assert.match(dashboard, /createPortalSubscriptionPool/);
  assert.match(dashboard, /pool\.dispose\(\)/);
  assert.match(dashboard, /monitoringPoolRef\.current\?\.reconcile/);

  const wrapper = readFileSync(
    new URL("../src/portal-visible-snapshot.js", import.meta.url),
    "utf8"
  );

  assert.equal((wrapper.match(/\bonSnapshot\s*\(/g) || []).length, 1);
  assert.match(wrapper, /createPortalMonitoring/);
  assert.match(wrapper, /monitoring\.dispose\(\)/);
  assert.doesNotMatch(dashboard, /\bgetDocs\b|\bcollectionGroup\b/);
  assert.match(dashboard, /renderTelemetryPdfReport/);
  assert.match(dashboard, /createPortalScreenOrderTracker/);
  assert.match(dashboard, /sortClientsAlphabetically/);
  assert.doesNotMatch(dashboard, /android|PlayerActivity|capacitor/i);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("legacy editor owns a scoped sticky preview contract", () => {
  assert.match(
    app,
    /libraryTab === "v2"[\s\S]*?<section className="templates-builder-grid templates-v1-editor-grid">/,
  );
  assert.match(
    css,
    /\.templates-v1-editor-grid\s*\{[^}]*overflow:\s*visible;[^}]*transform:\s*none;[^}]*align-items:\s*stretch;/s,
  );
  assert.match(
    css,
    /\.templates-v1-editor-grid > \.templates-preview-panel\s*\{[^}]*position:\s*sticky;[^}]*top:\s*20px;[^}]*align-self:\s*start;/s,
  );
});

test("template page does not create an accidental scroll container", () => {
  assert.match(
    css,
    /\.content:has\(\.templates-library-tabs\)\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;[^}]*overflow-y:\s*visible;/s,
  );
  assert.match(
    css,
    /\.content:has\(\.templates-v1-editor-grid\)\s*\{[^}]*overflow-x:\s*clip;[^}]*overflow-y:\s*visible;/s,
  );
  assert.match(
    css,
    /\.content:has\(\.templates-library-tabs\) \.tpv2-workspace,[\s\S]*?\.content:has\(\.templates-library-tabs\) \.tpv2-editor-grid\s*\{[^}]*overflow:\s*visible;/,
  );
});

test("legacy and V2 mobile previews remain sticky below navigation", () => {
  assert.match(
    css,
    /@media \(max-width:\s*760px\)[\s\S]*?\.templates-library-tabs ~ \.templates-builder-grid > \.templates-preview-panel,[\s\S]*?\.tpv2-preview-panel\s*\{[^}]*top:\s*62px;/,
  );
  assert.match(
    css,
    /@media \(max-width:\s*1200px\)[\s\S]*?\.templates-library-tabs ~ \.templates-builder-grid > \.templates-preview-panel,[\s\S]*?\.tpv2-preview-panel\s*\{[^}]*position:\s*sticky;/,
  );
  assert.match(
    css,
    /@media \(max-width:\s*1200px\)[\s\S]*?\.templates-v1-editor-grid\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/,
  );
  assert.match(
    css,
    /@media \(max-width:\s*1200px\)[\s\S]*?\.templates-v1-editor-grid > \.templates-preview-panel\s*\{[^}]*order:\s*-1;[^}]*width:\s*100%;/,
  );
});

test("portrait preview receives a taller orientation-specific mobile frame", () => {
  assert.match(
    css,
    /\.template-scaled-preview-stage\.portrait,[\s\S]*?\.tpv2-preview-viewport\.portrait\s*\{[^}]*height:\s*clamp\(330px,\s*42vh,\s*460px\);/,
  );
  assert.match(
    css,
    /@media \(max-width:\s*430px\)[\s\S]*?\.template-scaled-preview-stage\.portrait,[\s\S]*?\.tpv2-preview-viewport\.portrait\s*\{[^}]*height:\s*clamp\(320px,\s*41vh,\s*430px\);/,
  );
});

test("marketing reorders one live preview above the form and preserves sticky scrolling", () => {
  assert.match(
    css,
    /\.content:has\(\.marketing-page\)\s*\{[^}]*overflow-x:\s*clip;[^}]*overflow-y:\s*visible;/s,
  );
  assert.match(
    css,
    /\.marketing-page > \.templates-builder-grid\s*\{[^}]*grid-template-areas:\s*"marketing-editor marketing-preview";/s,
  );
  assert.match(
    css,
    /@media \(max-width:\s*1200px\)[\s\S]*?grid-template-areas:\s*"marketing-preview"\s*"marketing-editor";/,
  );
  assert.match(
    css,
    /\.marketing-page > \.templates-builder-grid > \.templates-preview-panel\s*\{[^}]*position:\s*sticky;/s,
  );
});

test("marketing mobile stages use distinct square and vertical geometries", () => {
  assert.match(
    css,
    /@media \(max-width:\s*760px\)[\s\S]*?\.marketing-page \.marketing-preview-stage\s*\{[^}]*height:\s*clamp\(310px,\s*40vh,\s*420px\);/,
  );
  assert.match(
    css,
    /\.marketing-page \.marketing-preview-stage\.format-feed\s*\{[^}]*height:\s*clamp\(245px,\s*34vh,\s*330px\);/,
  );
});

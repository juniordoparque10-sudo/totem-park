import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const screensPage = app.slice(
  app.indexOf("function ClientScreensPage"),
  app.indexOf("const MARKETING_TYPE_LABELS")
);

test("screen deletion uses the approved modal copy and never the browser confirm", () => {
  assert.doesNotMatch(screensPage, /window\.confirm\(/);
  assert.match(screensPage, /title="Excluir tela\?"/);
  assert.match(screensPage, /Você está prestes a excluir a tela/);
  assert.match(screensPage, /Esta ação é permanente e não poderá ser desfeita\./);
  assert.match(screensPage, /confirmLabel="Excluir definitivamente"/);
  assert.match(screensPage, /<PortalModal/);
});

test("screen deletion remains open and blocks repeated confirmation while busy", () => {
  assert.match(screensPage, /pendingScreenDeletion/);
  assert.match(screensPage, /if \(!screen \|\| pendingScreenDeletion\.deleting\) return/);
  assert.match(screensPage, /confirmDisabled=\{pendingScreenDeletion\.deleting\}/);
  assert.match(screensPage, /if \(!pendingScreenDeletion\.deleting\) setPendingScreenDeletion\(null\)/);
  assert.match(screensPage, /setPendingScreenDeletion\(\(current\) => current \? \{ \.\.\.current, deleting:false/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const editor = fs.readFileSync(new URL("../src/templates-v2/editor/TemplateV2Editor.jsx", import.meta.url), "utf8");

function functionSource(startMarker, endMarker) {
  const start = editor.indexOf(startMarker);
  const end = editor.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `fluxo ${startMarker} encontrado`);
  return editor.slice(start, end);
}

test("publicação principal trata incompatibilidade como diagnóstico após a escrita", () => {
  const publish = functionSource("async function publish()", "function openTemplate");

  assert.match(editor, /getDynamicPlaylistPreparation/);
  assert.match(publish, /getDynamicPublicationPreparation/);
  assert.doesNotMatch(publish, /if \(!.*(?:capability|preparation)\.allowed\)/i);
  assert.ok(publish.indexOf("await writePublishedTemplate(") < publish.indexOf("warningScreens.length"));
});

test("publicação pelo card também escreve antes do aviso não bloqueante", () => {
  const publishFromCard = functionSource("async function publishFromCard", "function requestDelete");

  assert.match(publishFromCard, /getDynamicPublicationPreparation/);
  assert.doesNotMatch(publishFromCard, /if \(!.*(?:capability|preparation)\.allowed\)/i);
  assert.ok(publishFromCard.indexOf("await writePublishedTemplate(") < publishFromCard.indexOf("warningScreens.length"));
});

test("entitlement, acesso, consistência, esporte e vídeo continuam bloqueantes", () => {
  const publish = functionSource("async function publish()", "function openTemplate");
  const publishFromCard = functionSource("async function publishFromCard", "function requestDelete");

  assert.match(publish, /if \(!entitlement\.allowed\)/);
  assert.match(publish, /if \(!selected\)/);
  assert.match(publish, /if \(draftState\.isDirty\)/);
  assert.match(publish, /SPORTS_V2_MODES\.ROTATION/);
  assert.match(publish, /access\?\.canEditTemplates === false/);
  assert.match(publish, /media\?\.primary\?\.type === "video"/);
  assert.match(publishFromCard, /!entitlement\.allowed \|\| access\?\.canEditTemplates === false/);
  assert.match(publishFromCard, /media\?\.primary\?\.type === "video"/);
});

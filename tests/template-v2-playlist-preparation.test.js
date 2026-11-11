import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getDynamicPlaylistPreparation } from "../src/templates-v2/playlist-capability.js";

const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("Kimura Vertical pode preparar VERT com Notícias V2 sem Player", () => {
  const preparation = getDynamicPlaylistPreparation(
    [{ templateType:"news-editorial-dynamic" }],
    [{ id:"ynIitaJi90zqc6oYBAea",name:"Kimura Vertical",playlistId:"BIGurrS1ADhyufcCpNhy" }],
  );

  assert.equal(preparation.allowed, true);
  assert.deepEqual(preparation.warningScreens.map((screen) => screen.name), ["Kimura Vertical"]);
});

test("seletor de template usa compatibilidade como aviso e não interrompe o clique", () => {
  const cardStart = app.indexOf("function renderSelectableTemplateCard");
  const cardEnd = app.indexOf("\n  }\n\n  return (", cardStart);
  const card = app.slice(cardStart, cardEnd);

  assert.match(app, /getDynamicPlaylistPreparation/);
  assert.match(card, /toggleTemplate\(template\.id\)/);
  assert.doesNotMatch(card, /if \(.*[Cc]ompatibility.*\)\s*\{/);
  assert.doesNotMatch(card, /return;\s*\}\s*toggleTemplate/);
});

test("salvamento persiste antes de emitir diagnóstico não bloqueante", () => {
  const saveStart = app.indexOf("async function handleSavePlaylist");
  const saveEnd = app.indexOf("async function deletePlaylist", saveStart);
  const save = app.slice(saveStart, saveEnd);
  const firstWrite = Math.min(...[save.indexOf("updateDoc("), save.indexOf("addDoc(")].filter((index) => index >= 0));
  const noticeCall = save.indexOf("showSavedPlaylistNotice(", save.indexOf("const playlistData"));

  assert.match(save, /getDynamicPlaylistPreparation/);
  assert.doesNotMatch(save, /if \(!dynamic(?:Capability|Preparation)\.allowed\)/);
  assert.ok(firstWrite >= 0, "playlist continua sendo persistida");
  assert.ok(noticeCall > firstWrite, "aviso ocorre somente depois da persistência");
  assert.match(save, /showPlaylistNotice\([\s\S]*?"warning"\)/);
});

test("plano, permissão e orientação continuam bloqueantes", () => {
  const saveStart = app.indexOf("async function handleSavePlaylist");
  const saveEnd = app.indexOf("async function deletePlaylist", saveStart);
  const save = app.slice(saveStart, saveEnd);

  assert.match(app, /canUsePremiumTemplates \|\| !isPremiumTemplate\(template\)/);
  assert.match(app, /requirePlanPermission\(access, "canEditPlaylists"/);
  assert.match(save, /incompatibleItems\.length > 0/);
  assert.match(save, /Remova .* incompatível/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  isWebPlayerFullscreenActive,
  requestWebPlayerFullscreen,
} from "../src/player/web-fullscreen.js";

test("solicita fullscreen no documentElement uma única vez", async () => {
  let requests = 0;
  const root = {
    async requestFullscreen() { requests += 1; },
  };
  const documentRef = { documentElement:root, fullscreenElement:null };

  assert.deepEqual(await requestWebPlayerFullscreen(documentRef), { status:"entered" });
  documentRef.fullscreenElement = root;
  assert.deepEqual(await requestWebPlayerFullscreen(documentRef), { status:"active" });
  assert.equal(requests, 1);
  assert.equal(isWebPlayerFullscreenActive(documentRef), true);
});

test("bloqueio ou ausência da API não interrompem o Player", async () => {
  const blocked = {
    documentElement: {
      async requestFullscreen() { throw new Error("gesture required"); },
    },
    fullscreenElement:null,
  };
  const unsupported = { documentElement:{}, fullscreenElement:null };

  assert.equal((await requestWebPlayerFullscreen(blocked)).status, "blocked");
  assert.deepEqual(await requestWebPlayerFullscreen(unsupported), { status:"unsupported" });
  assert.equal(isWebPlayerFullscreenActive(unsupported), false);
});

test("/tv solicita fullscreen no gesto antes da conexão assíncrona", () => {
  const source = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /function startPlayerFromGesture\(\)[\s\S]*requestWebPlayerFullscreen\(\);[\s\S]*handleConnect\(\);/);
  assert.match(source, /onClick=\{startPlayerFromGesture\}/);
  assert.match(source, /event\.key === "Enter"[\s\S]*startPlayerFromGesture\(\)/);
});

test("acesso direto mantém um controle manual exclusivo do Player Web", () => {
  const source = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(source, /!isNativeApp\(\) && !webFullscreenActive && fullscreenControlVisible/);
  assert.match(source, /aria-label="Ativar tela cheia"/);
  assert.match(source, />Tela cheia<\/button>/);
  assert.match(source, /document\.addEventListener\("fullscreenchange"/);
  assert.match(source, /window\.addEventListener\("focus"/);
});

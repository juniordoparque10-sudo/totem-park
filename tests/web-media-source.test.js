import test from "node:test";
import assert from "node:assert/strict";
import { resolveWebMediaSource } from "../src/web-media-source.js";

const remote =
  "https://firebasestorage.googleapis.com/media/video.mp4";

const local =
  "blob:https://totempark.com.br/cached-media";

test("Web cached images and videos prefer local Blob URLs", () => {
  for (const type of ["Imagem", "Vídeo"]) {
    const result = resolveWebMediaSource({
      type,
      preview: local,
      remotePreview: remote,
      currentMediaSource: "cache",
    });

    assert.deepEqual(result, {
      kind: "LOCAL",
      src: local,
      remoteUrl: remote,
    });
  }
});

test("Web remote playback remains available without cache", () => {
  assert.deepEqual(resolveWebMediaSource({
    preview: remote,
    currentMediaSource: "remote",
  }), {
    kind: "REMOTE_FALLBACK",
    src: remote,
    remoteUrl: remote,
  });
});

test("Web cached media does not require network validation", () => {
  const result = resolveWebMediaSource({
    preview: local,
    remotePreview: "",
    currentMediaSource: "cache",
  });

  assert.equal(result.kind, "LOCAL");
  assert.equal(result.src, local);
});

test("Web does not trust an unclassified Blob as cached media", () => {
  const result = resolveWebMediaSource({
    preview: local,
    remotePreview: remote,
    currentMediaSource: "remote",
  });

  assert.equal(result.kind, "REMOTE_FALLBACK");
  assert.equal(result.src, remote);
});

test("Web cached media supports the isolated Storage emulator", () => {
  const result = resolveWebMediaSource({
    preview: "blob:http://127.0.0.1:5232/test",
    remotePreview: "http://127.0.0.1:9199/v0/b/demo/o/test",
    currentMediaSource: "cache",
  });

  assert.equal(result.kind, "LOCAL");
  assert.ok(result.src.startsWith("blob:"));
});
import { resolveAndroidMediaSource } from "./android-media-source.js";

export function resolveWebMediaSource(media = {}) {
  const preview = String(
    media.preview || media.imageUrl || ""
  ).trim();

  const remoteUrl = String(media.remotePreview || "").trim();

  if (
    media.currentMediaSource === "cache" &&
    /^blob:/i.test(preview)
  ) {
    return {
      kind: "LOCAL",
      src: preview,
      remoteUrl,
    };
  }

  return resolveAndroidMediaSource(media);
}
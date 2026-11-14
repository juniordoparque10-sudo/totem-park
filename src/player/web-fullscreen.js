export function isWebPlayerFullscreenActive(documentRef = globalThis.document) {
  return Boolean(documentRef?.fullscreenElement);
}

export async function requestWebPlayerFullscreen(documentRef = globalThis.document) {
  if (isWebPlayerFullscreenActive(documentRef)) return { status:"active" };
  const target = documentRef?.documentElement;
  if (typeof target?.requestFullscreen !== "function") return { status:"unsupported" };
  try {
    await target.requestFullscreen();
    return { status:"entered" };
  } catch (error) {
    return { status:"blocked", error };
  }
}

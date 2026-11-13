export function getActivePlaylistListenerDependencies({ appBuildMode, clientId, screen }) {
  const playlistId = screen?.playlistId || "";
  const legacyScreenDependency = ["web", "playerDecoderExperiment", "playerRc"].includes(appBuildMode) ? null : screen;
  return [clientId || "", playlistId, legacyScreenDependency];
}

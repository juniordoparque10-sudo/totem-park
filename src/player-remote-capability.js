
export function getPlaylistNavigationCapability(screen = {}) {
  const capability = screen.capabilities;

  const supported =
    capability?.playlistItemNavigation === true &&
    ["ANDROID", "WEB"].includes(capability.platform) &&
    Boolean(screen.connectedDeviceId) &&
    capability.deviceId === screen.connectedDeviceId;

  return {
    supported,
    reason: supported
      ? ""
      : "Capacidade de navega\u00e7\u00e3o n\u00e3o confirmada",
  };
}

export function getPlaylistNavigationCommand(direction, screen = {}) {
  if (!getPlaylistNavigationCapability(screen).supported) return null;
  if (direction === "previous") return { type:"previousMedia" };
  if (direction === "next") return { type:"nextMedia" };
  return null;
}

function isConnectedWebPlayer(screen = {}) {
  const capability = screen.capabilities;
  return capability?.platform === "WEB"
    && Boolean(screen.connectedDeviceId)
    && capability.deviceId === screen.connectedDeviceId;
}

export function getBlackoutToggleCommand(screen = {}) {
  const active = screen.lastCommandExecuted === "blackout";
  if (isConnectedWebPlayer(screen)) return { type:"blackout", enabled:!active };
  return active ? { type:"clear" } : { type:"blackout" };
}

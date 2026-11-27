import { isBasicIdentityValid } from "./portal-basic-telemetry.js";

// Compatibility restricted to the inspected official BASIC Build 26.
// No additional Firestore listeners, reads or writes.

function hasVerifiedBasic26Navigation(screen = {}) {
  const installation = screen.telemetry?.installation || {};

  if (!isBasicIdentityValid(screen)) return false;

  if (!screen.connectedDeviceId) return false;

  if (
    screen.telemetry.identity.deviceId !==
    screen.connectedDeviceId
  ) return false;

  if (
    screen.capabilities?.deviceId === screen.connectedDeviceId &&
    screen.capabilities?.playlistItemNavigation === false
  ) return false;

  return (
    installation.packageName ===
      "br.com.parksolutions.totempark.player.basicv5" &&
    Number(installation.versionCode) === 22 &&
    installation.versionName ===
      "5.0.0-totempark-build26-assisted-setup-visual-candidate" &&
    installation.buildTimestamp ===
      "2026-11-25T19:11:30.9840239Z"
  );
}


export function getPlaylistNavigationCapability(screen = {}) {
  const capability = screen.capabilities;

  const announced =
    capability?.playlistItemNavigation === true &&
    ["ANDROID", "WEB"].includes(capability.platform) &&
    Boolean(screen.connectedDeviceId) &&
    capability.deviceId === screen.connectedDeviceId;

  const supported =
    announced || hasVerifiedBasic26Navigation(screen);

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

"use strict";

const { dayInfo, mergeDailyObservation } = require("./daily");

function validId(value) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    !value.includes("/") &&
    value !== "." &&
    value !== "..";
}

function dailyPath(screen, observedAtMs) {
  if (
    !validId(screen?.clientId) ||
    !validId(screen?.id)
  ) {
    throw new Error("Invalid screen identity");
  }

  const { dateKey } = dayInfo(observedAtMs);

  return [
    "clients",
    screen.clientId,
    "screens",
    screen.id,
    "telemetryBasicDaily",
    dateKey
  ].join("/");
}

async function persistBasicObservation(
  db,
  screen,
  observation,
  observedAtMs, options = {}
) {
  const path = dailyPath(screen, observedAtMs);
  const ref = db.doc(path);

  return db.runTransaction(async transaction => {
    if (options.requireOperationalClient === true) {
      const clientRef = db.doc(`clients/${screen.clientId}`);
      const screenRef = db.doc(
        `clients/${screen.clientId}/screens/${screen.id}`
      );

      const client = await transaction.get(clientRef);
      const currentScreen = await transaction.get(screenRef);

      const clientData = client.exists
        ? client.data()
        : null;

      if (
        !clientData ||
        !currentScreen.exists ||
        clientData.lifecycleStatus === "deletion_pending" ||
        clientData.lifecycleStatus === "permanently_deleted" ||
        clientData.accountStatus === "pending_commercial_validation"
      ) {
        return {
          changed: false,
          skipped: true,
          reason: "non-operational-target",
          path
        };
      }

      const current = currentScreen.data();

      if (
        Number(current.telemetry?.schemaVersion) !== 5 ||
        current.telemetry?.profile !== "BASIC" ||
        (current.connectedDeviceId || current.activeDeviceId) !==
          (screen.connectedDeviceId || screen.activeDeviceId)
      ) {
        return {
          changed: false,
          skipped: true,
          reason: "target-changed",
          path
        };
      }
    }
    const snapshot = await transaction.get(ref);

    const existing = snapshot.exists
      ? snapshot.data()
      : null;

    const result = mergeDailyObservation(
      existing,
      screen,
      observation,
      observedAtMs
    );

    if (!result.changed) {
      return {
        changed: false,
        path
      };
    }

    transaction.set(ref, {
      ...result.document,
      expiresAt: new Date(
        result.document.expiresAtMs
      )
    });

    return {
      changed: true,
      path,
      observedSlots:
        result.document.observedSlots
    };
  });
}

module.exports = {
  dailyPath,
  persistBasicObservation
};
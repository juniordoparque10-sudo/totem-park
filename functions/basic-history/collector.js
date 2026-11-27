"use strict";

const {
  classifyBasicObservation
} = require("./domain");

const {
  persistBasicObservation
} = require("./repository");

const MAX_TARGETS = 100;

function validId(value) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    !value.includes("/") &&
    value !== "." &&
    value !== "..";
}

function normalizeTargets(targets) {
  if (!Array.isArray(targets)) {
    throw new Error("Invalid target list");
  }

  const unique = new Map();

  for (const target of targets) {
    if (
      !validId(target?.clientId) ||
      !validId(target?.screenId)
    ) {
      throw new Error("Invalid target identity");
    }

    const key =
      `${target.clientId}/${target.screenId}`;

    unique.set(key, {
      clientId: target.clientId,
      screenId: target.screenId
    });
  }

  if (unique.size > MAX_TARGETS) {
    throw new Error("Target limit exceeded");
  }

  return [...unique.values()];
}

async function collectBasicHistory(
  db,
  targets,
  options = {}
) {
  const selected = normalizeTargets(targets);
  const clock = options.clock || Date.now;

  const report = {
    requested: selected.length,
    screenReads: 0,
    persistenceAttempts: 0,
    saved: 0,
    unchanged: 0,
    missing: 0,
    unsupported: 0,
    failed: 0,
    states: {
      ONLINE: 0,
      ATTENTION: 0,
      OFFLINE: 0,
      UNKNOWN: 0
    },
    errors: []
  };

  for (const target of selected) {
    const path =
      `clients/${target.clientId}/screens/${target.screenId}`;

    try {
      report.screenReads++;

      const snapshot = await db.doc(path).get();

      if (!snapshot.exists) {
        report.missing++;
        continue;
      }

      const screen = {
        ...snapshot.data(),
        id: target.screenId,
        clientId: target.clientId
      };

      if (
        Number(screen.telemetry?.schemaVersion) !== 5 ||
        screen.telemetry?.profile !== "BASIC"
      ) {
        report.unsupported++;
        continue;
      }

      const observedAtMs = clock();

      const observation =
        classifyBasicObservation(
          screen,
          observedAtMs
        );

      report.states[observation.state]++;
      report.persistenceAttempts++;

      const result =
        await persistBasicObservation(
          db,
          screen,
          observation,
          observedAtMs, options
        );

      if (result.skipped) {
        report.skippedConcurrent =
          (report.skippedConcurrent || 0) + 1;
      } else if (result.changed) {
        report.saved++;
      } else {
        report.unchanged++;
      }

    } catch (error) {
      report.failed++;

      report.errors.push({
        clientId: target.clientId,
        screenId: target.screenId,
        code: String(error.code || "collector-error")
      });
    }
  }

  return report;
}

module.exports = {
  MAX_TARGETS,
  normalizeTargets,
  collectBasicHistory
};
"use strict";

const {
  normalizeTargets,
  collectBasicHistory
} = require("./collector");

const CONFIG_PATH = "basicHistoryControl/collector";
const PILOT_MAX_TARGETS = 5;

async function runBasicHistoryJob(db, options = {}) {
  const snapshot = await db.doc(CONFIG_PATH).get();

  const config = snapshot.exists
    ? snapshot.data()
    : null;

  if (config?.enabled !== true) {
    return {
      status: "DISABLED",
      configReads: 1,
      screenReads: 0,
      saved: 0
    };
  }

  const targets = normalizeTargets(config.targets);

  if (targets.length > PILOT_MAX_TARGETS) {
    throw new Error("Pilot target limit exceeded");
  }

  if (!targets.length) {
    return {
      status: "NO_TARGETS",
      configReads: 1,
      screenReads: 0,
      saved: 0
    };
  }

  const eligible = [];
  const checkedClients = new Map();
  let clientReads = 0;
  let skippedClients = 0;

  for (const target of targets) {
    if (!checkedClients.has(target.clientId)) {
      const client = await db.doc(
        `clients/${target.clientId}`
      ).get();

      clientReads++;

      const data = client.exists
        ? client.data()
        : null;

      const operational = Boolean(
        data &&
        data.lifecycleStatus !== "deletion_pending" &&
        data.lifecycleStatus !== "permanently_deleted" &&
        data.accountStatus !== "pending_commercial_validation"
      );

      checkedClients.set(target.clientId, operational);
    }

    if (checkedClients.get(target.clientId)) {
      eligible.push(target);
    } else {
      skippedClients++;
    }
  }

  const result = await collectBasicHistory(
    db,
    eligible,
    { ...options, requireOperationalClient: true }
  );

  result.clientReads = clientReads;
  result.skippedClients = skippedClients;

  return {
    status: result.failed > 0
      ? "PARTIAL"
      : "COMPLETED",
    configReads: 1,
    ...result
  };
}

module.exports = {
  CONFIG_PATH,
  PILOT_MAX_TARGETS,
  runBasicHistoryJob
};
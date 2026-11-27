"use strict";

const crypto = require("node:crypto");

function onboardingKey(email, idempotencyKey, secret) {
  return crypto.createHmac("sha256", String(secret)).update(`${email}:${idempotencyKey}`).digest("hex");
}

function createClientOnboarding({ authAdmin, repository, billingService, secret }) {
  return async function onboard(actor, input = {}) {
    const email = String(input.email || "").trim().toLowerCase();
    const password = String(input.password || "");
    const idempotencyKey = String(input.idempotencyKey || "").trim();
    if (!email || password.length < 6 || !idempotencyKey) throw new Error("invalid-client-credentials");
    if (await repository.getPendingDeletionByEmail(email)) throw new Error("email-deletion-pending");
    const marker = onboardingKey(email, idempotencyKey, secret);
    await repository.claimEmailReservation(email, marker);
    let user;
    let createdIdentity = false;
    try {
      try {
        user = await authAdmin.getUserByEmail(email);
        const linked = await repository.getClientByUid(user.uid);
        if (linked) {
          if (String(linked.email || "").trim().toLowerCase() !== email) throw new Error("client-identity-mismatch");
          if (linked.onboardingIdempotencyKey === idempotencyKey) return { repeated: true, clientId: linked.id, uid: user.uid };
          if (linked.status === "Cancelado" || linked.accountStatus === "canceled") throw new Error("client-canceled");
          if (linked.status === "Suspenso" || linked.financialRestriction === "partial" || linked.financialRestriction === "strong") throw new Error("client-requires-regularization");
          throw new Error("client-email-already-linked");
        }
        if (user.customClaims?.totemOnboardingKey !== marker) throw new Error("auth-email-already-in-use");
      } catch (error) {
        if (["auth-email-already-in-use", "client-identity-mismatch", "client-email-already-linked", "client-requires-regularization", "client-canceled"].includes(error.message)) throw error;
        if (error.code !== "auth/user-not-found") throw error;
        user = await authAdmin.createUser({ email, password, emailVerified: false, disabled: false });
        createdIdentity = true;
        try {
          await authAdmin.setCustomUserClaims(user.uid, { ...(user.customClaims || {}), totemOnboardingKey: marker });
        } catch (claimsError) {
          try { await authAdmin.deleteUser(user.uid); } catch { /* report the original marker failure */ }
          throw claimsError;
        }
      }

      try {
        const result = await billingService.createClientAccount(actor, {
          clientId: user.uid, uid: user.uid, email,
          clientData: { ...(input.clientData || {}), onboardingIdempotencyKey: idempotencyKey }, financial: input.financial || {},
        });
        return { ...result, uid: user.uid };
      } catch (error) {
        if (createdIdentity) {
          try { await authAdmin.deleteUser(user.uid); } catch { /* marker permits an explicit safe retry */ }
        }
        throw error;
      }
    } finally {
      await repository.releaseEmailReservation(email, marker);
    }
  };
}

module.exports = { createClientOnboarding, onboardingKey };

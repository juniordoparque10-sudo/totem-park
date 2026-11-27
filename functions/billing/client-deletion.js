"use strict";

const crypto = require("node:crypto");
const { createPreviewToken, verifyPreviewToken, readPreviewTokenPayload } = require("./preview-token");

const DELETE_CONFIRMATION = "EXCLUIR PERMANENTEMENTE";
const ORPHAN_CONFIRMATION = "REMOVER LOGIN ORFAO";

function digest(value) { return crypto.createHash("sha256").update(String(value || "")).digest("hex"); }
function operationId(prefix, value) { return `${prefix}-${digest(value).slice(0, 24)}`; }
function clientVersion(client) { return String(client.lifecycleRevision ?? client.financialRevision ?? client.updatedAtMs ?? "legacy"); }
function normalizeEmail(value) { return String(value || "").trim().toLowerCase(); }
function authMissing(error) { return error?.code === "auth/user-not-found"; }

function createClientDeletionService({ authAdmin, repository, secret, isProtectedIdentity, now = () => new Date() }) {
  async function assertExclusiveClientIdentity(client) {
    if (!client?.uid || !normalizeEmail(client.email)) throw new Error("client-identity-missing");
    const identity = await authAdmin.getUser(client.uid);
    if (normalizeEmail(identity.email) !== normalizeEmail(client.email)) throw new Error("client-identity-mismatch");
    const links = await repository.getClientsByUid(client.uid);
    if (links.length !== 1 || links[0].id !== client.id) throw new Error("identity-link-ambiguous");
    if (await isProtectedIdentity(identity)) throw new Error("protected-identity");
    return identity;
  }

  async function previewPermanentDeletion(actor, { clientId } = {}) {
    const client = await repository.getClient(String(clientId || ""));
    if (!client) throw new Error("client-not-found");
    if (client.accountStatus === "permanently_deleted") throw new Error("client-already-deleted");
    let identity;
    try {
      identity = await assertExclusiveClientIdentity(client);
    } catch (error) {
      if (!authMissing(error) || client.lifecycleStatus !== "deletion_pending" || !client.deletionOperationId) throw error;
      const pending = await repository.getDeletionOperation(client.deletionOperationId);
      if (!pending || pending.status === "completed" || pending.clientId !== client.id || pending.uid !== client.uid) throw error;
      identity = { uid: client.uid, email: normalizeEmail(client.email) };
    }
    const resources = await repository.countClientResources(client.id);
    const payload = { actorUid: actor.uid, clientId: client.id, uid: identity.uid, email: normalizeEmail(identity.email), clientVersion: clientVersion(client) };
    return {
      previewToken: createPreviewToken(payload, { purpose: "permanent-client-deletion", clientVersion: payload.clientVersion, secret }),
      client: { id: client.id, name: client.name || "", status: client.status || "", accountStatus: client.accountStatus || "active", financialMode: client.financialMode || "legacy" },
      identity: { uid: identity.uid, email: normalizeEmail(identity.email) }, resources,
      effects: { authenticationDeleted: true, operationalAccessDisabled: true, financialHistoryRetained: true, mediaNotTransferred: true, emailReusableAfterCompletion: true },
    };
  }

  async function confirmPermanentDeletion(actor, { previewToken, confirmation } = {}) {
    if (confirmation !== DELETE_CONFIRMATION) throw new Error("explicit-confirmation-required");
    const payload = readPreviewTokenPayload(previewToken);
    verifyPreviewToken(previewToken, payload, { purpose: "permanent-client-deletion", clientVersion: payload.clientVersion, secret });
    if (payload.actorUid !== actor.uid) throw new Error("preview-actor-mismatch");
    const operationKey = operationId("client-delete", `${payload.clientId}:${payload.uid}`);
    let operation = await repository.getDeletionOperation(operationKey);
    if (!operation) {
      const client = await repository.getClient(payload.clientId);
      if (!client) throw new Error("client-not-found");
      if (payload.clientVersion !== clientVersion(client)) throw new Error("preview-mismatch");
      if (client.uid !== payload.uid || normalizeEmail(client.email) !== payload.email) throw new Error("client-identity-changed");
      await assertExclusiveClientIdentity(client);
      const timestamp = now().toISOString();
      operation = await repository.preparePermanentDeletion({
        operation: { id: operationKey, type: "permanent_client_deletion", status: "prepared", clientId: client.id, uid: payload.uid, emailHash: digest(payload.email), actorUid: actor.uid, actorEmail: actor.email, createdAt: timestamp, updatedAt: timestamp },
        clientPatch: { accountStatus: "deletion_pending", status: "Cancelado", lifecycleStatus: "deletion_pending", accessDisabled: true, deletionOperationId: operationKey, lifecycleRevision: Number(client.lifecycleRevision || 0) + 1, updatedAt: timestamp },
      });
    }
    if (operation.status === "completed") return { repeated: true, status: "completed", clientId: payload.clientId };
    try {
      const currentIdentity = await authAdmin.getUser(payload.uid);
      if (normalizeEmail(currentIdentity.email) !== payload.email) throw new Error("identity-email-changed");
      if (await isProtectedIdentity(currentIdentity)) throw new Error("protected-identity");
      const currentLinks = await repository.getClientsByUid(payload.uid);
      if (currentLinks.length !== 1 || currentLinks[0].id !== payload.clientId) throw new Error("identity-link-ambiguous");
    } catch (error) {
      if (!authMissing(error)) throw error;
    }
    try {
      await authAdmin.deleteUser(payload.uid);
    } catch (error) {
      if (!authMissing(error)) {
        await repository.recordDeletionFailure(operationKey, String(error?.message || "auth-delete-failed"));
        throw new Error("auth-delete-pending", { cause: error });
      }
    }
    try {
      await authAdmin.getUser(payload.uid);
      await repository.recordDeletionFailure(operationKey, "auth-identity-still-present");
      throw new Error("auth-delete-pending");
    } catch (error) {
      if (!authMissing(error) && error.message !== "auth-delete-pending") {
        await repository.recordDeletionFailure(operationKey, String(error?.message || "auth-delete-verification-failed"));
        throw new Error("auth-delete-pending", { cause: error });
      }
      if (error.message === "auth-delete-pending") throw error;
    }
    const timestamp = now().toISOString();
    await repository.completePermanentDeletion({
      operationId: operationKey,
      clientId: payload.clientId,
      emailHash: digest(payload.email),
      clientPatch: { uid: null, email: null, accountStatus: "permanently_deleted", lifecycleStatus: "permanently_deleted", financialMode: "retained_after_deletion", accessDisabled: true, deletedAt: timestamp, deletedByUid: actor.uid, deletedIdentityUidHash: digest(payload.uid), deletedIdentityEmailHash: digest(payload.email), updatedAt: timestamp },
      audit: { id: operationKey, type: "client_permanently_deleted", clientId: payload.clientId, actorUid: actor.uid, actorEmail: actor.email, identityUidHash: digest(payload.uid), identityEmailHash: digest(payload.email), createdAt: timestamp },
    });
    return { repeated: false, status: "completed", clientId: payload.clientId };
  }

  async function previewOrphanRemoval(actor, { email } = {}) {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) throw new Error("email-required");
    let identity;
    try {
      identity = await authAdmin.getUserByEmail(normalizedEmail);
    } catch (error) {
      if (!authMissing(error)) throw error;
      const pending = await repository.findPendingIdentityOperation("orphan_auth_removal", digest(normalizedEmail));
      if (!pending) throw error;
      identity = { uid: pending.uid, email: normalizedEmail, pendingOperationId: pending.id };
    }
    if (await isProtectedIdentity(identity)) throw new Error("protected-identity");
    const links = await repository.getClientsByUid(identity.uid);
    if (links.length) throw new Error("identity-still-linked");
    const payload = { actorUid: actor.uid, uid: identity.uid, email: normalizedEmail };
    return { previewToken: createPreviewToken(payload, { purpose: "orphan-auth-removal", clientVersion: identity.uid, secret }), identity: payload, effects: { authenticationDeleted: true, clientDataChanged: false } };
  }

  async function confirmOrphanRemoval(actor, { previewToken, confirmation } = {}) {
    if (confirmation !== ORPHAN_CONFIRMATION) throw new Error("explicit-confirmation-required");
    const payload = readPreviewTokenPayload(previewToken);
    if (payload.actorUid !== actor.uid) throw new Error("preview-actor-mismatch");
    verifyPreviewToken(previewToken, payload, { purpose: "orphan-auth-removal", clientVersion: payload.uid, secret });
    const operationKey = operationId("orphan-delete", payload.uid);
    let operation = await repository.getDeletionOperation(operationKey);
    let identity = null;
    try { identity = await authAdmin.getUser(payload.uid); } catch (error) { if (!authMissing(error)) throw error; }
    if (identity) {
      if (normalizeEmail(identity.email) !== payload.email) throw new Error("identity-email-changed");
      if (await isProtectedIdentity(identity)) throw new Error("protected-identity");
      if ((await repository.getClientsByUid(payload.uid)).length) throw new Error("identity-still-linked");
    } else if (!operation) {
      throw new Error("orphan-operation-not-prepared");
    }
    const timestamp = now().toISOString();
    if (!operation) operation = await repository.prepareIdentityOperation({ id: operationKey, type: "orphan_auth_removal", status: "prepared", uid: payload.uid, emailHash: digest(payload.email), actorUid: actor.uid, actorEmail: actor.email, createdAt: timestamp });
    if (operation.status === "completed") return { status: "completed", repeated: true };
    if (identity) await authAdmin.deleteUser(payload.uid);
    await repository.completeIdentityOperation(operationKey, digest(payload.email), { id: operationKey, type: "orphan_auth_removed", actorUid: actor.uid, actorEmail: actor.email, identityUidHash: digest(payload.uid), identityEmailHash: digest(payload.email), createdAt: timestamp });
    return { status: "completed" };
  }

  return { previewPermanentDeletion, confirmPermanentDeletion, previewOrphanRemoval, confirmOrphanRemoval };
}

module.exports = { createClientDeletionService, DELETE_CONFIRMATION, ORPHAN_CONFIRMATION };

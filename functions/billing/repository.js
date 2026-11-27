"use strict";

const crypto = require("node:crypto");
const { evaluateFinancialState } = require("./domain");

function timestampMillis(value) { return value?.toMillis?.() || (typeof value === "string" ? Date.parse(value) : 0) || 0; }
function snapshotData(snapshot) {
  if (!snapshot.exists) return null;
  const data = snapshot.data();
  return { id: snapshot.id, path: snapshot.ref?.path, ...data, updatedAtMs: timestampMillis(data.financialUpdatedAt) || timestampMillis(data.updatedAt) };
}
function versionOf(value) { return String(value.financialRevision ?? value.updatedAtMs ?? "legacy"); }
function cursorOf(snapshot, field) { return snapshot ? { value: snapshot.get(field), path: snapshot.ref.path } : null; }

function createFirestoreBillingRepository(db, FieldValue, FieldPath) {
  const documentId = FieldPath?.documentId?.();
  const ordered = (query, field) => documentId ? query.orderBy(field).orderBy(documentId) : query.orderBy(field);
  const resume = (query, cursor) => !cursor ? query : documentId ? query.startAfter(cursor.value, cursor.path) : query.startAfter(cursor.value);
  return {
    async getClient(clientId) { return snapshotData(await db.doc(`clients/${clientId}`).get()); },
    async getClientByUid(uid) {
      const snapshot = await db.collection("clients").where("uid", "==", uid).limit(1).get();
      return snapshot.empty ? null : snapshotData(snapshot.docs[0]);
    },
    async getClientsByUid(uid) {
      const snapshot = await db.collection("clients").where("uid", "==", uid).get();
      return snapshot.docs.map(snapshotData);
    },
    async getPendingDeletionByEmail(email) {
      const emailHash = crypto.createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex");
      const snapshot = await db.collection("clientDeletionOperations").where("emailHash", "==", emailHash).limit(10).get();
      return snapshot.docs.map(snapshotData).find((item) => item.status !== "completed") || null;
    },
    async claimEmailReservation(email, ownerKey) {
      const emailHash = crypto.createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex");
      const ref = db.doc(`identityEmailReservations/${emailHash}`);
      return db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (snapshot.exists && snapshot.get("status") === "deleting") throw new Error("email-deletion-pending");
        if (snapshot.exists && snapshot.get("status") === "onboarding" && snapshot.get("ownerKey") !== ownerKey) throw new Error("identity-email-busy");
        transaction.set(ref, { emailHash, status: "onboarding", ownerKey, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      });
    },
    async releaseEmailReservation(email, ownerKey) {
      const emailHash = crypto.createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex");
      const ref = db.doc(`identityEmailReservations/${emailHash}`);
      return db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (snapshot.exists && snapshot.get("status") === "onboarding" && snapshot.get("ownerKey") === ownerKey) transaction.delete(ref);
      });
    },
    async countClientResources(clientId) {
      const names = ["screens", "media", "playlists", "contracts", "invoices", "financialAudit"];
      const counts = await Promise.all(names.map(async (name) => {
        const aggregate = await db.collection(`clients/${clientId}/${name}`).count().get();
        return Number(aggregate.data().count || 0);
      }));
      const bindings = await db.collection("playerDeviceBindings").where("clientId", "==", clientId).where("status", "==", "ACTIVE").count().get();
      return { ...Object.fromEntries(names.map((name, index) => [name, counts[index]])), playerBindings: Number(bindings.data().count || 0) };
    },
    async getDeletionOperation(operationId) {
      return snapshotData(await db.doc(`clientDeletionOperations/${operationId}`).get());
    },
    async preparePermanentDeletion({ operation, clientPatch }) {
      const operationRef = db.doc(`clientDeletionOperations/${operation.id}`);
      const clientRef = db.doc(`clients/${operation.clientId}`);
      const reservationRef = db.doc(`identityEmailReservations/${operation.emailHash}`);
      const bindingsQuery = db.collection("playerDeviceBindings").where("clientId", "==", operation.clientId).where("status", "==", "ACTIVE");
      return db.runTransaction(async (transaction) => {
        const emailLockRef = db.doc(
          "clientEmailLocks/" + crypto.createHash("sha256")
            .update(String(operation.clientId)).digest("hex")
        );

        const [operationSnapshot, clientSnapshot, bindingsSnapshot, reservationSnapshot, emailLockSnapshot] = await Promise.all([
          transaction.get(operationRef),
          transaction.get(clientRef),
          transaction.get(bindingsQuery),
          transaction.get(reservationRef),
          transaction.get(emailLockRef)
        ]);
        if (operationSnapshot.exists) return snapshotData(operationSnapshot);
        if (!clientSnapshot.exists || clientSnapshot.get("uid") !== operation.uid) throw new Error("client-identity-changed");

        if (emailLockSnapshot.exists) {
          throw new Error("identity-email-busy");
        }

        const currentEmailHash = crypto.createHash("sha256")
          .update(String(clientSnapshot.get("email") || "")
            .trim().toLowerCase()).digest("hex");

        if (currentEmailHash !== operation.emailHash) {
          throw new Error("client-identity-changed");
        }
        if (
          reservationSnapshot.exists &&
          (
            reservationSnapshot.get("status") !== "deleting" ||
            reservationSnapshot.get("operationId") !== operation.id
          )
        ) {
          throw new Error("identity-email-busy");
        }
        transaction.set(reservationRef, { emailHash: operation.emailHash, status: "deleting", operationId: operation.id, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.create(operationRef, { ...operation, status: "client_disabled", updatedAt: FieldValue.serverTimestamp() });
        transaction.update(clientRef, { ...clientPatch, updatedAt: FieldValue.serverTimestamp() });
        bindingsSnapshot.docs.forEach((binding) => transaction.update(binding.ref, { status: "REVOKED", revokedReason: "CLIENT_PERMANENTLY_DELETED", revokedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
        return { ...operation, status: "client_disabled" };
      });
    },
    async recordDeletionFailure(operationId, message) {
      await db.doc(`clientDeletionOperations/${operationId}`).set({ status: "auth_delete_pending", lastError: String(message || "").slice(0, 500), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    },
    async completePermanentDeletion({ operationId, clientId, emailHash, clientPatch, audit }) {
      const operationRef = db.doc(`clientDeletionOperations/${operationId}`);
      const clientRef = db.doc(`clients/${clientId}`);
      const auditRef = db.doc(`clients/${clientId}/financialAudit/${audit.id}`);
      const reservationRef = db.doc(`identityEmailReservations/${emailHash}`);
      return db.runTransaction(async (transaction) => {
        const [operationSnapshot, clientSnapshot, reservationSnapshot] = await Promise.all([
          transaction.get(operationRef),
          transaction.get(clientRef),
          transaction.get(reservationRef)
        ]);

        if (operationSnapshot.exists && operationSnapshot.get("status") === "completed") return { id: operationId, status: "completed", repeated: true };

        if (
          !operationSnapshot.exists ||
          operationSnapshot.get("clientId") !== clientId ||
          operationSnapshot.get("type") !== "permanent_client_deletion" ||
          operationSnapshot.get("emailHash") !== emailHash ||
          !clientSnapshot.exists ||
          clientSnapshot.get("deletionOperationId") !== operationId ||
          clientSnapshot.get("lifecycleStatus") !== "deletion_pending" ||
          clientSnapshot.get("uid") !== operationSnapshot.get("uid") ||
          !reservationSnapshot.exists ||
          reservationSnapshot.get("status") !== "deleting" ||
          reservationSnapshot.get("operationId") !== operationId
        ) {
          throw new Error("identity-deletion-reconciliation-required");
        }
        const retainedRootFields = new Set(["createdAt", "deletionOperationId", "lifecycleRevision"]);
        const scrubbedFields = clientSnapshot.exists
          ? Object.fromEntries(Object.keys(clientSnapshot.data()).filter((key) => !retainedRootFields.has(key) && !Object.hasOwn(clientPatch, key)).map((key) => [key, FieldValue.delete()]))
          : {};
        transaction.set(clientRef, { ...scrubbedFields, ...clientPatch, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.set(auditRef, { ...audit, createdAt: FieldValue.serverTimestamp() }, { merge: false });
        transaction.set(operationRef, { status: "completed", completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.delete(reservationRef);
        return { id: operationId, status: "completed", repeated: false };
      });
    },
    async findPendingIdentityOperation(type, emailHash) {
      const snapshot = await db.collection("clientDeletionOperations").where("type", "==", type).where("emailHash", "==", emailHash).limit(10).get();
      return snapshot.docs.map(snapshotData).find((item) => item.status !== "completed") || null;
    },
    async prepareIdentityOperation(operation) {
      const ref = db.doc(`clientDeletionOperations/${operation.id}`);
      const reservationRef = db.doc(`identityEmailReservations/${operation.emailHash}`);
      await db.runTransaction(async (transaction) => {
        const [operationSnapshot, reservationSnapshot, linksSnapshot] = await Promise.all([
          transaction.get(ref),
          transaction.get(reservationRef),
          transaction.get(db.collection("clients").where("uid", "==", operation.uid))
        ]);

        if (!operationSnapshot.exists && !linksSnapshot.empty) {
          throw new Error("identity-still-linked");
        }
        if (operationSnapshot.exists) return;
        if (
          reservationSnapshot.exists &&
          (
            reservationSnapshot.get("status") !== "deleting" ||
            reservationSnapshot.get("operationId") !== operation.id
          )
        ) {
          throw new Error("identity-email-busy");
        }
        transaction.create(ref, { ...operation, updatedAt: FieldValue.serverTimestamp() });
        transaction.set(reservationRef, { emailHash: operation.emailHash, status: "deleting", operationId: operation.id, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      });
      return snapshotData(await ref.get());
    },
    async completeIdentityOperation(operationId, emailHash, audit) {
      const operationRef = db.doc(`clientDeletionOperations/${operationId}`), auditRef = db.doc(`identityLifecycleAudit/${audit.id}`);
      const reservationRef = db.doc(`identityEmailReservations/${emailHash}`);
      return db.runTransaction(async (transaction) => {
        const [operationSnapshot, reservationSnapshot] = await Promise.all([
          transaction.get(operationRef),
          transaction.get(reservationRef)
        ]);

        if (operationSnapshot.exists && operationSnapshot.get("status") === "completed") return { repeated: true, status: "completed" };

        if (
          !operationSnapshot.exists ||
          operationSnapshot.get("type") !== "orphan_auth_removal" ||
          operationSnapshot.get("emailHash") !== emailHash ||
          !reservationSnapshot.exists ||
          reservationSnapshot.get("status") !== "deleting" ||
          reservationSnapshot.get("operationId") !== operationId
        ) {
          throw new Error("identity-deletion-reconciliation-required");
        }
        transaction.set(auditRef, { ...audit, createdAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.set(operationRef, { status: "completed", completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.delete(reservationRef);
        return { repeated: false, status: "completed" };
      });
    },
    async getInvoice(clientId, invoiceId) { return snapshotData(await db.doc(`clients/${clientId}/invoices/${invoiceId}`).get()); },
    async getContract(clientId, contractId) { return snapshotData(await db.doc(`clients/${clientId}/contracts/${contractId}`).get()); },
    async getOpenInvoices(clientId) {
      const snapshot = await db.collection(`clients/${clientId}/invoices`).where("status", "in", ["pending", "overdue"]).get();
      return snapshot.docs.map(snapshotData);
    },
    async activate({ clientId, expectedClientVersion, clientPatch, contract, invoice, audit }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`), clientSnapshot = await transaction.get(clientRef);
        if (!clientSnapshot.exists) throw new Error("client-not-found");
        const current = snapshotData(clientSnapshot);
        if (current.financialMode === "active" && current.activeContractId === contract.id) return { repeated: true };
        if (versionOf(current) !== String(expectedClientVersion)) throw new Error("stale-financial-preview");
        transaction.create(db.doc(`clients/${clientId}/contracts/${contract.id}`), { ...contract, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(db.doc(`clients/${clientId}/invoices/${invoice.id}`), { ...invoice, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(db.doc(`clients/${clientId}/financialAudit/${audit.id}`), { ...audit, createdAt: FieldValue.serverTimestamp() });
        transaction.update(clientRef, { ...clientPatch, financialRevision: Number(current.financialRevision || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false, contractId: contract.id, invoiceId: invoice.id };
      });
    },
    async mutateInvoice({ clientId, invoiceId, mutate, audit, buildClientPatch, resolveNotifications }) {
      return db.runTransaction(async (transaction) => {
        const invoiceRef = db.doc(`clients/${clientId}/invoices/${invoiceId}`), clientRef = db.doc(`clients/${clientId}`);
        const invoicesQuery = db.collection(`clients/${clientId}/invoices`).where("status", "in", ["pending", "overdue", "paid"]);
        const noticesQuery = resolveNotifications ? db.collection(`clients/${clientId}/financialNotifications`).where("invoiceId", "==", invoiceId).where("status", "==", "active") : null;
        const [invoiceSnapshot, clientSnapshot, invoicesSnapshot, noticesSnapshot] = await Promise.all([transaction.get(invoiceRef), transaction.get(clientRef), transaction.get(invoicesQuery), noticesQuery ? transaction.get(noticesQuery) : Promise.resolve(null)]);
        if (!invoiceSnapshot.exists) throw new Error("invoice-not-found");
        const outcome = mutate(snapshotData(invoiceSnapshot));
        if (outcome.repeated) return { repeated: true, invoice: outcome.invoice };
        const nextInvoice = outcome.invoice;
        const invoices = invoicesSnapshot.docs.map(snapshotData).map((item) => item.id === invoiceId ? nextInvoice : item);
        transaction.set(invoiceRef, { ...nextInvoice, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        if (audit) transaction.create(db.doc(`clients/${clientId}/financialAudit/${audit.id}`), { ...audit, createdAt: FieldValue.serverTimestamp() });
        if (noticesSnapshot) noticesSnapshot.docs.forEach((item) => transaction.update(item.ref, { status: "resolved", resolvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
        transaction.update(clientRef, { ...buildClientPatch(invoices), financialRevision: Number(clientSnapshot.get("financialRevision") || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false, invoice: nextInvoice };
      });
    },
    async createClientWithFinancial({ client, contract, invoice, audit }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${client.id}`), contractRef = db.doc(`clients/${client.id}/contracts/${contract.id}`), invoiceRef = db.doc(`clients/${client.id}/invoices/${invoice.id}`), auditRef = db.doc(`clients/${client.id}/financialAudit/${audit.id}`);
        const [clientSnapshot, contractSnapshot, invoiceSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(contractRef), transaction.get(invoiceRef)]);
        if (clientSnapshot.exists) {
          if (clientSnapshot.get("uid") === client.uid && clientSnapshot.get("financialMode") === "active") return { repeated: true, clientId: client.id };
          throw new Error("client-already-exists");
        }
        if (contractSnapshot.exists || invoiceSnapshot.exists) throw new Error("financial-record-already-exists");
        const storedClient = { ...client };
        delete storedClient.id;
        transaction.create(clientRef, { ...storedClient, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), financialUpdatedAt: FieldValue.serverTimestamp() });
        transaction.create(contractRef, { ...contract, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(invoiceRef, { ...invoice, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(auditRef, { ...audit, createdAt: FieldValue.serverTimestamp() });
        return { clientId: client.id, contractId: contract.id, invoiceId: invoice.id };
      });
    },
    async settleInvoicesBatch({ clientId, invoiceIds, idempotencyKey, audits, actor, paidAt, buildClientPatch }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`);
        const invoiceRefs = invoiceIds.map((id) => db.doc(`clients/${clientId}/invoices/${id}`));
        const allInvoicesQuery = db.collection(`clients/${clientId}/invoices`).where("status", "in", ["pending", "overdue", "paid"]);
        const noticeQueries = invoiceIds.map((id) => db.collection(`clients/${clientId}/financialNotifications`).where("invoiceId", "==", id).where("status", "==", "active"));
        const [clientSnapshot, invoiceSnapshots, allInvoicesSnapshot, noticeSnapshots] = await Promise.all([
          transaction.get(clientRef), Promise.all(invoiceRefs.map((ref) => transaction.get(ref))),
          transaction.get(allInvoicesQuery), Promise.all(noticeQueries.map((query) => transaction.get(query))),
        ]);
        if (!clientSnapshot.exists || clientSnapshot.get("financialMode") !== "active") throw new Error("financial-model-not-active");
        if (invoiceSnapshots.some((snapshot) => !snapshot.exists)) throw new Error("invoice-not-found");
        const selected = invoiceSnapshots.map(snapshotData);
        if (selected.every((invoice) => invoice.status === "paid" && invoice.batchSettlementIdempotencyKey === idempotencyKey)) {
          return { repeated: true, settledCount: selected.length };
        }
        if (selected.some((invoice) => invoice.status === "paid")) throw new Error("invoice-already-paid");
        if (selected.some((invoice) => !["pending", "overdue"].includes(invoice.status))) throw new Error("invoice-not-payable");
        const replacements = new Map(selected.map((invoice) => [invoice.id, { ...invoice, status: "paid", paymentOrigin: "manual_batch", paidAt, confirmedAt: paidAt, confirmedByUid: actor.uid, confirmedByEmail: actor.email, batchSettlementIdempotencyKey: idempotencyKey }]));
        const invoices = allInvoicesSnapshot.docs.map(snapshotData).map((invoice) => replacements.get(invoice.id) || invoice);
        selected.forEach((invoice, index) => {
          transaction.set(invoiceRefs[index], { ...replacements.get(invoice.id), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          transaction.create(db.doc(`clients/${clientId}/financialAudit/${audits[index].id}`), { ...audits[index], contractId: invoice.contractId, createdAt: FieldValue.serverTimestamp() });
          noticeSnapshots[index].docs.forEach((notice) => transaction.update(notice.ref, { status: "resolved", resolvedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
        });
        transaction.update(clientRef, { ...buildClientPatch(invoices), financialRevision: Number(clientSnapshot.get("financialRevision") || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false, settledCount: selected.length };
      });
    },
    async revert({ clientId, contractId, expectedClientVersion, audit, clientPatch }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`), contractRef = db.doc(`clients/${clientId}/contracts/${contractId}`);
        const [clientSnapshot, contractSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(contractRef)]);
        if (!clientSnapshot.exists || !contractSnapshot.exists) throw new Error("financial-record-not-found");
        const current = snapshotData(clientSnapshot);
        if (current.financialMode === "reverted") return { repeated: true };
        if (versionOf(current) !== String(expectedClientVersion)) throw new Error("stale-financial-preview");
        transaction.update(contractRef, { status: "reverted", endedAt: FieldValue.serverTimestamp(), endedReason: "ADMIN_REVERSION", updatedAt: FieldValue.serverTimestamp() });
        transaction.create(db.doc(`clients/${clientId}/financialAudit/${audit.id}`), { ...audit, createdAt: FieldValue.serverTimestamp() });
        transaction.update(clientRef, { ...clientPatch, financialRevision: Number(current.financialRevision || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false };
      });
    },
    async renew({ clientId, contractId, expectedEndDate, newEndDate, audit }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`), contractRef = db.doc(`clients/${clientId}/contracts/${contractId}`);
        const [clientSnapshot, contractSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(contractRef)]);
        if (!clientSnapshot.exists || !contractSnapshot.exists) throw new Error("financial-record-not-found");
        if (clientSnapshot.get("financialMode") !== "active" || clientSnapshot.get("activeContractId") !== contractId || !["active", "expired"].includes(contractSnapshot.get("status"))) throw new Error("financial-model-not-active");
        if (contractSnapshot.get("endDate") !== expectedEndDate) throw new Error("contract-changed");
        transaction.update(contractRef, { endDate: newEndDate, status: "active", renewedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(db.doc(`clients/${clientId}/financialAudit/${audit.id}`), { ...audit, createdAt: FieldValue.serverTimestamp() });
        transaction.update(clientRef, { financialRevision: Number(clientSnapshot.get("financialRevision") || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false, contractId, endDate: newEndDate };
      });
    },
    async updateContract({ clientId, contractId, expectedContract, patch, clientPatch, audit }) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`), contractRef = db.doc(`clients/${clientId}/contracts/${contractId}`), auditRef = db.doc(`clients/${clientId}/financialAudit/${audit.id}`);
        const [clientSnapshot, contractSnapshot, auditSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(contractRef), transaction.get(auditRef)]);
        if (auditSnapshot.exists) return { repeated: true, contractId };
        if (!clientSnapshot.exists || !contractSnapshot.exists) throw new Error("financial-record-not-found");
        if (clientSnapshot.get("financialMode") !== "active" || clientSnapshot.get("activeContractId") !== contractId || contractSnapshot.get("status") !== "active") throw new Error("financial-model-not-active");
        if (contractSnapshot.get("startDate") !== expectedContract.startDate || contractSnapshot.get("endDate") !== expectedContract.endDate || contractSnapshot.get("billingAnchorDay") !== expectedContract.billingAnchorDay) throw new Error("contract-changed");
        transaction.update(contractRef, { ...patch, updatedAt: FieldValue.serverTimestamp() });
        transaction.create(auditRef, { ...audit, createdAt: FieldValue.serverTimestamp() });
        transaction.update(clientRef, { ...clientPatch, financialRevision: Number(clientSnapshot.get("financialRevision") || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return { repeated: false, contractId };
      });
    },
    async listEligibleContracts({ cutoff, cursor, limit }) {
      let query = db.collectionGroup("contracts").where("status", "==", "active").where("nextInvoiceDueDate", "<=", cutoff);
      query = resume(ordered(query, "nextInvoiceDueDate"), cursor).limit(limit);
      const snapshot = await query.get();
      return { items: snapshot.docs.map(snapshotData), nextCursor: cursorOf(snapshot.docs.at(-1), "nextInvoiceDueDate") };
    },
    async createInvoiceAndAdvance({ invoice, nextInvoiceDueDate, nextCompetence }) {
      const invoiceRef = db.doc(`clients/${invoice.clientId}/invoices/${invoice.id}`), contractRef = db.doc(`clients/${invoice.clientId}/contracts/${invoice.contractId}`), clientRef = db.doc(`clients/${invoice.clientId}`);
      return db.runTransaction(async (transaction) => {
        const [clientSnapshot, contractSnapshot, invoiceSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(contractRef), transaction.get(invoiceRef)]);
        if (!clientSnapshot.exists || !contractSnapshot.exists) return false;
        const client = clientSnapshot.data(), contract = contractSnapshot.data();
        if (client.financialMode !== "active" || client.activeContractId !== invoice.contractId || contract.status !== "active") return false;
        if (contract.nextCompetence !== invoice.competence || contract.nextInvoiceDueDate !== invoice.dueDate || invoice.dueDate > contract.endDate) return false;
        if (!invoiceSnapshot.exists) transaction.create(invoiceRef, { ...invoice, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.update(contractRef, { nextInvoiceDueDate, nextCompetence, updatedAt: FieldValue.serverTimestamp() });
        return !invoiceSnapshot.exists;
      });
    },
    async closeContractIfExpired(contract) {
      if (contract.nextInvoiceDueDate <= contract.endDate) return false;
      const ref = db.doc(`clients/${contract.clientId}/contracts/${contract.id}`);
      return db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists || snapshot.get("status") !== "active" || snapshot.get("nextInvoiceDueDate") <= snapshot.get("endDate")) return false;
        transaction.update(ref, { status: "expired", expiredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return true;
      });
    },
    async listEligibleInvoices({ today, cursor, limit }) {
      let query = db.collectionGroup("invoices").where("status", "in", ["pending", "overdue"]).where("dueDate", "<=", addDaysForRepository(today, 5));
      query = resume(ordered(query, "dueDate"), cursor).limit(limit);
      const snapshot = await query.get();
      return { items: snapshot.docs.map(snapshotData), nextCursor: cursorOf(snapshot.docs.at(-1), "dueDate") };
    },
    async createNotificationIfEligible(notification) {
      const ref = db.doc(`clients/${notification.clientId}/financialNotifications/${notification.id}`), invoiceRef = db.doc(`clients/${notification.clientId}/invoices/${notification.invoiceId}`), clientRef = db.doc(`clients/${notification.clientId}`), contractRef = db.doc(`clients/${notification.clientId}/contracts/${notification.contractId}`);
      return db.runTransaction(async (transaction) => {
        const [existing, invoiceSnapshot, clientSnapshot, contractSnapshot] = await Promise.all([transaction.get(ref), transaction.get(invoiceRef), transaction.get(clientRef), transaction.get(contractRef)]);
        if (!invoiceSnapshot.exists || !clientSnapshot.exists || !contractSnapshot.exists) return { eligible: false, created: false };
        if (!["pending", "overdue"].includes(invoiceSnapshot.get("status")) || clientSnapshot.get("financialMode") !== "active" || clientSnapshot.get("activeContractId") !== notification.contractId || contractSnapshot.get("status") !== "active") return { eligible: false, created: false };
        if (existing.exists) return { eligible: true, created: false };
        transaction.create(ref, { ...notification, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return { eligible: true, created: true };
      });
    },
    async recalculateClientFinancial(clientId, today) {
      return db.runTransaction(async (transaction) => {
        const clientRef = db.doc(`clients/${clientId}`), query = db.collection(`clients/${clientId}/invoices`).where("status", "in", ["pending", "overdue"]);
        const [clientSnapshot, invoicesSnapshot] = await Promise.all([transaction.get(clientRef), transaction.get(query)]);
        if (!clientSnapshot.exists || clientSnapshot.get("financialMode") !== "active") return false;
        const state = evaluateFinancialState({ invoices: invoicesSnapshot.docs.map(snapshotData), today });
        if (clientSnapshot.get("financialStatus") === state.status && clientSnapshot.get("financialRestriction") === state.restriction && Number(clientSnapshot.get("financialDaysOverdue") || 0) === state.daysOverdue && (clientSnapshot.get("financialReferenceInvoiceId") || null) === state.referenceInvoiceId) return false;
        transaction.update(clientRef, { financialStatus: state.status, financialRestriction: state.restriction, financialDaysOverdue: state.daysOverdue, financialReferenceInvoiceId: state.referenceInvoiceId, financialRevision: Number(clientSnapshot.get("financialRevision") || 0) + 1, financialUpdatedAt: FieldValue.serverTimestamp() });
        return true;
      });
    },
    async getDelivery(clientId, deliveryId) { return snapshotData(await db.doc(`clients/${clientId}/financialEmailDeliveries/${deliveryId}`).get()); },
    async saveDelivery(delivery) { await db.doc(`clients/${delivery.clientId}/financialEmailDeliveries/${delivery.id}`).set({ ...delivery, updatedAt: FieldValue.serverTimestamp() }, { merge: true }); },
    async getCheckpoint(job) { return snapshotData(await db.doc(`billingJobs/${job}`).get()); },
    async saveCheckpoint(checkpoint) { await db.doc(`billingJobs/${checkpoint.job}`).set({ ...checkpoint, updatedAt: FieldValue.serverTimestamp() }, { merge: true }); },
  };
}

function addDaysForRepository(value, days) { const date = new Date(`${value}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
module.exports = { createFirestoreBillingRepository, snapshotData, versionOf };

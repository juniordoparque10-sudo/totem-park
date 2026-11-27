"use strict";

function createBillingCallables({ onCall, HttpsError, db, FieldValue, FieldPath, isMaster, previewSecret, authAdmin }) {
  const { createFirestoreBillingRepository } = require("./repository");
  const { createBillingService } = require("./service");
  const { createClientOnboarding } = require("./onboarding");
  const { createClientDeletionService } = require("./client-deletion");
  const repository = createFirestoreBillingRepository(db, FieldValue, FieldPath);
  function service() {
    const secret = previewSecret?.value?.() || process.env.BILLING_PREVIEW_SECRET || (process.env.FUNCTIONS_EMULATOR ? "emulator-billing-preview-secret" : "");
    return createBillingService({ repository, previewSecret: secret });
  }
  function endpoint(method) {
    return onCall({ secrets: previewSecret ? [previewSecret] : [] }, async (request) => {
      if (!(await isMaster(request))) throw new HttpsError("permission-denied", "Only an authorized master can manage billing.");
      try { return await service()[method]({ uid: request.auth.uid, email: request.auth.token.email || "" }, request.data || {}); }
      catch (error) { throw new HttpsError("failed-precondition", error.message || "Billing operation failed."); }
    });
  }
  function deletionService() {
    const secret = previewSecret?.value?.() || process.env.BILLING_PREVIEW_SECRET || (process.env.FUNCTIONS_EMULATOR ? "emulator-billing-preview-secret" : "");
    return createClientDeletionService({
      authAdmin, repository, secret,
      isProtectedIdentity: async (identity) => isMaster({ auth: { uid: identity.uid, token: { email: identity.email || "" } } }),
    });
  }
  function deletionEndpoint(method) {
    return onCall({ secrets: previewSecret ? [previewSecret] : [] }, async (request) => {
      if (!(await isMaster(request))) throw new HttpsError("permission-denied", "Only an authorized master can manage client identities.");
      try { return await deletionService()[method]({ uid: request.auth.uid, email: request.auth.token.email || "" }, request.data || {}); }
      catch (error) { throw new HttpsError("failed-precondition", error.message || "Client identity operation failed."); }
    });
  }
  const callables = {
    previewFinancialActivation: endpoint("previewActivation"),
    confirmFinancialActivation: endpoint("confirmActivation"),
    settleFinancialInvoice: endpoint("settleInvoice"),
    settleFinancialInvoicesBatch: endpoint("settleInvoicesBatch"),
    reverseFinancialSettlement: endpoint("reverseSettlement"),
    previewFinancialReversion: endpoint("previewReversion"),
    confirmFinancialReversion: endpoint("confirmReversion"),
    renewFinancialContract: endpoint("renewContract"),
    updateFinancialContract: endpoint("updateContract"),
    previewPermanentClientDeletion: deletionEndpoint("previewPermanentDeletion"),
    confirmPermanentClientDeletion: deletionEndpoint("confirmPermanentDeletion"),
    previewOrphanAuthRemoval: deletionEndpoint("previewOrphanRemoval"),
    confirmOrphanAuthRemoval: deletionEndpoint("confirmOrphanRemoval"),
  };
  callables.createFinancialClient = onCall({ secrets: previewSecret ? [previewSecret] : [] }, async (request) => {
    if (!(await isMaster(request))) throw new HttpsError("permission-denied", "Only an authorized master can create clients.");
    try {
      const onboard = createClientOnboarding({ authAdmin, repository, billingService: service(), secret: previewSecret?.value?.() || process.env.BILLING_PREVIEW_SECRET || "emulator-billing-preview-secret" });
      return await onboard({ uid: request.auth.uid, email: request.auth.token.email || "" }, request.data || {});
    } catch (error) {
      throw new HttpsError("failed-precondition", error.message || "Client onboarding failed.");
    }
  });
  return callables;
}

module.exports = { createBillingCallables };

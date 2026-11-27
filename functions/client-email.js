"use strict";

const crypto = require("node:crypto");

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function validEmail(value) {
  return value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function digest(value) {
  return crypto.createHash("sha256")
    .update(String(value))
    .digest("hex");
}

function createClientEmailCallable({
  onCall,
  HttpsError,
  db,
  authAdmin,
  FieldValue,
  isMaster
}) {
  return onCall({ timeoutSeconds: 60 }, async (request) => {

    if (!request.auth?.uid || !(await isMaster(request))) {
      throw new HttpsError("permission-denied",
        "master-required");
    }

    const actor = await authAdmin.getUser(request.auth.uid);

    if (actor.disabled ||
        normalizeEmail(actor.email) !==
        normalizeEmail(request.auth.token.email)) {
      throw new HttpsError("permission-denied",
        "master-identity-changed");
    }

    const clientId = String(request.data?.clientId || "").trim();

    const oldEmail = normalizeEmail(request.data?.oldEmail);
    const newEmail = normalizeEmail(request.data?.newEmail);

    if (!clientId ||
        clientId.includes("/") ||
        clientId.length > 128 ||
        !validEmail(oldEmail) ||
        !validEmail(newEmail)) {

      throw new HttpsError("invalid-argument",
        "invalid-client-email");
    }


    const idempotencyKey = String(
      request.data?.idempotencyKey || ""
    ).trim();

    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(idempotencyKey)) {
      throw new HttpsError("invalid-argument",
        "invalid-idempotency-key");
    }

    const clientRef = db.doc(`clients/${clientId}`);

    let operationId = digest(
      JSON.stringify([clientId, oldEmail, newEmail, idempotencyKey])
    );

    const lockRef = db.doc(
      `clientEmailLocks/${digest(clientId)}`
    );

    let operationRef = db.doc(
      `clientEmailOperations/${operationId}`
    );

    const initial = await clientRef.get();

    if (!initial.exists) {
      throw new HttpsError("not-found", "client-not-found");
    }

    const uid = initial.get("uid");

    if (!uid || uid === request.auth.uid) {
      throw new HttpsError("failed-precondition",
        "protected-or-missing-identity");
    }

    const identity = await authAdmin.getUser(uid);

    const protectedEmail = async (email) => isMaster({
      auth: { uid, token: { email } }
    });

    if (await protectedEmail(identity.email) ||
        await protectedEmail(oldEmail) ||
        await protectedEmail(newEmail)) {
      throw new HttpsError("permission-denied",
        "protected-identity");
    }

    // Recover a prepared operation independently of browser storage.
    const recoveryLock = await lockRef.get();

    if (recoveryLock.exists) {

      const pendingId = recoveryLock.get("operationId");

      if (!/^[a-f0-9]{64}$/.test(String(pendingId || ""))) {
        throw new HttpsError(
          "failed-precondition",
          "email-reconciliation-required"
        );
      }

      const pendingRef = db.doc(
        `clientEmailOperations/${pendingId}`
      );

      const pending = await pendingRef.get();

      if (
        !pending.exists ||
        pending.get("status") !== "prepared" ||
        pending.get("clientId") !== clientId ||
        pending.get("uid") !== uid
      ) {
        throw new HttpsError(
          "failed-precondition",
          "email-reconciliation-required"
        );
      }

      if (
        pending.get("oldEmailHash") !== digest(oldEmail) ||
        pending.get("newEmailHash") !== digest(newEmail)
      ) {
        throw new HttpsError(
          "aborted",
          "identity-email-busy"
        );
      }

      operationId = pendingId;
      operationRef = pendingRef;
    }

    const existingOperation = await operationRef.get();

    if (existingOperation.exists &&
        existingOperation.get("status") === "completed" &&
        normalizeEmail(initial.get("email")) === newEmail &&
        normalizeEmail(identity.email) === newEmail) {
      return { status: "completed", repeated: true };
    }

    if (oldEmail === newEmail) {
      if (normalizeEmail(initial.get("email")) !== newEmail ||
          normalizeEmail(identity.email) !== newEmail) {
        throw new HttpsError("failed-precondition",
          "client-identity-mismatch");
      }
      return { status: "completed", repeated: true };
    }

    const currentEmail = normalizeEmail(identity.email);

    const resuming = existingOperation.exists &&
      existingOperation.get("uid") === uid &&
      existingOperation.get("status") === "prepared";

    if (currentEmail !== oldEmail &&
        !(resuming && currentEmail === newEmail)) {
      throw new HttpsError("failed-precondition",
        "client-identity-mismatch");
    }

    try {
      const existing = await authAdmin.getUserByEmail(newEmail);

      if (existing.uid !== uid && !resuming) {
        throw new HttpsError("already-exists",
          "auth-email-already-in-use");
      }
    } catch (error) {
      if (error.code !== "auth/user-not-found") throw error;
    }

    const reservations = [oldEmail, newEmail].map(email =>
      db.doc(`identityEmailReservations/${digest(email)}`)
    );



    const attempt = crypto.randomUUID();

    await db.runTransaction(async tx => {

      const [client, operation, lock, oldReservation,
        newReservation, links, duplicates] = await Promise.all([
        tx.get(clientRef),
        tx.get(operationRef),
        tx.get(lockRef),
        tx.get(reservations[0]),
        tx.get(reservations[1]),
        tx.get(db.collection("clients").where("uid", "==", uid)),
        tx.get(db.collection("clients").where("email", "==", newEmail))
      ]);

      if (!client.exists ||
          client.get("uid") !== uid ||
          normalizeEmail(client.get("email")) !== oldEmail ||
          client.get("deletionOperationId") ||
          ["deletion_pending", "permanently_deleted"]
            .includes(client.get("lifecycleStatus")) ||
          ["deletion_pending", "permanently_deleted", "canceled"]
            .includes(client.get("accountStatus")) ||
          client.get("status") === "Cancelado") {

        throw new HttpsError("failed-precondition",
          "client-identity-changed");
      }

      if (links.size !== 1 || links.docs[0].id !== clientId ||
          duplicates.docs.some(doc => doc.id !== clientId)) {

        throw new HttpsError("failed-precondition",
          "identity-link-conflict");
      }

      if (lock.exists &&
          (lock.get("operationId") !== operationId ||
           Number(lock.get("leaseUntil") || 0) > Date.now())) {

        throw new HttpsError("aborted",
          "identity-email-busy");
      }

      if (operation.exists &&
          operation.get("status") !== "prepared") {
        throw new HttpsError("failed-precondition",
          "operation-not-reusable");
      }

      for (const reservation of [oldReservation, newReservation]) {
        if (reservation.exists &&
            (reservation.get("ownerKey") !== operationId ||
             reservation.get("status") !== "onboarding")) {

          throw new HttpsError("aborted",
            "identity-email-busy");
        }
      }

      for (const reservation of reservations) {
        tx.set(reservation, {
          emailHash: reservation.id,
          status: "onboarding",
          ownerKey: operationId,
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      tx.set(lockRef, {
        operationId,
        attempt,
        leaseUntil: Date.now() + 120000
      });

      tx.set(operationRef, {
        clientId,
        uid,
        oldEmailHash: digest(oldEmail),
        newEmailHash: digest(newEmail),
        status: "prepared",
        actorUid: request.auth.uid,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });

    });

    // Auth and Firestore cannot share one transaction.
    // Keep the prepared operation on an uncertain failure.

    let resolvedRejection = false;

    try {

      const latest = await authAdmin.getUser(uid);
      const latestEmail = normalizeEmail(latest.email);

      if (![oldEmail, newEmail].includes(latestEmail)) {
        throw new Error("client-identity-changed");
      }

      if (latestEmail === oldEmail) {
        try {
          await authAdmin.updateUser(uid, {
            email: newEmail,
            emailVerified: false
          });
        } catch (authError) {

          if (authError.code !== "auth/email-already-exists") {
            throw authError;
          }

          const unchanged = await authAdmin.getUser(uid);

          if (normalizeEmail(unchanged.email) !== oldEmail) {
            throw authError;
          }

          await db.runTransaction(async tx => {
            const [client, operation, lock, first, second] =
              await Promise.all([
                tx.get(clientRef),
                tx.get(operationRef),
                tx.get(lockRef),
                tx.get(reservations[0]),
                tx.get(reservations[1])
              ]);

            if (
              !client.exists ||
              client.get("uid") !== uid ||
              normalizeEmail(client.get("email")) !== oldEmail ||
              client.get("deletionOperationId") ||
              ["deletion_pending", "permanently_deleted"]
                .includes(client.get("lifecycleStatus")) ||
              !operation.exists ||
              operation.get("status") !== "prepared" ||
              operation.get("uid") !== uid ||
              operation.get("clientId") !== clientId ||
              operation.get("oldEmailHash") !== digest(oldEmail) ||
              operation.get("newEmailHash") !== digest(newEmail) ||
              lock.get("operationId") !== operationId ||
              lock.get("attempt") !== attempt ||
              first.get("ownerKey") !== operationId ||
              second.get("ownerKey") !== operationId ||
              first.get("status") !== "onboarding" ||
              second.get("status") !== "onboarding"
            ) {
              throw new Error("email-reconciliation-required");
            }

            tx.update(operationRef, {
              status: "failed",
              failureCode: "auth-email-already-exists",
              failedAt: FieldValue.serverTimestamp()
            });

            tx.delete(lockRef);

            for (const reservation of reservations) {
              tx.delete(reservation);
            }
          });

          // Returning an internal outcome avoids treating
          // the safely resolved failure as an uncertain one.
          resolvedRejection = true;

          throw new HttpsError(
            "already-exists",
            "auth-email-already-in-use"
          );
        }
      }

      const verified = await authAdmin.getUser(uid);

      if (normalizeEmail(verified.email) !== newEmail) {
        throw new Error("auth-email-verification-failed");
      }

      await db.runTransaction(async tx => {

        const [client, lock, first, second] =
          await Promise.all([
            tx.get(clientRef),
            tx.get(lockRef),
            tx.get(reservations[0]),
            tx.get(reservations[1])
          ]);

        if (!client.exists ||
            client.get("uid") !== uid ||
            normalizeEmail(client.get("email")) !== oldEmail ||
            client.get("deletionOperationId") ||
            ["deletion_pending", "permanently_deleted"]
              .includes(client.get("lifecycleStatus")) ||
            ["deletion_pending", "permanently_deleted", "canceled"]
              .includes(client.get("accountStatus")) ||
            client.get("status") === "Cancelado" ||
            lock.get("operationId") !== operationId ||
            lock.get("attempt") !== attempt ||
            first.get("ownerKey") !== operationId ||
            second.get("ownerKey") !== operationId ||
            first.get("status") !== "onboarding" ||
            second.get("status") !== "onboarding") {

          throw new Error("email-reconciliation-required");
        }

        tx.update(clientRef, {
          email: newEmail,
          lifecycleRevision: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp()
        });

        tx.set(db.doc(
          `identityLifecycleAudit/email-${operationId}`
        ), {
          type: "client_email_changed",
          clientId,
          uid,
          oldEmailHash: digest(oldEmail),
          newEmailHash: digest(newEmail),
          actorUid: request.auth.uid,
          createdAt: FieldValue.serverTimestamp()
        });

        tx.update(operationRef, {
          status: "completed",
          completedAt: FieldValue.serverTimestamp()
        });

        tx.delete(lockRef);

        for (const reservation of reservations) {
          tx.delete(reservation);
        }

      });

      return {
        status: "completed",
        clientId,
        email: newEmail
      };

    } catch (error) {

      if (resolvedRejection && error.code === "already-exists") {
        throw error;
      }

      console.error("Client email reconciliation required", {
        operationId,
        code: error.code || "operation-failed"
      });

      throw new HttpsError("failed-precondition",
        "email-reconciliation-required");
    }

  });
}

module.exports = {
  createClientEmailCallable,
  normalizeEmail,
  validEmail
};
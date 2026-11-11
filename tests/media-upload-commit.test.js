import assert from "node:assert/strict";
import test from "node:test";

import {
  commitMediaUpload,
  createMediaUploadCommitter,
  reconcileMediaLibrary,
} from "../src/media-upload-commit.js";

function confirmedSnapshot(id = "media-1", data = { title: "Imagem" }) {
  return { id, exists: () => true, data: () => data };
}

test("success requires server confirmation and reconciles the confirmed media", async () => {
  const calls = [];
  const docRef = { id: "media-1" };
  const item = await commitMediaUpload({
    payload: { title: "Imagem" },
    createDocument: async (payload) => { calls.push(["create", payload]); return docRef; },
    readDocumentFromServer: async (ref) => { calls.push(["read", ref]); return confirmedSnapshot(); },
    reconcile: (confirmed) => calls.push(["reconcile", confirmed]),
  });

  assert.deepEqual(item, { id: "media-1", title: "Imagem" });
  assert.deepEqual(calls, [
    ["create", { title: "Imagem" }],
    ["read", docRef],
    ["reconcile", { id: "media-1", title: "Imagem" }],
  ]);
});

test("Firestore creation failure never reads, reconciles or reports a confirmed item", async () => {
  const failure = Object.assign(new Error("permission denied"), { code: "permission-denied" });
  let reads = 0;
  let reconciles = 0;

  await assert.rejects(commitMediaUpload({
    payload: {},
    createDocument: async () => { throw failure; },
    readDocumentFromServer: async () => { reads += 1; },
    reconcile: () => { reconciles += 1; },
  }), failure);
  assert.equal(reads, 0);
  assert.equal(reconciles, 0);
});

test("missing or unreadable server document fails with a typed confirmation error", async () => {
  await assert.rejects(commitMediaUpload({
    payload: {},
    createDocument: async () => ({ id: "missing" }),
    readDocumentFromServer: async () => ({ id: "missing", exists: () => false }),
    reconcile: () => assert.fail("must not reconcile a missing document"),
  }), (error) => error?.code === "media/not-confirmed");

  const network = Object.assign(new Error("offline"), { code: "unavailable" });
  await assert.rejects(commitMediaUpload({
    payload: {},
    createDocument: async () => ({ id: "pending" }),
    readDocumentFromServer: async () => { throw network; },
    reconcile: () => assert.fail("must not reconcile an unreadable document"),
  }), (error) => error?.code === "media/confirmation-failed" && error.cause === network);
});

test("confirmed media is visible immediately and a later listener snapshot stays idempotent", () => {
  const confirmed = { id: "media-1", title: "Vídeo novo" };
  const immediate = reconcileMediaLibrary([{ id: "old", title: "Antiga" }], confirmed);
  const afterListener = reconcileMediaLibrary(immediate, confirmed);

  assert.deepEqual(immediate, [{ id: "old", title: "Antiga" }, confirmed]);
  assert.deepEqual(afterListener, immediate);
});

test("repeated commit calls share one in-flight persistence operation", async () => {
  let releaseCreate;
  let creates = 0;
  const createGate = new Promise((resolve) => { releaseCreate = resolve; });
  const committer = createMediaUploadCommitter();
  const options = {
    payload: { title: "Uma vez" },
    createDocument: async () => { creates += 1; await createGate; return { id: "once" }; },
    readDocumentFromServer: async () => confirmedSnapshot("once", { title: "Uma vez" }),
    reconcile: () => {},
  };

  const first = committer.commit(options);
  const second = committer.commit(options);
  releaseCreate();

  assert.deepEqual(await first, { id: "once", title: "Uma vez" });
  assert.deepEqual(await second, { id: "once", title: "Uma vez" });
  assert.equal(creates, 1);
});

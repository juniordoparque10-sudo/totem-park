import assert from "node:assert/strict";
import test from "node:test";

import {
  STORAGE_PLAN_LIMIT_BYTES,
  canStoreUpload,
  formatStorageSize,
  resolveClientStorageLimit,
} from "../src/storage-plan-policy.js";

const MB = 1024 ** 2;
const GB = 1024 ** 3;

test("os cinco planos expõem as novas cotas binárias contratadas", () => {
  assert.deepEqual(STORAGE_PLAN_LIMIT_BYTES, {
    "Demonstração": 200 * MB,
    Start: 500 * MB,
    Business: 2.5 * GB,
    Professional: 5 * GB,
    Enterprise: 15 * GB,
  });
});

test("defaults legados de clientes existentes acompanham o novo limite do plano", () => {
  const legacyDefaults = {
    "Demonstração": 500 * MB,
    Start: 5 * GB,
    Business: 20 * GB,
    Professional: 50 * GB,
    Enterprise: 200 * GB,
  };

  for (const [planName, storedLimitBytes] of Object.entries(legacyDefaults)) {
    assert.equal(
      resolveClientStorageLimit({ planName, storedLimitBytes }),
      STORAGE_PLAN_LIMIT_BYTES[planName],
      planName,
    );
  }
});

test("cliente sem limite gravado usa o plano e override personalizado é preservado", () => {
  assert.equal(resolveClientStorageLimit({ planName: "Business" }), 2.5 * GB);
  assert.equal(
    resolveClientStorageLimit({ planName: "Business", storedLimitBytes: 3 * GB }),
    3 * GB,
  );
});

test("upload cabe exatamente na cota e é bloqueado ao ultrapassá-la", () => {
  assert.equal(canStoreUpload({ usedBytes: 199 * MB, fileSizeBytes: 1 * MB, limitBytes: 200 * MB }), true);
  assert.equal(canStoreUpload({ usedBytes: 199 * MB, fileSizeBytes: 1 * MB + 1, limitBytes: 200 * MB }), false);
  assert.equal(canStoreUpload({ usedBytes: 201 * MB, fileSizeBytes: 1, limitBytes: 200 * MB }), false);
});

test("cota fracionária em GB nunca é arredondada para um inteiro na apresentação", () => {
  assert.equal(formatStorageSize(2.5 * GB, 0), "2,5 GB");
  assert.equal(formatStorageSize(2.5 * GB, 2), "2,5 GB");
  assert.equal(formatStorageSize(5 * GB, 0), "5 GB");
  assert.equal(formatStorageSize(15 * GB, 0), "15 GB");
  assert.equal(formatStorageSize(200 * MB, 0), "200.0 MB");
  assert.equal(formatStorageSize(500 * MB, 0), "500.0 MB");
});

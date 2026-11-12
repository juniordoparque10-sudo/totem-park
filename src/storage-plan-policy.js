export const STORAGE_MB = 1024 ** 2;
export const STORAGE_GB = 1024 ** 3;

export const STORAGE_PLAN_LIMIT_BYTES = Object.freeze({
  "Demonstração": 200 * STORAGE_MB,
  Start: 500 * STORAGE_MB,
  Business: 2.5 * STORAGE_GB,
  Professional: 5 * STORAGE_GB,
  Enterprise: 15 * STORAGE_GB,
});

const LEGACY_STORAGE_PLAN_LIMIT_BYTES = Object.freeze({
  "Demonstração": 500 * STORAGE_MB,
  Start: 5 * STORAGE_GB,
  Business: 20 * STORAGE_GB,
  Professional: 50 * STORAGE_GB,
  Enterprise: 200 * STORAGE_GB,
});

export function resolveClientStorageLimit({ planName, storedLimitBytes } = {}) {
  const planLimit = STORAGE_PLAN_LIMIT_BYTES[planName];
  const storedLimit = Number(storedLimitBytes);

  if (!Number.isFinite(planLimit)) return storedLimit > 0 ? storedLimit : 0;
  if (!Number.isFinite(storedLimit) || storedLimit <= 0 || storedLimit === LEGACY_STORAGE_PLAN_LIMIT_BYTES[planName]) {
    return planLimit;
  }
  return storedLimit;
}

export function canStoreUpload({ usedBytes, fileSizeBytes, limitBytes } = {}) {
  const used = Math.max(0, Number(usedBytes) || 0);
  const fileSize = Math.max(0, Number(fileSizeBytes) || 0);
  const limit = Math.max(0, Number(limitBytes) || 0);
  return used + fileSize <= limit;
}

export function formatStorageSize(bytes, fractionDigits = 2) {
  const safeBytes = Math.max(0, Number(bytes) || 0);
  if (safeBytes < STORAGE_GB) {
    return `${(safeBytes / STORAGE_MB).toFixed(safeBytes ? 1 : 0)} MB`;
  }

  const valueInGb = safeBytes / STORAGE_GB;
  const requestedDigits = Math.max(0, Number(fractionDigits) || 0);
  if (Number.isInteger(valueInGb)) {
    return `${valueInGb.toFixed(requestedDigits)} GB`;
  }

  const displayedValue = valueInGb
    .toFixed(Math.max(1, requestedDigits))
    .replace(/0+$/, "")
    .replace(/\.$/, "")
    .replace(".", ",");
  return `${displayedValue} GB`;
}

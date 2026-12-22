import {
  STORAGE_QUOTA_WARNING_RATIO,
  shouldShowStorageQuotaWarning,
} from '../domain/workspaceBackup';

export interface StorageQuotaStatus {
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  usagePercent: number | null;
  persisted: boolean | null;
  warningActive: boolean;
  warningThresholdPercent: number;
}

/**
 * Inspects browser StorageManager quota and persistent storage status safely.
 */
export async function readStorageQuotaStatus(): Promise<StorageQuotaStatus> {
  const thresholdPercent = Math.round(STORAGE_QUOTA_WARNING_RATIO * 100);
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      supported: false,
      usageBytes: null,
      quotaBytes: null,
      usagePercent: null,
      persisted: null,
      warningActive: false,
      warningThresholdPercent: thresholdPercent,
    };
  }

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;

  try {
    if (typeof navigator.storage.estimate === 'function') {
      const estimate = await navigator.storage.estimate();
      usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
      quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null;
    }
  } catch {
    // Ignore estimate failure in restricted browser contexts
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    persisted = null;
  }

  const usagePercent =
    usageBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? Math.min(100, (usageBytes / quotaBytes) * 100)
      : null;

  return {
    supported: usageBytes !== null || quotaBytes !== null || persisted !== null,
    usageBytes,
    quotaBytes,
    usagePercent,
    persisted,
    warningActive: shouldShowStorageQuotaWarning(usageBytes, quotaBytes),
    warningThresholdPercent: thresholdPercent,
  };
}

/**
 * Requests browser Persistent Storage protection so local font projects are not
 * evicted automatically under storage pressure.
 */
export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  granted: boolean;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return { supported: false, granted: false };
  }

  try {
    const granted = await navigator.storage.persist();
    return { supported: true, granted: Boolean(granted) };
  } catch {
    return { supported: true, granted: false };
  }
}

/**
 * Pure helpers for daily official-stats cron batching (no network / no Next).
 */

export const OFFICIAL_SYNC_BATCH_SIZE = 25;
/** Skip connections synced more recently than this (idempotent daily runs). */
export const OFFICIAL_SYNC_MIN_AGE_MS = 20 * 60 * 60 * 1000;

export type OfficialSyncBatchRow = {
  id: string;
  is_active?: boolean | null;
  last_synced_at?: string | null;
  last_error?: string | null;
};

/**
 * Active rows due for sync, oldest last_synced_at first (nulls first), capped at batchSize.
 * Rows synced within minAgeMs are excluded (counted in skippedFresh).
 */
export function selectOfficialSyncBatch<T extends OfficialSyncBatchRow>(
  rows: T[],
  opts?: { nowMs?: number; batchSize?: number; minAgeMs?: number }
): { due: T[]; skippedFresh: number } {
  const nowMs = opts?.nowMs ?? Date.now();
  const batchSize = opts?.batchSize ?? OFFICIAL_SYNC_BATCH_SIZE;
  const minAgeMs = opts?.minAgeMs ?? OFFICIAL_SYNC_MIN_AGE_MS;

  const active = rows.filter((r) => r.is_active === true);
  let skippedFresh = 0;
  const due: T[] = [];

  for (const row of active) {
    const syncedAt = row.last_synced_at;
    if (syncedAt) {
      const ms = Date.parse(syncedAt);
      if (Number.isFinite(ms) && nowMs - ms < minAgeMs) {
        skippedFresh += 1;
        continue;
      }
    }
    due.push(row);
  }

  due.sort((a, b) => {
    const aMs = a.last_synced_at ? Date.parse(a.last_synced_at) : Number.NEGATIVE_INFINITY;
    const bMs = b.last_synced_at ? Date.parse(b.last_synced_at) : Number.NEGATIVE_INFINITY;
    const aSafe = Number.isFinite(aMs) ? aMs : Number.NEGATIVE_INFINITY;
    const bSafe = Number.isFinite(bMs) ? bMs : Number.NEGATIVE_INFINITY;
    if (aSafe !== bSafe) return aSafe - bSafe;
    return String(a.id).localeCompare(String(b.id));
  });

  return { due: due.slice(0, Math.max(0, batchSize)), skippedFresh };
}

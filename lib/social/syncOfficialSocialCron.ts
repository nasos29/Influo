/**
 * Daily official-stats cron: select + sync active creator social_connections.
 * Never logs tokens. No Gemini.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { syncCreatorOfficialStats } from "@/lib/social/syncOfficialStats";
import type { CreatorConnectionTokenRow } from "@/lib/social/creatorTokens";
import {
  OFFICIAL_SYNC_BATCH_SIZE,
  OFFICIAL_SYNC_MIN_AGE_MS,
  selectOfficialSyncBatch,
} from "@/lib/social/officialSyncBatch";

export {
  OFFICIAL_SYNC_BATCH_SIZE,
  OFFICIAL_SYNC_MIN_AGE_MS,
  selectOfficialSyncBatch,
} from "@/lib/social/officialSyncBatch";

/** Small pause between creators to avoid hammering Graph/Display APIs. */
export const OFFICIAL_SYNC_DELAY_MS = 250;

export type OfficialSyncConnectionRow = CreatorConnectionTokenRow & {
  last_synced_at?: string | null;
  username?: string | null;
  ig_user_id?: string | null;
  platform_user_id?: string | null;
  config_id?: string | null;
};

export type OfficialSyncCounts = {
  synced: number;
  needsReauth: number;
  failed: number;
  skippedFresh: number;
  considered: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Load due connections (batched), refresh tokens via syncCreatorOfficialStats,
 * return aggregate counts. Safe to run daily.
 */
export async function runOfficialSocialSync(
  supabaseAdmin: SupabaseClient,
  opts?: {
    nowMs?: number;
    batchSize?: number;
    minAgeMs?: number;
    delayMs?: number;
    /** Injected for tests — skip real sleep. */
    sleepFn?: (ms: number) => Promise<void>;
  }
): Promise<OfficialSyncCounts> {
  const nowMs = opts?.nowMs ?? Date.now();
  const batchSize = opts?.batchSize ?? OFFICIAL_SYNC_BATCH_SIZE;
  const minAgeMs = opts?.minAgeMs ?? OFFICIAL_SYNC_MIN_AGE_MS;
  const delayMs = opts?.delayMs ?? OFFICIAL_SYNC_DELAY_MS;
  const sleepFn = opts?.sleepFn ?? sleep;

  const counts: OfficialSyncCounts = {
    synced: 0,
    needsReauth: 0,
    failed: 0,
    skippedFresh: 0,
    considered: 0,
  };

  const { data, error } = await supabaseAdmin
    .from("social_connections")
    .select(
      "id, influencer_id, platform, encrypted_access_token, encrypted_refresh_token, token_expires_at, refresh_token_expires_at, granted_scopes, is_active, last_error, last_synced_at, username, ig_user_id, platform_user_id, config_id"
    )
    .eq("is_active", true)
    .in("platform", ["instagram", "tiktok", "youtube"]);

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data || []) as OfficialSyncConnectionRow[];
  const { due, skippedFresh } = selectOfficialSyncBatch(rows, { nowMs, batchSize, minAgeMs });
  counts.skippedFresh = skippedFresh;
  counts.considered = due.length;

  // Group by influencer so one syncCreatorOfficialStats call covers both platforms when both are due.
  const byInfluencer = new Map<string, OfficialSyncConnectionRow[]>();
  for (const row of due) {
    const id = String(row.influencer_id || "").trim();
    if (!id) continue;
    const list = byInfluencer.get(id) ?? [];
    list.push(row);
    byInfluencer.set(id, list);
  }

  let first = true;
  for (const [influencerId, conns] of byInfluencer) {
    if (!first) await sleepFn(delayMs);
    first = false;

    const platforms = conns
      .map((c) =>
        String(c.platform || "")
          .trim()
          .toLowerCase()
      )
      .filter(
        (p): p is "instagram" | "tiktok" | "youtube" =>
          p === "instagram" || p === "tiktok" || p === "youtube"
      );

    try {
      const result = await syncCreatorOfficialStats(supabaseAdmin, influencerId, {
        platforms: platforms.length ? platforms : undefined,
      });

      if (result.synced.length) {
        counts.synced += result.synced.length;
      }

      for (const skip of result.skipped) {
        const reason = String(skip.reason || "").toLowerCase();
        if (
          reason === "reauth_required" ||
          reason === "needs_reauth" ||
          reason.includes("reauth")
        ) {
          counts.needsReauth += 1;
        } else {
          counts.failed += 1;
        }
      }

      if (result.errors.length) {
        counts.failed += result.errors.length;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[sync-official-social] influencer sync failed", influencerId, message);
      counts.failed += conns.length;
    }
  }

  return counts;
}

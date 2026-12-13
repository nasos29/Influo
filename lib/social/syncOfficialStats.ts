/**
 * Sync official Instagram/TikTok/YouTube API stats into influencers.accounts.
 * Never calls Gemini. Never logs tokens.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { applyErFlags, type PenaltyPercentField } from "@/lib/engagementFlags";
import { enqueueTopPostsAndRunWorker } from "@/lib/enqueueCreatorMediaJobs";
import { insertFollowerSnapshot, totalFollowersFromAccounts } from "@/lib/parseFollowers";
import { revalidatePublicProfileById } from "@/lib/revalidatePublicProfile";
import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import {
  creatorPlatformLabel,
  type CreatorSocialPlatform,
} from "@/lib/social/creatorOAuth";
import {
  getValidCreatorAccessToken,
  type CreatorConnectionTokenRow,
} from "@/lib/social/creatorTokens";
import {
  fetchInstagramOfficialStats,
  fetchTikTokOfficialStats,
  fetchYouTubeOfficialStats,
  youtubeAccountFieldsFromStats,
  type OfficialStatsResult,
} from "@/lib/social/officialStats";
import type { TopPost } from "@/lib/topPosts";

function platformDisplayLabel(platform: CreatorSocialPlatform): string {
  return creatorPlatformLabel(platform);
}

const PENALTY_FIELDS: PenaltyPercentField[] = [
  "fake_follower_percent",
  "suspected_fake_percent",
  "fake_followers_percent",
  "quality_penalty_percent",
  "er_penalty_percent",
  "penalty_percent",
];

const SCRAPE_ONLY_KEEP_KEYS = [
  "engagement_hidden",
  "suspected_fake_penalty",
  "engagement_rate_raw",
  "fake_follower_percent",
  "suspected_fake_percent",
  "fake_followers_percent",
  "quality_penalty_percent",
  "er_penalty_percent",
  "penalty_percent",
  "engagement_display_hidden",
  "is_private",
] as const;

type AccountEntry = {
  platform?: string | null;
  username?: string | null;
  followers?: string | number | null;
  engagement_rate?: string | number | null;
  avg_likes?: string | number | null;
  avg_comments?: string | number | null;
  posts_count?: number | null;
  avg_views?: number | null;
  top_posts?: TopPost[];
  oauth_connected?: boolean;
  stats_source?: string;
  stats_synced_at?: string;
  [key: string]: unknown;
};

type ConnectionRow = CreatorConnectionTokenRow & {
  username?: string | null;
  ig_user_id?: string | null;
  platform_user_id?: string | null;
  config_id?: string | null;
};

function platformsMatch(a: string | null | undefined, b: string): boolean {
  return String(a || "")
    .trim()
    .toLowerCase() === b.trim().toLowerCase();
}

function keepScrapeOnlyFlags(existing: AccountEntry | undefined): Partial<AccountEntry> {
  if (!existing) return {};
  const out: Partial<AccountEntry> = {};
  for (const key of SCRAPE_ONLY_KEEP_KEYS) {
    if (key in existing) out[key] = existing[key];
  }
  return out;
}

function applyOfficialToAccount(
  existing: AccountEntry | undefined,
  platform: CreatorSocialPlatform,
  stats: OfficialStatsResult,
  syncedAt: string
): AccountEntry {
  const scrapeFlags = keepScrapeOnlyFlags(existing);
  const username =
    normalizeAccountUsername(platform, stats.username || existing?.username || "") ||
    existing?.username ||
    "";

  const penaltyFromScrape: Partial<Record<PenaltyPercentField, number | null>> = {};
  for (const k of PENALTY_FIELDS) {
    const v = (scrapeFlags as Record<string, unknown>)[k];
    penaltyFromScrape[k] = typeof v === "number" ? v : v == null ? null : Number(v) || null;
  }

  const baseMetrics = {
    followers: stats.followers,
    engagement_rate: stats.engagement_rate,
    avg_likes: stats.avg_likes,
    avg_comments: stats.avg_comments,
    posts_count: stats.posts_count,
    avg_views: stats.avg_views ?? null,
    suspected_fake_penalty: scrapeFlags.suspected_fake_penalty === true,
    engagement_hidden: scrapeFlags.engagement_hidden === true,
    engagement_rate_raw: scrapeFlags.engagement_rate_raw as string | undefined,
    ...penaltyFromScrape,
    top_posts: stats.top_posts,
  };

  const flagged = applyErFlags(baseMetrics, platform);
  const flaggedRec = flagged as typeof flagged & Partial<Record<PenaltyPercentField, number | null>>;

  const next: AccountEntry = {
    ...existing,
    ...scrapeFlags,
    platform: existing?.platform || platformDisplayLabel(platform),
    username,
    followers: flagged.followers,
    engagement_rate: flagged.engagement_rate,
    avg_likes: flagged.avg_likes,
    ...(flagged.avg_comments != null ? { avg_comments: flagged.avg_comments } : {}),
    ...(flagged.posts_count != null ? { posts_count: flagged.posts_count } : {}),
    avg_views:
      flagged.avg_views != null && flagged.avg_views > 0 ? flagged.avg_views : null,
    er_suspicious: flagged.er_suspicious === true,
    er_flag_reason: flagged.er_flag_reason ?? null,
    engagement_hidden: flagged.engagement_hidden === true,
    suspected_fake_penalty: flagged.suspected_fake_penalty === true,
    engagement_rate_raw: flagged.engagement_rate_raw ?? null,
    ...Object.fromEntries(PENALTY_FIELDS.map((k) => [k, flaggedRec[k] ?? null])),
    ...(flagged.top_posts !== undefined ? { top_posts: flagged.top_posts } : {}),
    stats_source: "official",
    stats_synced_at: syncedAt,
    oauth_connected: true,
  };

  if (scrapeFlags.engagement_display_hidden === true) {
    next.engagement_display_hidden = true;
  }

  if (platform === "youtube") {
    Object.assign(next, youtubeAccountFieldsFromStats(stats));
  }

  return next;
}

async function updateConnectionSyncMeta(
  supabaseAdmin: SupabaseClient,
  connectionId: string,
  patch: { last_synced_at?: string | null; last_error?: string | null }
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("social_connections")
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq("id", connectionId);
  if (error) {
    console.error("[syncOfficialStats] connection meta update failed", error.message);
  }
}

async function fetchOfficialStatsForPlatform(
  platform: CreatorSocialPlatform,
  raw: ConnectionRow,
  accessToken: string
): Promise<
  | { ok: true; stats: OfficialStatsResult }
  | { ok: false; error: string }
  | { ok: false; skip: true; reason: string }
> {
  if (platform === "instagram") {
    const igUserId = String(raw.ig_user_id || "").trim();
    if (!igUserId) return { ok: false, skip: true, reason: "missing_ig_user_id" };
    return fetchInstagramOfficialStats({
      igUserId,
      accessToken,
      configId: raw.config_id,
    });
  }
  if (platform === "youtube") {
    return fetchYouTubeOfficialStats({
      accessToken,
      username: raw.username,
      grantedScopes: raw.granted_scopes,
    });
  }
  return fetchTikTokOfficialStats({
    accessToken,
    username: raw.username,
  });
}

type ConnectionSyncOutcome =
  | { kind: "unsupported"; platform: string }
  | { kind: "skipped"; platform: CreatorSocialPlatform; reason: string }
  | { kind: "error"; platform: CreatorSocialPlatform; error: string }
  | {
      kind: "synced";
      platform: CreatorSocialPlatform;
      stats: OfficialStatsResult;
    };

async function syncOneOfficialConnection(
  supabaseAdmin: SupabaseClient,
  raw: ConnectionRow,
  syncedAt: string
): Promise<ConnectionSyncOutcome> {
  const platform = String(raw.platform || "")
    .trim()
    .toLowerCase() as CreatorSocialPlatform;
  if (platform !== "instagram" && platform !== "tiktok" && platform !== "youtube") {
    return { kind: "unsupported", platform: String(raw.platform) };
  }

  const token = await getValidCreatorAccessToken(raw);
  if (!token.ok) {
    return { kind: "skipped", platform, reason: token.reason || "needs_reauth" };
  }

  const fetchResult = await fetchOfficialStatsForPlatform(platform, raw, token.accessToken);
  if (!fetchResult.ok) {
    if ("skip" in fetchResult) {
      await updateConnectionSyncMeta(supabaseAdmin, raw.id, {
        last_error: fetchResult.reason,
      });
      return { kind: "skipped", platform, reason: fetchResult.reason };
    }
    await updateConnectionSyncMeta(supabaseAdmin, raw.id, {
      last_error: fetchResult.error.slice(0, 200),
    });
    return { kind: "error", platform, error: fetchResult.error };
  }

  await updateConnectionSyncMeta(supabaseAdmin, raw.id, {
    last_synced_at: syncedAt,
    last_error: null,
  });
  return { kind: "synced", platform, stats: fetchResult.stats };
}

export type SyncOfficialStatsResult = {
  ok: boolean;
  synced: CreatorSocialPlatform[];
  skipped: Array<{ platform: string; reason: string }>;
  errors: string[];
};

/**
 * Fetch official API stats for active creator connections and write into accounts.
 */
export async function syncCreatorOfficialStats(
  supabaseAdmin: SupabaseClient,
  influencerId: string,
  opts?: { platforms?: CreatorSocialPlatform[] }
): Promise<SyncOfficialStatsResult> {
  const id = String(influencerId || "").trim();
  const result: SyncOfficialStatsResult = {
    ok: true,
    synced: [],
    skipped: [],
    errors: [],
  };
  if (!id) {
    result.ok = false;
    result.errors.push("missing_influencer_id");
    return result;
  }

  let connQuery = supabaseAdmin
    .from("social_connections")
    .select(
      "id, influencer_id, platform, encrypted_access_token, encrypted_refresh_token, token_expires_at, refresh_token_expires_at, granted_scopes, is_active, last_error, username, ig_user_id, platform_user_id, config_id"
    )
    .eq("influencer_id", id)
    .eq("is_active", true);

  if (opts?.platforms?.length) {
    connQuery = connQuery.in("platform", opts.platforms);
  }

  const { data: connections, error: connErr } = await connQuery;
  if (connErr) {
    result.ok = false;
    result.errors.push(connErr.message);
    return result;
  }
  if (!connections?.length) {
    return result;
  }

  const { data: inf, error: infErr } = await supabaseAdmin
    .from("influencers")
    .select(
      "id, accounts, audience_male_percent, audience_female_percent, audience_top_age, analytics_verified, analytics_verified_at, hidden_videos"
    )
    .eq("id", id)
    .maybeSingle();

  if (infErr || !inf) {
    result.ok = false;
    result.errors.push(infErr?.message || "influencer_not_found");
    return result;
  }

  const accounts: AccountEntry[] = Array.isArray(inf.accounts)
    ? (inf.accounts as AccountEntry[]).map((a) =>
        a && typeof a === "object" ? { ...a } : {}
      )
    : [];

  let anyAccountWrite = false;
  let audiencePatch: {
    audience_male_percent?: number;
    audience_female_percent?: number;
    audience_top_age?: string;
    analytics_verified?: boolean;
    analytics_verified_at?: string;
  } | null = null;
  const syncedAt = new Date().toISOString();

  const outcomes = await Promise.all(
    (connections as ConnectionRow[]).map((raw) =>
      syncOneOfficialConnection(supabaseAdmin, raw, syncedAt)
    )
  );

  // Apply in connection order so audience patch / account writes stay deterministic.
  for (const outcome of outcomes) {
    if (outcome.kind === "unsupported") {
      result.skipped.push({ platform: outcome.platform, reason: "unsupported_platform" });
      continue;
    }
    if (outcome.kind === "skipped") {
      result.skipped.push({ platform: outcome.platform, reason: outcome.reason });
      continue;
    }
    if (outcome.kind === "error") {
      result.errors.push(`${outcome.platform}: ${outcome.error}`);
      continue;
    }

    const { platform, stats } = outcome;
    const idx = accounts.findIndex((a) => platformsMatch(a.platform, platform));
    const existing = idx >= 0 ? accounts[idx] : undefined;
    const next = applyOfficialToAccount(existing, platform, stats, syncedAt);
    if (idx >= 0) accounts[idx] = next;
    else accounts.push(next);
    anyAccountWrite = true;
    result.synced.push(platform);

    if ((platform === "instagram" || platform === "youtube") && stats.audience) {
      audiencePatch = {
        audience_male_percent: stats.audience.malePercent,
        audience_female_percent: stats.audience.femalePercent,
        audience_top_age: stats.audience.topAge,
        analytics_verified: true,
      };
      if (!inf.analytics_verified_at) {
        audiencePatch.analytics_verified_at = syncedAt;
      }
    }
  }

  if (!anyAccountWrite) {
    result.ok = result.errors.length === 0;
    return result;
  }

  const updatePayload: Record<string, unknown> = {
    accounts,
    ...(audiencePatch || {}),
  };

  const { error: upErr } = await supabaseAdmin
    .from("influencers")
    .update(updatePayload)
    .eq("id", id);

  if (upErr) {
    result.ok = false;
    result.errors.push(upErr.message);
    return result;
  }

  const hiddenVideos = (inf as { hidden_videos?: unknown }).hidden_videos;
  const accountsForJobs = accounts.map((a) => ({
    ...a,
    platform: a.platform ?? undefined,
    username: a.username ?? undefined,
  }));

  await enqueueTopPostsAndRunWorker(supabaseAdmin, id, accountsForJobs, hiddenVideos).catch(
    (err) => {
      console.error("[syncOfficialStats] enqueue top posts", err);
    }
  );

  await revalidatePublicProfileById(supabaseAdmin, id).catch((err) => {
    console.error("[syncOfficialStats] revalidate", err);
  });

  if (totalFollowersFromAccounts(accountsForJobs) > 0) {
    await insertFollowerSnapshot(supabaseAdmin, id, accountsForJobs).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      if (!/relation|table|does not exist/i.test(message)) {
        console.error("[syncOfficialStats] follower snapshot", message);
      }
    });
  }

  result.ok = result.errors.length === 0;
  return result;
}

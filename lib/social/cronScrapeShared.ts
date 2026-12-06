/**
 * Shared helpers for Oracle scrape cron routes
 * (approve-new-influencers + social-refresh-batch).
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { copyAuditprErExtras } from "@/lib/engagementFlags";
import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import type {
  InstagramOverrides,
  TikTokOverrides,
  YouTubeOverrides,
} from "@/lib/refreshSocialStats";
import {
  appendSocialRefreshLog,
  finishSocialRefreshRun,
  isSessionDeadError,
} from "@/lib/socialRefreshLogs";
import type { ScrapeSkipConnection } from "@/lib/social/skipOfficialScrape";
import { getServerSupabaseUrl } from "@/lib/supabaseServerUrl";
import { sanitizeTopPosts } from "@/lib/topPosts";

export const supabaseAdmin = createClient(
  getServerSupabaseUrl(),
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

export function assertCronAuth(request: NextRequest): NextResponse | null {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 401 });
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export type ScrapedAccount = {
  platform?: string;
  username?: string;
  ok?: boolean;
  followers?: string;
  engagement_rate?: string;
  avg_likes?: string;
  posts_count?: number;
  avg_views?: number | null;
  suspected_fake_penalty?: boolean;
  engagement_hidden?: boolean;
  engagement_rate_raw?: string;
  fake_follower_percent?: number | string;
  suspected_fake_percent?: number | string;
  fake_followers_percent?: number | string;
  quality_penalty_percent?: number | string;
  er_penalty_percent?: number | string;
  penalty_percent?: number | string;
  /** Present only when Auditpr included top_posts in the metrics JSON already fetched. */
  top_posts?: unknown;
  error?: string;
};

export async function loadConnectionsByInfluencerIds(
  influencerIds: string[],
  client: SupabaseClient = supabaseAdmin
): Promise<Map<string, ScrapeSkipConnection[]>> {
  const map = new Map<string, ScrapeSkipConnection[]>();
  const chunkSize = 200;
  for (let i = 0; i < influencerIds.length; i += chunkSize) {
    const chunk = influencerIds.slice(i, i + chunkSize);
    if (!chunk.length) continue;
    const { data, error } = await client
      .from("social_connections")
      .select("influencer_id, platform, is_active, last_error")
      .in("influencer_id", chunk)
      .in("platform", ["instagram", "tiktok", "youtube"]);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const id = String((row as { influencer_id?: string }).influencer_id || "");
      if (!id) continue;
      const list = map.get(id) ?? [];
      list.push({
        platform: (row as { platform?: string }).platform,
        is_active: (row as { is_active?: boolean }).is_active,
        last_error: (row as { last_error?: string | null }).last_error,
      });
      map.set(id, list);
    }
  }
  return map;
}

export async function incrementRunCounters(
  runId: string,
  field: "influencers_ok" | "influencers_unapproved",
  client: SupabaseClient = supabaseAdmin
) {
  const { data, error } = await client
    .from("social_refresh_runs")
    .select(field)
    .eq("id", runId)
    .single();
  if (error || !data) return;
  const current = Number((data as Record<string, unknown>)[field] ?? 0);
  await client
    .from("social_refresh_runs")
    .update({ [field]: current + 1 })
    .eq("id", runId);
}

type CronActionBody = {
  run_id?: unknown;
  level?: unknown;
  influencer_id?: unknown;
  influencer_name?: unknown;
  platform?: unknown;
  username?: unknown;
  event?: unknown;
  message?: unknown;
  influencers_ok?: unknown;
  influencers_unapproved?: unknown;
};

export async function handleCronLogAction(body: CronActionBody): Promise<NextResponse> {
  const runId = String(body?.run_id || "").trim();
  if (!runId) return NextResponse.json({ error: "run_id required" }, { status: 400 });
  await appendSocialRefreshLog(supabaseAdmin, {
    run_id: runId,
    level: body?.level === "error" || body?.level === "warn" ? body.level : "info",
    influencer_id: body?.influencer_id ? String(body.influencer_id) : null,
    influencer_name: body?.influencer_name ? String(body.influencer_name) : null,
    platform: body?.platform ? String(body.platform) : null,
    username: body?.username ? String(body.username) : null,
    event: String(body?.event || "note"),
    message: String(body?.message || ""),
  });
  return NextResponse.json({ ok: true });
}

export async function handleCronAbortAction(
  body: CronActionBody,
  defaultMessage: string
): Promise<NextResponse> {
  const runId = String(body?.run_id || "").trim();
  if (!runId) return NextResponse.json({ error: "run_id required" }, { status: 400 });
  const message = String(body?.message || defaultMessage);
  await appendSocialRefreshLog(supabaseAdmin, {
    run_id: runId,
    level: "error",
    platform: body?.platform ? String(body.platform) : null,
    username: body?.username ? String(body.username) : null,
    influencer_id: body?.influencer_id ? String(body.influencer_id) : null,
    influencer_name: body?.influencer_name ? String(body.influencer_name) : null,
    event: "session_dead",
    message,
  });
  await finishSocialRefreshRun(supabaseAdmin, runId, { status: "aborted", message });
  return NextResponse.json({ ok: true, aborted: true });
}

/** Completes a run from a finish action body. Returns a 400 response when run_id is missing. */
export async function finishCronRunFromBody(
  body: CronActionBody,
  defaultMessage: string
): Promise<{ ok: true } | { error: NextResponse }> {
  const runId = String(body?.run_id || "").trim();
  if (!runId) return { error: NextResponse.json({ error: "run_id required" }, { status: 400 }) };
  await appendSocialRefreshLog(supabaseAdmin, {
    run_id: runId,
    event: "run_finished",
    message: String(body?.message || defaultMessage),
  });
  await finishSocialRefreshRun(supabaseAdmin, runId, {
    status: "completed",
    influencers_ok: Number(body?.influencers_ok ?? 0),
    influencers_unapproved: Number(body?.influencers_unapproved ?? 0),
    message: String(body?.message || "Completed"),
  });
  return { ok: true };
}

/** Returns an aborted response when any account reports a dead session; otherwise null. */
export async function abortRunIfSessionDead(opts: {
  runId: string;
  influencerId: string;
  influencerName: string;
  accounts: ScrapedAccount[];
}): Promise<NextResponse | null> {
  const sessionErrors = opts.accounts
    .filter((a) => !a.ok && isSessionDeadError(String(a.error || "")))
    .map((a) => `${a.platform} @${a.username}: ${a.error}`);
  if (!sessionErrors.length) return null;
  const message = `Session died while scraping ${opts.influencerName}: ${sessionErrors.join(" | ")}`;
  await appendSocialRefreshLog(supabaseAdmin, {
    run_id: opts.runId,
    level: "error",
    influencer_id: opts.influencerId,
    influencer_name: opts.influencerName,
    event: "session_dead",
    message,
  });
  await finishSocialRefreshRun(supabaseAdmin, opts.runId, { status: "aborted", message });
  return NextResponse.json({ ok: false, aborted: true, session_dead: true, message });
}

export function buildPlatformOverridesFromScrapedAccounts(accounts: ScrapedAccount[]): {
  instagramOverrides: InstagramOverrides;
  tiktokOverrides: TikTokOverrides;
  youtubeOverrides: YouTubeOverrides;
} {
  const instagramOverrides: InstagramOverrides = {};
  const tiktokOverrides: TikTokOverrides = {};
  const youtubeOverrides: YouTubeOverrides = {};
  for (const acc of accounts) {
    const platform = String(acc.platform || "").toLowerCase();
    // Normalize scraped/incoming usernames for override keys; short links stay
    // unresolved and will not match a clean stored handle (so we never overwrite it).
    const username = normalizeAccountUsername(platform, String(acc.username || ""))
      .replace(/^@+/, "")
      .trim();
    if (!username || !acc.ok) continue;
    const metrics = {
      followers: String(acc.followers || ""),
      engagement_rate: String(acc.engagement_rate || "N/A"),
      avg_likes: String(acc.avg_likes || "0"),
      ...(acc.posts_count != null ? { posts_count: Number(acc.posts_count) } : {}),
      ...(acc.avg_views != null && Number(acc.avg_views) > 0 ? { avg_views: Number(acc.avg_views) } : {}),
      ...copyAuditprErExtras(acc),
      ...(Object.hasOwn(acc, "top_posts")
        ? { top_posts: sanitizeTopPosts(acc.top_posts) }
        : {}),
    };
    if (platform === "instagram") instagramOverrides[username] = metrics;
    else if (platform === "tiktok") tiktokOverrides[username] = metrics;
    else if (platform === "youtube") youtubeOverrides[username] = metrics;
  }
  return { instagramOverrides, tiktokOverrides, youtubeOverrides };
}

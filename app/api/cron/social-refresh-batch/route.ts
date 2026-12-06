/**
 * Oracle 15-day social refresh worker API.
 * Scraping happens on the VM against localhost AuditPro — this route only
 * lists influencers, persists stats, unapproves profile errors, and stores logs.
 *
 * AuditPro contract (do not change): POST with Authorization Bearer CRON_SECRET.
 * Actions: start → { run, influencers, purged, skip_gemini? }; apply → { ok, result },
 * { ok:true, pending_recheck }, or { ok:false, unapproved|aborted, ... }; also log, abort, finish.
 * Supabase access is server-side service role only, so column/RLS locks on
 * anon and authenticated do not apply here.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { copyAuditprErExtras } from '@/lib/engagementFlags';
import { flushStatsUpdatedViaZoho, maybeSendStatsEmail } from '@/lib/statsUpdateEmail';
import { doRefreshSocialStats, type InstagramOverrides, type TikTokOverrides, type YouTubeOverrides } from '@/lib/refreshSocialStats';
import { revalidatePublicProfileById } from '@/lib/revalidatePublicProfile';
import { sanitizeTopPosts } from '@/lib/topPosts';
import {
  appendSocialRefreshLog,
  createSocialRefreshRun,
  finishSocialRefreshRun,
  isSessionDeadError,
  purgeOldSocialRefreshLogs,
} from '@/lib/socialRefreshLogs';
import { handleMissingAccountNoticesForAccounts } from '@/lib/missingAccountEmail';
import { GEMINI_PAUSED_MSG, isGeminiPaused } from '@/lib/geminiPause';
import { isSkipGeminiRequest } from '@/lib/skipGeminiRequest';
import { getServerSupabaseUrl } from "@/lib/supabaseServerUrl";
import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import {
  partitionScrapeAccounts,
  socialAccountsWithOfficialMeta,
} from '@/lib/social/scrapeAccountFilter';
import type { ScrapeSkipConnection } from '@/lib/social/skipOfficialScrape';

export const maxDuration = 60;

const supabaseAdmin = createClient(getServerSupabaseUrl(),
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

function assertCronAuth(request: NextRequest): NextResponse | null {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 401 });
  }
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

type ScrapedAccount = {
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

async function loadConnectionsByInfluencerIds(
  influencerIds: string[]
): Promise<Map<string, ScrapeSkipConnection[]>> {
  const map = new Map<string, ScrapeSkipConnection[]>();
  const chunkSize = 200;
  for (let i = 0; i < influencerIds.length; i += chunkSize) {
    const chunk = influencerIds.slice(i, i + chunkSize);
    if (!chunk.length) continue;
    const { data, error } = await supabaseAdmin
      .from('social_connections')
      .select('influencer_id, platform, is_active, last_error')
      .in('influencer_id', chunk)
      .in('platform', ['instagram', 'tiktok']);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const id = String((row as { influencer_id?: string }).influencer_id || '');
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

async function listAllInfluencersWithSocials(): Promise<{
  influencers: {
    id: string;
    display_name: string;
    approved: boolean;
    accounts: { platform: string; username: string }[];
    /** 0–2: has service packages and/or skills (used only to order the capped trial run). */
    extras_score: number;
  }[];
  skipped_official: number;
}> {
  const pageSize = 1000;
  type Candidate = {
    id: string;
    display_name: string;
    approved: boolean;
    accountsMeta: ReturnType<typeof socialAccountsWithOfficialMeta>;
    extras_score: number;
  };
  const candidates: Candidate[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseAdmin
      .from('influencers')
      .select('id, display_name, approved, accounts, skills, service_packages')
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    for (const row of rows) {
      const accountsMeta = socialAccountsWithOfficialMeta(row.accounts);
      if (!accountsMeta.length) continue;
      candidates.push({
        id: String(row.id),
        display_name: row.display_name || String(row.id),
        approved: !!row.approved,
        accountsMeta,
        extras_score:
          (Array.isArray(row.service_packages) && row.service_packages.length > 0 ? 1 : 0) +
          (Array.isArray(row.skills) && row.skills.length > 0 ? 1 : 0),
      });
    }
    if (rows.length < pageSize) break;
  }

  const connectionsById = await loadConnectionsByInfluencerIds(candidates.map((c) => c.id));
  const influencers: {
    id: string;
    display_name: string;
    approved: boolean;
    accounts: { platform: string; username: string }[];
    extras_score: number;
  }[] = [];
  let skipped_official = 0;

  for (const c of candidates) {
    const partitioned = partitionScrapeAccounts(c.accountsMeta, connectionsById.get(c.id) || []);
    if (partitioned.fullyOfficial) {
      // Fresh official coverage — do not scrape, unapprove, or email.
      skipped_official += 1;
      continue;
    }
    if (!partitioned.scrape.length) continue;
    influencers.push({
      id: c.id,
      display_name: c.display_name,
      approved: c.approved,
      accounts: partitioned.scrape,
      extras_score: c.extras_score,
    });
  }

  return { influencers, skipped_official };
}

/**
 * Optional trial cap: SOCIAL_REFRESH_MAX_TOTAL=N limits the bulk refresh to N
 * influencers in total (approved first). Once one LIMITED run has started in
 * the last 7 days, further starts return paused until the env var is removed.
 */
const LIMITED_MARKER = 'LIMITED trial run';

function refreshMaxTotal(): number | null {
  const n = Number(String(process.env.SOCIAL_REFRESH_MAX_TOTAL || '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function limitedRunAlreadyStarted(): Promise<boolean> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from('social_refresh_logs')
    .select('id')
    .eq('event', 'run_started')
    .like('message', `${LIMITED_MARKER}%`)
    .gte('created_at', since)
    .limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

async function incrementRunCounters(
  runId: string,
  field: 'influencers_ok' | 'influencers_unapproved'
) {
  const { data, error } = await supabaseAdmin
    .from('social_refresh_runs')
    .select(field)
    .eq('id', runId)
    .single();
  if (error || !data) return;
  const current = Number((data as Record<string, unknown>)[field] ?? 0);
  await supabaseAdmin
    .from('social_refresh_runs')
    .update({ [field]: current + 1 })
    .eq('id', runId);
}

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  try {
    const listed = await listAllInfluencersWithSocials();
    const influencers = listed.influencers.map(({ extras_score: _extras, ...rest }) => rest);
    return NextResponse.json({
      influencers,
      count: influencers.length,
      skipped_official: listed.skipped_official,
      auditpr: 'oracle-localhost',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'start') {
      if (isGeminiPaused()) {
        console.log('[social-refresh-batch] ' + GEMINI_PAUSED_MSG);
        return NextResponse.json({ run: null, influencers: [], purged: 0, paused: true, message: GEMINI_PAUSED_MSG });
      }
      const skipGemini = isSkipGeminiRequest(body);
      if (skipGemini) {
        console.log('[social-refresh-batch] skip_gemini in request — stats-only batch (no audit refresh).');
      }
      const cap = refreshMaxTotal();
      if (cap && (await limitedRunAlreadyStarted())) {
        const message = `Bulk refresh capped (SOCIAL_REFRESH_MAX_TOTAL=${cap}) and the trial run already happened; waiting for the cap to be lifted.`;
        console.log('[social-refresh-batch] ' + message);
        return NextResponse.json({ run: null, influencers: [], purged: 0, paused: true, message });
      }
      const listed = await listAllInfluencersWithSocials();
      const all = listed.influencers;
      const influencers = cap
        ? [
            ...all.filter((i) => i.approved).sort((a, b) => b.extras_score - a.extras_score),
            ...all.filter((i) => !i.approved),
          ].slice(0, cap)
        : all;
      if (influencers.length === 0) {
        return NextResponse.json({
          run: null,
          influencers: [],
          purged: 0,
          idle: true,
          skipped_official: listed.skipped_official,
        });
      }
      const purged = await purgeOldSocialRefreshLogs(supabaseAdmin);
      const run = await createSocialRefreshRun(supabaseAdmin, influencers.length);
      const statsOnlyNote = skipGemini ? ' skip_gemini (stats only, no audit refresh).' : '';
      const officialNote =
        listed.skipped_official > 0
          ? ` Skipped ${listed.skipped_official} fully official (fresh OAuth stats).`
          : '';
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: run.id,
        event: 'run_started',
        message: cap
          ? `${LIMITED_MARKER}: ${influencers.length} of ${all.length} influencers (SOCIAL_REFRESH_MAX_TOTAL=${cap}). Purged ${purged} old run(s) (>45 days).${statsOnlyNote}${officialNote}`
          : `Oracle batch started for ${influencers.length} influencers. Purged ${purged} old run(s) (>45 days).${statsOnlyNote}${officialNote}`,
      });
      // Keep the AuditPro payload shape unchanged.
      const payload = influencers.map(({ extras_score: _extras, ...rest }) => rest);
      return NextResponse.json({
        run,
        influencers: payload,
        purged,
        skipped_official: listed.skipped_official,
        ...(skipGemini ? { skip_gemini: true, message: 'skip_gemini (stats only, no audit refresh).' } : {}),
      });
    }

    if (action === 'log') {
      const runId = String(body?.run_id || '').trim();
      if (!runId) return NextResponse.json({ error: 'run_id required' }, { status: 400 });
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: runId,
        level: body?.level === 'error' || body?.level === 'warn' ? body.level : 'info',
        influencer_id: body?.influencer_id ? String(body.influencer_id) : null,
        influencer_name: body?.influencer_name ? String(body.influencer_name) : null,
        platform: body?.platform ? String(body.platform) : null,
        username: body?.username ? String(body.username) : null,
        event: String(body?.event || 'note'),
        message: String(body?.message || ''),
      });
      return NextResponse.json({ ok: true });
    }

    if (action === 'abort') {
      const runId = String(body?.run_id || '').trim();
      if (!runId) return NextResponse.json({ error: 'run_id required' }, { status: 400 });
      const message = String(body?.message || 'Instagram/TikTok session stopped working. Batch aborted.');
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: runId,
        level: 'error',
        platform: body?.platform ? String(body.platform) : null,
        username: body?.username ? String(body.username) : null,
        influencer_id: body?.influencer_id ? String(body.influencer_id) : null,
        influencer_name: body?.influencer_name ? String(body.influencer_name) : null,
        event: 'session_dead',
        message,
      });
      await finishSocialRefreshRun(supabaseAdmin, runId, {
        status: 'aborted',
        message,
      });
      return NextResponse.json({ ok: true, aborted: true });
    }

    if (action === 'finish') {
      const runId = String(body?.run_id || '').trim();
      if (!runId) return NextResponse.json({ error: 'run_id required' }, { status: 400 });
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: runId,
        event: 'run_finished',
        message: String(body?.message || 'Oracle batch finished.'),
      });
      await finishSocialRefreshRun(supabaseAdmin, runId, {
        status: 'completed',
        influencers_ok: Number(body?.influencers_ok ?? 0),
        influencers_unapproved: Number(body?.influencers_unapproved ?? 0),
        message: String(body?.message || 'Completed'),
      });
      const statsZoho = await flushStatsUpdatedViaZoho().catch((err) => ({
        ok: false as const,
        queued: 0,
        via: 'error' as const,
        error: err instanceof Error ? err.message : String(err),
      }));
      if (statsZoho.queued > 0 || statsZoho.via === 'error') {
        console.log('[social-refresh-batch] stats zoho flush', statsZoho);
      }
      return NextResponse.json({ ok: true, statsZoho });
    }

    if (action === 'apply') {
      const runId = String(body?.run_id || '').trim();
      const influencerId = String(body?.influencer_id || '').trim();
      const influencerName = String(body?.influencer_name || influencerId);
      const accounts = (Array.isArray(body?.accounts) ? body.accounts : []) as ScrapedAccount[];
      if (!runId || !influencerId) {
        return NextResponse.json({ error: 'run_id and influencer_id required' }, { status: 400 });
      }

      const sessionErrors = accounts
        .filter((a) => !a.ok && isSessionDeadError(String(a.error || '')))
        .map((a) => `${a.platform} @${a.username}: ${a.error}`);
      if (sessionErrors.length) {
        const message = `Session died while scraping ${influencerName}: ${sessionErrors.join(' | ')}`;
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          level: 'error',
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'session_dead',
          message,
        });
        await finishSocialRefreshRun(supabaseAdmin, runId, {
          status: 'aborted',
          message,
        });
        return NextResponse.json({ ok: false, aborted: true, session_dead: true, message });
      }

      await handleMissingAccountNoticesForAccounts(supabaseAdmin, influencerId, influencerName, accounts).catch(
        (err) => console.warn('[social-refresh-batch] missing account mail', err instanceof Error ? err.message : err)
      );

      const profileErrors = accounts.filter((a) => !a.ok);
      const successCount = accounts.filter((a) => a.ok).length;
      const isRecheck = body?.recheck === true;
      const isRecheckFinal = body?.recheck_final === true;
      const recheckAttempt = Number(body?.recheck_attempt) || 0;
      if (profileErrors.length) {
        const detail = profileErrors
          .map((a) => `${a.platform} @${a.username}: ${a.error || 'error'}`)
          .join(' | ');
        if (successCount > 0) {
          await appendSocialRefreshLog(supabaseAdmin, {
            run_id: runId,
            level: 'warn',
            influencer_id: influencerId,
            influencer_name: influencerName,
            event: 'profile_failed',
            message: `Partial social refresh failure for ${influencerName}: ${detail}`,
          });
          for (const acc of profileErrors) {
            await appendSocialRefreshLog(supabaseAdmin, {
              run_id: runId,
              level: 'error',
              influencer_id: influencerId,
              influencer_name: influencerName,
              platform: acc.platform || null,
              username: acc.username || null,
              event: 'profile_failed',
              message: String(acc.error || 'Unknown profile error'),
            });
          }
          if (isRecheck) {
            await appendSocialRefreshLog(supabaseAdmin, {
              run_id: runId,
              influencer_id: influencerId,
              influencer_name: influencerName,
              event: 'recheck_passed',
              message: `Recheck attempt ${recheckAttempt} passed for ${influencerName}.`,
            });
          }
          return NextResponse.json({
            ok: true,
            partial: true,
            profile_failed: true,
            errors: profileErrors.map((a) => a.error),
          });
        } else {
          // All profiles failed: defer unapprove until the final recheck round.
          if (!isRecheckFinal) {
            await appendSocialRefreshLog(supabaseAdmin, {
              run_id: runId,
              level: 'warn',
              influencer_id: influencerId,
              influencer_name: influencerName,
              event: isRecheck ? 'recheck_failed' : 'pending_recheck',
              message: isRecheck
                ? `Recheck attempt ${recheckAttempt} failed for ${influencerName}: ${detail}`
                : `Pending recheck for ${influencerName}: ${detail}`,
            });
            for (const acc of profileErrors) {
              await appendSocialRefreshLog(supabaseAdmin, {
                run_id: runId,
                level: 'error',
                influencer_id: influencerId,
                influencer_name: influencerName,
                platform: acc.platform || null,
                username: acc.username || null,
                event: 'profile_error',
                message: String(acc.error || 'Unknown profile error'),
              });
            }
            return NextResponse.json({
              ok: true,
              pending_recheck: true,
              errors: profileErrors.map((a) => a.error),
            });
          }
          if (influencerName.trim().toLowerCase() === 'test') {
            await appendSocialRefreshLog(supabaseAdmin, {
              run_id: runId,
              level: 'warn',
              influencer_id: influencerId,
              influencer_name: influencerName,
              event: 'unapprove_skipped',
              message: `Skipped unapprove for ${influencerName} after ${recheckAttempt} failed rechecks (test account). ${detail}`,
            });
            for (const acc of profileErrors) {
              await appendSocialRefreshLog(supabaseAdmin, {
                run_id: runId,
                level: 'error',
                influencer_id: influencerId,
                influencer_name: influencerName,
                platform: acc.platform || null,
                username: acc.username || null,
                event: 'profile_error',
                message: String(acc.error || 'Unknown profile error'),
              });
            }
            return NextResponse.json({
              ok: true,
              unapprove_skipped: true,
              errors: profileErrors.map((a) => a.error),
            });
          }
          const { error: unapproveErr } = await supabaseAdmin
            .from('influencers')
            .update({ approved: false })
            .eq('id', influencerId);
          await appendSocialRefreshLog(supabaseAdmin, {
            run_id: runId,
            level: 'error',
            influencer_id: influencerId,
            influencer_name: influencerName,
            event: 'unapproved',
            message: unapproveErr
              ? `Failed to unapprove ${influencerName}: ${unapproveErr.message}. Profile errors: ${detail}`
              : `Unapproved ${influencerName} after ${recheckAttempt} failed rechecks. ${detail}`,
          });
          for (const acc of profileErrors) {
            await appendSocialRefreshLog(supabaseAdmin, {
              run_id: runId,
              level: 'error',
              influencer_id: influencerId,
              influencer_name: influencerName,
              platform: acc.platform || null,
              username: acc.username || null,
              event: 'profile_error',
              message: String(acc.error || 'Unknown profile error'),
            });
          }
          if (!unapproveErr) {
            await revalidatePublicProfileById(supabaseAdmin, influencerId).catch((err) => {
              console.error('[social-refresh-batch] revalidate', err);
            });
          }
          await incrementRunCounters(runId, 'influencers_unapproved');
          return NextResponse.json({
            ok: false,
            unapproved: !unapproveErr,
            errors: profileErrors.map((a) => a.error),
          });
        }
      }

      const instagramOverrides: InstagramOverrides = {};
      const tiktokOverrides: TikTokOverrides = {};
      const youtubeOverrides: YouTubeOverrides = {};
      for (const acc of accounts) {
        const platform = String(acc.platform || '').toLowerCase();
        // Normalize scraped/incoming usernames for override keys; short links stay
        // unresolved and will not match a clean stored handle (so we never overwrite it).
        const username = normalizeAccountUsername(platform, String(acc.username || ''))
          .replace(/^@+/, '')
          .trim();
        if (!username || !acc.ok) continue;
        const metrics = {
          followers: String(acc.followers || ''),
          engagement_rate: String(acc.engagement_rate || 'N/A'),
          avg_likes: String(acc.avg_likes || '0'),
          ...(acc.posts_count != null ? { posts_count: Number(acc.posts_count) } : {}),
          ...(acc.avg_views != null && Number(acc.avg_views) > 0 ? { avg_views: Number(acc.avg_views) } : {}),
          ...copyAuditprErExtras(acc),
          // Same cap and field cleanup as the admin refresh. Omit the key when
          // Auditpr did not send it so stored top_posts (and hidden_videos) stay.
          // Stored backups can exceed the 3 shown/hosted slots. Display and
          // self-hosting use collectTopPosts / collectTopPostsToHost
          // (best of each platform, then next-best; YouTube embed only).
          ...(Object.hasOwn(acc, 'top_posts')
            ? { top_posts: sanitizeTopPosts(acc.top_posts) }
            : {}),
        };
        if (platform === 'instagram') instagramOverrides[username] = metrics;
        else if (platform === 'tiktok') tiktokOverrides[username] = metrics;
        else if (platform === 'youtube') youtubeOverrides[username] = metrics;
      }

      const result = await doRefreshSocialStats(supabaseAdmin, {
        influencerId,
        auditprBaseUrl: '',
        overridesOnly: true,
        skipGemini: isSkipGeminiRequest(body),
        instagramOverrides,
        tiktokOverrides,
        youtubeOverrides,
        onApplied: (info) => maybeSendStatsEmail(supabaseAdmin, runId, info),
      });
      const persistErrors = (result.results?.[0]?.errors || []).filter((e) => !/^Audit:/i.test(e));
      if (persistErrors.length) {
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          level: 'warn',
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'persist_warning',
          message: persistErrors.join(' | '),
        });
      }
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: runId,
        influencer_id: influencerId,
        influencer_name: influencerName,
        event: 'refreshed',
        message: `Updated ${accounts.length} social profile(s) for ${influencerName}.`,
      });
      if (isRecheck) {
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'recheck_passed',
          message: `Recheck attempt ${recheckAttempt} passed for ${influencerName}.`,
        });
      }
      await incrementRunCounters(runId, 'influencers_ok');
      return NextResponse.json({ ok: true, result });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[social-refresh-batch]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

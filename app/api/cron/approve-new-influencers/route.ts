/**
 * Oracle every-4h job: new (never approved) influencers with social usernames.
 * Scraping is on the VM. This route lists, persists stats, translates bios,
 * verifies analytics, and approves.
 *
 * AuditPro contract (do not change): POST with Authorization Bearer CRON_SECRET.
 * Actions: start → { run, influencers, purged }; apply → { ok, bioNote, result }
 * or { ok:false, skipped|aborted, ... }; also log, abort, finish.
 * Reads/writes influencers with the server service role (contact_email for the
 * approval email, accounts, approved, approved_at). Browser column locks do not apply.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GEMINI_PAUSED_MSG, isGeminiPaused } from '@/lib/geminiPause';
import { doRefreshSocialStats } from '@/lib/refreshSocialStats';
import { finalizeNewInfluencerApproval } from '@/lib/approveNewInfluencer';
import { handleMissingAccountNoticesForNewApproval } from '@/lib/missingAccountEmail';
import {
  handlesSnapshotFromScrapeAccounts,
  shouldSetWrongUsernameHold,
  shouldSkipWrongUsernameHeldCreator,
  type WrongUsernameHandle,
} from '@/lib/wrongUsernameHold';
import { alertAdminUnapproved } from '@/lib/unapprovedAdminAlert';
import { isProtectedTestAccount } from '@/lib/protectedAccount';
import { writeApproveNewInsightsAdminNote } from '@/lib/approveNewInsightsNotes';
import { runApproveNewPreview } from '@/lib/approveNewDryRun';
import { runLenientInsightsCheck } from '@/lib/lenientInsightsCheck';
import {
  instagramOauthAudienceInsightsResult,
  shouldTrustInstagramOauthAudience,
} from '@/lib/social/approveNewSocialVerified';
import {
  abortRunIfSessionDead,
  assertCronAuth,
  buildPlatformOverridesFromScrapedAccounts,
  finishCronRunFromBody,
  handleCronAbortAction,
  handleCronLogAction,
  incrementRunCounters,
  loadConnectionsByInfluencerIds,
  supabaseAdmin,
  type ScrapedAccount,
} from '@/lib/social/cronScrapeShared';
import {
  appendSocialRefreshLog,
  createSocialRefreshRun,
  purgeOldSocialRefreshLogs,
  socialAccountsFromRow,
} from '@/lib/socialRefreshLogs';
import {
  partitionScrapeAccounts,
  socialAccountsWithOfficialMeta,
} from '@/lib/social/scrapeAccountFilter';

export const maxDuration = 60;

const UNAPPROVED_LIST_VARIANTS: Array<{
  select: string;
  requireApprovedAtNull: boolean;
  requireManualUnapprovedAtNull: boolean;
}> = [
  {
    select:
      'id, display_name, approved, approved_at, manual_unapproved_at, accounts, wrong_username_held_at, wrong_username_handles, bio, bio_en, insights_urls',
    requireApprovedAtNull: true,
    requireManualUnapprovedAtNull: true,
  },
  {
    select: 'id, display_name, approved, approved_at, manual_unapproved_at, accounts',
    requireApprovedAtNull: true,
    requireManualUnapprovedAtNull: true,
  },
  {
    select: 'id, display_name, approved, approved_at, accounts',
    requireApprovedAtNull: true,
    requireManualUnapprovedAtNull: false,
  },
  {
    select: 'id, display_name, approved, accounts',
    requireApprovedAtNull: false,
    requireManualUnapprovedAtNull: false,
  },
];

function isMissingInfluencersColumnError(message: string): boolean {
  return /column|wrong_username|manual_unapproved_at|approved_at/i.test(message);
}

async function fetchUnapprovedInfluencerPage(from: number, pageSize: number): Promise<Record<string, unknown>[]> {
  let lastError: string | null = null;
  for (const variant of UNAPPROVED_LIST_VARIANTS) {
    let query = supabaseAdmin.from('influencers').select(variant.select).eq('approved', false);
    if (variant.requireApprovedAtNull) query = query.is('approved_at', null);
    if (variant.requireManualUnapprovedAtNull) query = query.is('manual_unapproved_at', null);
    const result = await query.range(from, from + pageSize - 1);
    if (!result.error) {
      return (result.data ?? []) as unknown as Record<string, unknown>[];
    }
    if (isMissingInfluencersColumnError(result.error.message)) {
      lastError = result.error.message;
      continue;
    }
    throw new Error(result.error.message);
  }
  throw new Error(lastError || 'Unable to list unapproved influencers');
}

async function writeWrongUsernameHold(influencerId: string, handles: WrongUsernameHandle[] | null): Promise<void> {
  const action = handles ? 'set' : 'clear';
  const { error } = await supabaseAdmin
    .from('influencers')
    .update({
      wrong_username_held_at: handles ? new Date().toISOString() : null,
      wrong_username_handles: handles,
    })
    .eq('id', influencerId);
  if (error && !/column|wrong_username/i.test(error.message)) {
    console.warn(`[approve-new-influencers] wrong_username hold ${action}`, error.message);
  }
}

function parseInsightsUrlsField(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const urls = raw.map((u) => String(u || '').trim()).filter(Boolean);
  return urls.length ? urls : null;
}

type ApproveNewListItem = {
  id: string;
  display_name: string;
  accounts: { platform: string; username: string }[];
  bio?: string | null;
  bio_en?: string | null;
  insights_urls?: string[] | null;
};

async function listNewUnapprovedWithSocials(opts?: { includeDryRunFields?: boolean }): Promise<{
  influencers: ApproveNewListItem[];
  official_only: ApproveNewListItem[];
}> {
  const pageSize = 1000;
  type Candidate = {
    id: string;
    display_name: string;
    accounts: { platform: string; username: string }[];
    accountsMeta: ReturnType<typeof socialAccountsWithOfficialMeta>;
    bio?: string | null;
    bio_en?: string | null;
    insights_urls?: string[] | null;
  };
  const candidates: Candidate[] = [];

  for (let from = 0; ; from += pageSize) {
    const rows = await fetchUnapprovedInfluencerPage(from, pageSize);
    const heldIds = rows
      .filter((row) => row.wrong_username_held_at)
      .map((row) => String(row.id));
    const profileChangesByInfluencer = new Map<string, string[]>();
    if (heldIds.length) {
      const { data: changeRows, error: changeErr } = await supabaseAdmin
        .from('profile_changes')
        .select('influencer_id, created_at')
        .in('influencer_id', heldIds);
      if (!changeErr) {
        for (const ch of changeRows ?? []) {
          const id = String((ch as { influencer_id?: string }).influencer_id || '');
          const createdAt = String((ch as { created_at?: string }).created_at || '');
          if (!id || !createdAt) continue;
          const list = profileChangesByInfluencer.get(id) ?? [];
          list.push(createdAt);
          profileChangesByInfluencer.set(id, list);
        }
      } else if (!/relation|does not exist|schema cache/i.test(changeErr.message)) {
        console.warn('[approve-new-influencers] profile_changes', changeErr.message);
      }
    }

    for (const row of rows) {
      if (row.approved_at) continue;
      if (row.manual_unapproved_at) continue;
      const accountsMeta = socialAccountsWithOfficialMeta(row.accounts);
      const accounts = socialAccountsFromRow(row.accounts);
      if (!accounts.length) continue;
      const influencerId = String(row.id);
      const skipHeld = shouldSkipWrongUsernameHeldCreator({
        wrong_username_held_at: row.wrong_username_held_at
          ? String(row.wrong_username_held_at)
          : null,
        wrong_username_handles: row.wrong_username_handles,
        accounts,
        profileChangeTimestamps: profileChangesByInfluencer.get(influencerId) ?? [],
      });
      if (skipHeld) continue;
      const item: Candidate = {
        id: influencerId,
        display_name: String(row.display_name || row.id),
        accounts,
        accountsMeta,
      };
      if (opts?.includeDryRunFields) {
        item.bio = row.bio != null ? String(row.bio) : null;
        item.bio_en = row.bio_en != null ? String(row.bio_en) : null;
        item.insights_urls = parseInsightsUrlsField(row.insights_urls);
      }
      candidates.push(item);
    }

    if (rows.length < pageSize) break;
  }

  const connectionsById = await loadConnectionsByInfluencerIds(candidates.map((c) => c.id));
  const influencers: ApproveNewListItem[] = [];
  const official_only: ApproveNewListItem[] = [];

  for (const c of candidates) {
    const partitioned = partitionScrapeAccounts(c.accountsMeta, connectionsById.get(c.id) || []);
    const base: ApproveNewListItem = {
      id: c.id,
      display_name: c.display_name,
      accounts: partitioned.scrape,
      ...(opts?.includeDryRunFields
        ? {
            bio: c.bio,
            bio_en: c.bio_en,
            insights_urls: c.insights_urls,
          }
        : {}),
    };
    if (partitioned.fullyOfficial) {
      // Connected accounts covered by fresh official stats — no scrape needed.
      official_only.push({ ...base, accounts: toAuditProAccountsFromMeta(c.accountsMeta) });
      continue;
    }
    if (!partitioned.scrape.length) continue;
    influencers.push(base);
  }

  return { influencers, official_only };
}

function toAuditProAccountsFromMeta(
  accounts: ReturnType<typeof socialAccountsWithOfficialMeta>
): { platform: string; username: string }[] {
  return accounts.map((a) => ({ platform: a.platform, username: a.username }));
}

/** Approve creators whose listed IG/TT accounts are already covered by fresh official sync. */
async function approveOfficialOnlyCreators(
  runId: string | null,
  officialOnly: ApproveNewListItem[]
): Promise<{ approved: number; skipped: number }> {
  let approved = 0;
  let skipped = 0;
  for (const item of officialOnly) {
    if (
      isProtectedTestAccount({
        display_name: item.display_name,
      })
    ) {
      skipped += 1;
      continue;
    }
    try {
      const { data: insightsRow } = await supabaseAdmin
        .from('influencers')
        .select('insights_urls, audience_male_percent, audience_female_percent, audience_top_age, contact_email, display_name')
        .eq('id', item.id)
        .maybeSingle();
      if (
        isProtectedTestAccount({
          display_name: insightsRow?.display_name ?? item.display_name,
          contact_email: insightsRow?.contact_email,
        })
      ) {
        skipped += 1;
        continue;
      }
      const { data: igConn } = await supabaseAdmin
        .from('social_connections')
        .select('id')
        .eq('influencer_id', item.id)
        .eq('platform', 'instagram')
        .eq('is_active', true)
        .maybeSingle();
      const trustOauthAudience = shouldTrustInstagramOauthAudience({
        hasActiveInstagramConnection: !!igConn?.id,
        audience_male_percent: insightsRow?.audience_male_percent as number | null | undefined,
        audience_female_percent: insightsRow?.audience_female_percent as number | null | undefined,
        audience_top_age: insightsRow?.audience_top_age as string | null | undefined,
      });
      const insightsCheck = trustOauthAudience
        ? instagramOauthAudienceInsightsResult()
        : { passed: true, analytics_verified: false, reason: 'official_oauth_stats', note: null };
      await writeWrongUsernameHold(item.id, null);
      const finalized = await finalizeNewInfluencerApproval(supabaseAdmin, item.id, {
        analyticsVerified: insightsCheck.analytics_verified,
      });
      if (runId) {
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          influencer_id: item.id,
          influencer_name: item.display_name,
          event: finalized.approved ? 'approved' : 'skipped',
          message: finalized.approved
            ? `Approved ${item.display_name} from official OAuth stats (no scrape). ${finalized.bioNote}`
            : finalized.bioNote,
        });
        if (finalized.approved) await incrementRunCounters(runId, 'influencers_ok');
        else await incrementRunCounters(runId, 'influencers_unapproved');
      }
      if (finalized.approved) approved += 1;
      else skipped += 1;
    } catch (err) {
      skipped += 1;
      console.warn(
        '[approve-new-influencers] official-only approve failed',
        item.id,
        err instanceof Error ? err.message : err
      );
    }
  }
  return { approved, skipped };
}

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;
  try {
    const listed = await listNewUnapprovedWithSocials();
    const influencers = listed.influencers;
    // Idle polls from Oracle: cheap empty response (no side effects).
    if (influencers.length === 0 && listed.official_only.length === 0) {
      return NextResponse.json({ influencers: [], count: 0, job: 'approve_new', idle: true });
    }
    return NextResponse.json({
      influencers,
      count: influencers.length,
      official_only: listed.official_only.length,
      job: 'approve_new',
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

    if (action === 'list') {
      const listed = await listNewUnapprovedWithSocials({ includeDryRunFields: true });
      return NextResponse.json({
        influencers: listed.influencers,
        count: listed.influencers.length,
        official_only: listed.official_only,
        official_only_count: listed.official_only.length,
        job: 'approve_new',
        dry_run: true,
      });
    }

    if (action === 'preview') {
      const influencerId = String(body?.influencer_id || '').trim();
      const influencerName = String(body?.influencer_name || influencerId);
      const accounts = (Array.isArray(body?.accounts) ? body.accounts : []) as ScrapedAccount[];
      if (!influencerId || !accounts.length) {
        return NextResponse.json({ error: 'influencer_id and accounts required' }, { status: 400 });
      }
      const preview = await runApproveNewPreview(supabaseAdmin, {
        influencerId,
        influencerName,
        accounts,
      });
      return NextResponse.json({ ok: true, dry_run: true, ...preview });
    }

    if (action === 'start') {
      if (isGeminiPaused()) {
        return NextResponse.json({
          run: null,
          influencers: [],
          purged: 0,
          paused: true,
          message: GEMINI_PAUSED_MSG,
        });
      }
      const listed = await listNewUnapprovedWithSocials();
      const influencers = listed.influencers;
      // Oracle was polling ~every 2 min; when idle skip purge/run creation entirely.
      if (influencers.length === 0 && listed.official_only.length === 0) {
        return NextResponse.json({
          run: null,
          influencers: [],
          purged: 0,
          idle: true,
        });
      }
      const purged = await purgeOldSocialRefreshLogs(supabaseAdmin);
      const runTotal = influencers.length + listed.official_only.length;
      const run = await createSocialRefreshRun(
        supabaseAdmin,
        runTotal,
        'New-influencer approval started on Oracle'
      );
      const officialResult = listed.official_only.length
        ? await approveOfficialOnlyCreators(run.id, listed.official_only)
        : { approved: 0, skipped: 0 };
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: run.id,
        event: 'run_started',
        message: `New-influencer job: ${influencers.length} to scrape, ${listed.official_only.length} official-only (approved ${officialResult.approved}). Purged ${purged} old run(s).`,
      });
      return NextResponse.json({
        run,
        influencers,
        purged,
        official_only_approved: officialResult.approved,
        official_only_skipped: officialResult.skipped,
      });
    }

    if (action === 'log') {
      return handleCronLogAction(body);
    }

    if (action === 'abort') {
      return handleCronAbortAction(
        body,
        'Instagram/TikTok session stopped. New-influencer job aborted.'
      );
    }

    if (action === 'finish') {
      const finished = await finishCronRunFromBody(body, 'New-influencer job finished.');
      if ('error' in finished) return finished.error;
      return NextResponse.json({ ok: true });
    }

    if (action === 'apply') {
      const runId = String(body?.run_id || '').trim();
      const influencerId = String(body?.influencer_id || '').trim();
      const influencerName = String(body?.influencer_name || influencerId);
      const accounts = (Array.isArray(body?.accounts) ? body.accounts : []) as ScrapedAccount[];
      if (!runId || !influencerId) {
        return NextResponse.json({ error: 'run_id and influencer_id required' }, { status: 400 });
      }

      const { data: current } = await supabaseAdmin
        .from('influencers')
        .select('approved, approved_at')
        .eq('id', influencerId)
        .maybeSingle();
      if (current?.approved || current?.approved_at) {
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'skipped',
          message: `${influencerName} is not a new influencer (already had an approval).`,
        });
        return NextResponse.json({ ok: false, skipped: true });
      }

      const sessionDead = await abortRunIfSessionDead({
        runId,
        influencerId,
        influencerName,
        accounts,
      });
      if (sessionDead) return sessionDead;

      const profileErrors = accounts.filter((a) => !a.ok);
      if (profileErrors.length || !accounts.length) {
        const detail = profileErrors.length
          ? profileErrors.map((a) => `${a.platform} @${a.username}: ${a.error || 'error'}`).join(' | ')
          : 'No social profiles scraped';
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          level: 'warn',
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'skipped',
          message: `Left unapproved (new influencer). ${detail}`,
        });
        await incrementRunCounters(runId, 'influencers_unapproved');
        await alertAdminUnapproved(supabaseAdmin, { runId, influencerId, influencerName, reason: `Σφάλμα προφίλ: ${detail}` });
        await handleMissingAccountNoticesForNewApproval(supabaseAdmin, influencerId, influencerName, accounts).catch(
          (err) =>
            console.warn(
              '[approve-new-influencers] missing account mail',
              err instanceof Error ? err.message : err
            )
        );
        // At least one clear permanent missing still sets hold even when other accounts failed transiently.
        if (shouldSetWrongUsernameHold(accounts)) {
          await writeWrongUsernameHold(influencerId, handlesSnapshotFromScrapeAccounts(accounts));
        }
        return NextResponse.json({ ok: false, skipped: true, errors: profileErrors.map((a) => a.error) });
      }

      const { data: identityRow } = await supabaseAdmin
        .from('influencers')
        .select('display_name, contact_email')
        .eq('id', influencerId)
        .maybeSingle();
      if (
        isProtectedTestAccount({
          display_name: identityRow?.display_name ?? influencerName,
          contact_email: identityRow?.contact_email,
        })
      ) {
        const reason = 'Δοκιμαστικός λογαριασμός (test): χωρίς αυτόματη έγκριση';
        await appendSocialRefreshLog(supabaseAdmin, {
          run_id: runId,
          level: 'info',
          influencer_id: influencerId,
          influencer_name: influencerName,
          event: 'skipped',
          message: `Left unapproved (protected test account). ${reason}`,
        });
        await incrementRunCounters(runId, 'influencers_unapproved');
        await alertAdminUnapproved(supabaseAdmin, { runId, influencerId, influencerName, reason });
        return NextResponse.json({ ok: false, skipped: true, test_account: true });
      }

      const { instagramOverrides, tiktokOverrides, youtubeOverrides } =
        buildPlatformOverridesFromScrapedAccounts(accounts);

      const result = await doRefreshSocialStats(supabaseAdmin, {
        influencerId,
        auditprBaseUrl: '',
        overridesOnly: true,
        instagramOverrides,
        tiktokOverrides,
        youtubeOverrides,
      });
      await writeWrongUsernameHold(influencerId, null);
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
        await incrementRunCounters(runId, 'influencers_unapproved');
        await alertAdminUnapproved(supabaseAdmin, { runId, influencerId, influencerName, reason: `Σφάλμα αποθήκευσης στατιστικών: ${persistErrors.join(' | ')}` });
        return NextResponse.json({ ok: false, skipped: true, errors: persistErrors });
      }

      const { data: insightsRow } = await supabaseAdmin
        .from('influencers')
        .select('insights_urls, audience_male_percent, audience_female_percent, audience_top_age')
        .eq('id', influencerId)
        .maybeSingle();
      const { data: igConn } = await supabaseAdmin
        .from('social_connections')
        .select('id')
        .eq('influencer_id', influencerId)
        .eq('platform', 'instagram')
        .eq('is_active', true)
        .maybeSingle();
      const trustOauthAudience = shouldTrustInstagramOauthAudience({
        hasActiveInstagramConnection: !!igConn?.id,
        audience_male_percent: insightsRow?.audience_male_percent as number | null | undefined,
        audience_female_percent: insightsRow?.audience_female_percent as number | null | undefined,
        audience_top_age: insightsRow?.audience_top_age as string | null | undefined,
      });
      const insightsCheck = trustOauthAudience
        ? instagramOauthAudienceInsightsResult()
        : await runLenientInsightsCheck({
            insights_urls: insightsRow?.insights_urls,
            scrapedAccounts: accounts,
          });
      if (insightsCheck.note) {
        await writeApproveNewInsightsAdminNote(supabaseAdmin, influencerId, insightsCheck.note);
      }
      const finalized = await finalizeNewInfluencerApproval(supabaseAdmin, influencerId, {
        analyticsVerified: insightsCheck.analytics_verified,
      });
      await appendSocialRefreshLog(supabaseAdmin, {
        run_id: runId,
        influencer_id: influencerId,
        influencer_name: influencerName,
        event: finalized.approved ? 'approved' : 'skipped',
        message: finalized.approved
          ? `Approved ${influencerName}. ${finalized.bioNote}`
          : finalized.bioNote,
      });
      if (finalized.approved) {
        await incrementRunCounters(runId, 'influencers_ok');
      } else {
        await incrementRunCounters(runId, 'influencers_unapproved');
        await alertAdminUnapproved(supabaseAdmin, { runId, influencerId, influencerName, reason: finalized.bioNote || 'Δεν πέρασε τον τελικό έλεγχο' });
      }
      return NextResponse.json({ ok: finalized.approved, bioNote: finalized.bioNote, result });
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err: unknown) {
    console.error('[approve-new-influencers]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

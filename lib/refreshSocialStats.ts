import { filterAvailableTopPosts } from '@/lib/topPostsAvailability';
/**
 * Shared logic for refreshing social stats (followers, engagement_rate, avg_likes).
 * Used by GET /api/cron/refresh-social-stats and POST /api/admin/refresh-social-stats.
 * Gemini audit runs only when we actually refresh at least one IG/TikTok account (not on every page load).
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { revalidatePublicProfileById } from '@/lib/revalidatePublicProfile';
import {
  fetchInstagramFromAuditpr,
  fetchTiktokFromAuditpr,
  fetchYouTubeFromAuditpr,
  isPrivateProfileError,
  isUsableSocialMetrics,
  type SocialMetrics,
} from '@/lib/socialRefresh';
import type { TopPost } from '@/lib/topPosts';
import { applyErFlags, type ErFlagReason, type PenaltyPercentField } from '@/lib/engagementFlags';
import {
  AUDIT_FALLBACK_MESSAGE,
  auditprAuditFieldAfterGeminiAttempt,
  computeAuditFingerprint,
  getGeminiSystemicPauseReason,
  isGeminiSystemicallyPaused,
  isSystemicGeminiError,
  markGeminiSystemicFailure,
  runAuditGeminiStrict,
} from '@/lib/auditGemini';
import { insertFollowerSnapshot, totalFollowersFromAccounts } from '@/lib/parseFollowers';
import { preferPreciseFollowers } from '@/lib/socialRefresh';
import { enqueueTopPostsAndRunWorker } from '@/lib/enqueueCreatorMediaJobs';
import { normalizeAccountUsername } from '@/lib/normalizeAccountUsername';
import {
  mergeScrapeKeepingOfficialFields,
  shouldProtectOfficialFromScrape,
} from '@/lib/social/officialStats';

type AccountRow = {
  platform: string;
  username: string;
  followers?: string;
  engagement_rate?: string;
  avg_likes?: string;
  avg_comments?: string;
  posts_count?: number;
  avg_views?: number | null;
  er_suspicious?: boolean;
  er_flag_reason?: ErFlagReason | string | null;
  is_private?: boolean;
  engagement_hidden?: boolean;
  /** Sticky admin flag: hide this account's ER on public surfaces. */
  engagement_display_hidden?: boolean;
  suspected_fake_penalty?: boolean;
  engagement_rate_raw?: string | null;
  fake_follower_percent?: number | null;
  suspected_fake_percent?: number | null;
  fake_followers_percent?: number | null;
  quality_penalty_percent?: number | null;
  er_penalty_percent?: number | null;
  penalty_percent?: number | null;
  top_posts?: TopPost[];
  channel_id?: string;
  channel_handle?: string;
  stats_source?: string;
  stats_synced_at?: string;
  oauth_connected?: boolean;
};

function isSocialMetrics(x: SocialMetrics | { error: string }): x is SocialMetrics {
  return isUsableSocialMetrics(x);
}

function withErFlags(metrics: SocialMetrics, platform?: string | null): SocialMetrics {
  return applyErFlags(metrics, platform ?? undefined);
}

const PENALTY_FIELDS: PenaltyPercentField[] = [
  'fake_follower_percent',
  'suspected_fake_percent',
  'fake_followers_percent',
  'quality_penalty_percent',
  'er_penalty_percent',
  'penalty_percent',
];

export type RefreshResult = {
  message: string;
  refreshed: number;
  results: { id: string; name: string; accounts: number; errors: string[] }[];
};

/** Metrics supplied by Auditpro. Extra ER fields are optional so older payloads still apply. */
export type SocialMetricOverride = {
  followers: string;
  engagement_rate: string;
  avg_likes: string;
  avg_comments?: string;
  posts_count?: number;
  avg_views?: number | null;
  suspected_fake_penalty?: boolean;
  engagement_hidden?: boolean;
  engagement_rate_raw?: string;
  fake_follower_percent?: number;
  suspected_fake_percent?: number;
  fake_followers_percent?: number;
  quality_penalty_percent?: number;
  er_penalty_percent?: number;
  penalty_percent?: number;
  top_posts?: TopPost[];
};
/** Instagram metrics keyed by username (without @). Used when frontend fetches from local Auditpr. */
export type InstagramOverrides = Record<string, SocialMetricOverride>;
/** TikTok metrics keyed by username (without @). Used when frontend fetches from local Auditpr. */
export type TikTokOverrides = Record<string, SocialMetricOverride>;
/** YouTube metrics keyed by username (without @). Used when frontend fetches from local Auditpr. */
export type YouTubeOverrides = Record<string, SocialMetricOverride>;

export async function doRefreshSocialStats(
  supabaseAdmin: SupabaseClient,
  options: {
    influencerId?: string | null;
    auditprBaseUrl: string;
    /** When set, use these for Instagram instead of calling Auditpr from server (browser fetched from local). */
    instagramOverrides?: InstagramOverrides;
    /** When set, use these for TikTok instead of calling Auditpr from server (browser fetched from local Auditpr). */
    tiktokOverrides?: TikTokOverrides;
    /** When set, use these for YouTube instead of calling Auditpr from server (browser fetched from local). */
    youtubeOverrides?: YouTubeOverrides;
    /** Only apply provided overrides; do not call Auditpr for missing platforms. */
    overridesOnly?: boolean;
    /** Skip Gemini audit refresh (e.g. bulk batch while credits are paused). Stats still persist. */
    skipGemini?: boolean;
    /** Called after a successful DB update with the accounts before and after (used for the stats email). */
    onApplied?: (info: {
      id: string;
      oldAccounts: AccountRow[];
      newAccounts: AccountRow[];
      oldAudit: { strengthsNote?: string } | null;
      newAudit: { strengthsNote?: string } | null;
    }) => Promise<void> | void;
  }
): Promise<RefreshResult> {
  const {
    influencerId,
    auditprBaseUrl,
    instagramOverrides,
    tiktokOverrides,
    youtubeOverrides,
    overridesOnly,
    skipGemini,
  } = options;

  let query = supabaseAdmin
    .from('influencers')
    .select('id, display_name, gender, accounts, bio, category, location, audience_male_percent, audience_female_percent, min_rate, service_packages, rate_card, skills, certifications, languages, auditpr_audit');

  if (influencerId) {
    query = query.eq('id', influencerId);
  } else {
    const dueDaysAgo = new Date();
    dueDaysAgo.setDate(dueDaysAgo.getDate() - 15);
    query = query.or(
      `last_social_refresh_at.is.null,last_social_refresh_at.lt.${dueDaysAgo.toISOString()}`
    );
  }

  const { data: influencers, error: fetchError } = await query;

  if (fetchError) {
    throw new Error(`Failed to fetch influencers: ${fetchError.message}`);
  }
  if (!influencers?.length) {
    return {
      message: influencerId ? 'Influencer not found' : 'No influencers due for refresh',
      refreshed: 0,
      results: [],
    };
  }

  const results: { id: string; name: string; accounts: number; errors: string[] }[] = [];

  /** Audit result: only updated when we refresh followers/engagement/avg_likes (not on every page load). */
  type AuditprAudit = {
    scoreBreakdown: string[];
    scoreBreakdown_en?: string[];
    whyWorkWithThem?: string;
    whyWorkWithThem_en?: string;
    positives?: string[];
    positives_en?: string[];
    negatives?: string[];
    negatives_en?: string[];
    brandSafe: boolean;
    niche?: string;
    niche_en?: string;
    strengthsNote?: string;
    strengthsNote_en?: string;
    input_fingerprint?: string;
  };

  for (const inf of influencers) {
    const accounts = (inf.accounts as AccountRow[] | null) || [];
    const errors: string[] = [];
    const updatedAccounts = [...accounts];
    let anySuccess = false;
    /** First IG/TT account we successfully refreshed via Auditpr (server-side). Used to call /audit once per influencer. */
    let firstRefreshedForAudit: { platform: string; username: string } | null = null;

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      const platform = (acc?.platform || '').trim();
      const rawUsername = (acc?.username || '').trim();
      if (!platform || !rawUsername) continue;

      const platformLower = platform.toLowerCase();
      // Clean pasted profile URLs; leave unresolved short links as-is.
      const username = normalizeAccountUsername(platformLower, rawUsername);
      if (!username) continue;
      let metrics: SocialMetrics | { error: string };
      let fetchedViaAuditpr = false;

      // Instagram: μόνο Auditpr ή overrides. Ποτέ Apify (αποφυγή ασκόπων εξόδων).
      if (platformLower === 'instagram') {
        const uKey = username.replace(/^@+/, '').trim();
        if (instagramOverrides?.[uKey]) {
          metrics = instagramOverrides[uKey];
          fetchedViaAuditpr = true;
        } else if (overridesOnly) {
          continue;
        } else if (!auditprBaseUrl) {
          errors.push(`Instagram @${uKey}: AUDITPR_BASE_URL not set (ή εισάγετε Auditpr URL στο dashboard)`);
          continue;
        } else {
          metrics = await fetchInstagramFromAuditpr(auditprBaseUrl, username);
          fetchedViaAuditpr = true;
        }
      } else if (platformLower === 'tiktok') {
        const uKey = username.replace(/^@+/, '').trim();
        if (tiktokOverrides?.[uKey]) {
          metrics = tiktokOverrides[uKey];
          fetchedViaAuditpr = true;
        } else if (overridesOnly) {
          continue;
        } else if (!auditprBaseUrl) {
          errors.push(`TikTok @${uKey}: AUDITPR_BASE_URL not set (ή εισάγετε Auditpr URL στο dashboard)`);
          continue;
        } else {
          metrics = await fetchTiktokFromAuditpr(auditprBaseUrl, username);
          fetchedViaAuditpr = true;
        }
      } else if (platformLower === 'youtube') {
        // YouTube: μόνο Auditpr (YOUTUBE_API_KEY στο Auditpr .env)
        const uKey = username.replace(/^@+/, '').trim();
        if (youtubeOverrides?.[uKey]) {
          metrics = youtubeOverrides[uKey];
          fetchedViaAuditpr = true;
        } else if (overridesOnly) {
          continue;
        } else if (!auditprBaseUrl) {
          errors.push(`YouTube @${uKey}: AUDITPR_BASE_URL required (ή εισάγετε Auditpr URL στο dashboard)`);
          continue;
        } else {
          metrics = await fetchYouTubeFromAuditpr(auditprBaseUrl, username);
          fetchedViaAuditpr = true;
        }
      } else {
        // Άλλες πλατφόρμες (Facebook, κλπ): skip αν δεν υπάρχει fetch
        continue;
      }

      if (isSocialMetrics(metrics)) {
        anySuccess = true;
        const flagged = withErFlags(metrics, platformLower);
        if (Array.isArray(flagged.top_posts) && flagged.top_posts.length) {
          flagged.top_posts = await filterAvailableTopPosts(flagged.top_posts);
        }
        const penaltyStored: Partial<Record<PenaltyPercentField, number | null>> = {};
        for (const key of PENALTY_FIELDS) {
          penaltyStored[key] = flagged[key] ?? null;
        }
        const scrapedRow: AccountRow = {
          ...acc,
          // Persist cleaned handle when a profile URL was stored; never invent from short links.
          username,
          // Don't let a rounded scrape ("13k") wipe a more precise prior count (13300).
          followers: preferPreciseFollowers(acc.followers, flagged.followers),
          engagement_rate: flagged.engagement_rate,
          avg_likes: flagged.avg_likes,
          ...(flagged.posts_count != null ? { posts_count: flagged.posts_count } : {}),
          ...(flagged.avg_views != null && flagged.avg_views > 0
            ? { avg_views: flagged.avg_views }
            : { avg_views: null }),
          er_suspicious: flagged.er_suspicious === true,
          er_flag_reason: flagged.er_flag_reason ?? null,
          engagement_hidden: flagged.engagement_hidden === true,
          // Sticky admin public-hide: social refresh must not clear this.
          ...(acc.engagement_display_hidden === true
            ? { engagement_display_hidden: true }
            : {}),
          suspected_fake_penalty: flagged.suspected_fake_penalty === true,
          engagement_rate_raw: flagged.engagement_rate_raw ?? null,
          ...penaltyStored,
          // Keep true when Auditpr reports private even if session can still read posts.
          is_private: flagged.is_private === true,
          // Only overwrite top_posts when Auditpr included them (preserve prior otherwise).
          ...(flagged.top_posts !== undefined ? { top_posts: flagged.top_posts } : {}),
          // YouTube channel identity — keep prior when Auditpr omitted the keys.
          ...(flagged.channel_id !== undefined ? { channel_id: flagged.channel_id } : {}),
          ...(flagged.channel_handle !== undefined
            ? { channel_handle: flagged.channel_handle }
            : {}),
        };

        const protectOfficial = shouldProtectOfficialFromScrape(acc);
        if (protectOfficial) {
          // Fresh official API stats: keep official metric fields; only fill blanks + scrape flags.
          const merged = mergeScrapeKeepingOfficialFields(
            { ...acc, username: acc.username || username },
            scrapedRow as unknown as Record<string, unknown>
          ) as AccountRow;
          // Recompute ER flags from kept official ER + scrape penalty/hidden flags.
          const reflagged = withErFlags(
            {
              followers: String(merged.followers ?? ''),
              engagement_rate: String(merged.engagement_rate ?? ''),
              avg_likes: String(merged.avg_likes ?? ''),
              posts_count: merged.posts_count,
              avg_views: merged.avg_views,
              engagement_hidden: merged.engagement_hidden === true,
              suspected_fake_penalty: merged.suspected_fake_penalty === true,
              engagement_rate_raw: merged.engagement_rate_raw ?? undefined,
              fake_follower_percent: merged.fake_follower_percent ?? undefined,
              suspected_fake_percent: merged.suspected_fake_percent ?? undefined,
              fake_followers_percent: merged.fake_followers_percent ?? undefined,
              quality_penalty_percent: merged.quality_penalty_percent ?? undefined,
              er_penalty_percent: merged.er_penalty_percent ?? undefined,
              penalty_percent: merged.penalty_percent ?? undefined,
              top_posts: merged.top_posts,
            },
            platformLower
          );
          updatedAccounts[i] = {
            ...merged,
            er_suspicious: reflagged.er_suspicious === true,
            er_flag_reason: reflagged.er_flag_reason ?? null,
          };
          // Do not trigger Gemini solely because scrape flags were refreshed under protection.
        } else {
          updatedAccounts[i] = scrapedRow;
          if (fetchedViaAuditpr && !firstRefreshedForAudit) {
            firstRefreshedForAudit = {
              platform: platformLower,
              username: username.replace(/^@+/, '').trim(),
            };
          }
        }
      } else {
        const uDisplay = username.replace(/^@+/, '').trim();
        const errText = 'error' in metrics ? metrics.error : `Λάθος username: το προφίλ @${uDisplay} δεν υπάρχει.`;
        errors.push(`${platform} @${uDisplay}: ${errText}`);
        if (isPrivateProfileError(errText)) {
          updatedAccounts[i] = {
            ...acc,
            username,
            is_private: true,
          };
        } else if (username !== rawUsername) {
          // Still persist URL→handle cleanup even when metrics fail.
          updatedAccounts[i] = {
            ...acc,
            username,
          };
        }
      }
    }

    if (!anySuccess) {
      const markedPrivate = updatedAccounts.some((a) => a?.is_private === true);
      const cleanedUsername = updatedAccounts.some(
        (a, idx) => String(a?.username || '') !== String(accounts[idx]?.username || '')
      );
      if (markedPrivate || cleanedUsername) {
        const marked = await supabaseAdmin.from('influencers').update({ accounts: updatedAccounts }).eq('id', inf.id);
        if (!marked.error) {
          const hiddenVideos = (inf as { hidden_videos?: unknown }).hidden_videos;
          await enqueueTopPostsAndRunWorker(
            supabaseAdmin,
            String(inf.id),
            updatedAccounts,
            hiddenVideos
          ).catch((err) => {
            console.error('[refreshSocialStats] enqueue top posts', err);
          });
          await revalidatePublicProfileById(supabaseAdmin, String(inf.id)).catch((err) => {
            console.error('[refreshSocialStats] revalidate', err);
          });
        }
      }
      results.push({
        id: String(inf.id),
        name: inf.display_name || String(inf.id),
        accounts: updatedAccounts.filter((a) => a?.username && a?.platform).length,
        errors: errors.length ? errors : ['Λάθος username: δεν βρέθηκαν metrics.'],
      });
      continue;
    }

    const updatePayload: {
      accounts: AccountRow[];
      last_social_refresh_at?: string;
      auditpr_audit?: AuditprAudit;
    } = {
      accounts: updatedAccounts,
      last_social_refresh_at: new Date().toISOString(),
    };

    // Gemini audit: only when we actually refreshed at least one IG/TikTok/YouTube. Multi-platform: pass all IG, TikTok, and YouTube accounts.
    if (firstRefreshedForAudit) {
      if (skipGemini) {
        console.log('[refreshSocialStats] audit skipped, skip_gemini=true', inf.id);
      } else try {
        const igTtAccounts = updatedAccounts
          .filter(
            (a) =>
              (a?.platform || '').trim() &&
              (a?.username || '').trim() &&
              ['instagram', 'tiktok', 'youtube'].includes((a.platform || '').toLowerCase())
          )
          .map((a) => ({
            platform: (a.platform || '').trim().toLowerCase(),
            username: (a.username || '').trim().replace(/^@+/, ''),
            followers: a.followers ?? undefined,
            engagement_rate: a.engagement_rate ?? undefined,
            avg_likes: a.avg_likes ?? undefined,
            avg_views: a.avg_views ?? undefined,
            posts_count: a.posts_count ?? undefined,
            engagement_rate_raw: a.engagement_rate_raw ?? undefined,
            engagement_hidden: a.engagement_hidden === true,
            suspected_fake_penalty: a.suspected_fake_penalty === true,
            fake_follower_percent: a.fake_follower_percent ?? undefined,
            suspected_fake_percent: a.suspected_fake_percent ?? undefined,
            fake_followers_percent: a.fake_followers_percent ?? undefined,
            quality_penalty_percent: a.quality_penalty_percent ?? undefined,
            er_penalty_percent: a.er_penalty_percent ?? undefined,
            penalty_percent: a.penalty_percent ?? undefined,
            er_flag_reason: a.er_flag_reason ?? undefined,
            top_posts: (a as { top_posts?: unknown }).top_posts,
          }));
        if (igTtAccounts.length > 0) {
          const shared = {
            biography: (inf as { bio?: string }).bio ?? undefined,
            category_name: (inf as { category?: string }).category ?? undefined,
            display_name: (inf as { display_name?: string }).display_name ?? undefined,
            gender: (inf as { gender?: string }).gender ?? undefined,
            location: (inf as { location?: string }).location ?? undefined,
            audience_male_percent: (inf as { audience_male_percent?: number | null }).audience_male_percent ?? undefined,
            audience_female_percent: (inf as { audience_female_percent?: number | null }).audience_female_percent ?? undefined,
            min_rate: (inf as { min_rate?: string | number | null }).min_rate ?? undefined,
            service_packages: (inf as { service_packages?: unknown }).service_packages,
            rate_card: (inf as { rate_card?: unknown }).rate_card,
            skills: (inf as { skills?: unknown }).skills,
            certifications: (inf as { certifications?: unknown }).certifications,
            languages: (inf as { languages?: string | null }).languages ?? null,
          };
          const fp = computeAuditFingerprint(igTtAccounts, shared);
          const existingAudit = (inf as { auditpr_audit?: AuditprAudit | null }).auditpr_audit;
          const existingBreakdown = existingAudit?.scoreBreakdown;
          const hasUsableAudit =
            Array.isArray(existingBreakdown) &&
            existingBreakdown.length > 0 &&
            !existingBreakdown.some((line) => String(line).includes(AUDIT_FALLBACK_MESSAGE));
          if (hasUsableAudit && existingAudit?.input_fingerprint === fp) {
            console.log('[refreshSocialStats] audit skipped, inputs unchanged', inf.id);
          } else if (isGeminiSystemicallyPaused()) {
            const reason = getGeminiSystemicPauseReason();
            errors.push(
              `Audit: Gemini systemically paused (${reason || 'billing/auth/quota'}); kept existing audit`
            );
          } else {
            try {
              const auditResult = await runAuditGeminiStrict(igTtAccounts, shared);
              const nextAudit = auditprAuditFieldAfterGeminiAttempt(auditResult, fp);
              if (nextAudit) {
                updatePayload.auditpr_audit = nextAudit;
              }
            } catch (auditErr) {
              const msg = auditErr instanceof Error ? auditErr.message : 'Failed';
              errors.push(`Audit: ${msg}`);
              if (isSystemicGeminiError(auditErr)) {
                markGeminiSystemicFailure(msg);
              }
            }
          }
        }
      } catch (auditErr) {
        errors.push(`Audit: ${auditErr instanceof Error ? auditErr.message : 'Failed'}`);
      }
    }

    let updateError = (await supabaseAdmin.from('influencers').update(updatePayload).eq('id', inf.id)).error;
    if (updateError && /column|last_social_refresh_at/i.test(updateError.message)) {
      delete updatePayload.last_social_refresh_at;
      updateError = (await supabaseAdmin.from('influencers').update(updatePayload).eq('id', inf.id)).error;
    }
    if (updateError && /column|auditpr_audit/i.test(updateError.message)) {
      delete updatePayload.auditpr_audit;
      updateError = (await supabaseAdmin.from('influencers').update(updatePayload).eq('id', inf.id)).error;
    }
    if (updateError) {
      errors.push(`DB update: ${updateError.message}`);
    } else {
      const hiddenVideos = (inf as { hidden_videos?: unknown }).hidden_videos;
      await enqueueTopPostsAndRunWorker(
        supabaseAdmin,
        String(inf.id),
        updatePayload.accounts,
        hiddenVideos
      ).catch((err) => {
        console.error('[refreshSocialStats] enqueue top posts', err);
      });
      await revalidatePublicProfileById(supabaseAdmin, String(inf.id)).catch((err) => {
        console.error('[refreshSocialStats] revalidate', err);
      });
      if (options.onApplied) {
        try {
          const oldAudit = (inf as { auditpr_audit?: AuditprAudit | null }).auditpr_audit ?? null;
          await options.onApplied({
            id: String(inf.id),
            oldAccounts: accounts,
            newAccounts: updatePayload.accounts,
            oldAudit,
            newAudit: updatePayload.auditpr_audit ?? oldAudit,
          });
        } catch (err) {
          console.error('[refreshSocialStats] onApplied', err);
        }
      }
      const total = totalFollowersFromAccounts(updatePayload.accounts);
      if (total > 0) {
        try {
          await insertFollowerSnapshot(supabaseAdmin, String(inf.id), updatePayload.accounts);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (!/relation|table|does not exist/i.test(message)) {
            errors.push(`Snapshot: ${message}`);
          }
        }
      }
    }

    results.push({
      id: String(inf.id),
      name: inf.display_name || String(inf.id),
      accounts: updatedAccounts.filter((a) => a?.username && a?.platform).length,
      errors,
    });
  }

  return {
    message: 'Refresh completed',
    refreshed: results.length,
    results,
  };
}

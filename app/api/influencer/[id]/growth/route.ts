/**
 * GET /api/influencer/[id]/growth
 * Returns 15-day follower growth for the profile card.
 * Ignores follower drops caused by removed/lost social accounts.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { totalFollowersFromAccounts } from '@/lib/parseFollowers';
import { getServerSupabaseUrl } from "@/lib/supabaseServerUrl";
import { snapshotAccountsFromProfile, type FollowerSnapshotPoint } from '@/lib/followerGrowth';
import { computeGraceFollowerChange, parseSnapshotAccounts } from '@/lib/followerGrace';

const supabaseAdmin = createClient(getServerSupabaseUrl(),
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

type InfluencerGrowthRow = {
  id: string;
  accounts?: unknown;
  created_at?: string | null;
  last_social_refresh_at?: string | null;
};

async function loadInfluencerForGrowth(
  id: string
): Promise<{ ok: true; data: InfluencerGrowthRow } | { ok: false; status: number }> {
  const full = await supabaseAdmin
    .from('influencers')
    .select('id, accounts, created_at, last_social_refresh_at')
    .eq('id', id)
    .maybeSingle();

  if (full.error && /last_social_refresh_at|column/i.test(full.error.message)) {
    const bare = await supabaseAdmin
      .from('influencers')
      .select('id, accounts, created_at')
      .eq('id', id)
      .maybeSingle();
    if (bare.error || !bare.data) return { ok: false, status: 404 };
    return { ok: true, data: bare.data };
  }

  if (full.error || !full.data) return { ok: false, status: 404 };
  return { ok: true, data: full.data };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'id required' }, { status: 400 });
    }

    const loaded = await loadInfluencerForGrowth(id);
    if (!loaded.ok) {
      return NextResponse.json({ error: 'Influencer not found' }, { status: loaded.status });
    }
    const influencer = loaded.data;

    const accounts = (influencer.accounts as Array<{
      platform?: string | null;
      username?: string | null;
      followers?: string | number | null;
    }>) ?? [];
    const currentAccounts = snapshotAccountsFromProfile(accounts);
    const currentTotal = totalFollowersFromAccounts(accounts);
    const lastSocialRefreshAt =
      typeof influencer.last_social_refresh_at === 'string' ? influencer.last_social_refresh_at : null;

    type SnapshotRow = {
      total_followers?: number | string | null;
      snapshot_at?: string | null;
      accounts?: unknown;
    };
    let snapshots: SnapshotRow[] = [];
    let snapErr: { message?: string } | null = null;

    {
      const full = await supabaseAdmin
        .from('influencer_follower_snapshots')
        .select('total_followers, snapshot_at, accounts')
        .eq('influencer_id', id)
        .order('snapshot_at', { ascending: false })
        .limit(90);
      if (full.error && /accounts|column/i.test(full.error.message || '')) {
        const bare = await supabaseAdmin
          .from('influencer_follower_snapshots')
          .select('total_followers, snapshot_at')
          .eq('influencer_id', id)
          .order('snapshot_at', { ascending: false })
          .limit(90);
        snapshots = (bare.data || []) as SnapshotRow[];
        snapErr = bare.error;
      } else {
        snapshots = (full.data || []) as SnapshotRow[];
        snapErr = full.error;
      }
    }

    if (snapErr && /relation|table|does not exist/i.test(snapErr.message || '')) {
      return NextResponse.json({
        currentTotal,
        oldTotal: null,
        growth: null,
        growthPct: null,
        series: [],
        growthAvailableFrom: null,
        statsUpdatedAt: lastSocialRefreshAt ?? undefined,
        message: 'Snapshots table not set up',
      });
    }

    if (snapErr) {
      console.warn('[influencer growth] snapshot query:', snapErr.message);
    }

    const rows: FollowerSnapshotPoint[] = [];
    for (const s of snapshots) {
      const raw = Number(s.total_followers);
      const at = s.snapshot_at ? new Date(s.snapshot_at).getTime() : NaN;
      if (!(raw > 0) || !Number.isFinite(at)) continue;
      rows.push({
        total: raw,
        at,
        accounts: parseSnapshotAccounts(s.accounts),
      });
    }

    const createdAtMs = influencer.created_at ? new Date(influencer.created_at).getTime() : Number.NaN;
    const change = computeGraceFollowerChange({
      profileCreatedAt: createdAtMs,
      snapshots: rows,
      currentAccounts,
      currentTotalRaw: currentTotal,
    });
    const latestSnapshotAt =
      typeof snapshots[0]?.snapshot_at === 'string' ? snapshots[0].snapshot_at : null;
    const statsUpdatedAt = lastSocialRefreshAt || latestSnapshotAt || null;

    return NextResponse.json({
      currentTotal: change.currentTotal,
      oldTotal: change.oldTotal,
      growth: change.growth,
      growthPct: change.growthPct,
      series: change.series,
      growthAvailableFrom: change.growthAvailableFrom,
      statsUpdatedAt: statsUpdatedAt ?? undefined,
    });
  } catch (err) {
    console.error('[influencer growth]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal error' },
      { status: 500 }
    );
  }
}

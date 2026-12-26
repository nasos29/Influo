import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerSupabaseUrl } from "@/lib/supabaseServerUrl";
import { requireActor } from "@/lib/proposalAccess";
import { isAdminUser } from "@/lib/apiAuth";

const supabaseAdmin = createClient(getServerSupabaseUrl(),
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

function isSocialOutboundProfileClick(event: { event_type: string; metadata?: unknown }): boolean {
  if (event.event_type !== 'profile_click') return false;
  const m = event.metadata as Record<string, unknown> | null | undefined;
  return !!m && typeof m === 'object' && m.source === 'social_outbound';
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const influencerId = searchParams.get('influencerId');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const session = await requireActor(request);
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (session.actor.influencerId !== influencerId && !(await isAdminUser(session.user))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!influencerId) {
      return NextResponse.json(
        { error: 'influencerId is required' },
        { status: 400 }
      );
    }

    // Overview KPI: one count, no event rows.
    if (searchParams.get('metric') === 'profile_views') {
      const { count, error: countError } = await supabaseAdmin
        .from('influencer_analytics')
        .select('id', { count: 'exact', head: true })
        .eq('influencer_id', influencerId)
        .eq('event_type', 'profile_view');
      if (countError) {
        console.error('[Analytics Stats API] profile view count', countError);
        return NextResponse.json({ error: countError.message }, { status: 500 });
      }
      return NextResponse.json({ profileViews: count ?? 0 });
    }

    // Build query with date filters. Only the columns the dashboard and admin table read.
    let query = supabaseAdmin
      .from('influencer_analytics')
      .select('id, event_type, metadata, created_at')
      .eq('influencer_id', influencerId);

    if (startDate) {
      query = query.gte('created_at', startDate);
    }
    if (endDate) {
      query = query.lte('created_at', endDate);
    }

    const { data: events, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.error('[Analytics Stats API] Error:', error);
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      );
    }

    // Calculate earnings from accepted/completed proposals
    let totalEarnings = 0;
    try {
      const { data: proposals } = await supabaseAdmin
        .from('proposals')
        .select('budget, counter_proposal_budget, status, created_at')
        .eq('influencer_id', influencerId)
        .in('status', ['accepted', 'completed']);

      if (proposals) {
        // Apply date filter if provided
        let filteredProposals = proposals;
        if (startDate || endDate) {
          filteredProposals = proposals.filter((p: any) => {
            const proposalDate = new Date(p.created_at);
            if (startDate && proposalDate < new Date(startDate)) return false;
            if (endDate && proposalDate > new Date(endDate)) return false;
            return true;
          });
        }

        totalEarnings = filteredProposals.reduce((sum: number, p: any) => {
          // Use counter_proposal_budget if available, otherwise use budget
          const budgetAmount = parseFloat(p.counter_proposal_budget || p.budget || '0');
          return sum + (isNaN(budgetAmount) ? 0 : budgetAmount);
        }, 0);
      }
    } catch (earningsError) {
      console.error('[Analytics Stats API] Error calculating earnings:', earningsError);
      // Continue without earnings if there's an error
    }

    let applicationsSubmitted = 0;
    let collaborations = 0;
    try {
      let appQuery = supabaseAdmin
        .from('campaign_applications')
        .select('id', { count: 'exact', head: true })
        .eq('influencer_id', influencerId);
      if (startDate) appQuery = appQuery.gte('created_at', startDate);
      if (endDate) appQuery = appQuery.lte('created_at', endDate);
      const { count: appCount } = await appQuery;
      applicationsSubmitted = appCount ?? 0;
      const { count: collabCount } = await supabaseAdmin
        .from('proposals')
        .select('id', { count: 'exact', head: true })
        .eq('influencer_id', influencerId)
        .in('status', ['accepted', 'completed']);
      collaborations = collabCount ?? 0;
    } catch (extraError) {
      console.error('[Analytics Stats API] applications/collaborations', extraError);
    }

    const list = events || [];
    /** Clicks toward the Influo profile (κατάλογος, κλπ.) — όχι έξοδος προς IG/TikTok/YouTube. */
    const influoProfileClicks = list.filter(
      (e) => e.event_type === 'profile_click' && !isSocialOutboundProfileClick(e)
    );
    const socialOutbound = list.filter((e) => isSocialOutboundProfileClick(e));
    const socialOutboundByPlatform: Record<string, number> = {};
    socialOutbound.forEach((e) => {
      const m = e.metadata as Record<string, unknown> | undefined;
      const p = typeof m?.platform === 'string' ? m.platform.toLowerCase() : 'unknown';
      socialOutboundByPlatform[p] = (socialOutboundByPlatform[p] || 0) + 1;
    });

    // Calculate stats
    const stats = {
      profileViews: list.filter((e) => e.event_type === 'profile_view').length,
      profileClicks: influoProfileClicks.length,
      socialOutboundClicks: socialOutbound.length,
      socialOutboundByPlatform,
      proposalsSent: list.filter((e) => e.event_type === 'proposal_sent').length,
      messagesSent: list.filter((e) => e.event_type === 'message_sent').length,
      conversationsStarted: list.filter((e) => e.event_type === 'conversation_started').length,
      totalEarnings: totalEarnings,
      applicationsSubmitted,
      collaborations,
      totalEvents: list.length,
      eventsByDate: {} as Record<
        string,
        {
          views: number;
          clicks: number;
          socialOutbound: number;
          proposals: number;
          messages: number;
          conversations: number;
        }
      >,
    };

    // Group events by date
    list.forEach((event) => {
      const date = new Date(event.created_at).toISOString().split('T')[0];
      if (!stats.eventsByDate[date]) {
        stats.eventsByDate[date] = {
          views: 0,
          clicks: 0,
          socialOutbound: 0,
          proposals: 0,
          messages: 0,
          conversations: 0,
        };
      }

      if (event.event_type === 'profile_view') stats.eventsByDate[date].views++;
      if (event.event_type === 'profile_click') {
        if (isSocialOutboundProfileClick(event)) stats.eventsByDate[date].socialOutbound++;
        else stats.eventsByDate[date].clicks++;
      }
      if (event.event_type === 'proposal_sent') stats.eventsByDate[date].proposals++;
      if (event.event_type === 'message_sent') stats.eventsByDate[date].messages++;
      if (event.event_type === 'conversation_started') stats.eventsByDate[date].conversations++;
    });

    return NextResponse.json({ stats, events: events || [] });
  } catch (err: any) {
    console.error('[Analytics Stats API] Error:', err);
    return NextResponse.json(
      { error: err.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

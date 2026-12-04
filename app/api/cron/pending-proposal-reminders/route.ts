/**
 * Daily (server cron 07:15 UTC = 09:15 Europe/Athens in winter): remind the
 * creator about an unanswered pending proposal on days 1, 3 and 6 (max 3),
 * only while the proposal is still pending and at most 14 days old.
 * Auth: Authorization: Bearer CRON_SECRET (or Vercel cron headers).
 * Optional ?dry=1 lists due proposals without sending.
 *
 *   15 7 * * * /opt/influo/cron-run.sh /api/cron/pending-proposal-reminders
 */

import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth, cronSupabaseAdmin } from "@/lib/cronRoute";
import { runPendingProposalReminders } from "@/lib/proposalReminderRun";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  const dryRun = request.nextUrl.searchParams.get("dry") === "1";

  try {
    const result = await runPendingProposalReminders(cronSupabaseAdmin(), { dryRun });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

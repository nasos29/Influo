/**
 * Daily (server cron 07:15 UTC = 09:15 Europe/Athens in winter):
 *  - remind creators about unanswered pending proposals (days 1, 3, 6; max 3)
 *  - remind brands about unanswered counter-proposals (same schedule)
 *  - remind brands about unanswered creator chat (same schedule, one thread per conversation)
 * Auth: Authorization: Bearer CRON_SECRET (or Vercel cron headers).
 * Optional ?dry=1 lists due items without sending.
 *
 *   15 7 * * * /opt/influo/cron-run.sh /api/cron/pending-proposal-reminders
 */

import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth, cronSupabaseAdmin } from "@/lib/cronRoute";
import { runBrandChatReminders } from "@/lib/brandChatReminderRun";
import { runCounterReminders } from "@/lib/counterReminderRun";
import { runPendingProposalReminders } from "@/lib/proposalReminderRun";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  const dryRun = request.nextUrl.searchParams.get("dry") === "1";
  const admin = cronSupabaseAdmin();

  try {
    const [proposals, counters, brandChats] = await Promise.all([
      runPendingProposalReminders(admin, { dryRun }),
      runCounterReminders(admin, { dryRun }),
      runBrandChatReminders(admin, { dryRun }),
    ]);
    return NextResponse.json({
      ok: true,
      dryRun,
      proposals,
      counters,
      brandChats,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

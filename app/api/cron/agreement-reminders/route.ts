/**
 * Daily (server cron 07:20 UTC = 09:20 Europe/Athens in winter): remind the
 * side that has not accepted the agreement summary (days 1, 3, 6; max 3).
 * Auth: Authorization: Bearer CRON_SECRET (or Vercel cron headers).
 * Optional ?dry=1 lists due items without sending.
 *
 *   20 7 * * * /opt/influo/cron-run.sh /api/cron/agreement-reminders
 */

import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth, cronSupabaseAdmin } from "@/lib/cronRoute";
import { runAgreementReminders } from "@/lib/agreementReminderRun";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  const dryRun = request.nextUrl.searchParams.get("dry") === "1";

  try {
    const result = await runAgreementReminders(cronSupabaseAdmin(), { dryRun });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

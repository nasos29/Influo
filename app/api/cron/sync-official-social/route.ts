/**
 * Daily official Instagram/TikTok stats sync for connected creators.
 * Auth: Authorization Bearer CRON_SECRET (or Vercel cron headers).
 * Safe to run daily; skips connections synced within the last ~20h.
 * Never logs tokens. No Gemini. No emails on reauth.
 *
 * Suggested crontab (UTC):
 *   30 5 * * * /opt/influo/cron-run.sh /api/cron/sync-official-social
 */

import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth, cronSupabaseAdmin } from "@/lib/cronRoute";
import { runOfficialSocialSync } from "@/lib/social/syncOfficialSocialCron";

export const runtime = "nodejs";
export const maxDuration = 120;

async function handle(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  try {
    const counts = await runOfficialSocialSync(cronSupabaseAdmin());
    return NextResponse.json({
      ok: true,
      synced: counts.synced,
      needsReauth: counts.needsReauth,
      failed: counts.failed,
      skippedFresh: counts.skippedFresh,
      considered: counts.considered,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    console.error("[sync-official-social]", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}

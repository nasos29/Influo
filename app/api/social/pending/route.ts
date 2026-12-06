import { NextResponse } from "next/server";
import {
  buildPendingClearCookie,
  decryptPendingPayload,
  PENDING_PLATFORM_COOKIES,
  publicPrefillFromPending,
  readCookieValue,
} from "@/lib/social/creatorPending";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET — non-secret prefill for each valid pending signup cookie.
 * DELETE — clear pending cookies.
 */
export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const out: {
    instagram?: ReturnType<typeof publicPrefillFromPending>;
    tiktok?: ReturnType<typeof publicPrefillFromPending>;
    youtube?: ReturnType<typeof publicPrefillFromPending>;
  } = {};

  for (const [platform, cookieName] of PENDING_PLATFORM_COOKIES) {
    const raw = readCookieValue(cookieHeader, cookieName);
    if (!raw) continue;
    const payload = decryptPendingPayload(raw);
    if (payload?.platform === platform) {
      out[platform] = publicPrefillFromPending(payload);
    }
  }

  return NextResponse.json({ ok: true, pending: out });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, cleared: true });
  for (const [, cookieName] of PENDING_PLATFORM_COOKIES) {
    res.headers.append("Set-Cookie", buildPendingClearCookie(cookieName));
  }
  return res;
}

import { NextResponse } from "next/server";
import {
  buildPendingClearCookie,
  decryptPendingPayload,
  PENDING_INSTAGRAM_COOKIE,
  PENDING_TIKTOK_COOKIE,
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
  } = {};

  const igRaw = readCookieValue(cookieHeader, PENDING_INSTAGRAM_COOKIE);
  if (igRaw) {
    const payload = decryptPendingPayload(igRaw);
    if (payload && payload.platform === "instagram") {
      out.instagram = publicPrefillFromPending(payload);
    }
  }

  const ttRaw = readCookieValue(cookieHeader, PENDING_TIKTOK_COOKIE);
  if (ttRaw) {
    const payload = decryptPendingPayload(ttRaw);
    if (payload && payload.platform === "tiktok") {
      out.tiktok = publicPrefillFromPending(payload);
    }
  }

  return NextResponse.json({ ok: true, pending: out });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, cleared: true });
  res.headers.append("Set-Cookie", buildPendingClearCookie(PENDING_INSTAGRAM_COOKIE));
  res.headers.append("Set-Cookie", buildPendingClearCookie(PENDING_TIKTOK_COOKIE));
  return res;
}

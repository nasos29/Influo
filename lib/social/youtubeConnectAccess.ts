/**
 * Server-only YouTube tester-gate helpers (cookie HMAC, key compare).
 * Never log the tester key, emails, or tokens.
 */

import { createHash, createHmac, timingSafeEqual } from "crypto";
import { buildPendingSetCookie } from "@/lib/social/creatorPending";
import {
  YOUTUBE_CONNECT_TESTER_KEY_ENV,
  YOUTUBE_TESTER_COOKIE,
  YOUTUBE_TESTER_COOKIE_MAX_AGE_SEC,
  YOUTUBE_TESTER_QUERY_PARAM,
} from "@/lib/social/youtubeConnectEnabled";

const COOKIE_PAYLOAD = "influo-yt-tester-v1";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function safeEqualString(a: string, b: string): boolean {
  const ha = sha256(a);
  const hb = sha256(b);
  return timingSafeEqual(ha, hb);
}

export function configuredYouTubeTesterKey(
  raw: string | undefined = process.env[YOUTUBE_CONNECT_TESTER_KEY_ENV]
): string {
  return String(raw ?? "").trim();
}

export function providedTesterKeyMatches(
  provided: string | null | undefined,
  expected: string = configuredYouTubeTesterKey()
): boolean {
  const got = String(provided ?? "").trim();
  if (!expected || !got) return false;
  return safeEqualString(got, expected);
}

export function youtubeTesterCookieToken(
  key: string = configuredYouTubeTesterKey()
): string {
  if (!key) return "";
  return createHmac("sha256", key).update(COOKIE_PAYLOAD).digest("hex");
}

export function youtubeTesterCookieMatches(
  cookieValue: string | null | undefined,
  key: string = configuredYouTubeTesterKey()
): boolean {
  const token = youtubeTesterCookieToken(key);
  const got = String(cookieValue ?? "").trim();
  if (!token || !got) return false;
  return safeEqualString(got, token);
}

export function readYouTubeTesterKeyFromRequest(request: Request): string | null {
  try {
    const url = new URL(request.url);
    const fromQuery = url.searchParams.get(YOUTUBE_TESTER_QUERY_PARAM);
    if (fromQuery && fromQuery.trim()) return fromQuery.trim();
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function buildYouTubeTesterSetCookie(key: string = configuredYouTubeTesterKey()): string | null {
  const token = youtubeTesterCookieToken(key);
  if (!token) return null;
  return buildPendingSetCookie({
    name: YOUTUBE_TESTER_COOKIE,
    value: token,
    maxAge: YOUTUBE_TESTER_COOKIE_MAX_AGE_SEC,
  });
}

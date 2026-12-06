/**
 * YouTube connect access:
 * - Public flag NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED (rebuild required) opens it for everyone.
 * - Otherwise only admins, YOUTUBE_CONNECT_TESTER_EMAILS, or a valid tester key/cookie.
 * Default is off for the public. This file stays isomorphic (no Node crypto).
 */

export const SOCIAL_YT_CONNECT_ENABLED_ENV = "NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED";
export const YOUTUBE_CONNECT_TESTER_EMAILS_ENV = "YOUTUBE_CONNECT_TESTER_EMAILS";
export const YOUTUBE_CONNECT_TESTER_KEY_ENV = "YOUTUBE_CONNECT_TESTER_KEY";
export const YOUTUBE_TESTER_QUERY_PARAM = "yt_test";
export const YOUTUBE_TESTER_COOKIE = "influo_yt_tester";
export const YOUTUBE_TESTER_COOKIE_MAX_AGE_SEC = 14 * 24 * 60 * 60;

export function isYouTubeConnectEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED
): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Comma / semicolon / whitespace separated emails (lowercased). */
export function parseYouTubeTesterEmails(
  raw: string | undefined = process.env.YOUTUBE_CONNECT_TESTER_EMAILS
): string[] {
  return String(raw ?? "")
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.includes("@"));
}

export function emailIsYouTubeTester(
  email: string | null | undefined,
  allowlist: readonly string[] = parseYouTubeTesterEmails()
): boolean {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return false;
  return allowlist.includes(e);
}

export type YouTubeConnectAccessReason =
  | "public"
  | "admin"
  | "allowlist"
  | "tester_key"
  | "disabled";

export type YouTubeConnectAccess = {
  allowed: boolean;
  reason: YouTubeConnectAccessReason;
};

/**
 * Pure gate. `keyMatches` / `cookieValid` are precomputed on the server
 * (HMAC / timing-safe compare live in youtubeConnectAccess.ts).
 */
export function evaluateYouTubeConnectAccess(opts: {
  publicEnabled: boolean;
  isAdmin?: boolean;
  email?: string | null;
  allowlist?: readonly string[];
  keyMatches?: boolean;
  cookieValid?: boolean;
}): YouTubeConnectAccess {
  if (opts.publicEnabled) return { allowed: true, reason: "public" };
  if (opts.isAdmin) return { allowed: true, reason: "admin" };
  if (emailIsYouTubeTester(opts.email, opts.allowlist ?? [])) {
    return { allowed: true, reason: "allowlist" };
  }
  if (opts.keyMatches || opts.cookieValid) {
    return { allowed: true, reason: "tester_key" };
  }
  return { allowed: false, reason: "disabled" };
}

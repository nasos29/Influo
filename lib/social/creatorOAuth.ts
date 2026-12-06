/**
 * Shared helpers for ordinary creator Instagram/TikTok/YouTube OAuth (connect + signup).
 * Admin spike flows stay in instagramAdminConfig / tiktokAdminConfig.
 */

import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import type { OAuthStatePurpose } from "@/lib/social/tokenCrypto";

export const CREATOR_CONNECT_PURPOSE = "creator_connect" as const;
export const CREATOR_SIGNUP_PURPOSE = "creator_signup" as const;

export type CreatorOAuthMode = "connect" | "signup";
export type CreatorSocialPlatform = "instagram" | "tiktok" | "youtube";
export type CreatorSocialResult = "ok" | "error";
export type CreatorSocialReason =
  | "denied"
  | "personal_account"
  | "already_linked"
  | "failed"
  | "invalid_state"
  | "state_replay"
  | "missing_code_or_state";

export const DEFAULT_CREATOR_CONNECT_RETURN_TO = "/dashboard";
/** InfluencerSignupForm is mounted via HomePage when ?signup=influencer. */
export const DEFAULT_CREATOR_SIGNUP_RETURN_TO = "/?signup=influencer";

export function isCreatorOAuthPurpose(
  purpose: string | null | undefined
): purpose is typeof CREATOR_CONNECT_PURPOSE | typeof CREATOR_SIGNUP_PURPOSE {
  return purpose === CREATOR_CONNECT_PURPOSE || purpose === CREATOR_SIGNUP_PURPOSE;
}

export function isAdminOAuthPurpose(purpose: string | null | undefined): boolean {
  return purpose === "admin_ig_test" || purpose === "admin_tt_test";
}

/**
 * Same-site relative path only: starts with `/`, not `//`, no scheme.
 * Rejects protocol-relative, absolute URLs, and backslash tricks.
 */
export function isSafeReturnTo(raw: string | null | undefined): boolean {
  if (raw == null) return false;
  const s = String(raw).trim();
  if (!s) return false;
  if (!s.startsWith("/")) return false;
  if (s.startsWith("//")) return false;
  if (s.includes("://")) return false;
  if (s.includes("\\")) return false;
  if (/[\x00-\x1f]/.test(s)) return false;
  return true;
}

export function resolveCreatorReturnTo(
  mode: CreatorOAuthMode,
  returnTo?: string | null
): string {
  if (isSafeReturnTo(returnTo)) return String(returnTo).trim();
  return mode === "signup" ? DEFAULT_CREATOR_SIGNUP_RETURN_TO : DEFAULT_CREATOR_CONNECT_RETURN_TO;
}

export function purposeForCreatorMode(mode: CreatorOAuthMode): OAuthStatePurpose {
  return mode === "signup" ? CREATOR_SIGNUP_PURPOSE : CREATOR_CONNECT_PURPOSE;
}

/** Pure gate for POST .../creator/start (no I/O). */
export function evaluateCreatorStartAccess(opts: {
  mode: string | null | undefined;
  hasUser: boolean;
  hasInfluencerRow: boolean;
}): { status: 200 | 400 | 401 | 404; reason?: string; mode?: CreatorOAuthMode } {
  const mode = String(opts.mode || "").trim().toLowerCase();
  if (mode !== "connect" && mode !== "signup") {
    return { status: 400, reason: "invalid_mode" };
  }
  if (mode === "signup") {
    return { status: 200, mode: "signup" };
  }
  if (!opts.hasUser) return { status: 401, reason: "unauthorized" };
  if (!opts.hasInfluencerRow) return { status: 404, reason: "influencer_not_found" };
  return { status: 200, mode: "connect" };
}

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://www.influo.gr").replace(/\/$/, "");
}

/** Append social=ok|error&platform=...&reason=... onto a relative returnTo. */
export function buildCreatorCallbackUrl(
  returnTo: string,
  params: {
    social: CreatorSocialResult;
    platform: CreatorSocialPlatform;
    reason?: string;
  }
): string {
  const safe = resolveCreatorReturnTo("connect", returnTo);
  const url = new URL(safe, siteOrigin());
  url.searchParams.set("social", params.social);
  url.searchParams.set("platform", params.platform);
  if (params.reason) url.searchParams.set("reason", params.reason);
  return url.toString();
}

export type InfluencerAccountEntry = {
  platform?: string | null;
  username?: string | null;
  followers?: string | number | null;
  engagement_rate?: string | number | null;
  avg_likes?: string | number | null;
  oauth_connected?: boolean;
  [key: string]: unknown;
};

const PLATFORM_LABELS: Record<CreatorSocialPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export function creatorPlatformLabel(platform: CreatorSocialPlatform): string {
  return PLATFORM_LABELS[platform];
}

function platformLabel(platform: CreatorSocialPlatform): string {
  return creatorPlatformLabel(platform);
}

function platformsMatch(a: string | null | undefined, b: CreatorSocialPlatform): boolean {
  return String(a || "").trim().toLowerCase() === b;
}

/**
 * Set official username + oauth_connected on the matching accounts entry.
 * Adds a minimal entry when missing. Does not touch other platforms/metrics.
 */
export function patchAccountsForOauthConnect(
  accounts: unknown,
  platform: CreatorSocialPlatform,
  officialUsername: string
): InfluencerAccountEntry[] {
  const list: InfluencerAccountEntry[] = Array.isArray(accounts)
    ? accounts.map((a) =>
        a && typeof a === "object" ? ({ ...(a as InfluencerAccountEntry) } as InfluencerAccountEntry) : {}
      )
    : [];
  const username = normalizeAccountUsername(platform, officialUsername);
  const idx = list.findIndex((a) => platformsMatch(a.platform, platform));
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      platform: list[idx]!.platform || platformLabel(platform),
      username,
      oauth_connected: true,
    };
    return list;
  }
  list.push({
    platform: platformLabel(platform),
    username,
    followers: "",
    engagement_rate: "",
    avg_likes: "",
    oauth_connected: true,
  });
  return list;
}

/** Clear oauth_connected on the matching platform entry (leave username/metrics). */
export function patchAccountsForOauthDisconnect(
  accounts: unknown,
  platform: CreatorSocialPlatform
): InfluencerAccountEntry[] {
  const list: InfluencerAccountEntry[] = Array.isArray(accounts)
    ? accounts.map((a) =>
        a && typeof a === "object" ? ({ ...(a as InfluencerAccountEntry) } as InfluencerAccountEntry) : {}
      )
    : [];
  return list.map((a) => {
    if (!platformsMatch(a.platform, platform)) return a;
    const next = { ...a };
    delete next.oauth_connected;
    return next;
  });
}

export type AlreadyLinkedLookup = {
  influencer_id: string;
  is_active: boolean | null;
};

/**
 * True when the platform account id is actively linked to a different influencer.
 * For signup (no self id), any active link counts as already linked.
 */
export function isAlreadyLinkedToOther(
  rows: AlreadyLinkedLookup[] | null | undefined,
  selfInfluencerId: string | null | undefined
): boolean {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  const self = (selfInfluencerId || "").trim();
  for (const row of rows) {
    if (!row?.is_active) continue;
    const other = (row.influencer_id || "").trim();
    if (!other) continue;
    if (!self || other !== self) return true;
  }
  return false;
}

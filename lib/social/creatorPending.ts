/**
 * Encrypted httpOnly pending-OAuth cookies for creator signup (pre-account).
 * Tokens never appear in public prefill responses.
 */

import { encryptSecret, decryptSecret } from "@/lib/social/tokenCrypto";
import type { AudienceDemographicsSummary } from "@/lib/social/demographicsSummary";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";

export const PENDING_COOKIE_MAX_AGE_SEC = 30 * 60;
/** Soft cap so Set-Cookie stays under typical ~4KB header limits. */
export const PENDING_COOKIE_SOFT_MAX_BYTES = 3800;

export const PENDING_INSTAGRAM_COOKIE = "influo_social_pending_instagram";
export const PENDING_TIKTOK_COOKIE = "influo_social_pending_tiktok";
export const PENDING_YOUTUBE_COOKIE = "influo_social_pending_youtube";

/** Ordered platform → cookie name pairs for pending signup flows. */
export const PENDING_PLATFORM_COOKIES = [
  ["instagram", PENDING_INSTAGRAM_COOKIE],
  ["tiktok", PENDING_TIKTOK_COOKIE],
  ["youtube", PENDING_YOUTUBE_COOKIE],
] as const satisfies ReadonlyArray<readonly [CreatorSocialPlatform, string]>;

export type CreatorSocialPrefill = {
  platform: CreatorSocialPlatform;
  username: string;
  displayName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  followers?: number | null;
  postsCount?: number | null;
  likesCount?: number | null;
  audience?: AudienceDemographicsSummary | null;
};

export type PendingSocialSecretPayload = {
  v: 1;
  platform: CreatorSocialPlatform;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  refreshTokenExpiresAt?: string | null;
  grantedScopes?: string[] | null;
  igUserId?: string | null;
  platformUserId?: string | null;
  clientBusinessId?: string | null;
  configId?: string | null;
  graphVersion?: string | null;
  prefill: CreatorSocialPrefill;
  createdAt: string;
};

const PENDING_COOKIE_BY_PLATFORM: Record<CreatorSocialPlatform, string> = {
  instagram: PENDING_INSTAGRAM_COOKIE,
  tiktok: PENDING_TIKTOK_COOKIE,
  youtube: PENDING_YOUTUBE_COOKIE,
};

export function pendingCookieName(platform: CreatorSocialPlatform): string {
  return PENDING_COOKIE_BY_PLATFORM[platform];
}

export function encryptPendingPayload(payload: PendingSocialSecretPayload): string {
  return encryptSecret(JSON.stringify(payload));
}

export function decryptPendingPayload(raw: string): PendingSocialSecretPayload | null {
  try {
    const plain = decryptSecret(raw);
    const parsed = JSON.parse(plain) as PendingSocialSecretPayload;
    if (!parsed || parsed.v !== 1) return null;
    if (!(parsed.platform in PENDING_COOKIE_BY_PLATFORM)) {
      return null;
    }
    if (!parsed.accessToken || typeof parsed.accessToken !== "string") return null;
    if (!parsed.prefill || typeof parsed.prefill !== "object") return null;
    if (parsed.prefill.platform !== parsed.platform) return null;
    if (!parsed.prefill.username || typeof parsed.prefill.username !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Public, non-secret view of a pending connection (no tokens). */
export function publicPrefillFromPending(
  payload: PendingSocialSecretPayload
): CreatorSocialPrefill {
  const p = payload.prefill;
  return {
    platform: payload.platform,
    username: p.username,
    displayName: p.displayName ?? null,
    bio: p.bio ?? null,
    avatarUrl: p.avatarUrl ?? null,
    followers: typeof p.followers === "number" ? p.followers : null,
    postsCount: typeof p.postsCount === "number" ? p.postsCount : null,
    likesCount: typeof p.likesCount === "number" ? p.likesCount : null,
    audience: p.audience
      ? {
          malePercent: p.audience.malePercent,
          femalePercent: p.audience.femalePercent,
          topAge: p.audience.topAge,
        }
      : null,
  };
}

/** Assert serialized public prefill never contains token-like keys. */
export function prefillContainsSecrets(prefill: CreatorSocialPrefill): boolean {
  const blob = JSON.stringify(prefill).toLowerCase();
  return (
    blob.includes("accesstoken") ||
    blob.includes("access_token") ||
    blob.includes("refreshtoken") ||
    blob.includes("refresh_token") ||
    blob.includes("encrypted_") ||
    /["']token["']\s*:/.test(blob)
  );
}

export type PendingCookieSetOptions = {
  name: string;
  value: string;
  maxAge: number;
};

export function buildPendingSetCookie(opts: PendingCookieSetOptions): string {
  const parts = [
    `${opts.name}=${opts.value}`,
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ];
  return parts.join("; ");
}

export function buildPendingClearCookie(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

/** Parse a single cookie value from a Cookie header. */
export function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    return part.slice(idx + 1).trim();
  }
  return null;
}

export function encodePendingCookieValue(payload: PendingSocialSecretPayload): {
  ok: true;
  value: string;
  bytes: number;
} | { ok: false; reason: "too_large" | "encrypt_failed" } {
  try {
    const value = encryptPendingPayload(payload);
    const bytes = Buffer.byteLength(value, "utf8");
    if (bytes > PENDING_COOKIE_SOFT_MAX_BYTES) {
      return { ok: false, reason: "too_large" };
    }
    return { ok: true, value, bytes };
  } catch {
    return { ok: false, reason: "encrypt_failed" };
  }
}

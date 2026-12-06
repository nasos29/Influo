/**
 * Resolve a usable creator access token for later sync jobs.
 * TikTok: refresh-token rotation persisted atomically.
 * Instagram: attempt long-lived refresh when expiring within 7 days.
 */

import { supabaseService } from "@/lib/apiAuth";
import {
  exchangeForLongLivedToken,
  redactSecrets as redactIgSecrets,
} from "@/lib/social/instagramUnified";
import {
  accessTokenNeedsRefresh,
  isCompleteTikTokTokenSet,
  mergeGrantedScopes,
  redactSecrets as redactTtSecrets,
  refreshTikTokAccessToken,
  tokenExpiryIsoFromSeconds,
} from "@/lib/social/tiktokUnified";
import { decryptSecret, encryptSecret } from "@/lib/social/tokenCrypto";

export const IG_REFRESH_WITHIN_MS = 7 * 24 * 60 * 60 * 1000;

export type CreatorConnectionTokenRow = {
  id: string;
  influencer_id: string;
  platform: string;
  encrypted_access_token: string;
  encrypted_refresh_token?: string | null;
  token_expires_at?: string | null;
  refresh_token_expires_at?: string | null;
  granted_scopes?: string[] | null;
  is_active?: boolean | null;
  last_error?: string | null;
};

export type CreatorAccessTokenResult =
  | { ok: true; accessToken: string; tokenExpiresAt: string | null; refreshed: boolean }
  | { ok: false; needsReauth: true; reason: string };

async function markReauthRequired(connectionId: string, platform: string): Promise<void> {
  try {
    await supabaseService()
      .from("social_connections")
      .update({
        last_error: "reauth_required",
        updated_at: new Date().toISOString(),
      })
      .eq("id", connectionId)
      .eq("platform", platform);
  } catch {
    // best-effort
  }
}

function expiresWithin(expiresAtIso: string | null | undefined, withinMs: number, nowMs = Date.now()): boolean {
  if (!expiresAtIso) return true;
  const t = Date.parse(expiresAtIso);
  if (!Number.isFinite(t)) return true;
  return t <= nowMs + withinMs;
}

async function getValidTikTokAccessToken(
  row: CreatorConnectionTokenRow
): Promise<CreatorAccessTokenResult> {
  if (!row.encrypted_refresh_token) {
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "missing_refresh_token" };
  }

  let accessPlain: string;
  try {
    accessPlain = decryptSecret(row.encrypted_access_token);
  } catch (e) {
    const message = e instanceof Error ? e.message : "decrypt_failed";
    console.error("[creator-tokens] tiktok decrypt access failed", redactTtSecrets(message));
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "decrypt_failed" };
  }

  if (!accessTokenNeedsRefresh(row.token_expires_at)) {
    return {
      ok: true,
      accessToken: accessPlain,
      tokenExpiresAt: row.token_expires_at ?? null,
      refreshed: false,
    };
  }

  let refreshPlain: string;
  try {
    refreshPlain = decryptSecret(row.encrypted_refresh_token);
  } catch (e) {
    const message = e instanceof Error ? e.message : "decrypt_failed";
    console.error("[creator-tokens] tiktok decrypt refresh failed", redactTtSecrets(message));
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "decrypt_failed" };
  }

  const refreshed = await refreshTikTokAccessToken(refreshPlain);
  if (!refreshed.ok) {
    console.error("[creator-tokens] tiktok refresh failed", {
      error: redactTtSecrets(refreshed.error),
      code: refreshed.errorCode,
    });
    await markReauthRequired(row.id, "tiktok");
    return {
      ok: false,
      needsReauth: true,
      reason: refreshed.requiresReauth ? "reauth_required" : "refresh_failed",
    };
  }

  if (!isCompleteTikTokTokenSet(refreshed.token)) {
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "incomplete_refresh_token" };
  }

  let encAccess: string;
  let encRefresh: string;
  try {
    encAccess = encryptSecret(refreshed.token.accessToken);
    encRefresh = encryptSecret(refreshed.token.refreshToken);
  } catch (e) {
    const message = e instanceof Error ? e.message : "encrypt_failed";
    console.error("[creator-tokens] tiktok encrypt after refresh failed", redactTtSecrets(message));
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "encrypt_failed_after_rotation" };
  }

  const accessExpiresAt = tokenExpiryIsoFromSeconds(refreshed.token.expiresIn);
  const refreshExpiresAt = tokenExpiryIsoFromSeconds(refreshed.token.refreshExpiresIn);
  const previousScopes = Array.isArray(row.granted_scopes) ? row.granted_scopes : null;
  const mergedScopes = mergeGrantedScopes(previousScopes, refreshed.token.scope);

  const updatePayload: Record<string, unknown> = {
    encrypted_access_token: encAccess,
    encrypted_refresh_token: encRefresh,
    token_expires_at: accessExpiresAt,
    refresh_token_expires_at: refreshExpiresAt,
    last_error: null,
    last_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (mergedScopes) updatePayload.granted_scopes = mergedScopes;

  const { error: upErr } = await supabaseService()
    .from("social_connections")
    .update(updatePayload)
    .eq("id", row.id)
    .eq("platform", "tiktok");

  if (upErr) {
    console.error("[creator-tokens] CRITICAL: tiktok refresh rotated but persist failed", upErr.message);
    await markReauthRequired(row.id, "tiktok");
    return { ok: false, needsReauth: true, reason: "persist_failed_after_rotation" };
  }

  return {
    ok: true,
    accessToken: refreshed.token.accessToken,
    tokenExpiresAt: accessExpiresAt,
    refreshed: true,
  };
}

async function getValidInstagramAccessToken(
  row: CreatorConnectionTokenRow
): Promise<CreatorAccessTokenResult> {
  let accessPlain: string;
  try {
    accessPlain = decryptSecret(row.encrypted_access_token);
  } catch (e) {
    const message = e instanceof Error ? e.message : "decrypt_failed";
    console.error("[creator-tokens] ig decrypt failed", redactIgSecrets(message));
    await markReauthRequired(row.id, "instagram");
    return { ok: false, needsReauth: true, reason: "decrypt_failed" };
  }

  if (!accessPlain) {
    await markReauthRequired(row.id, "instagram");
    return { ok: false, needsReauth: true, reason: "missing_access_token" };
  }

  const expired =
    row.token_expires_at != null &&
    Number.isFinite(Date.parse(row.token_expires_at)) &&
    Date.parse(row.token_expires_at) <= Date.now();

  if (expired) {
    // Try one long-lived refresh even when already expired (Meta allows for long-lived).
    const exchanged = await exchangeForLongLivedToken(accessPlain);
    if (!exchanged?.accessToken) {
      await markReauthRequired(row.id, "instagram");
      return { ok: false, needsReauth: true, reason: "reauth_required" };
    }
    return persistInstagramToken(row, exchanged.accessToken, exchanged.expiresIn, true);
  }

  if (!expiresWithin(row.token_expires_at, IG_REFRESH_WITHIN_MS)) {
    return {
      ok: true,
      accessToken: accessPlain,
      tokenExpiresAt: row.token_expires_at ?? null,
      refreshed: false,
    };
  }

  const exchanged = await exchangeForLongLivedToken(accessPlain);
  if (!exchanged?.accessToken) {
    // Still valid for now — return current token; do not force reauth yet.
    return {
      ok: true,
      accessToken: accessPlain,
      tokenExpiresAt: row.token_expires_at ?? null,
      refreshed: false,
    };
  }

  return persistInstagramToken(row, exchanged.accessToken, exchanged.expiresIn, true);
}

async function persistInstagramToken(
  row: CreatorConnectionTokenRow,
  accessToken: string,
  expiresIn: number | null,
  refreshed: boolean
): Promise<CreatorAccessTokenResult> {
  let enc: string;
  try {
    enc = encryptSecret(accessToken);
  } catch (e) {
    const message = e instanceof Error ? e.message : "encrypt_failed";
    console.error("[creator-tokens] ig encrypt failed", redactIgSecrets(message));
    await markReauthRequired(row.id, "instagram");
    return { ok: false, needsReauth: true, reason: "encrypt_failed" };
  }

  const tokenExpiresAt =
    expiresIn != null && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000).toISOString()
      : row.token_expires_at ?? null;

  const { error: upErr } = await supabaseService()
    .from("social_connections")
    .update({
      encrypted_access_token: enc,
      token_expires_at: tokenExpiresAt,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("platform", "instagram");

  if (upErr) {
    console.error("[creator-tokens] ig persist after refresh failed", upErr.message);
    // Token may still be usable in-memory for this call.
    return {
      ok: true,
      accessToken,
      tokenExpiresAt,
      refreshed,
    };
  }

  return { ok: true, accessToken, tokenExpiresAt, refreshed };
}

/**
 * Return a valid access token for an active creator social_connections row.
 * On invalid/expired with no refresh path → last_error=reauth_required and needsReauth.
 */
export async function getValidCreatorAccessToken(
  connectionRow: CreatorConnectionTokenRow
): Promise<CreatorAccessTokenResult> {
  const platform = String(connectionRow.platform || "").trim().toLowerCase();
  if (!connectionRow.id || !connectionRow.encrypted_access_token) {
    return { ok: false, needsReauth: true, reason: "invalid_row" };
  }
  if (connectionRow.is_active === false) {
    return { ok: false, needsReauth: true, reason: "inactive" };
  }

  if (platform === "tiktok") {
    return getValidTikTokAccessToken(connectionRow);
  }
  if (platform === "instagram") {
    return getValidInstagramAccessToken(connectionRow);
  }
  return { ok: false, needsReauth: true, reason: "unsupported_platform" };
}

/**
 * Resolve a usable creator access token for later sync jobs.
 * TikTok: refresh-token rotation persisted atomically.
 * YouTube: refresh when access token expires within 5 minutes; persist new access (+ refresh if rotated).
 * Instagram: attempt long-lived refresh when expiring within 7 days.
 */

import { supabaseService } from "@/lib/apiAuth";
import {
  exchangeForLongLivedToken,
  isInstagramLoginConnection,
  redactSecrets as redactIgSecrets,
  refreshInstagramLoginToken,
} from "@/lib/social/instagramUnified";
import {
  accessTokenNeedsRefresh,
  isCompleteTikTokTokenSet,
  mergeGrantedScopes,
  redactSecrets as redactTtSecrets,
  refreshTikTokAccessToken,
  tokenExpiryIsoFromSeconds,
} from "@/lib/social/tiktokUnified";
import {
  accessTokenNeedsRefresh as youtubeAccessTokenNeedsRefresh,
  isCompleteYouTubeTokenSet,
  mergeGrantedScopes as mergeYouTubeGrantedScopes,
  redactSecrets as redactYtSecrets,
  refreshYouTubeAccessToken,
  tokenExpiryIsoFromSeconds as youtubeTokenExpiryIsoFromSeconds,
} from "@/lib/social/youtubeUnified";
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
  /** Distinguishes Facebook Login vs Instagram Login (`instagram_login`). */
  config_id?: string | null;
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

async function reauthFailure(
  row: CreatorConnectionTokenRow,
  platform: string,
  reason: string
): Promise<CreatorAccessTokenResult> {
  await markReauthRequired(row.id, platform);
  return { ok: false, needsReauth: true, reason };
}

function decryptOrNull(encrypted: string, logLabel: string): string | null {
  try {
    return decryptSecret(encrypted);
  } catch (e) {
    const message = e instanceof Error ? e.message : "decrypt_failed";
    console.error(logLabel, redactTtSecrets(message));
    return null;
  }
}

async function persistTikTokRotatedTokens(
  row: CreatorConnectionTokenRow,
  refreshed: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    refreshExpiresIn: number;
    scope?: string | null;
  }
): Promise<CreatorAccessTokenResult> {
  let encAccess: string;
  let encRefresh: string;
  try {
    encAccess = encryptSecret(refreshed.accessToken);
    encRefresh = encryptSecret(refreshed.refreshToken);
  } catch (e) {
    const message = e instanceof Error ? e.message : "encrypt_failed";
    console.error("[creator-tokens] tiktok encrypt after refresh failed", redactTtSecrets(message));
    return reauthFailure(row, "tiktok", "encrypt_failed_after_rotation");
  }

  const accessExpiresAt = tokenExpiryIsoFromSeconds(refreshed.expiresIn);
  const refreshExpiresAt = tokenExpiryIsoFromSeconds(refreshed.refreshExpiresIn);
  const previousScopes = Array.isArray(row.granted_scopes) ? row.granted_scopes : null;
  const mergedScopes = mergeGrantedScopes(previousScopes, refreshed.scope);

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
    return reauthFailure(row, "tiktok", "persist_failed_after_rotation");
  }

  return {
    ok: true,
    accessToken: refreshed.accessToken,
    tokenExpiresAt: accessExpiresAt,
    refreshed: true,
  };
}

async function getValidTikTokAccessToken(
  row: CreatorConnectionTokenRow
): Promise<CreatorAccessTokenResult> {
  if (!row.encrypted_refresh_token) {
    return reauthFailure(row, "tiktok", "missing_refresh_token");
  }

  const accessPlain = decryptOrNull(
    row.encrypted_access_token,
    "[creator-tokens] tiktok decrypt access failed"
  );
  if (accessPlain == null) {
    return reauthFailure(row, "tiktok", "decrypt_failed");
  }

  if (!accessTokenNeedsRefresh(row.token_expires_at)) {
    return {
      ok: true,
      accessToken: accessPlain,
      tokenExpiresAt: row.token_expires_at ?? null,
      refreshed: false,
    };
  }

  const refreshPlain = decryptOrNull(
    row.encrypted_refresh_token,
    "[creator-tokens] tiktok decrypt refresh failed"
  );
  if (refreshPlain == null) {
    return reauthFailure(row, "tiktok", "decrypt_failed");
  }

  const refreshed = await refreshTikTokAccessToken(refreshPlain);
  if (!refreshed.ok) {
    console.error("[creator-tokens] tiktok refresh failed", {
      error: redactTtSecrets(refreshed.error),
      code: refreshed.errorCode,
    });
    return reauthFailure(
      row,
      "tiktok",
      refreshed.requiresReauth ? "reauth_required" : "refresh_failed"
    );
  }

  if (!isCompleteTikTokTokenSet(refreshed.token)) {
    return reauthFailure(row, "tiktok", "incomplete_refresh_token");
  }

  return persistTikTokRotatedTokens(row, refreshed.token);
}

async function refreshInstagramAccessTokenForRow(
  row: CreatorConnectionTokenRow,
  accessPlain: string
): Promise<Awaited<ReturnType<typeof exchangeForLongLivedToken>>> {
  if (isInstagramLoginConnection(row.config_id)) {
    return refreshInstagramLoginToken(accessPlain);
  }
  return exchangeForLongLivedToken(accessPlain);
}

async function persistYouTubeRefreshedTokens(
  row: CreatorConnectionTokenRow,
  refreshed: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    scope?: string | null;
  }
): Promise<CreatorAccessTokenResult> {
  let encAccess: string;
  let encRefresh: string;
  try {
    encAccess = encryptSecret(refreshed.accessToken);
    encRefresh = encryptSecret(refreshed.refreshToken);
  } catch (e) {
    const message = e instanceof Error ? e.message : "encrypt_failed";
    console.error("[creator-tokens] youtube encrypt after refresh failed", redactYtSecrets(message));
    return reauthFailure(row, "youtube", "encrypt_failed_after_refresh");
  }

  const accessExpiresAt = youtubeTokenExpiryIsoFromSeconds(refreshed.expiresIn);
  const previousScopes = Array.isArray(row.granted_scopes) ? row.granted_scopes : null;
  const mergedScopes = mergeYouTubeGrantedScopes(previousScopes, refreshed.scope);

  const updatePayload: Record<string, unknown> = {
    encrypted_access_token: encAccess,
    encrypted_refresh_token: encRefresh,
    token_expires_at: accessExpiresAt,
    last_error: null,
    last_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (mergedScopes) updatePayload.granted_scopes = mergedScopes;

  const { error: upErr } = await supabaseService()
    .from("social_connections")
    .update(updatePayload)
    .eq("id", row.id)
    .eq("platform", "youtube");

  if (upErr) {
    console.error("[creator-tokens] CRITICAL: youtube refresh but persist failed", upErr.message);
    return reauthFailure(row, "youtube", "persist_failed_after_refresh");
  }

  return {
    ok: true,
    accessToken: refreshed.accessToken,
    tokenExpiresAt: accessExpiresAt,
    refreshed: true,
  };
}

async function getValidYouTubeAccessToken(
  row: CreatorConnectionTokenRow
): Promise<CreatorAccessTokenResult> {
  if (!row.encrypted_refresh_token) {
    return reauthFailure(row, "youtube", "missing_refresh_token");
  }

  const accessPlain = decryptOrNull(
    row.encrypted_access_token,
    "[creator-tokens] youtube decrypt access failed"
  );
  if (accessPlain == null) {
    return reauthFailure(row, "youtube", "decrypt_failed");
  }

  if (!youtubeAccessTokenNeedsRefresh(row.token_expires_at)) {
    return {
      ok: true,
      accessToken: accessPlain,
      tokenExpiresAt: row.token_expires_at ?? null,
      refreshed: false,
    };
  }

  const refreshPlain = decryptOrNull(
    row.encrypted_refresh_token,
    "[creator-tokens] youtube decrypt refresh failed"
  );
  if (refreshPlain == null) {
    return reauthFailure(row, "youtube", "decrypt_failed");
  }

  const refreshed = await refreshYouTubeAccessToken(refreshPlain);
  if (!refreshed.ok) {
    console.error("[creator-tokens] youtube refresh failed", {
      error: redactYtSecrets(refreshed.error),
      code: refreshed.errorCode,
    });
    return reauthFailure(
      row,
      "youtube",
      refreshed.requiresReauth ? "reauth_required" : "refresh_failed"
    );
  }

  if (!isCompleteYouTubeTokenSet(refreshed.token)) {
    return reauthFailure(row, "youtube", "incomplete_refresh_token");
  }

  return persistYouTubeRefreshedTokens(row, refreshed.token);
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
    return reauthFailure(row, "instagram", "decrypt_failed");
  }

  if (!accessPlain) {
    return reauthFailure(row, "instagram", "missing_access_token");
  }

  const igLogin = isInstagramLoginConnection(row.config_id);
  const expired =
    row.token_expires_at != null &&
    Number.isFinite(Date.parse(row.token_expires_at)) &&
    Date.parse(row.token_expires_at) <= Date.now();

  if (expired) {
    // Facebook long-lived can sometimes still exchange; Instagram Login cannot once expired.
    if (igLogin) {
      return reauthFailure(row, "instagram", "reauth_required");
    }
    const exchanged = await exchangeForLongLivedToken(accessPlain);
    if (!exchanged?.accessToken) {
      return reauthFailure(row, "instagram", "reauth_required");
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

  const exchanged = await refreshInstagramAccessTokenForRow(row, accessPlain);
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
    return reauthFailure(row, "instagram", "encrypt_failed");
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
  if (platform === "youtube") {
    return getValidYouTubeAccessToken(connectionRow);
  }
  if (platform === "instagram") {
    return getValidInstagramAccessToken(connectionRow);
  }
  return { ok: false, needsReauth: true, reason: "unsupported_platform" };
}

/**
 * Persist / query creator social_connections + influencers.accounts for OAuth.
 * Service-role only (table RLS deny-all).
 */

import { supabaseService } from "@/lib/apiAuth";
import {
  isAlreadyLinkedToOther,
  patchAccountsForOauthConnect,
  patchAccountsForOauthDisconnect,
  type CreatorSocialPlatform,
} from "@/lib/social/creatorOAuth";
import { encryptSecret } from "@/lib/social/tokenCrypto";
import { metaIgConfigId, META_GRAPH_VERSION } from "@/lib/social/instagramUnified";

export type UpsertCreatorConnectionInput = {
  influencerId: string;
  platform: CreatorSocialPlatform;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  refreshTokenExpiresAt?: string | null;
  grantedScopes?: string[] | null;
  username: string;
  igUserId?: string | null;
  platformUserId?: string | null;
  clientBusinessId?: string | null;
  configId?: string | null;
  graphVersion?: string | null;
};

export async function findActiveLinksByPlatformAccount(opts: {
  platform: CreatorSocialPlatform;
  igUserId?: string | null;
  platformUserId?: string | null;
}): Promise<{ influencer_id: string; is_active: boolean | null }[]> {
  const admin = supabaseService();
  if (opts.platform === "instagram") {
    const ig = (opts.igUserId || "").trim();
    if (!ig) return [];
    const { data, error } = await admin
      .from("social_connections")
      .select("influencer_id, is_active")
      .eq("platform", "instagram")
      .eq("ig_user_id", ig)
      .eq("is_active", true);
    if (error) {
      console.error("[creator-oauth] already_linked ig lookup failed", error.message);
      return [];
    }
    return (data || []) as { influencer_id: string; is_active: boolean | null }[];
  }

  const openId = (opts.platformUserId || "").trim();
  if (!openId) return [];
  const platform = opts.platform === "youtube" ? "youtube" : "tiktok";
  const { data, error } = await admin
    .from("social_connections")
    .select("influencer_id, is_active")
    .eq("platform", platform)
    .eq("platform_user_id", openId)
    .eq("is_active", true);
  if (error) {
    console.error(`[creator-oauth] already_linked ${platform} lookup failed`, error.message);
    return [];
  }
  return (data || []) as { influencer_id: string; is_active: boolean | null }[];
}

export async function checkAlreadyLinked(opts: {
  platform: CreatorSocialPlatform;
  igUserId?: string | null;
  platformUserId?: string | null;
  selfInfluencerId?: string | null;
}): Promise<boolean> {
  const rows = await findActiveLinksByPlatformAccount(opts);
  return isAlreadyLinkedToOther(rows, opts.selfInfluencerId);
}

export async function upsertCreatorSocialConnection(
  input: UpsertCreatorConnectionInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  let encryptedAccess: string;
  let encryptedRefresh: string | null = null;
  try {
    encryptedAccess = encryptSecret(input.accessToken);
    if (input.refreshToken) {
      encryptedRefresh = encryptSecret(input.refreshToken);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "encrypt_failed";
    return { ok: false, error: message };
  }

  const row: Record<string, unknown> = {
    influencer_id: input.influencerId,
    platform: input.platform,
    username: input.username || null,
    encrypted_access_token: encryptedAccess,
    token_expires_at: input.tokenExpiresAt ?? null,
    is_active: true,
    last_error: null,
    last_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (input.platform === "instagram") {
    row.ig_user_id = input.igUserId || null;
    row.platform_user_id = null;
    row.client_business_id = input.clientBusinessId ?? null;
    row.config_id = input.configId ?? metaIgConfigId();
    row.graph_version = input.graphVersion ?? META_GRAPH_VERSION;
    row.encrypted_refresh_token = null;
    row.refresh_token_expires_at = null;
    row.granted_scopes = null;
  } else {
    // TikTok + YouTube: platform_user_id + refresh token lifecycle.
    row.platform_user_id = input.platformUserId || null;
    row.ig_user_id = null;
    row.client_business_id = null;
    row.config_id = null;
    row.graph_version =
      input.graphVersion ?? (input.platform === "youtube" ? "v3" : "v2");
    row.encrypted_refresh_token = encryptedRefresh;
    row.refresh_token_expires_at = input.refreshTokenExpiresAt ?? null;
    row.granted_scopes =
      Array.isArray(input.grantedScopes) && input.grantedScopes.length
        ? input.grantedScopes
        : null;
  }

  const { error } = await supabaseService()
    .from("social_connections")
    .upsert(row, { onConflict: "influencer_id,platform" });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function applyOauthConnectedToInfluencerAccounts(opts: {
  influencerId: string;
  platform: CreatorSocialPlatform;
  username: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = supabaseService();
  const { data, error } = await admin
    .from("influencers")
    .select("id, accounts")
    .eq("id", opts.influencerId)
    .maybeSingle();
  if (error || !data) return { ok: false, error: error?.message || "influencer_not_found" };

  const nextAccounts = patchAccountsForOauthConnect(data.accounts, opts.platform, opts.username);
  const { error: upErr } = await admin
    .from("influencers")
    .update({ accounts: nextAccounts })
    .eq("id", opts.influencerId);
  if (upErr) return { ok: false, error: upErr.message };
  return { ok: true };
}

export async function clearOauthConnectedOnInfluencerAccounts(opts: {
  influencerId: string;
  platform: CreatorSocialPlatform;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = supabaseService();
  const { data, error } = await admin
    .from("influencers")
    .select("id, accounts")
    .eq("id", opts.influencerId)
    .maybeSingle();
  if (error || !data) return { ok: false, error: error?.message || "influencer_not_found" };

  const nextAccounts = patchAccountsForOauthDisconnect(data.accounts, opts.platform);
  const { error: upErr } = await admin
    .from("influencers")
    .update({ accounts: nextAccounts })
    .eq("id", opts.influencerId);
  if (upErr) return { ok: false, error: upErr.message };
  return { ok: true };
}

export async function deactivateCreatorConnection(opts: {
  connectionId: string;
  platform: CreatorSocialPlatform;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  // Keep row; encrypted_access_token is NOT NULL — empty string clears usable secret.
  const { error } = await supabaseService()
    .from("social_connections")
    .update({
      is_active: false,
      encrypted_access_token: "",
      encrypted_refresh_token: null,
      token_expires_at: null,
      refresh_token_expires_at: null,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", opts.connectionId)
    .eq("platform", opts.platform);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Creator-purpose OAuth callback handlers (Instagram + TikTok).
 * Admin purposes are handled by the existing callback route branches.
 */

import { NextResponse } from "next/server";
import {
  buildCreatorCallbackUrl,
  CREATOR_SIGNUP_PURPOSE,
  resolveCreatorReturnTo,
  type CreatorSocialPlatform,
} from "@/lib/social/creatorOAuth";
import {
  applyOauthConnectedToInfluencerAccounts,
  checkAlreadyLinked,
  upsertCreatorSocialConnection,
} from "@/lib/social/creatorConnection";
import {
  buildPendingSetCookie,
  encodePendingCookieValue,
  PENDING_COOKIE_MAX_AGE_SEC,
  pendingCookieName,
  type CreatorSocialPrefill,
  type PendingSocialSecretPayload,
} from "@/lib/social/creatorPending";
import { summarizeFollowerDemographics } from "@/lib/social/demographicsSummary";
import {
  exchangeCodeForToken,
  fetchClientBusinessId,
  fetchFollowerDemographics,
  fetchIgProfile,
  listAssignedInstagramAccounts,
  metaIgConfigId,
  META_GRAPH_VERSION,
  preferLongLivedToken,
  redactSecrets as redactIgSecrets,
} from "@/lib/social/instagramUnified";
import {
  exchangeTikTokCodeForToken,
  fetchTikTokUserInfo,
  isCompleteTikTokTokenSet,
  parseGrantedScopes,
  redactSecrets as redactTtSecrets,
  tokenExpiryIsoFromSeconds,
} from "@/lib/social/tiktokUnified";
import type { OAuthStatePayload } from "@/lib/social/tokenCrypto";

function redirectCreator(
  returnTo: string,
  platform: CreatorSocialPlatform,
  social: "ok" | "error",
  reason?: string,
  setCookies?: string[]
): NextResponse {
  const url = buildCreatorCallbackUrl(returnTo, {
    social,
    platform,
    reason: social === "error" ? reason || "failed" : undefined,
  });
  const res = NextResponse.redirect(url);
  if (setCookies) {
    for (const c of setCookies) res.headers.append("Set-Cookie", c);
  }
  return res;
}

function creatorReturnToFromState(parsed: OAuthStatePayload): string {
  const mode = parsed.purpose === CREATOR_SIGNUP_PURPOSE ? "signup" : "connect";
  return resolveCreatorReturnTo(mode, parsed.returnTo);
}

export async function handleCreatorInstagramCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  const { code, parsed } = opts;
  const returnTo = creatorReturnToFromState(parsed);
  const platform: CreatorSocialPlatform = "instagram";
  const isSignup = parsed.purpose === CREATOR_SIGNUP_PURPOSE;
  const influencerId = isSignup ? null : parsed.influencerId;

  try {
    const shortLived = await exchangeCodeForToken(code);
    const token = await preferLongLivedToken(shortLived);
    const tokenExpiresAt =
      token.expiresIn != null
        ? new Date(Date.now() + token.expiresIn * 1000).toISOString()
        : null;

    const assigned = await listAssignedInstagramAccounts(token.accessToken);
    if (!assigned.ok) {
      console.error("[ig-oauth] creator assigned accounts failed", redactIgSecrets(assigned.error));
      return redirectCreator(returnTo, platform, "error", "failed");
    }
    if (!assigned.accounts.length || !assigned.accounts[0]?.id) {
      return redirectCreator(returnTo, platform, "error", "personal_account");
    }

    const primary = assigned.accounts[0]!;
    const igUserId = primary.id;

    const linked = await checkAlreadyLinked({
      platform,
      igUserId,
      selfInfluencerId: influencerId,
    });
    if (linked) {
      return redirectCreator(returnTo, platform, "error", "already_linked");
    }

    const business = await fetchClientBusinessId(token.accessToken);
    const profile = await fetchIgProfile(igUserId, token.accessToken);
    const username =
      (profile.ok && typeof profile.profile.username === "string" && profile.profile.username) ||
      primary.username ||
      "";
    if (!username) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const [ageDemo, genderDemo] = await Promise.all([
      fetchFollowerDemographics(igUserId, token.accessToken, "age"),
      fetchFollowerDemographics(igUserId, token.accessToken, "gender"),
    ]);
    const audience =
      ageDemo.ok && genderDemo.ok
        ? summarizeFollowerDemographics(ageDemo.data, genderDemo.data)
        : null;

    const prefill: CreatorSocialPrefill = {
      platform,
      username,
      displayName:
        profile.ok && typeof profile.profile.name === "string" ? profile.profile.name : null,
      bio:
        profile.ok && typeof profile.profile.biography === "string"
          ? profile.profile.biography
          : null,
      avatarUrl:
        profile.ok && typeof profile.profile.profile_picture_url === "string"
          ? profile.profile.profile_picture_url
          : null,
      followers:
        profile.ok && typeof profile.profile.followers_count === "number"
          ? profile.profile.followers_count
          : null,
      postsCount:
        profile.ok && typeof profile.profile.media_count === "number"
          ? profile.profile.media_count
          : null,
      audience,
    };

    if (isSignup) {
      const payload: PendingSocialSecretPayload = {
        v: 1,
        platform,
        accessToken: token.accessToken,
        tokenExpiresAt,
        igUserId,
        clientBusinessId: business.ok ? business.clientBusinessId : null,
        configId: metaIgConfigId(),
        graphVersion: META_GRAPH_VERSION,
        prefill,
        createdAt: new Date().toISOString(),
      };
      const encoded = encodePendingCookieValue(payload);
      if (!encoded.ok) {
        console.error("[ig-oauth] creator pending cookie failed", encoded.reason);
        return redirectCreator(returnTo, platform, "error", "failed");
      }
      const setCookie = buildPendingSetCookie({
        name: pendingCookieName(platform),
        value: encoded.value,
        maxAge: PENDING_COOKIE_MAX_AGE_SEC,
      });
      return redirectCreator(returnTo, platform, "ok", undefined, [setCookie]);
    }

    if (!influencerId) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const up = await upsertCreatorSocialConnection({
      influencerId,
      platform,
      accessToken: token.accessToken,
      tokenExpiresAt,
      username,
      igUserId,
      clientBusinessId: business.ok ? business.clientBusinessId : null,
      configId: metaIgConfigId(),
      graphVersion: META_GRAPH_VERSION,
    });
    if (!up.ok) {
      console.error("[ig-oauth] creator persist failed", up.error);
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const accounts = await applyOauthConnectedToInfluencerAccounts({
      influencerId,
      platform,
      username,
    });
    if (!accounts.ok) {
      console.error("[ig-oauth] creator accounts patch failed", accounts.error);
      // Connection saved; still treat as ok for OAuth — UI can reconcile later.
    }

    return redirectCreator(returnTo, platform, "ok");
  } catch (e) {
    const message = e instanceof Error ? e.message : "callback_failed";
    console.error("[ig-oauth] creator callback error", redactIgSecrets(message));
    return redirectCreator(returnTo, platform, "error", "failed");
  }
}

export async function handleCreatorTikTokCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  const { code, parsed } = opts;
  const returnTo = creatorReturnToFromState(parsed);
  const platform: CreatorSocialPlatform = "tiktok";
  const isSignup = parsed.purpose === CREATOR_SIGNUP_PURPOSE;
  const influencerId = isSignup ? null : parsed.influencerId;

  try {
    const exchanged = await exchangeTikTokCodeForToken(code);
    if (!exchanged.ok) {
      console.error("[tt-oauth] creator token exchange failed", {
        error: redactTtSecrets(exchanged.error),
        code: exchanged.errorCode,
      });
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const token = exchanged.token;
    if (!isCompleteTikTokTokenSet(token) || !token.openId) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const linked = await checkAlreadyLinked({
      platform,
      platformUserId: token.openId,
      selfInfluencerId: influencerId,
    });
    if (linked) {
      return redirectCreator(returnTo, platform, "error", "already_linked");
    }

    const profile = await fetchTikTokUserInfo(token.accessToken);
    const username =
      (profile.ok && profile.user.username) ||
      (profile.ok && profile.user.display_name) ||
      "";
    if (!username) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const grantedScopes = parseGrantedScopes(token.scope);
    const accessExpiresAt = tokenExpiryIsoFromSeconds(token.expiresIn);
    const refreshExpiresAt = tokenExpiryIsoFromSeconds(token.refreshExpiresIn);

    const prefill: CreatorSocialPrefill = {
      platform,
      username,
      displayName: profile.ok ? profile.user.display_name ?? null : null,
      bio: profile.ok ? profile.user.bio_description ?? null : null,
      avatarUrl: profile.ok ? profile.user.avatar_url ?? null : null,
      followers: profile.ok ? profile.user.follower_count ?? null : null,
      postsCount: profile.ok ? profile.user.video_count ?? null : null,
      likesCount: profile.ok ? profile.user.likes_count ?? null : null,
    };

    if (isSignup) {
      const payload: PendingSocialSecretPayload = {
        v: 1,
        platform,
        accessToken: token.accessToken,
        refreshToken: token.refreshToken,
        tokenExpiresAt: accessExpiresAt,
        refreshTokenExpiresAt: refreshExpiresAt,
        grantedScopes: grantedScopes.length ? grantedScopes : null,
        platformUserId: token.openId,
        graphVersion: "v2",
        prefill,
        createdAt: new Date().toISOString(),
      };
      const encoded = encodePendingCookieValue(payload);
      if (!encoded.ok) {
        console.error("[tt-oauth] creator pending cookie failed", encoded.reason);
        return redirectCreator(returnTo, platform, "error", "failed");
      }
      const setCookie = buildPendingSetCookie({
        name: pendingCookieName(platform),
        value: encoded.value,
        maxAge: PENDING_COOKIE_MAX_AGE_SEC,
      });
      return redirectCreator(returnTo, platform, "ok", undefined, [setCookie]);
    }

    if (!influencerId) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const up = await upsertCreatorSocialConnection({
      influencerId,
      platform,
      accessToken: token.accessToken,
      refreshToken: token.refreshToken,
      tokenExpiresAt: accessExpiresAt,
      refreshTokenExpiresAt: refreshExpiresAt,
      grantedScopes: grantedScopes.length ? grantedScopes : null,
      username,
      platformUserId: token.openId,
      graphVersion: "v2",
    });
    if (!up.ok) {
      console.error("[tt-oauth] creator persist failed", up.error);
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const accounts = await applyOauthConnectedToInfluencerAccounts({
      influencerId,
      platform,
      username,
    });
    if (!accounts.ok) {
      console.error("[tt-oauth] creator accounts patch failed", accounts.error);
    }

    return redirectCreator(returnTo, platform, "ok");
  } catch (e) {
    const message = e instanceof Error ? e.message : "callback_failed";
    console.error("[tt-oauth] creator callback error", redactTtSecrets(message));
    return redirectCreator(returnTo, platform, "error", "failed");
  }
}

/** Shared nonce insert that tolerates empty influencerId for signup. */
export function nonceInsertRow(parsed: OAuthStatePayload): {
  nonce: string;
  influencer_id: string | null;
  expires_at: string;
} {
  const id = (parsed.influencerId || "").trim();
  const looksUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  return {
    nonce: parsed.nonce,
    influencer_id: looksUuid ? id : null,
    expires_at: new Date(parsed.exp * 1000).toISOString(),
  };
}

export { redirectCreator, CREATOR_SIGNUP_PURPOSE };

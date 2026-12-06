/**
 * Creator-purpose OAuth callback handlers (Instagram + TikTok + YouTube).
 * Admin purposes are handled by the existing callback route branches.
 */

import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";
import {
  buildCreatorCallbackUrl,
  CREATOR_SIGNUP_PURPOSE,
  isCreatorOAuthPurpose,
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
import { isInstagramConnectEnabled } from "@/lib/social/instagramConnectEnabled";
import {
  exchangeCodeForToken,
  exchangeInstagramLoginCodeForToken,
  fetchClientBusinessId,
  fetchFollowerDemographics,
  fetchIgProfile,
  fetchInstagramLoginMeProfile,
  IG_DEMOGRAPHICS_MIN_FOLLOWERS,
  INSTAGRAM_LOGIN_CONFIG_MARKER,
  isProfessionalIgAccountType,
  listAssignedInstagramAccounts,
  metaIgConfigId,
  META_GRAPH_VERSION,
  preferInstagramLoginLongLivedToken,
  preferLongLivedToken,
  redactSecrets as redactIgSecrets,
  resolveIgLoginMode,
  type IgGraphHost,
} from "@/lib/social/instagramUnified";
import {
  exchangeTikTokCodeForToken,
  fetchTikTokUserInfo,
  isCompleteTikTokTokenSet,
  parseGrantedScopes,
  redactSecrets as redactTtSecrets,
  tokenExpiryIsoFromSeconds,
} from "@/lib/social/tiktokUnified";
import {
  exchangeYouTubeCodeForToken,
  fetchYouTubeMyChannel,
  isCompleteYouTubeTokenSet,
  parseGrantedScopes as parseYouTubeGrantedScopes,
  redactSecrets as redactYtSecrets,
  tokenExpiryIsoFromSeconds as youtubeTokenExpiryIsoFromSeconds,
} from "@/lib/social/youtubeUnified";
import {
  processLocalOAuthNonceStore,
  verifyOAuthState,
  type OAuthStatePayload,
} from "@/lib/social/tokenCrypto";

type UpsertCreatorArgs = Parameters<typeof upsertCreatorSocialConnection>[0];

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

function logPrefixFor(platform: CreatorSocialPlatform): string {
  if (platform === "instagram") return "[ig-oauth]";
  if (platform === "youtube") return "[yt-oauth]";
  return "[tt-oauth]";
}

/** Creator-purpose error/ok redirect used by shared IG/TT callback routes. */
export function redirectCreatorByPurpose(
  parsed: OAuthStatePayload | null,
  platform: CreatorSocialPlatform,
  params: { social?: string; adminOAuth?: string; reason: string },
  redirectAdmin: (adminParams: Record<string, string>) => NextResponse,
  adminOAuthKey: "ig_oauth" | "tt_oauth"
): NextResponse {
  if (parsed && isCreatorOAuthPurpose(parsed.purpose)) {
    const mode = parsed.purpose === CREATOR_SIGNUP_PURPOSE ? "signup" : "connect";
    const returnTo = resolveCreatorReturnTo(mode, parsed.returnTo);
    return NextResponse.redirect(
      buildCreatorCallbackUrl(returnTo, {
        social: params.social === "ok" ? "ok" : "error",
        platform,
        reason: params.reason,
      })
    );
  }
  return redirectAdmin({
    [adminOAuthKey]: params.adminOAuth || (params.social === "ok" ? "ok" : "error"),
    reason: params.reason,
  });
}

type CreatorNonceResult = "ok" | "replay" | "error" | "store_unavailable";

/**
 * Insert oauth nonce for creator flows.
 * Instagram: DB failure + local ok → "error" (caller continues).
 * TikTok: DB failure → "store_unavailable" (caller refuses).
 */
export async function consumeCreatorOAuthNonce(opts: {
  parsed: OAuthStatePayload;
  table:
    | "instagram_oauth_used_nonces"
    | "tiktok_oauth_used_nonces"
    | "youtube_oauth_used_nonces";
  onDbFailure: "continue" | "refuse";
}): Promise<CreatorNonceResult> {
  const { parsed, table, onDbFailure } = opts;
  const row = nonceInsertRow(parsed);
  const { error } = await supabaseService().from(table).insert(row);
  if (!error) {
    if (!processLocalOAuthNonceStore.tryConsume(parsed.nonce, parsed.exp)) return "replay";
    return "ok";
  }
  if (error.code === "23505") return "replay";
  if (!processLocalOAuthNonceStore.tryConsume(parsed.nonce, parsed.exp)) return "replay";
  if (onDbFailure === "refuse") {
    console.warn("[tt-oauth] nonce persist failed; refusing to continue without durable replay protection");
    return "store_unavailable";
  }
  console.warn("[ig-oauth] nonce persist failed; used process-local store");
  return "error";
}

async function redirectIfAlreadyLinked(opts: {
  returnTo: string;
  platform: CreatorSocialPlatform;
  influencerId: string | null;
  igUserId?: string | null;
  platformUserId?: string | null;
}): Promise<NextResponse | null> {
  const linked = await checkAlreadyLinked({
    platform: opts.platform,
    igUserId: opts.igUserId,
    platformUserId: opts.platformUserId,
    selfInfluencerId: opts.influencerId,
  });
  if (!linked) return null;
  return redirectCreator(opts.returnTo, opts.platform, "error", "already_linked");
}

function redirectSignupPendingCookie(opts: {
  returnTo: string;
  platform: CreatorSocialPlatform;
  payload: PendingSocialSecretPayload;
}): NextResponse {
  const { returnTo, platform, payload } = opts;
  const encoded = encodePendingCookieValue(payload);
  if (!encoded.ok) {
    console.error(`${logPrefixFor(platform)} creator pending cookie failed`, encoded.reason);
    return redirectCreator(returnTo, platform, "error", "failed");
  }
  const setCookie = buildPendingSetCookie({
    name: pendingCookieName(platform),
    value: encoded.value,
    maxAge: PENDING_COOKIE_MAX_AGE_SEC,
  });
  return redirectCreator(returnTo, platform, "ok", undefined, [setCookie]);
}

async function persistConnectAndRedirect(opts: {
  returnTo: string;
  platform: CreatorSocialPlatform;
  influencerId: string | null;
  upsert: UpsertCreatorArgs;
}): Promise<NextResponse> {
  const { returnTo, platform, influencerId, upsert } = opts;
  if (!influencerId) {
    return redirectCreator(returnTo, platform, "error", "failed");
  }

  const up = await upsertCreatorSocialConnection(upsert);
  if (!up.ok) {
    console.error(`${logPrefixFor(platform)} creator persist failed`, up.error);
    return redirectCreator(returnTo, platform, "error", "failed");
  }

  const accounts = await applyOauthConnectedToInfluencerAccounts({
    influencerId,
    platform,
    username: upsert.username,
  });
  if (!accounts.ok) {
    console.error(`${logPrefixFor(platform)} creator accounts patch failed`, accounts.error);
    // Connection saved; still treat as ok for OAuth — UI can reconcile later.
  }

  // Best-effort official stats sync — do not block the OAuth redirect.
  void import("@/lib/social/syncOfficialStats")
    .then(({ syncCreatorOfficialStats }) =>
      syncCreatorOfficialStats(supabaseService(), influencerId, { platforms: [platform] })
    )
    .catch((err) => {
      console.error(`${logPrefixFor(platform)} official stats sync failed`, err);
    });

  return redirectCreator(returnTo, platform, "ok");
}

type IgProfileResult = Awaited<ReturnType<typeof fetchIgProfile>>;

function profileStringField(profile: IgProfileResult, key: string): string | null {
  if (!profile.ok) return null;
  const v = profile.profile[key];
  return typeof v === "string" ? v : null;
}

function profileNumberField(profile: IgProfileResult, key: string): number | null {
  if (!profile.ok) return null;
  const v = profile.profile[key];
  return typeof v === "number" ? v : null;
}

async function buildInstagramPrefill(opts: {
  igUserId: string;
  accessToken: string;
  fallbackUsername: string | undefined;
  host?: IgGraphHost;
  skipClientBusinessId?: boolean;
  profileOverride?: Record<string, unknown> | null;
}): Promise<
  | { ok: true; username: string; prefill: CreatorSocialPrefill; businessClientId: string | null }
  | { ok: false; reason: "failed" }
> {
  const { igUserId, accessToken, fallbackUsername, host = "facebook" } = opts;
  const graphOpts = { host };

  let businessClientId: string | null = null;
  if (!opts.skipClientBusinessId) {
    const business = await fetchClientBusinessId(accessToken);
    businessClientId = business.ok ? business.clientBusinessId : null;
  }

  const profile: IgProfileResult = opts.profileOverride
    ? { ok: true, profile: opts.profileOverride }
    : await fetchIgProfile(igUserId, accessToken, graphOpts);
  const username = profileStringField(profile, "username") || fallbackUsername || "";
  if (!username) return { ok: false, reason: "failed" };

  const followers = profileNumberField(profile, "followers_count") ?? 0;
  let audience: CreatorSocialPrefill["audience"] = null;
  if (followers >= IG_DEMOGRAPHICS_MIN_FOLLOWERS) {
    const [ageDemo, genderDemo] = await Promise.all([
      fetchFollowerDemographics(igUserId, accessToken, "age", graphOpts),
      fetchFollowerDemographics(igUserId, accessToken, "gender", graphOpts),
    ]);
    audience =
      ageDemo.ok && genderDemo.ok
        ? summarizeFollowerDemographics(ageDemo.data, genderDemo.data)
        : null;
  }

  return {
    ok: true,
    username,
    businessClientId,
    prefill: {
      platform: "instagram",
      username,
      displayName: profileStringField(profile, "name"),
      bio: profileStringField(profile, "biography"),
      avatarUrl: profileStringField(profile, "profile_picture_url"),
      followers: profileNumberField(profile, "followers_count"),
      postsCount: profileNumberField(profile, "media_count"),
      audience,
    },
  };
}

function tokenExpiresAtIso(expiresIn: number | null): string | null {
  return expiresIn != null ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
}

async function finishInstagramCreatorConnect(opts: {
  returnTo: string;
  isSignup: boolean;
  influencerId: string | null;
  accessToken: string;
  tokenExpiresAt: string | null;
  igUserId: string;
  username: string;
  businessClientId: string | null;
  configId: string;
  prefill: CreatorSocialPrefill;
}): Promise<NextResponse> {
  const platform: CreatorSocialPlatform = "instagram";
  if (opts.isSignup) {
    return redirectSignupPendingCookie({
      returnTo: opts.returnTo,
      platform,
      payload: {
        v: 1,
        platform,
        accessToken: opts.accessToken,
        tokenExpiresAt: opts.tokenExpiresAt,
        igUserId: opts.igUserId,
        clientBusinessId: opts.businessClientId,
        configId: opts.configId,
        graphVersion: META_GRAPH_VERSION,
        prefill: opts.prefill,
        createdAt: new Date().toISOString(),
      },
    });
  }

  return persistConnectAndRedirect({
    returnTo: opts.returnTo,
    platform,
    influencerId: opts.influencerId,
    upsert: {
      influencerId: opts.influencerId!,
      platform,
      accessToken: opts.accessToken,
      tokenExpiresAt: opts.tokenExpiresAt,
      username: opts.username,
      igUserId: opts.igUserId,
      clientBusinessId: opts.businessClientId,
      configId: opts.configId,
      graphVersion: META_GRAPH_VERSION,
    },
  });
}

async function handleCreatorInstagramLoginCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  const { code, parsed } = opts;
  const returnTo = creatorReturnToFromState(parsed);
  const platform: CreatorSocialPlatform = "instagram";
  const isSignup = parsed.purpose === CREATOR_SIGNUP_PURPOSE;
  const influencerId = isSignup ? null : parsed.influencerId;

  try {
    const shortLived = await exchangeInstagramLoginCodeForToken(code);
    const token = await preferInstagramLoginLongLivedToken(shortLived);
    const tokenExpiresAt = tokenExpiresAtIso(token.expiresIn);

    const me = await fetchInstagramLoginMeProfile(token.accessToken);
    if (!me.ok) {
      console.error("[ig-oauth] creator ig-login /me failed", redactIgSecrets(me.error));
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    if (!isProfessionalIgAccountType(String(me.profile.account_type || ""))) {
      return redirectCreator(returnTo, platform, "error", "personal_account");
    }

    const igUserId =
      (typeof me.profile.user_id === "string" && me.profile.user_id) ||
      (typeof me.profile.id === "string" && me.profile.id) ||
      shortLived.userId ||
      "";
    if (!igUserId) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    const already = await redirectIfAlreadyLinked({
      returnTo,
      platform,
      influencerId,
      igUserId,
    });
    if (already) return already;

    const built = await buildInstagramPrefill({
      igUserId,
      accessToken: token.accessToken,
      fallbackUsername:
        typeof me.profile.username === "string" ? me.profile.username : undefined,
      host: "instagram",
      skipClientBusinessId: true,
      profileOverride: me.profile,
    });
    if (!built.ok) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    return finishInstagramCreatorConnect({
      returnTo,
      isSignup,
      influencerId,
      accessToken: token.accessToken,
      tokenExpiresAt,
      igUserId,
      username: built.username,
      businessClientId: null,
      configId: INSTAGRAM_LOGIN_CONFIG_MARKER,
      prefill: built.prefill,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "callback_failed";
    console.error("[ig-oauth] creator ig-login callback error", redactIgSecrets(message));
    return redirectCreator(returnTo, platform, "error", "failed");
  }
}

async function handleCreatorFacebookIgCallback(opts: {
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
    const tokenExpiresAt = tokenExpiresAtIso(token.expiresIn);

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

    const already = await redirectIfAlreadyLinked({
      returnTo,
      platform,
      influencerId,
      igUserId,
    });
    if (already) return already;

    const built = await buildInstagramPrefill({
      igUserId,
      accessToken: token.accessToken,
      fallbackUsername: primary.username,
      host: "facebook",
    });
    if (!built.ok) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    return finishInstagramCreatorConnect({
      returnTo,
      isSignup,
      influencerId,
      accessToken: token.accessToken,
      tokenExpiresAt,
      igUserId,
      username: built.username,
      businessClientId: built.businessClientId,
      configId: metaIgConfigId(),
      prefill: built.prefill,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "callback_failed";
    console.error("[ig-oauth] creator callback error", redactIgSecrets(message));
    return redirectCreator(returnTo, platform, "error", "failed");
  }
}

export async function handleCreatorInstagramCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  if (!isInstagramConnectEnabled()) {
    const returnTo = creatorReturnToFromState(opts.parsed);
    return redirectCreator(returnTo, "instagram", "error", "instagram_connect_disabled");
  }
  if (resolveIgLoginMode() === "instagram") {
    return handleCreatorInstagramLoginCallback(opts);
  }
  return handleCreatorFacebookIgCallback(opts);
}

type RefreshTokenConnectBundle = {
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: string | null;
  refreshTokenExpiresAt: string | null;
  grantedScopes: string[] | null;
  platformUserId: string;
  username: string;
  graphVersion: string;
  prefill: CreatorSocialPrefill;
};

/** Shared signup-cookie / persist path for TikTok + YouTube (refresh-token platforms). */
async function finishRefreshTokenCreatorConnect(opts: {
  returnTo: string;
  platform: Extract<CreatorSocialPlatform, "tiktok" | "youtube">;
  isSignup: boolean;
  influencerId: string | null;
  bundle: RefreshTokenConnectBundle;
}): Promise<NextResponse> {
  const { returnTo, platform, isSignup, influencerId, bundle } = opts;
  if (isSignup) {
    return redirectSignupPendingCookie({
      returnTo,
      platform,
      payload: {
        v: 1,
        platform,
        accessToken: bundle.accessToken,
        refreshToken: bundle.refreshToken,
        tokenExpiresAt: bundle.tokenExpiresAt,
        refreshTokenExpiresAt: bundle.refreshTokenExpiresAt,
        grantedScopes: bundle.grantedScopes,
        platformUserId: bundle.platformUserId,
        graphVersion: bundle.graphVersion,
        prefill: bundle.prefill,
        createdAt: new Date().toISOString(),
      },
    });
  }

  return persistConnectAndRedirect({
    returnTo,
    platform,
    influencerId,
    upsert: {
      influencerId: influencerId!,
      platform,
      accessToken: bundle.accessToken,
      refreshToken: bundle.refreshToken,
      tokenExpiresAt: bundle.tokenExpiresAt,
      refreshTokenExpiresAt: bundle.refreshTokenExpiresAt,
      grantedScopes: bundle.grantedScopes,
      username: bundle.username,
      platformUserId: bundle.platformUserId,
      graphVersion: bundle.graphVersion,
    },
  });
}

type RefreshTokenBundleBuild =
  | { kind: "ok"; bundle: RefreshTokenConnectBundle }
  | { kind: "redirect"; response: NextResponse }
  | { kind: "failed" };

async function resolveRefreshTokenCreatorConnect(opts: {
  returnTo: string;
  platform: Extract<CreatorSocialPlatform, "tiktok" | "youtube">;
  isSignup: boolean;
  influencerId: string | null;
  redact: (message: string) => string;
  logPrefix: string;
  buildBundle: () => Promise<RefreshTokenBundleBuild>;
}): Promise<NextResponse> {
  const { returnTo, platform, isSignup, influencerId, redact, logPrefix, buildBundle } = opts;
  try {
    const built = await buildBundle();
    if (built.kind === "redirect") return built.response;
    if (built.kind === "failed") {
      return redirectCreator(returnTo, platform, "error", "failed");
    }
    if (!built.bundle.username) {
      return redirectCreator(returnTo, platform, "error", "failed");
    }

    return finishRefreshTokenCreatorConnect({
      returnTo,
      platform,
      isSignup,
      influencerId,
      bundle: built.bundle,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "callback_failed";
    console.error(`${logPrefix} creator callback error`, redact(message));
    return redirectCreator(returnTo, platform, "error", "failed");
  }
}

function buildTikTokPrefill(opts: {
  profile: Awaited<ReturnType<typeof fetchTikTokUserInfo>>;
  username: string;
}): CreatorSocialPrefill {
  const { profile, username } = opts;
  return {
    platform: "tiktok",
    username,
    displayName: profile.ok ? profile.user.display_name ?? null : null,
    bio: profile.ok ? profile.user.bio_description ?? null : null,
    avatarUrl: profile.ok ? profile.user.avatar_url ?? null : null,
    followers: profile.ok ? profile.user.follower_count ?? null : null,
    postsCount: profile.ok ? profile.user.video_count ?? null : null,
    likesCount: profile.ok ? profile.user.likes_count ?? null : null,
  };
}

export async function handleCreatorTikTokCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  const { code, parsed } = opts;
  const returnTo = creatorReturnToFromState(parsed);
  const platform = "tiktok" as const;
  const isSignup = parsed.purpose === CREATOR_SIGNUP_PURPOSE;
  const influencerId = isSignup ? null : parsed.influencerId;

  return resolveRefreshTokenCreatorConnect({
    returnTo,
    platform,
    isSignup,
    influencerId,
    redact: redactTtSecrets,
    logPrefix: "[tt-oauth]",
    buildBundle: async () => {
      const exchanged = await exchangeTikTokCodeForToken(code);
      if (!exchanged.ok) {
        console.error("[tt-oauth] creator token exchange failed", {
          error: redactTtSecrets(exchanged.error),
          code: exchanged.errorCode,
        });
        return { kind: "failed" };
      }

      const token = exchanged.token;
      if (!isCompleteTikTokTokenSet(token) || !token.openId) return { kind: "failed" };

      const already = await redirectIfAlreadyLinked({
        returnTo,
        platform,
        influencerId,
        platformUserId: token.openId,
      });
      if (already) return { kind: "redirect", response: already };

      const profile = await fetchTikTokUserInfo(token.accessToken);
      const username =
        (profile.ok && profile.user.username) ||
        (profile.ok && profile.user.display_name) ||
        "";
      const grantedScopes = parseGrantedScopes(token.scope);
      return {
        kind: "ok",
        bundle: {
          accessToken: token.accessToken,
          refreshToken: token.refreshToken,
          tokenExpiresAt: tokenExpiryIsoFromSeconds(token.expiresIn),
          refreshTokenExpiresAt: tokenExpiryIsoFromSeconds(token.refreshExpiresIn),
          grantedScopes: grantedScopes.length ? grantedScopes : null,
          platformUserId: token.openId,
          username,
          graphVersion: "v2",
          prefill: buildTikTokPrefill({ profile, username }),
        },
      };
    },
  });
}

function buildYouTubePrefill(opts: {
  channel: Awaited<ReturnType<typeof fetchYouTubeMyChannel>>;
  username: string;
}): CreatorSocialPrefill {
  const { channel, username } = opts;
  return {
    platform: "youtube",
    username,
    displayName: channel.ok ? channel.channel.title ?? null : null,
    bio: null,
    avatarUrl: channel.ok ? channel.channel.avatarUrl ?? null : null,
    followers: channel.ok ? channel.channel.subscriberCount ?? null : null,
    postsCount: channel.ok ? channel.channel.videoCount ?? null : null,
  };
}

export async function handleCreatorYouTubeCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
}): Promise<NextResponse> {
  const { code, parsed } = opts;
  const returnTo = creatorReturnToFromState(parsed);
  const platform = "youtube" as const;
  // Do not gate on the public flag here. Start already applied the
  // tester/admin/allowlist/public check and issued this signed state.
  // A public-flag-only reject here sent testers to the disabled error after Google consent.
  const isSignup = parsed.purpose === CREATOR_SIGNUP_PURPOSE;
  const influencerId = isSignup ? null : parsed.influencerId;

  return resolveRefreshTokenCreatorConnect({
    returnTo,
    platform,
    isSignup,
    influencerId,
    redact: redactYtSecrets,
    logPrefix: "[yt-oauth]",
    buildBundle: async () => {
      const exchanged = await exchangeYouTubeCodeForToken(code);
      if (!exchanged.ok) {
        console.error("[yt-oauth] creator token exchange failed", {
          error: redactYtSecrets(exchanged.error),
          code: exchanged.errorCode,
        });
        return { kind: "failed" };
      }

      const token = exchanged.token;
      if (!isCompleteYouTubeTokenSet(token)) return { kind: "failed" };

      const channelResult = await fetchYouTubeMyChannel(token.accessToken);
      if (!channelResult.ok || !channelResult.channel.channelId) {
        console.error("[yt-oauth] creator channel fetch failed", {
          error: channelResult.ok ? "no_channel" : redactYtSecrets(channelResult.error),
        });
        return { kind: "failed" };
      }

      const channel = channelResult.channel;
      const already = await redirectIfAlreadyLinked({
        returnTo,
        platform,
        influencerId,
        platformUserId: channel.channelId,
      });
      if (already) return { kind: "redirect", response: already };

      const username = channel.username;
      const grantedScopes = parseYouTubeGrantedScopes(token.scope);
      return {
        kind: "ok",
        bundle: {
          accessToken: token.accessToken,
          refreshToken: token.refreshToken,
          tokenExpiresAt: youtubeTokenExpiryIsoFromSeconds(token.expiresIn),
          refreshTokenExpiresAt: null,
          grantedScopes: grantedScopes.length ? grantedScopes : null,
          platformUserId: channel.channelId,
          username,
          graphVersion: "v3",
          prefill: buildYouTubePrefill({ channel: channelResult, username }),
        },
      };
    },
  });
}

/**
 * Shared creator-purpose OAuth callback branch (state already verified as creator).
 * Consumes nonce then runs the platform handler.
 */
export async function runCreatorPurposeOAuthCallback(opts: {
  code: string;
  parsed: OAuthStatePayload;
  table:
    | "instagram_oauth_used_nonces"
    | "tiktok_oauth_used_nonces"
    | "youtube_oauth_used_nonces";
  onDbFailure: "continue" | "refuse";
  /** When true, treat nonce DB "error" (local fallback) as failure. Default false (IG continues). */
  failOnNonceError?: boolean;
  onNonceFailure: () => NextResponse;
  handleCreator: (args: { code: string; parsed: OAuthStatePayload }) => Promise<NextResponse>;
}): Promise<NextResponse> {
  const nonceResult = await consumeCreatorOAuthNonce({
    parsed: opts.parsed,
    table: opts.table,
    onDbFailure: opts.onDbFailure,
  });
  const failed =
    nonceResult === "replay" ||
    nonceResult === "store_unavailable" ||
    (opts.failOnNonceError === true && nonceResult === "error");
  if (failed) return opts.onNonceFailure();
  return opts.handleCreator({ code: opts.code, parsed: opts.parsed });
}

/**
 * Creator-only OAuth callback GET (YouTube): error / missing params / state / nonce / handler.
 * Keeps cookie names, query params, and redirects identical.
 */
export async function handleCreatorOnlyOAuthCallbackGet(opts: {
  request: { nextUrl: { searchParams: URLSearchParams } };
  platform: Extract<CreatorSocialPlatform, "youtube">;
  table: "youtube_oauth_used_nonces";
  redactSecrets: (text: string) => string;
  logPrefix: string;
  handleCreator: (args: { code: string; parsed: OAuthStatePayload }) => Promise<NextResponse>;
}): Promise<NextResponse> {
  const sp = opts.request.nextUrl.searchParams;
  const err = sp.get("error");
  const errDesc = sp.get("error_description");
  const stateParam = sp.get("state");
  const earlyParsed = stateParam ? verifyOAuthState(stateParam) : null;

  const returnToFor = (parsed: OAuthStatePayload | null) => {
    if (!parsed) return resolveCreatorReturnTo("connect", null);
    const mode = parsed.purpose === CREATOR_SIGNUP_PURPOSE ? "signup" : "connect";
    return resolveCreatorReturnTo(mode, parsed.returnTo);
  };

  if (err) {
    console.warn(`${opts.logPrefix} callback denied`, {
      error: err,
      desc: errDesc ? opts.redactSecrets(errDesc).slice(0, 200) : undefined,
    });
    const reason = err === "access_denied" ? "denied" : "failed";
    return redirectCreator(returnToFor(earlyParsed), opts.platform, "error", reason);
  }

  const code = sp.get("code");
  const state = stateParam;
  if (!code || !state) {
    return redirectCreator(
      returnToFor(earlyParsed),
      opts.platform,
      "error",
      "missing_code_or_state"
    );
  }

  const parsed = verifyOAuthState(state);
  if (!parsed || !isCreatorOAuthPurpose(parsed.purpose)) {
    console.warn(`${opts.logPrefix} invalid or expired state / non-creator purpose`);
    return redirectCreator(returnToFor(parsed), opts.platform, "error", "invalid_state");
  }

  return runCreatorPurposeOAuthCallback({
    code,
    parsed,
    table: opts.table,
    onDbFailure: "refuse",
    onNonceFailure: () =>
      redirectCreator(returnToFor(parsed), opts.platform, "error", "failed"),
    handleCreator: opts.handleCreator,
  });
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

/**
 * Shared POST handler for ordinary creator Instagram/TikTok/YouTube OAuth start.
 */

import { NextResponse } from "next/server";
import { supabaseService, userFromBearer } from "@/lib/apiAuth";
import {
  evaluateCreatorStartAccess,
  purposeForCreatorMode,
  resolveCreatorReturnTo,
  type CreatorOAuthMode,
  type CreatorSocialPlatform,
} from "@/lib/social/creatorOAuth";
import {
  buildCreatorInstagramAuthorizeUrl,
  redactSecrets as redactIgSecrets,
} from "@/lib/social/instagramUnified";
import { buildTikTokAuthorizeUrl, redactSecrets as redactTtSecrets } from "@/lib/social/tiktokUnified";
import {
  buildYouTubeAuthorizeUrl,
  redactSecrets as redactYtSecrets,
} from "@/lib/social/youtubeUnified";
import { signOAuthState } from "@/lib/social/tokenCrypto";
import { isInstagramConnectEnabled } from "@/lib/social/instagramConnectEnabled";
import { isYouTubeConnectAllowedForRequest } from "@/lib/social/youtubeConnectRequest";

const CONFIG_MISSING_RE: Record<CreatorSocialPlatform, RegExp> = {
  instagram: /META_APP_SECRET|INSTAGRAM_LOGIN_APP|SOCIAL_TOKEN|SOCIAL_OAUTH/i,
  tiktok: /TIKTOK_CLIENT_KEY|TIKTOK_CLIENT_SECRET|SOCIAL_TOKEN|SOCIAL_OAUTH/i,
  youtube: /YOUTUBE_OAUTH_CLIENT|SOCIAL_TOKEN|SOCIAL_OAUTH/i,
};

const LOG_PREFIX: Record<CreatorSocialPlatform, string> = {
  instagram: "[ig-oauth]",
  tiktok: "[tt-oauth]",
  youtube: "[yt-oauth]",
};

function redactForPlatform(platform: CreatorSocialPlatform, message: string): string {
  if (platform === "instagram") return redactIgSecrets(message);
  if (platform === "youtube") return redactYtSecrets(message);
  return redactTtSecrets(message);
}

function buildAuthorizeUrl(platform: CreatorSocialPlatform, state: string): string {
  if (platform === "instagram") return buildCreatorInstagramAuthorizeUrl(state);
  if (platform === "youtube") return buildYouTubeAuthorizeUrl(state);
  return buildTikTokAuthorizeUrl(state);
}

async function parseStartBody(request: Request): Promise<{ mode?: string; returnTo?: string }> {
  try {
    return (await request.json()) as { mode?: string; returnTo?: string };
  } catch {
    return {};
  }
}

async function platformConnectDisabledResponse(
  request: Request,
  platform: CreatorSocialPlatform,
  user: Awaited<ReturnType<typeof userFromBearer>>
): Promise<NextResponse | null> {
  if (platform === "instagram" && !isInstagramConnectEnabled()) {
    return NextResponse.json({ error: "instagram_connect_disabled" }, { status: 403 });
  }
  if (platform === "youtube" && !(await isYouTubeConnectAllowedForRequest(request, user))) {
    return NextResponse.json({ error: "youtube_connect_disabled" }, { status: 404 });
  }
  return null;
}

function gateErrorResponse(gate: {
  status: number;
  reason?: string;
}): NextResponse {
  if (gate.status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (gate.status === 404) {
    return NextResponse.json({ error: "Influencer not found" }, { status: 404 });
  }
  return NextResponse.json({ error: gate.reason || "invalid_mode" }, { status: 400 });
}

async function loadInfluencerExists(userId: string): Promise<boolean> {
  const { data } = await supabaseService()
    .from("influencers")
    .select("id")
    .eq("id", userId)
    .maybeSingle();
  return !!data?.id;
}

/**
 * Ordinary creator OAuth start for Instagram, TikTok, or YouTube.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }.
 */
export async function handleCreatorStart(
  request: Request,
  platform: CreatorSocialPlatform
): Promise<NextResponse> {
  const logPrefix = LOG_PREFIX[platform];
  try {
    const body = await parseStartBody(request);
    const user = await userFromBearer(request);
    const disabled = await platformConnectDisabledResponse(request, platform, user);
    if (disabled) return disabled;

    const hasInfluencerRow = user ? await loadInfluencerExists(user.id) : false;

    const gate = evaluateCreatorStartAccess({
      mode: body.mode,
      hasUser: !!user,
      hasInfluencerRow,
    });
    if (gate.status !== 200 || !gate.mode) {
      return gateErrorResponse(gate);
    }

    const mode: CreatorOAuthMode = gate.mode;
    const returnTo = resolveCreatorReturnTo(mode, body.returnTo);
    const purpose = purposeForCreatorMode(mode);
    const connectUserId = mode === "connect" && user ? user.id : "";

    const state = signOAuthState({
      influencerId: connectUserId,
      uid: connectUserId,
      purpose,
      returnTo,
    });
    return NextResponse.json({ authorizeUrl: buildAuthorizeUrl(platform, state) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "start_failed";
    console.error(`${logPrefix} creator start error`, redactForPlatform(platform, message));
    if (CONFIG_MISSING_RE[platform].test(message)) {
      return NextResponse.json({ error: "oauth_config_missing" }, { status: 503 });
    }
    return NextResponse.json({ error: "start_failed" }, { status: 500 });
  }
}

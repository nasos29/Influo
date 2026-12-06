/**
 * Shared POST handler for ordinary creator Instagram/TikTok OAuth start.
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
import { signOAuthState } from "@/lib/social/tokenCrypto";
import { isInstagramConnectEnabled } from "@/lib/social/instagramConnectEnabled";

const CONFIG_MISSING_RE: Record<CreatorSocialPlatform, RegExp> = {
  instagram: /META_APP_SECRET|INSTAGRAM_LOGIN_APP|SOCIAL_TOKEN|SOCIAL_OAUTH/i,
  tiktok: /TIKTOK_CLIENT_KEY|TIKTOK_CLIENT_SECRET|SOCIAL_TOKEN|SOCIAL_OAUTH/i,
};

const LOG_PREFIX: Record<CreatorSocialPlatform, string> = {
  instagram: "[ig-oauth]",
  tiktok: "[tt-oauth]",
};

function redactForPlatform(platform: CreatorSocialPlatform, message: string): string {
  return platform === "instagram" ? redactIgSecrets(message) : redactTtSecrets(message);
}

function buildAuthorizeUrl(platform: CreatorSocialPlatform, state: string): string {
  return platform === "instagram"
    ? buildCreatorInstagramAuthorizeUrl(state)
    : buildTikTokAuthorizeUrl(state);
}

async function parseStartBody(request: Request): Promise<{ mode?: string; returnTo?: string }> {
  try {
    return (await request.json()) as { mode?: string; returnTo?: string };
  } catch {
    return {};
  }
}

/**
 * Ordinary creator OAuth start for Instagram or TikTok.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }.
 */
export async function handleCreatorStart(
  request: Request,
  platform: CreatorSocialPlatform
): Promise<NextResponse> {
  const logPrefix = LOG_PREFIX[platform];
  try {
    if (platform === "instagram" && !isInstagramConnectEnabled()) {
      return NextResponse.json({ error: "instagram_connect_disabled" }, { status: 403 });
    }
    const body = await parseStartBody(request);

    const user = await userFromBearer(request);
    let hasInfluencerRow = false;
    if (user) {
      const { data } = await supabaseService()
        .from("influencers")
        .select("id")
        .eq("id", user.id)
        .maybeSingle();
      hasInfluencerRow = !!data?.id;
    }

    const gate = evaluateCreatorStartAccess({
      mode: body.mode,
      hasUser: !!user,
      hasInfluencerRow,
    });
    if (gate.status !== 200 || !gate.mode) {
      const status = gate.status;
      if (status === 401) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      if (status === 404) return NextResponse.json({ error: "Influencer not found" }, { status: 404 });
      return NextResponse.json({ error: gate.reason || "invalid_mode" }, { status: 400 });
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
    const authorizeUrl = buildAuthorizeUrl(platform, state);

    return NextResponse.json({ authorizeUrl });
  } catch (e) {
    const message = e instanceof Error ? e.message : "start_failed";
    console.error(`${logPrefix} creator start error`, redactForPlatform(platform, message));
    if (CONFIG_MISSING_RE[platform].test(message)) {
      return NextResponse.json({ error: "oauth_config_missing" }, { status: 503 });
    }
    return NextResponse.json({ error: "start_failed" }, { status: 500 });
  }
}

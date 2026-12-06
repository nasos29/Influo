import { NextResponse } from "next/server";
import { supabaseService, userFromBearer } from "@/lib/apiAuth";
import {
  evaluateCreatorStartAccess,
  purposeForCreatorMode,
  resolveCreatorReturnTo,
  type CreatorOAuthMode,
} from "@/lib/social/creatorOAuth";
import { buildTikTokAuthorizeUrl, redactSecrets } from "@/lib/social/tiktokUnified";
import { signOAuthState } from "@/lib/social/tokenCrypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator TikTok OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Reuses admin redirect URI / scopes.
 */
export async function POST(request: Request) {
  try {
    let body: { mode?: string; returnTo?: string } = {};
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }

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

    const state = signOAuthState({
      influencerId: mode === "connect" && user ? user.id : "",
      uid: mode === "connect" && user ? user.id : "",
      purpose,
      returnTo,
    });
    const authorizeUrl = buildTikTokAuthorizeUrl(state);

    return NextResponse.json({ authorizeUrl });
  } catch (e) {
    const message = e instanceof Error ? e.message : "start_failed";
    console.error("[tt-oauth] creator start error", redactSecrets(message));
    if (/TIKTOK_CLIENT_KEY|TIKTOK_CLIENT_SECRET|SOCIAL_TOKEN|SOCIAL_OAUTH/i.test(message)) {
      return NextResponse.json({ error: "oauth_config_missing" }, { status: 503 });
    }
    return NextResponse.json({ error: "start_failed" }, { status: 500 });
  }
}

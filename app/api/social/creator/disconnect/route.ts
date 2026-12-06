import { NextResponse } from "next/server";
import { supabaseService, userFromBearer } from "@/lib/apiAuth";
import {
  clearOauthConnectedOnInfluencerAccounts,
  deactivateCreatorConnection,
} from "@/lib/social/creatorConnection";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";
import { decryptSecret } from "@/lib/social/tokenCrypto";
import { redactSecrets, revokeTikTokAccessToken } from "@/lib/social/tiktokUnified";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { platform: "instagram" | "tiktok" }
 * Deactivates the connection (keeps row), best-effort TikTok revoke, clears oauth_connected.
 */
export async function POST(request: Request) {
  const user = await userFromBearer(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { platform?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const platformRaw = String(body.platform || "").trim().toLowerCase();
  if (platformRaw !== "instagram" && platformRaw !== "tiktok") {
    return NextResponse.json({ error: "invalid_platform" }, { status: 400 });
  }
  const platform = platformRaw as CreatorSocialPlatform;

  const { data: inf } = await supabaseService()
    .from("influencers")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (!inf?.id) {
    return NextResponse.json({ error: "Influencer not found" }, { status: 404 });
  }

  const { data: row, error } = await supabaseService()
    .from("social_connections")
    .select("id, platform, encrypted_access_token, is_active")
    .eq("influencer_id", inf.id)
    .eq("platform", platform)
    .maybeSingle();

  if (error) {
    console.error("[creator-oauth] disconnect load failed", redactSecrets(error.message || ""));
    return NextResponse.json({ error: "disconnect_load_failed" }, { status: 500 });
  }

  if (!row) {
    await clearOauthConnectedOnInfluencerAccounts({ influencerId: inf.id, platform });
    return NextResponse.json({
      ok: true,
      disconnected: false,
      reason: "not_connected",
    });
  }

  let revokeAttempted = false;
  let revokeOk: boolean | null = null;
  if (platform === "tiktok" && row.encrypted_access_token) {
    try {
      const access = decryptSecret(row.encrypted_access_token);
      revokeAttempted = true;
      const revoked = await revokeTikTokAccessToken(access);
      revokeOk = revoked.ok;
      if (!revoked.ok) {
        console.warn("[creator-oauth] tiktok revoke failed (continuing)", {
          error: redactSecrets(revoked.error),
        });
      }
    } catch (e) {
      revokeAttempted = true;
      revokeOk = false;
      const message = e instanceof Error ? e.message : "revoke_failed";
      console.warn("[creator-oauth] tiktok revoke skipped", redactSecrets(message));
    }
  }

  if (row.is_active !== false) {
    const deactivated = await deactivateCreatorConnection({
      connectionId: row.id,
      platform,
    });
    if (!deactivated.ok) {
      return NextResponse.json({ error: "disconnect_failed" }, { status: 500 });
    }
  }

  await clearOauthConnectedOnInfluencerAccounts({ influencerId: inf.id, platform });

  return NextResponse.json({
    ok: true,
    disconnected: true,
    platform,
    revokeAttempted,
    revokeOk,
  });
}

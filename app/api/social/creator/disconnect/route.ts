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

type DisconnectRow = {
  id: string;
  platform: string;
  encrypted_access_token: string | null;
  is_active: boolean | null;
};

async function parsePlatformBody(request: Request): Promise<CreatorSocialPlatform | null> {
  let body: { platform?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const platformRaw = String(body.platform || "").trim().toLowerCase();
  if (platformRaw !== "instagram" && platformRaw !== "tiktok") return null;
  return platformRaw;
}

async function tryRevokeTikTok(encryptedAccessToken: string | null | undefined): Promise<{
  revokeAttempted: boolean;
  revokeOk: boolean | null;
}> {
  if (!encryptedAccessToken) {
    return { revokeAttempted: false, revokeOk: null };
  }
  try {
    const access = decryptSecret(encryptedAccessToken);
    const revoked = await revokeTikTokAccessToken(access);
    if (!revoked.ok) {
      console.warn("[creator-oauth] tiktok revoke failed (continuing)", {
        error: redactSecrets(revoked.error),
      });
    }
    return { revokeAttempted: true, revokeOk: revoked.ok };
  } catch (e) {
    const message = e instanceof Error ? e.message : "revoke_failed";
    console.warn("[creator-oauth] tiktok revoke skipped", redactSecrets(message));
    return { revokeAttempted: true, revokeOk: false };
  }
}

/**
 * POST { platform: "instagram" | "tiktok" }
 * Deactivates the connection (keeps row), best-effort TikTok revoke, clears oauth_connected.
 */
export async function POST(request: Request) {
  const user = await userFromBearer(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const platform = await parsePlatformBody(request);
  if (!platform) {
    return NextResponse.json({ error: "invalid_platform" }, { status: 400 });
  }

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

  const typedRow = row as DisconnectRow;
  let revokeAttempted = false;
  let revokeOk: boolean | null = null;
  if (platform === "tiktok") {
    const revoke = await tryRevokeTikTok(typedRow.encrypted_access_token);
    revokeAttempted = revoke.revokeAttempted;
    revokeOk = revoke.revokeOk;
  }

  if (typedRow.is_active !== false) {
    const deactivated = await deactivateCreatorConnection({
      connectionId: typedRow.id,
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

import { NextResponse } from "next/server";
import { supabaseService, userFromBearer } from "@/lib/apiAuth";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PlatformStatus = {
  connected: boolean;
  username: string | null;
  tokenExpiresAt: string | null;
  needsReauth: boolean;
  lastSyncedAt: string | null;
};

function emptyStatus(): PlatformStatus {
  return {
    connected: false,
    username: null,
    tokenExpiresAt: null,
    needsReauth: false,
    lastSyncedAt: null,
  };
}

function rowToStatus(row: {
  username?: string | null;
  token_expires_at?: string | null;
  last_synced_at?: string | null;
  last_error?: string | null;
  is_active?: boolean | null;
} | null): PlatformStatus {
  if (!row || row.is_active !== true) return emptyStatus();
  const needsReauth =
    row.last_error === "reauth_required" ||
    (row.token_expires_at != null &&
      Number.isFinite(Date.parse(row.token_expires_at)) &&
      Date.parse(row.token_expires_at) <= Date.now());
  return {
    connected: true,
    username: row.username ?? null,
    tokenExpiresAt: row.token_expires_at ?? null,
    needsReauth,
    lastSyncedAt: row.last_synced_at ?? null,
  };
}

/**
 * GET — per-platform connection status for the Bearer creator.
 * Never returns tokens.
 */
export async function GET(request: Request) {
  const user = await userFromBearer(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: inf } = await supabaseService()
    .from("influencers")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (!inf?.id) {
    return NextResponse.json({ error: "Influencer not found" }, { status: 404 });
  }

  const { data: rows } = await supabaseService()
    .from("social_connections")
    .select("platform, username, token_expires_at, last_synced_at, last_error, is_active")
    .eq("influencer_id", inf.id)
    .in("platform", ["instagram", "tiktok", "youtube"]);

  const byPlatform: Record<CreatorSocialPlatform, PlatformStatus> = {
    instagram: emptyStatus(),
    tiktok: emptyStatus(),
    youtube: emptyStatus(),
  };

  for (const row of rows || []) {
    const p = String(row.platform || "").toLowerCase();
    if (p === "instagram" || p === "tiktok" || p === "youtube") {
      byPlatform[p] = rowToStatus(row);
    }
  }

  return NextResponse.json({
    ok: true,
    platforms: byPlatform,
  });
}

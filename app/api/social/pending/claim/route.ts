import { NextResponse } from "next/server";
import { supabaseService, userFromBearer } from "@/lib/apiAuth";
import {
  applyOauthConnectedToInfluencerAccounts,
  checkAlreadyLinked,
  upsertCreatorSocialConnection,
} from "@/lib/social/creatorConnection";
import {
  buildPendingClearCookie,
  decryptPendingPayload,
  PENDING_PLATFORM_COOKIES,
  publicPrefillFromPending,
  readCookieValue,
  type CreatorSocialPrefill,
  type PendingSocialSecretPayload,
} from "@/lib/social/creatorPending";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ClaimedItem = {
  platform: CreatorSocialPlatform;
  username: string;
  prefill: CreatorSocialPrefill;
};

type ClaimFailure = {
  platform: CreatorSocialPlatform;
  reason: "already_linked" | "persist_failed" | "invalid_cookie" | "influencer_mismatch";
};

async function claimOne(
  payload: PendingSocialSecretPayload,
  influencerId: string
): Promise<{ ok: true; claimed: ClaimedItem } | { ok: false; failure: ClaimFailure }> {
  const platform = payload.platform;
  const linked = await checkAlreadyLinked({
    platform,
    igUserId: payload.igUserId,
    platformUserId: payload.platformUserId,
    selfInfluencerId: influencerId,
  });
  if (linked) {
    return { ok: false, failure: { platform, reason: "already_linked" } };
  }

  const up = await upsertCreatorSocialConnection({
    influencerId,
    platform,
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    tokenExpiresAt: payload.tokenExpiresAt,
    refreshTokenExpiresAt: payload.refreshTokenExpiresAt,
    grantedScopes: payload.grantedScopes,
    username: payload.prefill.username,
    igUserId: payload.igUserId,
    platformUserId: payload.platformUserId,
    clientBusinessId: payload.clientBusinessId,
    configId: payload.configId,
    graphVersion: payload.graphVersion,
  });
  if (!up.ok) {
    return { ok: false, failure: { platform, reason: "persist_failed" } };
  }

  await applyOauthConnectedToInfluencerAccounts({
    influencerId,
    platform,
    username: payload.prefill.username,
  });

  return {
    ok: true,
    claimed: {
      platform,
      username: payload.prefill.username,
      prefill: publicPrefillFromPending(payload),
    },
  };
}

/**
 * POST — claim pending signup cookies into social_connections for the Bearer user's influencer row.
 * Call right after signup insert (influencer id === auth user id).
 */
export async function POST(request: Request) {
  const user = await userFromBearer(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: inf, error } = await supabaseService()
    .from("influencers")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !inf?.id) {
    return NextResponse.json({ error: "Influencer not found" }, { status: 404 });
  }

  const cookieHeader = request.headers.get("cookie");
  const claimed: ClaimedItem[] = [];
  const failed: ClaimFailure[] = [];
  const clearCookies: string[] = [];

  for (const [platform, cookieName] of PENDING_PLATFORM_COOKIES) {
    const raw = readCookieValue(cookieHeader, cookieName);
    if (!raw) continue;
    const payload = decryptPendingPayload(raw);
    if (!payload || payload.platform !== platform) {
      failed.push({ platform, reason: "invalid_cookie" });
      clearCookies.push(buildPendingClearCookie(cookieName));
      continue;
    }

    const result = await claimOne(payload, inf.id);
    if (result.ok) {
      claimed.push(result.claimed);
      // Best-effort official stats — non-blocking for the signup redirect.
      void import("@/lib/social/syncOfficialStats")
        .then(({ syncCreatorOfficialStats }) =>
          syncCreatorOfficialStats(supabaseService(), inf.id, {
            platforms: [result.claimed.platform],
          })
        )
        .catch((err) => {
          console.error("[social/pending/claim] official stats sync failed", err);
        });
    } else {
      failed.push(result.failure);
    }
    // Always clear cookie after attempt (success or already_linked / persist failure).
    clearCookies.push(buildPendingClearCookie(cookieName));
  }

  const res = NextResponse.json({
    ok: true,
    claimed,
    failed,
  });
  for (const c of clearCookies) {
    res.headers.append("Set-Cookie", c);
  }
  return res;
}

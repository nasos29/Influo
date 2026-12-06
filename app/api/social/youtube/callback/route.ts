import { NextRequest } from "next/server";
import {
  handleCreatorOnlyOAuthCallbackGet,
  handleCreatorYouTubeCallback,
} from "@/lib/social/creatorCallback";
import { redactSecrets } from "@/lib/social/youtubeUnified";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * YouTube / Google OAuth callback.
 * Creator connect + signup purposes only (no admin spike).
 */
export async function GET(request: NextRequest) {
  return handleCreatorOnlyOAuthCallbackGet({
    request,
    platform: "youtube",
    table: "youtube_oauth_used_nonces",
    redactSecrets,
    logPrefix: "[yt-oauth]",
    handleCreator: handleCreatorYouTubeCallback,
  });
}

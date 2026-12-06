import { NextRequest } from "next/server";
import {
  consumeCreatorOAuthNonce,
  handleCreatorYouTubeCallback,
  redirectCreator,
} from "@/lib/social/creatorCallback";
import {
  isCreatorOAuthPurpose,
  resolveCreatorReturnTo,
  CREATOR_SIGNUP_PURPOSE,
} from "@/lib/social/creatorOAuth";
import { redactSecrets } from "@/lib/social/youtubeUnified";
import { verifyOAuthState, type OAuthStatePayload } from "@/lib/social/tokenCrypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function creatorReturnTo(parsed: OAuthStatePayload | null): string {
  if (!parsed) return resolveCreatorReturnTo("connect", null);
  const mode = parsed.purpose === CREATOR_SIGNUP_PURPOSE ? "signup" : "connect";
  return resolveCreatorReturnTo(mode, parsed.returnTo);
}

/**
 * YouTube / Google OAuth callback.
 * Creator connect + signup purposes only (no admin spike).
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const err = sp.get("error");
  const errDesc = sp.get("error_description");
  const stateParam = sp.get("state");
  const earlyParsed = stateParam ? verifyOAuthState(stateParam) : null;

  if (err) {
    console.warn("[yt-oauth] callback denied", {
      error: err,
      desc: errDesc ? redactSecrets(errDesc).slice(0, 200) : undefined,
    });
    const reason = err === "access_denied" ? "denied" : "failed";
    if (earlyParsed && isCreatorOAuthPurpose(earlyParsed.purpose)) {
      return redirectCreator(creatorReturnTo(earlyParsed), "youtube", "error", reason);
    }
    return redirectCreator(creatorReturnTo(null), "youtube", "error", reason);
  }

  const code = sp.get("code");
  const state = stateParam;
  if (!code || !state) {
    return redirectCreator(
      creatorReturnTo(earlyParsed),
      "youtube",
      "error",
      "missing_code_or_state"
    );
  }

  const parsed = verifyOAuthState(state);
  if (!parsed || !isCreatorOAuthPurpose(parsed.purpose)) {
    console.warn("[yt-oauth] invalid or expired state / non-creator purpose");
    return redirectCreator(creatorReturnTo(parsed), "youtube", "error", "invalid_state");
  }

  const nonceResult = await consumeCreatorOAuthNonce({
    parsed,
    table: "youtube_oauth_used_nonces",
    onDbFailure: "refuse",
  });
  if (nonceResult === "replay" || nonceResult === "store_unavailable") {
    return redirectCreator(creatorReturnTo(parsed), "youtube", "error", "failed");
  }

  return handleCreatorYouTubeCallback({ code, parsed });
}

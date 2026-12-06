/**
 * Server-only YouTube connect request resolution (session + tester cookie/key).
 * Never log the tester key, emails, or tokens.
 */

import type { User } from "@supabase/supabase-js";
import { isAdminUser, userFromBearer } from "@/lib/apiAuth";
import { readCookieValue } from "@/lib/social/creatorPending";
import {
  configuredYouTubeTesterKey,
  providedTesterKeyMatches,
  youtubeTesterCookieMatches,
  readYouTubeTesterKeyFromRequest,
  buildYouTubeTesterSetCookie,
} from "@/lib/social/youtubeConnectAccess";
import {
  YOUTUBE_TESTER_COOKIE,
  evaluateYouTubeConnectAccess,
  isYouTubeConnectEnabled,
  parseYouTubeTesterEmails,
  type YouTubeConnectAccess,
} from "@/lib/social/youtubeConnectEnabled";

export type ResolvedYouTubeConnectAccess = YouTubeConnectAccess & {
  setCookie?: string;
};

/**
 * Resolve YouTube connect access for this request.
 * Optional `user` avoids a second auth lookup in the start route.
 */
export async function resolveYouTubeConnectAccess(
  request: Request,
  user?: User | null
): Promise<ResolvedYouTubeConnectAccess> {
  const key = configuredYouTubeTesterKey();
  const providedKey = readYouTubeTesterKeyFromRequest(request);
  const cookieValue = readCookieValue(request.headers.get("cookie"), YOUTUBE_TESTER_COOKIE);
  const keyMatches = providedTesterKeyMatches(providedKey, key);
  const cookieValid = youtubeTesterCookieMatches(cookieValue, key);

  let sessionUser = user;
  if (sessionUser === undefined) {
    sessionUser = await userFromBearer(request);
  }

  const isAdmin = sessionUser ? await isAdminUser(sessionUser) : false;
  const access = evaluateYouTubeConnectAccess({
    publicEnabled: isYouTubeConnectEnabled(),
    isAdmin,
    email: sessionUser?.email,
    allowlist: parseYouTubeTesterEmails(),
    keyMatches,
    cookieValid,
  });

  const setCookie = keyMatches ? buildYouTubeTesterSetCookie(key) || undefined : undefined;
  return setCookie ? { ...access, setCookie } : access;
}

/** Convenience: should this request be allowed to start YouTube OAuth? */
export async function isYouTubeConnectAllowedForRequest(
  request: Request,
  user?: User | null
): Promise<boolean> {
  const access = await resolveYouTubeConnectAccess(request, user);
  return access.allowed;
}

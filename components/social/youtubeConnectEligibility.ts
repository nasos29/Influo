"use client";

import { sessionFetch } from "@/lib/sessionFetch";
import { YOUTUBE_TESTER_QUERY_PARAM } from "@/lib/social/youtubeConnectEnabled";

/**
 * Ask the server if YouTube connect is allowed for this visitor.
 * If a tester query param is present and accepted, it is stripped from the URL
 * after the httpOnly cookie is set (so the key is not left in the address bar).
 */
export async function fetchYouTubeConnectEligibility(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const key = (params.get(YOUTUBE_TESTER_QUERY_PARAM) || "").trim();
  const path = key
    ? `/api/social/youtube/creator/eligibility?${YOUTUBE_TESTER_QUERY_PARAM}=${encodeURIComponent(key)}`
    : "/api/social/youtube/creator/eligibility";
  try {
    const res = await sessionFetch(path, { cache: "no-store", credentials: "same-origin" });
    const data = (await res.json().catch(() => ({}))) as { enabled?: unknown };
    const enabled = data?.enabled === true;
    if (key && enabled) {
      const url = new URL(window.location.href);
      url.searchParams.delete(YOUTUBE_TESTER_QUERY_PARAM);
      const search = url.searchParams.toString();
      window.history.replaceState(null, "", `${url.pathname}${search ? `?${search}` : ""}${url.hash}`);
    }
    return enabled;
  } catch {
    return false;
  }
}

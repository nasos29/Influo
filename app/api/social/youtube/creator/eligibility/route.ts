import { NextResponse } from "next/server";
import { resolveYouTubeConnectAccess } from "@/lib/social/youtubeConnectRequest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Whether this visitor may see / start YouTube connect.
 * Public flag, admin, allowlisted email, or valid tester key/cookie.
 * Never returns emails or the tester key.
 */
export async function GET(request: Request) {
  const access = await resolveYouTubeConnectAccess(request);
  const res = NextResponse.json({ enabled: access.allowed });
  res.headers.set("Cache-Control", "no-store");
  if (access.setCookie) {
    res.headers.append("Set-Cookie", access.setCookie);
  }
  return res;
}

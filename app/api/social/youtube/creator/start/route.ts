import { handleCreatorStart } from "@/lib/social/creatorStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator YouTube (Google) OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Public flag off: only testers/admins. Otherwise 404 youtube_connect_disabled.
 */
export async function POST(request: Request) {
  return handleCreatorStart(request, "youtube");
}

import { handleCreatorStart } from "@/lib/social/creatorStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator TikTok OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Reuses admin redirect URI / scopes.
 */
export async function POST(request: Request) {
  return handleCreatorStart(request, "tiktok");
}

import { handleCreatorStart } from "@/lib/social/creatorStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator Instagram OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Reuses admin redirect URI / config_id.
 */
export async function POST(request: Request) {
  return handleCreatorStart(request, "instagram");
}

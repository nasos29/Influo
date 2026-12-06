import { handleCreatorStart } from "@/lib/social/creatorStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator Instagram OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Mode from SOCIAL_IG_LOGIN_MODE (facebook default).
 */
export async function POST(request: Request) {
  return handleCreatorStart(request, "instagram");
}

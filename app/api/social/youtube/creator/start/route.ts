import { handleCreatorStart } from "@/lib/social/creatorStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ordinary creator YouTube (Google) OAuth start.
 * Body: { mode: "connect" | "signup", returnTo?: string }
 * Returns { authorizeUrl }. Disabled when NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED is off.
 */
export async function POST(request: Request) {
  return handleCreatorStart(request, "youtube");
}

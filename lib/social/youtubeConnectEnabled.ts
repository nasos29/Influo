/**
 * Feature flag for creator YouTube OAuth (signup + profile connect).
 * Default OFF until Google Cloud OAuth clients / YouTube API quotas are ready.
 * Re-enable with NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED=true (or 1 / yes) and a rebuild.
 */

export const SOCIAL_YT_CONNECT_ENABLED_ENV = "NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED";

export function isYouTubeConnectEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED
): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/**
 * Feature flag for creator Instagram OAuth (signup + profile connect).
 * Default OFF so the Meta app can stay in Development until the business is registered.
 * Re-enable with NEXT_PUBLIC_SOCIAL_IG_CONNECT_ENABLED=true (or 1 / yes) and a rebuild.
 */

export const SOCIAL_IG_CONNECT_ENABLED_ENV = "NEXT_PUBLIC_SOCIAL_IG_CONNECT_ENABLED";

export function isInstagramConnectEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_SOCIAL_IG_CONNECT_ENABLED
): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

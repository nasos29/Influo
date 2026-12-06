/**
 * Allowlisted CDN hosts for pending-signup avatar proxy
 * (Instagram / Facebook / TikTok / YouTube / Google).
 * Exact match or subdomain of a listed suffix — never lookalike hosts.
 */

export const PENDING_AVATAR_HOST_SUFFIXES = [
  "cdninstagram.com",
  "fbcdn.net",
  "instagram.com",
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "ttwstatic.com",
  "ibytedtos.com",
  "yt3.ggpht.com",
  "yt3.googleusercontent.com",
  "googleusercontent.com",
  "ggpht.com",
] as const;

/** Soft cap for proxied avatar bytes (2 MiB). */
export const PENDING_AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export function isAllowedPendingAvatarHost(hostname: string): boolean {
  const h = String(hostname || "")
    .trim()
    .toLowerCase();
  if (!h) return false;
  return PENDING_AVATAR_HOST_SUFFIXES.some((d) => h === d || h.endsWith(`.${d}`));
}

/**
 * Validate a pending avatar URL before server-side fetch.
 * HTTPS only; host must be on the Instagram/Facebook/TikTok/YouTube CDN allowlist.
 */
export function isAllowedPendingAvatarUrl(raw: string | null | undefined): boolean {
  const s = String(raw || "").trim();
  if (!s) return false;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  return isAllowedPendingAvatarHost(url.hostname);
}

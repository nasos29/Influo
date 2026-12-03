import { normalizeYouTubeUsernameForSave } from "@/lib/youtubeHandle";

const INSTAGRAM_RESERVED = new Set([
  "p",
  "reel",
  "reels",
  "tv",
  "stories",
  "explore",
  "accounts",
  "share",
  "direct",
  "about",
  "legal",
  "developer",
  "directory",
  "emails",
  "session",
  "tags",
  "popular",
]);

const TIKTOK_RESERVED = new Set([
  "video",
  "t",
  "music",
  "tag",
  "place",
  "live",
  "find",
  "discover",
  "photo",
  "share",
  "embed",
  "following",
  "foryou",
  "search",
  "upload",
  "messages",
  "activity",
]);

const FACEBOOK_RESERVED = new Set([
  "profile.php",
  "people",
  "pages",
  "groups",
  "watch",
  "events",
  "photo.php",
  "photos",
  "reel",
  "reels",
  "stories",
  "share",
  "login",
  "marketplace",
  "gaming",
  "permalink.php",
  "story.php",
  "hashtag",
  "public",
]);

function ensureHttps(url: string): string {
  const s = String(url || "").trim();
  if (!s) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function stripLeadingAt(value: string): string {
  return String(value || "").trim().replace(/^@+/, "");
}

function hostKey(hostname: string): string {
  let host = hostname.toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);
  if (host.startsWith("m.")) host = host.slice(2);
  return host;
}

function looksLikeUrl(raw: string): boolean {
  const s = String(raw || "").trim();
  if (!s) return false;
  if (/^https?:\/\//i.test(s)) return true;
  if (/^(www\.|m\.)/i.test(s)) return true;
  return /(instagram\.com|tiktok\.com|facebook\.com|fb\.com|youtube\.com|youtu\.be)/i.test(s);
}

function firstPathSegment(pathname: string): string {
  return pathname.split("/").filter(Boolean)[0] || "";
}

function parseInstagramHandle(raw: string): string | null {
  try {
    const u = new URL(ensureHttps(raw));
    const host = hostKey(u.hostname);
    if (host !== "instagram.com" && host !== "instagr.am") return null;
    const segment = decodeURIComponent(firstPathSegment(u.pathname));
    if (!segment) return null;
    if (INSTAGRAM_RESERVED.has(segment.toLowerCase())) return null;
    return stripLeadingAt(segment);
  } catch {
    return null;
  }
}

function parseTikTokHandle(raw: string): string | null {
  try {
    const u = new URL(ensureHttps(raw));
    const rawHost = (u.hostname || "").toLowerCase().replace(/^www\./, "");
    // Short links cannot be resolved without a network fetch.
    if (rawHost === "vm.tiktok.com" || rawHost === "vt.tiktok.com") return null;
    const host = hostKey(u.hostname);
    if (host !== "tiktok.com") return null;
    const segment = decodeURIComponent(firstPathSegment(u.pathname));
    if (!segment) return null;
    const bare = stripLeadingAt(segment);
    if (!bare) return null;
    if (TIKTOK_RESERVED.has(bare.toLowerCase())) return null;
    return bare;
  } catch {
    return null;
  }
}

function parseFacebookHandle(raw: string): string | null {
  try {
    const u = new URL(ensureHttps(raw));
    const host = hostKey(u.hostname);
    if (host !== "facebook.com" && host !== "fb.com") return null;

    const segment = decodeURIComponent(firstPathSegment(u.pathname));
    if (!segment) return null;
    if (segment.toLowerCase() === "profile.php") {
      // Numeric id only — no vanity handle to extract.
      return null;
    }
    if (FACEBOOK_RESERVED.has(segment.toLowerCase())) return null;
    return stripLeadingAt(segment);
  } catch {
    return null;
  }
}

/**
 * Normalize a social username for storage on influencers.accounts.
 * Trims, strips leading @, and extracts handles from profile URLs.
 * YouTube keeps leading @ for handles and UC… channel ids as-is.
 */
export function normalizeAccountUsername(platform: string, raw: string): string {
  const p = String(platform || "").trim().toLowerCase();
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  if (p === "youtube") {
    return normalizeYouTubeUsernameForSave(trimmed);
  }

  if (looksLikeUrl(trimmed)) {
    if (p === "instagram") {
      const handle = parseInstagramHandle(trimmed);
      if (handle) return handle;
      // Reserved path / unparseable URL — leave unchanged.
      return trimmed;
    }
    if (p === "tiktok") {
      const handle = parseTikTokHandle(trimmed);
      if (handle) return handle;
      return trimmed;
    }
    if (p === "facebook") {
      const handle = parseFacebookHandle(trimmed);
      if (handle) return handle;
      return trimmed;
    }
  }

  return stripLeadingAt(trimmed);
}

/** Map accounts and normalize each username for the account platform. */
export function normalizeAccountsUsernames<T extends { platform?: string | null; username?: string | null }>(
  accounts: T[]
): T[] {
  return accounts.map((acc) => {
    const platform = String(acc.platform || "");
    const username = normalizeAccountUsername(platform, String(acc.username ?? ""));
    if (username === (acc.username ?? "")) return acc;
    return { ...acc, username };
  });
}

/**
 * site_settings key `recent_collaboration_views` — public view counts for
 * recent collaboration cards. Not a SiteSettingKey.
 */

export const RECENT_COLLABORATION_VIEWS_KEY = "recent_collaboration_views" as const;

export const RECENT_COLLABORATION_VIEWS_CACHE_TAG = "recent-collaboration-views" as const;

export type RecentCollaborationViewsItem = {
  views: number;
  updatedAt: string;
};

export type RecentCollaborationViewsSetting = {
  items: Record<string, RecentCollaborationViewsItem>;
  updatedAt: string;
};

export type RecentCollaborationViewsMergeInput = {
  url: string;
  views: unknown;
};

/** Lowercase host, strip www., query/hash, and trailing slash. */
export function normalizeRecentCollaborationUrl(raw: unknown): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return "";
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withScheme);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return "";
    let pathname = u.pathname || "";
    if (pathname.length > 1) pathname = pathname.replace(/\/+$/, "");
    if (pathname === "/") pathname = "";
    const protocol = (u.protocol || "https:").toLowerCase();
    return `${protocol}//${host}${pathname}`;
  } catch {
    return trimmed.split("?")[0].split("#")[0].replace(/\/+$/, "").toLowerCase();
  }
}

/** Finite integer > 0; otherwise null (0, fractions, NaN, non-numbers ignored). */
export function parsePositiveViewCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

function parseItem(raw: unknown): RecentCollaborationViewsItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const views = parsePositiveViewCount(row.views);
  const updatedAt = row.updatedAt;
  if (views === null) return null;
  if (typeof updatedAt !== "string" || !updatedAt.trim()) return null;
  return { views, updatedAt: updatedAt.trim() };
}

/** Parse DB/json; returns null when missing or unusable. */
export function parseRecentCollaborationViewsSetting(
  raw: unknown
): RecentCollaborationViewsSetting | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as { items?: unknown; updatedAt?: unknown };
  const updatedAt = typeof obj.updatedAt === "string" ? obj.updatedAt.trim() : "";
  if (!updatedAt) return null;

  const items: Record<string, RecentCollaborationViewsItem> = {};
  if (obj.items && typeof obj.items === "object" && !Array.isArray(obj.items)) {
    for (const [rawKey, rawItem] of Object.entries(obj.items as Record<string, unknown>)) {
      const key = normalizeRecentCollaborationUrl(rawKey);
      if (!key || items[key]) continue;
      const parsed = parseItem(rawItem);
      if (parsed) items[key] = parsed;
    }
  }
  return { items, updatedAt };
}

export function lookupRecentCollaborationViews(
  setting: RecentCollaborationViewsSetting | null,
  url: string | null | undefined
): number | null {
  if (!setting || !url) return null;
  const key = normalizeRecentCollaborationUrl(url);
  if (!key) return null;
  return setting.items[key]?.views ?? null;
}

/**
 * Merge POST results into the stored map. Invalid / 0 / null views never
 * overwrite a stored valid count. Existing keys are kept when omitted.
 */
export function mergeRecentCollaborationViews(
  previous: RecentCollaborationViewsSetting | null,
  incoming: RecentCollaborationViewsMergeInput[]
): { setting: RecentCollaborationViewsSetting; updated: number } {
  const now = new Date().toISOString();
  const items: Record<string, RecentCollaborationViewsItem> = {
    ...(previous?.items ?? {}),
  };
  let updated = 0;

  for (const row of incoming) {
    const key = normalizeRecentCollaborationUrl(row?.url);
    if (!key) continue;
    const views = parsePositiveViewCount(row?.views);
    if (views === null) continue;
    items[key] = { views, updatedAt: now };
    updated += 1;
  }

  return { setting: { items, updatedAt: now }, updated };
}

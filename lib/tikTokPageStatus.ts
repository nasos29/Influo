/**
 * TikTok public video page signals (from __UNIVERSAL_DATA_FOR_REHYDRATION__).
 * Deleted posts expose statusCode 10204 / statusMsg status_deleted — oEmbed may still 200.
 */

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export const TIKTOK_DELETED_STATUS_CODE = 10204;
export const TIKTOK_DELETED_STATUS_MSG = "status_deleted";

export function extractTikTokRehydrationJson(html: string): unknown | null {
  if (!html?.trim()) return null;
  let jsonText: string | null = null;
  const scriptMatch = html.match(
    /id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>\s*([\s\S]*?)\s*<\/script>/i
  );
  if (scriptMatch?.[1]) {
    jsonText = scriptMatch[1].trim();
  } else {
    const inline = html.match(/window\.__UNIVERSAL_DATA_FOR_REHYDRATION__\s*=\s*(\{[\s\S]*?\});/);
    if (inline?.[1]) jsonText = inline[1].trim();
  }
  if (!jsonText) return null;
  try {
    return JSON.parse(jsonText) as unknown;
  } catch {
    return null;
  }
}

function isDeletedRecord(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const rec = value as { statusCode?: unknown; statusMsg?: unknown };
  if (rec.statusCode === TIKTOK_DELETED_STATUS_CODE) return true;
  const msg = typeof rec.statusMsg === "string" ? rec.statusMsg.toLowerCase() : "";
  return msg === TIKTOK_DELETED_STATUS_MSG;
}

/** Depth-first scan for TikTok delete markers anywhere in the rehydration blob. */
export function tikTokPageIndicatesDeleted(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length) {
    const current = stack.pop();
    if (!current || typeof current !== "object") continue;
    if (seen.has(current)) continue;
    seen.add(current);
    if (isDeletedRecord(current)) return true;
    if (Array.isArray(current)) {
      for (const entry of current) stack.push(entry);
    } else {
      for (const value of Object.values(current)) stack.push(value);
    }
  }
  return false;
}

export function tikTokPageHasPlayableItem(root: unknown): boolean {
  if (!root || typeof root !== "object") return false;
  const scope = (root as { __DEFAULT_SCOPE__?: unknown }).__DEFAULT_SCOPE__;
  if (!scope || typeof scope !== "object") return false;
  const videoDetail = (scope as Record<string, unknown>)["webapp.video-detail"];
  if (!videoDetail || typeof videoDetail !== "object") return false;
  if (isDeletedRecord(videoDetail)) return false;
  const itemInfo = (videoDetail as { itemInfo?: unknown }).itemInfo;
  if (!itemInfo || typeof itemInfo !== "object") return false;
  const itemStruct = (itemInfo as { itemStruct?: unknown }).itemStruct;
  return Boolean(itemStruct && typeof itemStruct === "object");
}

export function parseTikTokDeletedFromHtml(html: string): boolean {
  const root = extractTikTokRehydrationJson(html);
  if (!root) return false;
  return tikTokPageIndicatesDeleted(root);
}

export function parseTikTokLiveFromHtml(html: string): boolean {
  const root = extractTikTokRehydrationJson(html);
  if (!root) return false;
  if (tikTokPageIndicatesDeleted(root)) return false;
  return tikTokPageHasPlayableItem(root);
}

export async function fetchTikTokVideoPageHtml(pageUrl: string): Promise<string | null> {
  try {
    const res = await fetch(pageUrl, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > 200 ? text : null;
  } catch {
    return null;
  }
}
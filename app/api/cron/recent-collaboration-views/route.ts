import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth } from "@/lib/cronRoute";
import { loadRecentCollaborations } from "@/lib/loadRecentCollaborations";
import {
  RECENT_COLLABORATION_VIEWS_CACHE_TAG,
  RECENT_COLLABORATION_VIEWS_KEY,
  lookupRecentCollaborationViews,
  mergeRecentCollaborationViews,
  normalizeRecentCollaborationUrl,
  type RecentCollaborationViewsMergeInput,
} from "@/lib/recentCollaborationViews";
import {
  getRecentCollaborationViewsSetting,
  upsertJsonSiteSetting,
} from "@/lib/siteSettingsServer";

export const maxDuration = 60;

/** Same listing the public /campaigns recent-collaborations section uses. */
const CAMPAIGNS_RECENT_COLLABORATIONS_LIMIT = 12;

function parsePostItems(raw: unknown): RecentCollaborationViewsMergeInput[] | null {
  if (!Array.isArray(raw)) return null;
  const items: RecentCollaborationViewsMergeInput[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const url = typeof row.url === "string" ? row.url.trim() : "";
    if (!url) continue;
    items.push({ url, views: row.views });
  }
  return items;
}

async function campaignsRecentCollaborationUrls(): Promise<
  { url: string; platform: "instagram" | "tiktok" | "youtube" | null }[]
> {
  const cards = await loadRecentCollaborations(CAMPAIGNS_RECENT_COLLABORATIONS_LIMIT, {
    surface: "listing",
  });
  const seen = new Set<string>();
  const items: { url: string; platform: "instagram" | "tiktok" | "youtube" | null }[] = [];
  for (const card of cards) {
    const url = typeof card.postUrl === "string" ? card.postUrl.trim() : "";
    if (!url) continue;
    const key = normalizeRecentCollaborationUrl(url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push({ url, platform: card.postProvider });
  }
  return items;
}

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  const stored = await getRecentCollaborationViewsSetting();
  const urls = await campaignsRecentCollaborationUrls();

  return NextResponse.json({
    ok: true,
    items: urls.map((row) => ({
      url: row.url,
      platform: row.platform,
      views: lookupRecentCollaborationViews(stored, row.url),
    })),
  });
}

export async function POST(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const items = parsePostItems(
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { items?: unknown }).items
      : undefined
  );
  if (!items) {
    return NextResponse.json({ error: "items must be an array" }, { status: 400 });
  }

  const previous = await getRecentCollaborationViewsSetting();
  const { setting, updated } = mergeRecentCollaborationViews(previous, items);

  const upsert = await upsertJsonSiteSetting(RECENT_COLLABORATION_VIEWS_KEY, setting, null, {
    extraTags: [RECENT_COLLABORATION_VIEWS_CACHE_TAG],
    revalidatePaths: ["/campaigns", "/en/campaigns", "/", "/en"],
  });

  if (!upsert.ok) {
    return NextResponse.json({ error: upsert.error }, { status: upsert.status });
  }

  return NextResponse.json({
    ok: true,
    updated,
    items: setting.items,
  });
}

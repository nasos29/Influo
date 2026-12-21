import { NextRequest, NextResponse } from "next/server";
import { assertCronAuth } from "@/lib/cronRoute";
import { normalizeSourceUrl } from "@/lib/creatorMedia";
import type { HomepageFeaturedCollaborationViewsSetting } from "@/lib/homepageFeaturedCollaborationViews";
import { loadBrandCollaborationShowcases } from "@/lib/loadBrandCollaborationShowcases";
import { loadRecentCollaborations } from "@/lib/loadRecentCollaborations";
import { HOMEPAGE_COLLABORATIONS_PROOF_METRICS_CACHE_TAG } from "@/lib/collaborationsProofMetrics";
import {
  RECENT_COLLABORATION_VIEWS_CACHE_TAG,
  RECENT_COLLABORATION_VIEWS_KEY,
  lookupRecentCollaborationViews,
  mergeRecentCollaborationViews,
  normalizeRecentCollaborationUrl,
  type RecentCollaborationViewsMergeInput,
} from "@/lib/recentCollaborationViews";
import {
  getHomepageFeaturedCollaborationViewsSetting,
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

type CollaborationViewUrl = {
  url: string;
  platform: "instagram" | "tiktok" | "youtube" | null;
};

function lookupFeaturedCollaborationViewsByUrl(
  setting: HomepageFeaturedCollaborationViewsSetting | null,
  url: string
): number | null {
  if (!setting) return null;
  const norm = normalizeSourceUrl(url);
  if (!norm) return null;
  const row = setting.items.find((item) => normalizeSourceUrl(item.sourceUrl) === norm);
  return row && Number.isInteger(row.views) && row.views >= 0 ? row.views : null;
}

async function campaignsRecentCollaborationUrls(): Promise<CollaborationViewUrl[]> {
  const [cards, showcases] = await Promise.all([
    loadRecentCollaborations(CAMPAIGNS_RECENT_COLLABORATIONS_LIMIT, {
      surface: "listing",
    }),
    loadBrandCollaborationShowcases(),
  ]);
  const seen = new Set<string>();
  const items: CollaborationViewUrl[] = [];

  const pushUrl = (urlRaw: string | null | undefined, platform: CollaborationViewUrl["platform"]) => {
    const url = typeof urlRaw === "string" ? urlRaw.trim() : "";
    if (!url) return;
    const key = normalizeRecentCollaborationUrl(url);
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({ url, platform });
  };

  for (const card of cards) {
    pushUrl(card.postUrl, card.postProvider);
  }
  for (const showcase of showcases) {
    for (const card of showcase.cards) {
      pushUrl(card.sourcePostUrl, card.platform);
    }
  }
  return items;
}

export async function GET(request: NextRequest) {
  const denied = assertCronAuth(request);
  if (denied) return denied;

  const [stored, featuredViews] = await Promise.all([
    getRecentCollaborationViewsSetting(),
    getHomepageFeaturedCollaborationViewsSetting(),
  ]);
  const urls = await campaignsRecentCollaborationUrls();

  return NextResponse.json({
    ok: true,
    items: urls.map((row) => ({
      url: row.url,
      platform: row.platform,
      views:
        lookupRecentCollaborationViews(stored, row.url) ??
        lookupFeaturedCollaborationViewsByUrl(featuredViews, row.url),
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
    extraTags: [
      RECENT_COLLABORATION_VIEWS_CACHE_TAG,
      HOMEPAGE_COLLABORATIONS_PROOF_METRICS_CACHE_TAG,
    ],
    revalidatePaths: [
      "/campaigns",
      "/en/campaigns",
      "/collaborations",
      "/en/collaborations",
      "/",
      "/en",
    ],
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

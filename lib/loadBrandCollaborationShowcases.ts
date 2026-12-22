import { supabaseService } from "@/lib/apiAuth";
import { mediaFromRow, normalizeSourceUrl, type HostedMedia } from "@/lib/creatorMedia";
import {
  featuredCollaborationPlatform,
  type FeaturedCollaborationPlatform,
} from "@/lib/featuredCollaborationPlatform";
import { DEFAULT_HOMEPAGE_BRAND_CTA_DECORATIVE_PHOTO } from "@/lib/homepageBrandCtaDecorativePhoto";
import type { HomepageFeaturedCollaborationViewsSetting } from "@/lib/homepageFeaturedCollaborationViews";
import type {
  FeaturedCollaborationCard,
  FeaturedCollaborationsShowcaseData,
} from "@/lib/loadFeaturedCollaborations";
import { publicProfilePath } from "@/lib/profileSlug";
import {
  lookupRecentCollaborationViews,
  type RecentCollaborationViewsSetting,
} from "@/lib/recentCollaborationViews";
import {
  getHomepageBrandCtaDecorativePhotoSetting,
  getHomepageFeaturedCollaborationViewsSetting,
  getHomepageFeaturedCollaborationsSetting,
  getRecentCollaborationViewsSetting,
} from "@/lib/siteSettingsServer";

export type { FeaturedCollaborationCard, FeaturedCollaborationsShowcaseData };

const ATHOS_BRAND_ID = "4d7f24f5-fa4d-4601-bc6a-6a7da8331d49";
const MUSIC_PROMOTION_BRAND_ID = "73a6e4cb-3c91-4ae7-b745-a781aa1858d0";
const MUSIC_PROMOTION_DECORATIVE_PHOTO = "/images/collaborations/music-promotion.webp";

const PROPOSAL_COLS =
  "id, brand_id, brand_name, influencer_id, published_post_url, agreement_accepted_at, created_at, showcase_admin_pinned, self_reported_views";

const APP_COLS =
  "id, influencer_id, deliverable_url, delivered_at, reviewed_at, created_at, showcase_admin_pinned, self_reported_views, brand_campaigns!inner ( id, cover_url, brand_id, brands ( id, brand_name, logo_url ) )";

type ProposalRow = {
  id: number | string;
  brand_id?: string | null;
  brand_name?: string | null;
  influencer_id: string;
  published_post_url: string | null;
  agreement_accepted_at?: string | null;
  created_at?: string | null;
  showcase_admin_pinned?: boolean | null;
};

type AppRow = {
  id: string;
  influencer_id: string;
  deliverable_url: string | null;
  delivered_at?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  showcase_admin_pinned?: boolean | null;
  brand_campaigns?: unknown;
};

type MediaRow = {
  influencer_id: string;
  source_url: string;
  kind: string;
  folder_path: string;
  play_path?: string | null;
  av1_path?: string | null;
  hevc_path?: string | null;
  poster_path?: string | null;
  duration_ms?: number | null;
  width?: number | null;
  height?: number | null;
  status: string;
};

type BrandInfo = {
  id: string | null;
  brandName: string;
  logoUrl: string | null;
  avgRating: number | null;
  totalReviews: number | null;
};

type DeliverableCandidate = {
  applicationId: string;
  brandId: string | null;
  fallbackBrandName: string;
  fallbackLogoUrl: string | null;
  coverUrl: string | null;
  influencerId: string;
  sourcePostUrl: string;
  pinned: boolean;
  sortAt: number;
};

type ResolvedCard = FeaturedCollaborationCard & {
  pinned: boolean;
  sortAt: number;
};

type BrandGroup = {
  key: string;
  brandId: string | null;
  brandName: string;
  brandLogoUrl: string | null;
  coverUrl: string | null;
  cards: ResolvedCard[];
};

function parseTimestamp(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function firstNonEmpty(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function proposalCuratedId(id: number | string): string | null {
  const n = typeof id === "number" ? id : Number.parseInt(String(id), 10);
  if (!Number.isInteger(n) || n <= 0) return null;
  return `proposal:${n}`;
}

function campaignBrandFromRow(row: AppRow): {
  brandId: string | null;
  brandName: string;
  brandLogoUrl: string | null;
  coverUrl: string | null;
} {
  const campaignRaw = row.brand_campaigns;
  const campaign = (Array.isArray(campaignRaw) ? campaignRaw[0] : campaignRaw) as
    | {
        brand_id?: string | null;
        cover_url?: string | null;
        brands?:
          | { id?: string | null; brand_name?: string | null; logo_url?: string | null }
          | { id?: string | null; brand_name?: string | null; logo_url?: string | null }[]
          | null;
      }
    | null;
  const brandRow = Array.isArray(campaign?.brands) ? campaign?.brands[0] : campaign?.brands;
  const brandId =
    firstNonEmpty(campaign?.brand_id, brandRow?.id) ?? null;
  const brandName = firstNonEmpty(brandRow?.brand_name) || "Brand";
  const brandLogoUrl = firstNonEmpty(brandRow?.logo_url);
  const coverUrl = firstNonEmpty(campaign?.cover_url);
  return { brandId, brandName, brandLogoUrl, coverUrl };
}

function featuredViewsForCard(
  setting: HomepageFeaturedCollaborationViewsSetting | null,
  applicationId: string,
  sourcePostUrl: string
): number | null {
  if (!setting) return null;
  const norm = normalizeSourceUrl(sourcePostUrl);
  const byId = setting.items.find((item) => item.applicationId === applicationId);
  const row =
    byId ??
    (norm
      ? setting.items.find((item) => normalizeSourceUrl(item.sourceUrl) === norm)
      : undefined);
  return row && Number.isInteger(row.views) && row.views >= 0 ? row.views : null;
}

function publicViewsForCard(
  recentViews: RecentCollaborationViewsSetting | null,
  featuredViews: HomepageFeaturedCollaborationViewsSetting | null,
  applicationId: string,
  sourcePostUrl: string
): number | null {
  const recent = lookupRecentCollaborationViews(recentViews, sourcePostUrl);
  if (recent != null) return recent;
  return featuredViewsForCard(featuredViews, applicationId, sourcePostUrl);
}

function isAthosBrand(brandId: string | null, brandName: string): boolean {
  return brandId === ATHOS_BRAND_ID || /athos/i.test(brandName);
}

function isMusicPromotionBrand(brandId: string | null, brandName: string): boolean {
  return brandId === MUSIC_PROMOTION_BRAND_ID || /music\s*promotion/i.test(brandName);
}

function normalizeShowcasePersonName(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function isMariaMavroudiCard(card: ResolvedCard): boolean {
  return (
    card.applicationId === "proposal:68" ||
    normalizeShowcasePersonName(card.influencerName) === "maria mavroudi"
  );
}

function isVasilikiCard(card: ResolvedCard): boolean {
  return (
    card.applicationId === "proposal:124" ||
    normalizeShowcasePersonName(card.influencerName) === "βασιλικη"
  );
}

function prioritizeMusicPromotionCards(cards: ResolvedCard[]): ResolvedCard[] {
  const maria = cards.find(isMariaMavroudiCard);
  const vasiliki = cards.find((card) => isVasilikiCard(card) && card !== maria);
  if (!maria && !vasiliki) return cards;
  const rest = cards.filter((card) => card !== maria && card !== vasiliki);
  const ordered: ResolvedCard[] = [];
  if (maria) ordered.push(maria);
  if (vasiliki) ordered.push(vasiliki);
  ordered.push(...rest);
  return ordered;
}

function decorativePhotoForBrand(
  brandId: string | null,
  brandName: string,
  athosPhoto: string
): string {
  if (isAthosBrand(brandId, brandName)) {
    return athosPhoto || DEFAULT_HOMEPAGE_BRAND_CTA_DECORATIVE_PHOTO;
  }
  if (isMusicPromotionBrand(brandId, brandName)) {
    return MUSIC_PROMOTION_DECORATIVE_PHOTO;
  }
  return "";
}

function compareCards(a: ResolvedCard, b: ResolvedCard): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const viewsA = a.publicViews ?? 0;
  const viewsB = b.publicViews ?? 0;
  if (viewsB !== viewsA) return viewsB - viewsA;
  return b.sortAt - a.sortAt;
}

function brandGroupKey(brandId: string | null, brandName: string): string {
  if (brandId) return `id:${brandId}`;
  return `name:${brandName.trim().toLowerCase() || "brand"}`;
}

/**
 * All brand collaboration showcases for /collaborations, grouped by brand.
 * Includes every non-hidden video deliverable with ready hosted playback,
 * regardless of showcase consent, deliverable status, or proposal status.
 */
export async function loadBrandCollaborationShowcases(): Promise<
  FeaturedCollaborationsShowcaseData[]
> {
  const admin = supabaseService();
  const candidates: DeliverableCandidate[] = [];

  try {
    const { data, error } = await admin
      .from("proposals")
      .select(PROPOSAL_COLS)
      .eq("showcase_admin_hidden", false)
      .not("published_post_url", "is", null);
    if (error) {
      console.error("loadBrandCollaborationShowcases proposals", error);
    } else if (Array.isArray(data)) {
      for (const row of data as ProposalRow[]) {
        const influencerId = typeof row.influencer_id === "string" ? row.influencer_id : "";
        const sourcePostUrl =
          typeof row.published_post_url === "string" ? row.published_post_url.trim() : "";
        const applicationId = proposalCuratedId(row.id);
        if (!influencerId || !sourcePostUrl || !applicationId) continue;
        candidates.push({
          applicationId,
          brandId: firstNonEmpty(row.brand_id),
          fallbackBrandName: firstNonEmpty(row.brand_name) || "Brand",
          fallbackLogoUrl: null,
          coverUrl: null,
          influencerId,
          sourcePostUrl,
          pinned: !!row.showcase_admin_pinned,
          sortAt: parseTimestamp(row.agreement_accepted_at) || parseTimestamp(row.created_at),
        });
      }
    }
  } catch (error) {
    console.error("loadBrandCollaborationShowcases proposals", error);
  }

  try {
    const { data, error } = await admin
      .from("campaign_applications")
      .select(APP_COLS)
      .eq("showcase_admin_hidden", false)
      .not("deliverable_url", "is", null);
    if (error) {
      console.error("loadBrandCollaborationShowcases campaigns", error);
    } else if (Array.isArray(data)) {
      for (const row of data as AppRow[]) {
        const influencerId = typeof row.influencer_id === "string" ? row.influencer_id : "";
        const sourcePostUrl =
          typeof row.deliverable_url === "string" ? row.deliverable_url.trim() : "";
        const applicationId = typeof row.id === "string" ? row.id.trim() : "";
        if (!influencerId || !sourcePostUrl || !applicationId) continue;
        const brand = campaignBrandFromRow(row);
        candidates.push({
          applicationId,
          brandId: brand.brandId,
          fallbackBrandName: brand.brandName,
          fallbackLogoUrl: brand.brandLogoUrl,
          coverUrl: brand.coverUrl,
          influencerId,
          sourcePostUrl,
          pinned: !!row.showcase_admin_pinned,
          sortAt:
            parseTimestamp(row.delivered_at) ||
            parseTimestamp(row.reviewed_at) ||
            parseTimestamp(row.created_at),
        });
      }
    }
  } catch (error) {
    console.error("loadBrandCollaborationShowcases campaigns", error);
  }

  if (candidates.length === 0) return [];

  const influencerIds = [...new Set(candidates.map((c) => c.influencerId))];
  const brandIds = [...new Set(candidates.map((c) => c.brandId).filter(Boolean))] as string[];

  const infById = new Map<
    string,
    { display_name: string | null; profile_slug: string | null; avatar_url: string | null }
  >();
  try {
    const { data, error } = await admin
      .from("influencers")
      .select("id, display_name, avatar_url, profile_slug")
      .in("id", influencerIds);
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (typeof row.id === "string") {
          infById.set(row.id, {
            display_name: row.display_name,
            profile_slug: row.profile_slug,
            avatar_url: row.avatar_url,
          });
        }
      }
    } else if (error) {
      console.error("loadBrandCollaborationShowcases influencers", error);
    }
  } catch (error) {
    console.error("loadBrandCollaborationShowcases influencers", error);
  }

  const brandsById = new Map<string, BrandInfo>();
  if (brandIds.length > 0) {
    try {
      const { data, error } = await admin
        .from("brands")
        .select("id, brand_name, logo_url, avg_rating, total_reviews")
        .in("id", brandIds);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (typeof row.id !== "string") continue;
          brandsById.set(row.id, {
            id: row.id,
            brandName: firstNonEmpty(row.brand_name) || "Brand",
            logoUrl: firstNonEmpty(row.logo_url),
            avgRating: numOrNull(row.avg_rating),
            totalReviews: numOrNull(row.total_reviews),
          });
        }
      } else if (error) {
        console.error("loadBrandCollaborationShowcases brands", error);
      }
    } catch (error) {
      console.error("loadBrandCollaborationShowcases brands", error);
    }
  }

  const mediaByKey = new Map<string, HostedMedia>();
  const sourceUrlByMediaKey = new Map<string, string>();
  try {
    const { data, error } = await admin
      .from("creator_media")
      .select(
        "influencer_id, source_url, kind, folder_path, play_path, av1_path, hevc_path, poster_path, duration_ms, width, height, status"
      )
      .in("influencer_id", influencerIds)
      .eq("status", "ready");
    if (error) {
      console.error("loadBrandCollaborationShowcases creator_media", error);
    } else if (Array.isArray(data)) {
      for (const row of data as MediaRow[]) {
        const hosted = mediaFromRow(row);
        if (!hosted?.playUrl) continue;
        const key = `${row.influencer_id}:${normalizeSourceUrl(row.source_url)}`;
        if (!mediaByKey.has(key)) {
          mediaByKey.set(key, hosted);
          sourceUrlByMediaKey.set(key, row.source_url);
        }
      }
    }
  } catch (error) {
    console.error("loadBrandCollaborationShowcases creator_media", error);
  }

  const [recentViews, featuredViews, featuredConfig, athosPhoto] = await Promise.all([
    getRecentCollaborationViewsSetting(),
    getHomepageFeaturedCollaborationViewsSetting(),
    getHomepageFeaturedCollaborationsSetting(),
    getHomepageBrandCtaDecorativePhotoSetting(),
  ]);

  const groups = new Map<string, BrandGroup>();
  for (const candidate of candidates) {
    const inf = infById.get(candidate.influencerId);
    const displayName = (inf?.display_name || "").trim();
    if (!displayName) continue;

    const norm = normalizeSourceUrl(candidate.sourcePostUrl);
    const mediaKey = `${candidate.influencerId}:${norm}`;
    const media = mediaByKey.get(mediaKey);
    if (!media?.playUrl) continue;

    const brandRow = candidate.brandId ? brandsById.get(candidate.brandId) : undefined;
    const brandName = brandRow?.brandName || candidate.fallbackBrandName;
    const brandLogoUrl = brandRow?.logoUrl || candidate.fallbackLogoUrl;
    const key = brandGroupKey(candidate.brandId, brandName);

    const publicViews = publicViewsForCard(
      recentViews,
      featuredViews,
      candidate.applicationId,
      candidate.sourcePostUrl
    );
    const platform: FeaturedCollaborationPlatform | null = featuredCollaborationPlatform(
      candidate.sourcePostUrl,
      sourceUrlByMediaKey.get(mediaKey)
    );

    const card: ResolvedCard = {
      applicationId: candidate.applicationId,
      influencerName: displayName,
      influencerProfileHref: publicProfilePath(inf?.profile_slug ?? null, candidate.influencerId),
      influencerAvatarUrl:
        typeof inf?.avatar_url === "string" && inf.avatar_url.trim()
          ? inf.avatar_url.trim()
          : null,
      playUrl: media.playUrl,
      posterUrl: media.posterUrl,
      sourcePostUrl: candidate.sourcePostUrl,
      hostedMedia: media,
      platform,
      publicViews,
      pinned: candidate.pinned,
      sortAt: candidate.sortAt,
    };

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        brandId: candidate.brandId,
        brandName,
        brandLogoUrl,
        coverUrl: candidate.coverUrl,
        cards: [],
      };
      groups.set(key, group);
    } else {
      if (!group.brandLogoUrl && brandLogoUrl) group.brandLogoUrl = brandLogoUrl;
      if (!group.coverUrl && candidate.coverUrl) group.coverUrl = candidate.coverUrl;
      if (group.brandName === "Brand" && brandName !== "Brand") group.brandName = brandName;
    }

    const existingIndex = group.cards.findIndex(
      (existing) => normalizeSourceUrl(existing.sourcePostUrl) === norm
    );
    if (existingIndex >= 0) {
      if (compareCards(card, group.cards[existingIndex]) < 0) {
        group.cards[existingIndex] = card;
      }
      continue;
    }
    group.cards.push(card);
  }

  const showcases: FeaturedCollaborationsShowcaseData[] = [];
  for (const group of groups.values()) {
    if (group.cards.length === 0) continue;

    let ordered = group.cards.slice().sort(compareCards);
    if (
      group.brandId &&
      featuredConfig.brandId &&
      group.brandId === featuredConfig.brandId &&
      featuredConfig.heroApplicationId
    ) {
      const heroIndex = ordered.findIndex(
        (card) => card.applicationId === featuredConfig.heroApplicationId
      );
      if (heroIndex > 0) {
        const [hero] = ordered.splice(heroIndex, 1);
        ordered.unshift(hero);
      }
    }
    if (isMusicPromotionBrand(group.brandId, group.brandName)) {
      ordered = prioritizeMusicPromotionCards(ordered);
    }

    const cards: FeaturedCollaborationCard[] = ordered.map((resolved) => ({
      applicationId: resolved.applicationId,
      influencerName: resolved.influencerName,
      influencerProfileHref: resolved.influencerProfileHref,
      influencerAvatarUrl: resolved.influencerAvatarUrl,
      playUrl: resolved.playUrl,
      posterUrl: resolved.posterUrl,
      sourcePostUrl: resolved.sourcePostUrl,
      hostedMedia: resolved.hostedMedia,
      platform: resolved.platform,
      publicViews: resolved.publicViews,
    }));
    const viewsSum = cards.reduce(
      (sum, card) => sum + (card.publicViews != null ? card.publicViews : 0),
      0
    );
    const brandMeta = group.brandId ? brandsById.get(group.brandId) : undefined;

    showcases.push({
      brandName: group.brandName,
      brandLogoUrl: group.brandLogoUrl,
      decorativeCoverUrl: group.coverUrl,
      decorativePhotoUrl: decorativePhotoForBrand(
        group.brandId,
        group.brandName,
        athosPhoto
      ),
      cards,
      initialHeroApplicationId: cards[0].applicationId,
      totalViews: viewsSum > 0 ? viewsSum : null,
      brandId: group.brandId,
      avgRating: brandMeta?.avgRating ?? null,
      totalReviews: brandMeta?.totalReviews ?? null,
    });
  }

  showcases.sort((a, b) => {
    if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
    return a.brandName.localeCompare(b.brandName, "el");
  });

  return showcases;
}

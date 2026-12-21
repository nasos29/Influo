import type { FeaturedCollaborationsShowcaseData } from "@/lib/loadFeaturedCollaborations";

/** Homepage proof-block counts derived from the public /collaborations listing. */
export type CollaborationsProofMetrics = {
  videos: number | null;
  brands: number | null;
  totalViews: number | null;
};

export const EMPTY_COLLABORATIONS_PROOF_METRICS: CollaborationsProofMetrics = {
  videos: null,
  brands: null,
  totalViews: null,
};

/** Cached homepage proof metrics; busted with the same data /collaborations reads. */
export const HOMEPAGE_COLLABORATIONS_PROOF_METRICS_CACHE_TAG =
  "home-collaborations-proof-metrics" as const;

export type CollaborationListingStats = {
  videos: number;
  brands: number;
  creators: number;
  totalViews: number;
};

/**
 * Same totals shown on /collaborations: every video across brand showcases,
 * showcase count, distinct creators, and sum of per-video publicViews > 0.
 */
export function listingCollaborationStats(
  showcases: FeaturedCollaborationsShowcaseData[]
): CollaborationListingStats {
  const creatorKeys = new Set<string>();
  let videos = 0;
  let totalViews = 0;
  for (const showcase of showcases) {
    videos += showcase.cards.length;
    for (const card of showcase.cards) {
      if (card.influencerProfileHref) creatorKeys.add(card.influencerProfileHref);
      if (card.publicViews != null && card.publicViews > 0) totalViews += card.publicViews;
    }
  }
  return {
    videos,
    brands: showcases.length,
    creators: creatorKeys.size,
    totalViews,
  };
}

function positiveCount(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

/**
 * Video count, brand showcases, and total views from /collaborations data.
 * Zero or missing values become null so the UI can hide the matching pill.
 */
export function computeCollaborationsProofMetrics(
  showcases: FeaturedCollaborationsShowcaseData[] | null | undefined
): CollaborationsProofMetrics {
  if (!Array.isArray(showcases) || showcases.length === 0) {
    return EMPTY_COLLABORATIONS_PROOF_METRICS;
  }

  const stats = listingCollaborationStats(showcases);
  return {
    videos: positiveCount(stats.videos),
    brands: positiveCount(stats.brands),
    totalViews: positiveCount(stats.totalViews),
  };
}

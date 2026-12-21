import type { RecentCollaborationCard } from "@/lib/loadRecentCollaborations";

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

function positiveCount(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function cardViews(item: RecentCollaborationCard): number {
  const views = item.publicViews ?? item.selfReportedViews;
  if (typeof views !== "number" || !Number.isFinite(views) || views <= 0) return 0;
  return views;
}

/**
 * Video count, distinct brands, and total views from listing cards.
 * Zero or missing values become null so the UI can hide the matching pill.
 */
export function computeCollaborationsProofMetrics(
  items: RecentCollaborationCard[] | null | undefined
): CollaborationsProofMetrics {
  if (!Array.isArray(items) || items.length === 0) {
    return EMPTY_COLLABORATIONS_PROOF_METRICS;
  }

  const brands = new Set<string>();
  let totalViews = 0;
  for (const item of items) {
    const brand = item.brandName?.trim().toLowerCase();
    if (brand) brands.add(brand);
    totalViews += cardViews(item);
  }

  return {
    videos: positiveCount(items.length),
    brands: positiveCount(brands.size),
    totalViews: positiveCount(totalViews),
  };
}

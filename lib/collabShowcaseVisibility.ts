import type { HostedMedia } from "@/lib/creatorMedia";

/** IG/TT collabs without hosted video may show «Preparing…» only during this window. */
export const COLLAB_HOSTED_INGEST_GRACE_MS = 24 * 60 * 60 * 1000;

export type CollabCreatorMediaStatus = "pending" | "ready" | "failed";

type VisibilityInput = {
  postProvider: "instagram" | "tiktok" | "youtube" | null;
  hostedMedia?: HostedMedia | null;
  completedAt: string | null;
  creatorMediaStatus?: CollabCreatorMediaStatus | null;
  creatorMediaIngestAt?: string | null;
};

/**
 * Public recent-collaboration surfaces hide IG/TT items that still lack self-hosted
 * video after ingest failed or stayed pending past the grace window. YouTube keeps
 * using the live embed path.
 */
export function isCollabCardPubliclyVisible(
  item: VisibilityInput,
  nowMs = Date.now()
): boolean {
  if (item.postProvider !== "instagram" && item.postProvider !== "tiktok") {
    return true;
  }
  if (item.hostedMedia?.playUrl) return true;
  if (item.creatorMediaStatus === "failed") return false;
  if (item.creatorMediaStatus === "ready") return false;

  const anchor = item.creatorMediaIngestAt ?? item.completedAt;
  if (!anchor) return false;
  const age = nowMs - Date.parse(anchor);
  if (!Number.isFinite(age)) return false;
  return age < COLLAB_HOSTED_INGEST_GRACE_MS;
}
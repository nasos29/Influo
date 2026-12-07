import { accountHasOfficialVerifiedStats } from "@/lib/social/officialStats";
import { parseFollowerString } from "@/lib/parseFollowers";
import { youtubeChannelUrl } from "@/lib/youtubeHandle";
import { youtubeThumbnailUrl, youtubeVideoIdFromUrl } from "@/lib/social/youtubeUnified";

export type OfficialYouTubeVideoView = {
  url: string;
  title: string | null;
  thumbnailUrl: string | null;
  views: number | null;
};

export type OfficialYouTubeAudienceView = {
  malePercent: number | null;
  femalePercent: number | null;
  topAge: string | null;
  countries: Array<{ code: string; percent: number }>;
};

export type OfficialYouTubeDashboard = {
  channelName: string;
  handle: string | null;
  channelUrl: string | null;
  avatarUrl: string | null;
  subscribers: number | null;
  totalViews: number | null;
  avgViews: number | null;
  videoCount: number | null;
  syncedAt: string | null;
  videos: OfficialYouTubeVideoView[];
  /** YouTube Analytics only. Form-entered demographics are never included. */
  audience: OfficialYouTubeAudienceView | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function platformKey(account: Record<string, unknown>): string {
  return String(account.platform || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

function officialYouTubeAccount(accounts: unknown): Record<string, unknown> | null {
  if (!Array.isArray(accounts)) return null;
  for (const item of accounts) {
    const account = asRecord(item);
    if (!account) continue;
    const platform = platformKey(account);
    if (platform !== "youtube" && platform !== "yt") continue;
    if (accountHasOfficialVerifiedStats(account)) return account;
  }
  return null;
}

function hasOfficialInstagram(accounts: unknown): boolean {
  if (!Array.isArray(accounts)) return false;
  return accounts.some((item) => {
    const account = asRecord(item);
    if (!account) return false;
    const platform = platformKey(account);
    if (platform !== "instagram" && platform !== "ig") return false;
    return accountHasOfficialVerifiedStats(account);
  });
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function nonNegativeInt(value: unknown): number | null {
  const n = finiteNumber(value);
  if (n == null || n < 0) return null;
  return Math.round(n);
}

function httpsUrl(value: unknown): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text.startsWith("https://")) return null;
  return text;
}

function handleFromUsername(username: unknown): string | null {
  const text = String(username || "").trim();
  if (!text) return null;
  if (/^UC[\w-]{20,}$/.test(text.replace(/^@+/, ""))) return null;
  const bare = text.replace(/^@+/, "");
  return bare ? `@${bare}` : null;
}

function parseCountries(raw: unknown): Array<{ code: string; percent: number }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ code: string; percent: number }> = [];
  for (const item of raw) {
    const row = asRecord(item);
    if (!row) continue;
    const code = String(row.code || "").trim().toUpperCase();
    const percent = finiteNumber(row.percent);
    if (!/^[A-Z]{2}$/.test(code) || percent == null || percent <= 0) continue;
    out.push({ code, percent });
  }
  return out;
}

function audienceFromYouTubeBlob(account: Record<string, unknown>): OfficialYouTubeAudienceView | null {
  const blob = asRecord(account.yt_audience);
  if (!blob) return null;
  const male = finiteNumber(blob.male_percent);
  const female = finiteNumber(blob.female_percent);
  const topAge = typeof blob.top_age === "string" && blob.top_age.trim() ? blob.top_age.trim() : null;
  const countries = parseCountries(blob.countries);
  if (male == null && female == null && !topAge && countries.length === 0) return null;
  return {
    malePercent: male,
    femalePercent: female,
    topAge,
    countries,
  };
}

/**
 * Row-level audience written by an older YouTube sync (analytics_verified, no yt_audience blob).
 * Skipped when Instagram is also official, because those columns are shared.
 * Skipped when analytics_verified is false — that is form-entered data.
 */
function legacyYouTubeAudience(opts: {
  accounts: unknown;
  analyticsVerified: boolean;
  audienceMale: number | null;
  audienceFemale: number | null;
  audienceTopAge: string | null;
}): OfficialYouTubeAudienceView | null {
  if (!opts.analyticsVerified) return null;
  if (hasOfficialInstagram(opts.accounts)) return null;
  const topAge = opts.audienceTopAge?.trim() || null;
  if (opts.audienceMale == null && opts.audienceFemale == null && !topAge) return null;
  return {
    malePercent: opts.audienceMale,
    femalePercent: opts.audienceFemale,
    topAge,
    countries: [],
  };
}

function videosFromAccount(account: Record<string, unknown>): OfficialYouTubeVideoView[] {
  const stored = Array.isArray(account.yt_videos) ? account.yt_videos : null;
  if (stored && stored.length) {
    const out: OfficialYouTubeVideoView[] = [];
    for (const item of stored) {
      const row = asRecord(item);
      if (!row) continue;
      const url = httpsUrl(row.url);
      if (!url) continue;
      const id = typeof row.id === "string" ? row.id : youtubeVideoIdFromUrl(url);
      const thumb = httpsUrl(row.thumbnail_url) || (id ? youtubeThumbnailUrl(id) : null);
      const title = typeof row.title === "string" && row.title.trim() ? row.title.trim() : null;
      out.push({
        url,
        title,
        thumbnailUrl: thumb,
        views: nonNegativeInt(row.views),
      });
      if (out.length >= 6) break;
    }
    if (out.length) return out;
  }

  const posts = Array.isArray(account.top_posts) ? account.top_posts : [];
  const out: OfficialYouTubeVideoView[] = [];
  for (const item of posts) {
    const row = asRecord(item);
    if (!row) continue;
    const url = httpsUrl(row.url);
    if (!url || !/youtube\.com|youtu\.be/i.test(url)) continue;
    const id = youtubeVideoIdFromUrl(url);
    out.push({
      url,
      title: null,
      thumbnailUrl: id ? youtubeThumbnailUrl(id) : null,
      views: nonNegativeInt(row.views),
    });
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Dashboard card model for an officially connected YouTube channel.
 * Returns null when YouTube is not official (stats_source + oauth_connected).
 */
export function officialYouTubeDashboard(input: {
  accounts: unknown;
  profileAvatarUrl?: string | null;
  analyticsVerified?: boolean | null;
  audienceMale?: number | null;
  audienceFemale?: number | null;
  audienceTopAge?: string | null;
}): OfficialYouTubeDashboard | null {
  const account = officialYouTubeAccount(input.accounts);
  if (!account) return null;

  const handle = handleFromUsername(account.channel_handle || account.username);
  const title = typeof account.channel_title === "string" ? account.channel_title.trim() : "";
  const channelName = title || (handle ? handle.replace(/^@/, "") : "YouTube");
  const channelAvatar = httpsUrl(account.channel_avatar_url);
  const profileAvatar = httpsUrl(input.profileAvatarUrl);
  const followersRaw = account.followers;
  const hasFollowers = followersRaw != null && String(followersRaw).trim() !== "";

  const blobAudience = audienceFromYouTubeBlob(account);
  const audience =
    blobAudience ||
    legacyYouTubeAudience({
      accounts: input.accounts,
      analyticsVerified: input.analyticsVerified === true,
      audienceMale: typeof input.audienceMale === "number" ? input.audienceMale : null,
      audienceFemale: typeof input.audienceFemale === "number" ? input.audienceFemale : null,
      audienceTopAge: typeof input.audienceTopAge === "string" ? input.audienceTopAge : null,
    });

  return {
    channelName,
    handle,
    channelUrl: youtubeChannelUrl({
      username: typeof account.username === "string" ? account.username : null,
      channel_handle: typeof account.channel_handle === "string" ? account.channel_handle : handle,
      channel_id: typeof account.channel_id === "string" ? account.channel_id : null,
    }),
    avatarUrl: channelAvatar || profileAvatar,
    subscribers: hasFollowers ? parseFollowerString(followersRaw as string | number) : null,
    totalViews: nonNegativeInt(account.total_views),
    avgViews: nonNegativeInt(account.avg_views),
    videoCount: nonNegativeInt(account.posts_count),
    syncedAt: typeof account.stats_synced_at === "string" ? account.stats_synced_at : null,
    videos: videosFromAccount(account),
    audience,
  };
}

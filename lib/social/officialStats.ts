/**
 * Official Instagram Graph + TikTok Display + YouTube Data/Analytics API stats.
 * Pure metric helpers are exported for unit tests (mocked fetch; never log tokens).
 */

import { formatFollowers } from "@/lib/socialRefresh";
import {
  fetchFollowerDemographics,
  fetchIgProfile,
  graphGet,
  graphHostFromConfigId,
  IG_DEMOGRAPHICS_MIN_FOLLOWERS,
  type IgGraphHost,
  type GraphGetOpts,
} from "@/lib/social/instagramUnified";
import {
  summarizeFollowerDemographics,
  summarizeYouTubeAudienceDemographics,
  summarizeYouTubeCountryDemographics,
  type AudienceDemographicsSummary,
} from "@/lib/social/demographicsSummary";
import {
  fetchTikTokUserInfo,
  listTikTokVideos,
  type TikTokVideo,
} from "@/lib/social/tiktokUnified";
import {
  fetchYouTubeAudienceAnalytics,
  fetchYouTubeMyChannel,
  fetchYouTubeUploadsPlaylistItems,
  fetchYouTubeVideosStats,
  hasYouTubeAnalyticsScope,
  youtubeThumbnailUrl,
  youtubeWatchUrl,
  type YouTubeVideoStats,
} from "@/lib/social/youtubeUnified";
import { sanitizeTopPosts, type TopPost } from "@/lib/topPosts";

export const OFFICIAL_STATS_FRESH_DAYS = 7;
export const IG_MEDIA_RECENT_LIMIT = 25;
export const IG_VIEWS_INSIGHT_CAP = 12;
export const TT_VIDEO_RECENT_LIMIT = 30;
export const YT_VIDEO_RECENT_LIMIT = 30;

export type OfficialPostSample = {
  id?: string;
  url: string;
  type: "video" | "image" | "carousel";
  likes: number | null;
  comments: number | null;
  shares?: number | null;
  views: number | null;
  posted_at: string | null;
};

/** Same metric fields as SocialMetricOverride, plus official-only extras. */
export type OfficialStatsResult = {
  followers: string;
  engagement_rate: string;
  avg_likes: string;
  avg_comments?: string;
  posts_count?: number;
  avg_views?: number | null;
  top_posts?: TopPost[];
  audience?: AudienceDemographicsSummary | null;
  username?: string;
  /** YouTube Data/Analytics extras. Absent for Instagram and TikTok. */
  youtube?: YouTubeOfficialExtras | null;
};

export type YouTubeOfficialVideo = {
  id: string;
  url: string;
  title: string | null;
  thumbnailUrl: string | null;
  views: number | null;
};

export type YouTubeOfficialExtras = {
  channelId: string | null;
  title: string | null;
  avatarUrl: string | null;
  totalViews: number | null;
  countries: Array<{ code: string; percent: number }>;
  videos: YouTubeOfficialVideo[];
};

/** Plain median; returns null for empty input. */
export function medianNumber(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function formatEngagementPercent(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "N/A";
  return `${value.toFixed(2)}%`;
}

function formatAvgCount(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "0";
  return String(Math.round(value));
}

function engagementScore(post: OfficialPostSample): number {
  return (post.likes ?? 0) + (post.comments ?? 0);
}

/** Top 6 by views when present, else likes+comments — same ordering idea as topPosts. */
export function pickOfficialTopPosts(posts: OfficialPostSample[]): TopPost[] {
  const ranked = [...posts].sort((a, b) => {
    const aViews = a.views != null && a.views > 0;
    const bViews = b.views != null && b.views > 0;
    if (aViews && bViews) return (b.views as number) - (a.views as number);
    if (aViews && !bViews) return -1;
    if (!aViews && bViews) return 1;
    return engagementScore(b) - engagementScore(a);
  });
  return sanitizeTopPosts(
    ranked.map((p) => ({
      url: p.url,
      type: p.type,
      likes: p.likes,
      comments: p.comments,
      views: p.views,
      posted_at: p.posted_at,
    }))
  );
}

/**
 * Instagram ER = (median likes + median comments) / followers * 100.
 * avg_views = median views or null. avg_likes / avg_comments from medians.
 */
function postMetricLists(posts: OfficialPostSample[]) {
  return {
    likes: posts.map((p) => p.likes).filter((n): n is number => n != null && n >= 0),
    comments: posts.map((p) => p.comments).filter((n): n is number => n != null && n >= 0),
    shares: posts.map((p) => p.shares).filter((n): n is number => n != null && n >= 0),
    views: posts.map((p) => p.views).filter((n): n is number => n != null && n > 0),
  };
}

function buildOfficialMetricsResult(opts: {
  followers: number;
  postsCount: number;
  posts: OfficialPostSample[];
  username?: string;
  audience?: AudienceDemographicsSummary | null;
  engagementRate: number | null;
  medLikes: number | null;
  medComments: number | null;
  medViews: number | null;
}): OfficialStatsResult {
  return {
    followers: formatFollowers(opts.followers),
    engagement_rate: formatEngagementPercent(opts.engagementRate),
    avg_likes: formatAvgCount(opts.medLikes),
    avg_comments: formatAvgCount(opts.medComments),
    posts_count: opts.postsCount,
    avg_views: opts.medViews != null && opts.medViews > 0 ? Math.round(opts.medViews) : null,
    top_posts: pickOfficialTopPosts(opts.posts),
    username: opts.username,
    audience: opts.audience ?? null,
  };
}

export function computeInstagramOfficialMetrics(opts: {
  followers: number;
  postsCount: number;
  posts: OfficialPostSample[];
  username?: string;
  audience?: AudienceDemographicsSummary | null;
}): OfficialStatsResult {
  const { likes, comments, views } = postMetricLists(opts.posts);
  const medLikes = medianNumber(likes);
  const medComments = medianNumber(comments);
  const medViews = medianNumber(views);

  let er: number | null = null;
  if (opts.followers > 0 && (medLikes != null || medComments != null)) {
    er = (((medLikes ?? 0) + (medComments ?? 0)) / opts.followers) * 100;
  }

  return buildOfficialMetricsResult({
    ...opts,
    engagementRate: er,
    medLikes,
    medComments,
    medViews,
  });
}

/**
 * TikTok ER = median likes / median views * 100 when views > 0;
 * else (likes + comments + shares) / followers * 100.
 */
export function computeTikTokOfficialMetrics(opts: {
  followers: number;
  postsCount: number;
  posts: OfficialPostSample[];
  username?: string;
}): OfficialStatsResult {
  const { likes, comments, shares, views } = postMetricLists(opts.posts);
  const medLikes = medianNumber(likes);
  const medComments = medianNumber(comments);
  const medShares = medianNumber(shares);
  const medViews = medianNumber(views);

  let er: number | null = null;
  if (medViews != null && medViews > 0 && medLikes != null) {
    er = (medLikes / medViews) * 100;
  } else if (opts.followers > 0) {
    er =
      (((medLikes ?? 0) + (medComments ?? 0) + (medShares ?? 0)) / opts.followers) * 100;
  }

  return buildOfficialMetricsResult({
    ...opts,
    audience: null,
    engagementRate: er,
    medLikes,
    medComments,
    medViews,
  });
}

/**
 * YouTube ER = median(likes+comments) / median(views) * 100 when views > 0;
 * else (likes + comments) / subscribers * 100.
 */
export function computeYouTubeOfficialMetrics(opts: {
  followers: number;
  postsCount: number;
  posts: OfficialPostSample[];
  username?: string;
  audience?: AudienceDemographicsSummary | null;
}): OfficialStatsResult {
  const { likes, comments, views } = postMetricLists(opts.posts);
  const medLikes = medianNumber(likes);
  const medComments = medianNumber(comments);
  const medViews = medianNumber(views);

  let er: number | null = null;
  if (medViews != null && medViews > 0 && (medLikes != null || medComments != null)) {
    er = (((medLikes ?? 0) + (medComments ?? 0)) / medViews) * 100;
  } else if (opts.followers > 0) {
    er = (((medLikes ?? 0) + (medComments ?? 0)) / opts.followers) * 100;
  }

  return buildOfficialMetricsResult({
    ...opts,
    engagementRate: er,
    medLikes,
    medComments,
    medViews,
  });
}

function igMediaType(mediaType?: string, productType?: string): "video" | "image" | "carousel" {
  const mt = String(mediaType || "").toUpperCase();
  const pt = String(productType || "").toUpperCase();
  if (mt === "CAROUSEL_ALBUM") return "carousel";
  if (mt === "VIDEO" || pt === "REELS" || pt === "IGTV") return "video";
  return "image";
}

function wantsIgViewsInsight(mediaType?: string, productType?: string): boolean {
  const mt = String(mediaType || "").toUpperCase();
  const pt = String(productType || "").toUpperCase();
  return mt === "VIDEO" || pt === "REELS" || pt === "IGTV";
}

type IgMediaNode = {
  id?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  like_count?: number;
  comments_count?: number;
  timestamp?: string;
};

async function fetchIgMediaViewsBestEffort(
  mediaId: string,
  accessToken: string,
  graphOpts?: GraphGetOpts
): Promise<number | null> {
  const result = await graphGet<{
    data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
  }>(`${mediaId}/insights`, accessToken, { metric: "views" }, graphOpts);
  if (!result.ok) return null;
  const rows = Array.isArray(result.data.data) ? result.data.data : [];
  for (const row of rows) {
    if (String(row.name || "").toLowerCase() !== "views") continue;
    const v = row.values?.[0]?.value;
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  }
  // Some Graph responses return a bare value list without name.
  const first = rows[0]?.values?.[0]?.value;
  if (typeof first === "number" && Number.isFinite(first) && first >= 0) return first;
  return null;
}

async function listRecentIgMedia(
  igUserId: string,
  accessToken: string,
  limit = IG_MEDIA_RECENT_LIMIT,
  graphOpts?: GraphGetOpts
): Promise<IgMediaNode[]> {
  const out: IgMediaNode[] = [];
  let after: string | undefined;
  while (out.length < limit) {
    const params: Record<string, string> = {
      fields: "id,media_type,media_product_type,permalink,like_count,comments_count,timestamp",
      limit: String(Math.min(25, limit - out.length)),
    };
    if (after) params.after = after;
    const result = await graphGet<{
      data?: IgMediaNode[];
      paging?: { cursors?: { after?: string } };
    }>(`${igUserId}/media`, accessToken, params, graphOpts);
    if (!result.ok) break;
    const rows = Array.isArray(result.data.data) ? result.data.data : [];
    if (!rows.length) break;
    for (const row of rows) {
      if (!row.permalink) continue;
      out.push(row);
      if (out.length >= limit) break;
    }
    const next = result.data.paging?.cursors?.after;
    if (!next || next === after) break;
    after = next;
  }
  return out;
}

export async function fetchInstagramOfficialStats(opts: {
  igUserId: string;
  accessToken: string;
  /** Connection config_id — `instagram_login` selects graph.instagram.com. */
  configId?: string | null;
  host?: IgGraphHost;
}): Promise<{ ok: true; stats: OfficialStatsResult } | { ok: false; error: string }> {
  const igUserId = (opts.igUserId || "").trim();
  const accessToken = (opts.accessToken || "").trim();
  if (!igUserId || !accessToken) return { ok: false, error: "missing_ig_credentials" };

  const host = opts.host ?? graphHostFromConfigId(opts.configId);
  const graphOpts: GraphGetOpts = { host };

  const profile = await fetchIgProfile(igUserId, accessToken, graphOpts);
  if (!profile.ok) return { ok: false, error: profile.error };

  const followers =
    typeof profile.profile.followers_count === "number" && profile.profile.followers_count > 0
      ? profile.profile.followers_count
      : 0;
  const postsCount =
    typeof profile.profile.media_count === "number" && profile.profile.media_count >= 0
      ? Math.round(profile.profile.media_count)
      : 0;
  const username =
    typeof profile.profile.username === "string" ? profile.profile.username : undefined;

  const media = await listRecentIgMedia(igUserId, accessToken, IG_MEDIA_RECENT_LIMIT, graphOpts);
  const posts: OfficialPostSample[] = [];
  let viewsFetched = 0;

  for (const node of media) {
    const permalink = String(node.permalink || "").trim();
    if (!permalink) continue;
    let views: number | null = null;
    if (
      wantsIgViewsInsight(node.media_type, node.media_product_type) &&
      node.id &&
      viewsFetched < IG_VIEWS_INSIGHT_CAP
    ) {
      viewsFetched += 1;
      views = await fetchIgMediaViewsBestEffort(node.id, accessToken, graphOpts);
    }
    posts.push({
      id: node.id,
      url: permalink,
      type: igMediaType(node.media_type, node.media_product_type),
      likes: typeof node.like_count === "number" ? node.like_count : null,
      comments: typeof node.comments_count === "number" ? node.comments_count : null,
      views,
      posted_at: typeof node.timestamp === "string" ? node.timestamp : null,
    });
  }

  let audience: OfficialStatsResult["audience"] = null;
  if (followers >= IG_DEMOGRAPHICS_MIN_FOLLOWERS) {
    const [ageDemo, genderDemo] = await Promise.all([
      fetchFollowerDemographics(igUserId, accessToken, "age", graphOpts),
      fetchFollowerDemographics(igUserId, accessToken, "gender", graphOpts),
    ]);
    audience =
      ageDemo.ok && genderDemo.ok
        ? summarizeFollowerDemographics(ageDemo.data, genderDemo.data)
        : null;
  }

  return {
    ok: true,
    stats: computeInstagramOfficialMetrics({
      followers,
      postsCount,
      posts,
      username,
      audience,
    }),
  };
}

function tikTokVideoToSample(video: TikTokVideo, username: string): OfficialPostSample | null {
  const id = String(video.id || "").trim();
  if (!id) return null;
  const handle = username.replace(/^@+/, "").trim();
  const url = handle
    ? `https://www.tiktok.com/@${handle}/video/${id}`
    : typeof video.share_url === "string" && video.share_url
      ? video.share_url
      : `https://www.tiktok.com/video/${id}`;
  const postedAt =
    typeof video.create_time === "number" && Number.isFinite(video.create_time)
      ? new Date(video.create_time * 1000).toISOString()
      : null;
  return {
    id,
    url,
    type: "video",
    likes: typeof video.like_count === "number" ? video.like_count : null,
    comments: typeof video.comment_count === "number" ? video.comment_count : null,
    shares: typeof video.share_count === "number" ? video.share_count : null,
    views: typeof video.view_count === "number" ? video.view_count : null,
    posted_at: postedAt,
  };
}

export async function fetchTikTokOfficialStats(opts: {
  accessToken: string;
  username?: string | null;
}): Promise<{ ok: true; stats: OfficialStatsResult } | { ok: false; error: string }> {
  const accessToken = (opts.accessToken || "").trim();
  if (!accessToken) return { ok: false, error: "missing_access_token" };

  const userInfo = await fetchTikTokUserInfo(accessToken);
  if (!userInfo.ok) return { ok: false, error: userInfo.error };

  const followers =
    typeof userInfo.user.follower_count === "number" && userInfo.user.follower_count > 0
      ? userInfo.user.follower_count
      : 0;
  const postsCount =
    typeof userInfo.user.video_count === "number" && userInfo.user.video_count >= 0
      ? Math.round(userInfo.user.video_count)
      : 0;
  const username =
    (typeof userInfo.user.username === "string" && userInfo.user.username) ||
    (opts.username || "").replace(/^@+/, "").trim() ||
    undefined;

  const listed = await listTikTokVideos(accessToken, {
    maxCount: 20,
    maxPages: 2,
  });
  const videos = listed.videos.slice(0, TT_VIDEO_RECENT_LIMIT);
  const posts: OfficialPostSample[] = [];
  for (const v of videos) {
    const sample = tikTokVideoToSample(v, username || "");
    if (sample) posts.push(sample);
  }

  if (!listed.ok && posts.length === 0) {
    return { ok: false, error: listed.error.error };
  }

  return {
    ok: true,
    stats: computeTikTokOfficialMetrics({
      followers,
      postsCount,
      posts,
      username,
    }),
  };
}

function youTubeVideoToSample(video: YouTubeVideoStats): OfficialPostSample | null {
  const id = String(video.id || "").trim();
  if (!id) return null;
  return {
    id,
    url: youtubeWatchUrl(id),
    type: "video",
    likes: typeof video.likeCount === "number" ? video.likeCount : null,
    comments: typeof video.commentCount === "number" ? video.commentCount : null,
    views: typeof video.viewCount === "number" ? video.viewCount : null,
    posted_at: typeof video.publishedAt === "string" ? video.publishedAt : null,
  };
}

function youTubeDisplayVideos(videos: YouTubeVideoStats[]): YouTubeOfficialVideo[] {
  const ranked = [...videos].filter((video) => String(video.id || "").trim());
  ranked.sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0));
  const out: YouTubeOfficialVideo[] = [];
  for (const video of ranked) {
    const id = String(video.id || "").trim();
    if (!id) continue;
    const thumb = String(video.thumbnailUrl || "").trim();
    out.push({
      id,
      url: youtubeWatchUrl(id),
      title: video.title,
      thumbnailUrl: thumb.startsWith("https://") ? thumb : youtubeThumbnailUrl(id),
      views: typeof video.viewCount === "number" ? video.viewCount : null,
    });
    if (out.length >= 6) break;
  }
  return out;
}

async function loadYouTubeRecentVideos(
  accessToken: string,
  uploadsPlaylistId: string | null | undefined
): Promise<{ posts: OfficialPostSample[]; videos: YouTubeOfficialVideo[] }> {
  if (!uploadsPlaylistId) return { posts: [], videos: [] };
  const listed = await fetchYouTubeUploadsPlaylistItems(
    accessToken,
    uploadsPlaylistId,
    YT_VIDEO_RECENT_LIMIT
  );
  if (!listed.ok || !listed.videoIds.length) return { posts: [], videos: [] };

  const videos = await fetchYouTubeVideosStats(accessToken, listed.videoIds);
  if (!videos.ok) {
    console.error("[official-stats] youtube videos fetch failed", videos.error);
    return { posts: [], videos: [] };
  }

  const posts: OfficialPostSample[] = [];
  for (const v of videos.videos) {
    const sample = youTubeVideoToSample(v);
    if (sample) posts.push(sample);
  }
  return { posts, videos: youTubeDisplayVideos(videos.videos) };
}

async function loadYouTubeAnalyticsBestEffort(accessToken: string): Promise<{
  audience: OfficialStatsResult["audience"];
  countries: YouTubeOfficialExtras["countries"];
}> {
  try {
    const analytics = await fetchYouTubeAudienceAnalytics(accessToken);
    return {
      audience: summarizeYouTubeAudienceDemographics(analytics.ageGenderRows),
      countries: summarizeYouTubeCountryDemographics(analytics.countryRows),
    };
  } catch {
    return { audience: null, countries: [] };
  }
}

const EMPTY_YOUTUBE_ANALYTICS: {
  audience: OfficialStatsResult["audience"];
  countries: YouTubeOfficialExtras["countries"];
} = { audience: null, countries: [] };

export async function fetchYouTubeOfficialStats(opts: {
  accessToken: string;
  username?: string | null;
  /** Stored OAuth scopes; Analytics API is skipped unless yt-analytics.readonly is present. */
  grantedScopes?: string[] | string | null;
}): Promise<{ ok: true; stats: OfficialStatsResult } | { ok: false; error: string }> {
  const accessToken = (opts.accessToken || "").trim();
  if (!accessToken) return { ok: false, error: "missing_access_token" };

  const channelResult = await fetchYouTubeMyChannel(accessToken);
  if (!channelResult.ok) return { ok: false, error: channelResult.error };

  const channel = channelResult.channel;
  const followers =
    typeof channel.subscriberCount === "number" && channel.subscriberCount > 0
      ? channel.subscriberCount
      : 0;
  const postsCount =
    typeof channel.videoCount === "number" && channel.videoCount >= 0
      ? Math.round(channel.videoCount)
      : 0;
  const username =
    channel.username ||
    (opts.username || "").replace(/^@+/, "").trim() ||
    undefined;

  const canFetchAnalytics = hasYouTubeAnalyticsScope(opts.grantedScopes);
  const [loaded, analytics] = await Promise.all([
    loadYouTubeRecentVideos(accessToken, channel.uploadsPlaylistId),
    canFetchAnalytics
      ? loadYouTubeAnalyticsBestEffort(accessToken)
      : Promise.resolve(EMPTY_YOUTUBE_ANALYTICS),
  ]);

  const stats = computeYouTubeOfficialMetrics({
    followers,
    postsCount,
    posts: loaded.posts,
    username,
    audience: analytics.audience,
  });
  const totalViews =
    typeof channel.viewCount === "number" && Number.isFinite(channel.viewCount) && channel.viewCount >= 0
      ? Math.round(channel.viewCount)
      : null;
  stats.youtube = {
    channelId: channel.channelId || null,
    title: channel.title,
    avatarUrl: channel.avatarUrl,
    totalViews,
    countries: analytics.countries,
    videos: loaded.videos,
  };

  return { ok: true, stats };
}

/** Public badge predicate: official API source + active OAuth connection. */
export function accountHasOfficialVerifiedStats(account: unknown): boolean {
  if (!account || typeof account !== "object") return false;
  const a = account as { stats_source?: unknown; oauth_connected?: unknown };
  return a.stats_source === "official" && a.oauth_connected === true;
}

/**
 * Public profile stat row. A positive follower count shows the platform.
 * An officially connected account shows even when subscribers/followers are 0.
 */
export function publicStatPlatformVisible(opts: {
  followerCount: number | null | undefined;
  account: unknown;
}): boolean {
  if (accountHasOfficialVerifiedStats(opts.account)) return true;
  return typeof opts.followerCount === "number" && opts.followerCount > 0;
}

/** Fields written onto the YouTube accounts entry from an official sync. */
export function youtubeAccountFieldsFromStats(stats: OfficialStatsResult): Record<string, unknown> {
  const extra = stats.youtube;
  if (!extra) return {};
  const out: Record<string, unknown> = {};
  const channelId = String(extra.channelId || "").trim();
  if (channelId) out.channel_id = channelId;
  const title = String(extra.title || "").trim();
  if (title) out.channel_title = title;
  const avatar = String(extra.avatarUrl || "").trim();
  if (avatar.startsWith("https://")) out.channel_avatar_url = avatar;
  if (typeof extra.totalViews === "number" && Number.isFinite(extra.totalViews) && extra.totalViews >= 0) {
    out.total_views = Math.round(extra.totalViews);
  }

  const videos: Array<Record<string, unknown>> = [];
  for (const video of extra.videos || []) {
    const url = String(video?.url || "").trim();
    const id = String(video?.id || "").trim();
    if (!id || !url.startsWith("https://")) continue;
    const thumb = String(video.thumbnailUrl || "").trim();
    videos.push({
      id,
      url,
      title: video.title ? String(video.title) : null,
      thumbnail_url: thumb.startsWith("https://") ? thumb : null,
      views: typeof video.views === "number" && Number.isFinite(video.views) ? Math.round(video.views) : null,
    });
    if (videos.length >= 6) break;
  }
  if (videos.length) out.yt_videos = videos;

  const countries: Array<{ code: string; percent: number }> = [];
  for (const row of extra.countries || []) {
    const code = String(row?.code || "").trim().toUpperCase();
    const percent = typeof row?.percent === "number" ? row.percent : Number.NaN;
    if (!/^[A-Z]{2}$/.test(code) || !Number.isFinite(percent) || percent <= 0) continue;
    countries.push({ code, percent });
  }
  if (stats.audience || countries.length) {
    const audience: Record<string, unknown> = { countries };
    if (stats.audience) {
      audience.male_percent = stats.audience.malePercent;
      audience.female_percent = stats.audience.femalePercent;
      audience.top_age = stats.audience.topAge;
    }
    out.yt_audience = audience;
  }
  return out;
}

export function hasOfficialVerifiedStats(accounts: unknown): boolean {
  if (!Array.isArray(accounts)) return false;
  return accounts.some((a) => accountHasOfficialVerifiedStats(a));
}

export const VERIFIED_STATS_LABEL = {
  el: "Επαληθευμένα στατιστικά",
  en: "Verified stats",
} as const;

export const VERIFIED_STATS_TOOLTIP = {
  el: "Τα στατιστικά έρχονται απευθείας από το Instagram/TikTok/YouTube μέσω επίσημης σύνδεσης.",
  en: "Stats come directly from Instagram/TikTok/YouTube via an official connection.",
} as const;

const PLATFORM_VERIFIED_TOOLTIP: Record<
  "instagram" | "tiktok" | "youtube",
  { el: string; en: string }
> = {
  instagram: {
    en: "Stats come directly from Instagram via an official connection.",
    el: "Τα στατιστικά έρχονται απευθείας από το Instagram μέσω επίσημης σύνδεσης.",
  },
  tiktok: {
    en: "Stats come directly from TikTok via an official connection.",
    el: "Τα στατιστικά έρχονται απευθείας από το TikTok μέσω επίσημης σύνδεσης.",
  },
  youtube: {
    en: "Stats come directly from YouTube via an official connection.",
    el: "Τα στατιστικά έρχονται απευθείας από το YouTube μέσω επίσημης σύνδεσης.",
  },
};

export function platformVerifiedStatsTooltip(
  platform: string | null | undefined,
  lang: "el" | "en"
): string {
  const p = String(platform || "").toLowerCase();
  if (p === "instagram" || p === "tiktok" || p === "youtube") {
    return PLATFORM_VERIFIED_TOOLTIP[p][lang];
  }
  return VERIFIED_STATS_TOOLTIP[lang];
}

/** True when official fields should be protected from scrape overwrite. */
export function shouldProtectOfficialFromScrape(
  account: {
    stats_source?: unknown;
    stats_synced_at?: unknown;
    oauth_connected?: unknown;
  } | null
  | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!account || account.stats_source !== "official") return false;
  if (account.oauth_connected !== true) return false;
  const syncedAt = typeof account.stats_synced_at === "string" ? account.stats_synced_at : "";
  if (!syncedAt) return false;
  const ms = Date.parse(syncedAt);
  if (!Number.isFinite(ms)) return false;
  const maxAgeMs = OFFICIAL_STATS_FRESH_DAYS * 24 * 60 * 60 * 1000;
  return nowMs - ms < maxAgeMs;
}

function isBlankMetric(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string") {
    const t = value.trim();
    return !t || t.toUpperCase() === "N/A" || t === "-";
  }
  if (typeof value === "number") return !Number.isFinite(value);
  return false;
}

const SCRAPE_ONLY_FLAG_KEYS = [
  "engagement_hidden",
  "suspected_fake_penalty",
  "engagement_rate_raw",
  "fake_follower_percent",
  "suspected_fake_percent",
  "fake_followers_percent",
  "quality_penalty_percent",
  "er_penalty_percent",
  "penalty_percent",
  "er_suspicious",
  "er_flag_reason",
  "is_private",
] as const;

const OFFICIAL_FIELD_KEYS = [
  "followers",
  "engagement_rate",
  "avg_likes",
  "avg_comments",
  "avg_views",
  "posts_count",
  "top_posts",
  "username",
  "stats_source",
  "stats_synced_at",
  "oauth_connected",
] as const;

/**
 * Merge scrape metrics into a fresh official account entry:
 * keep official fields when present; fill blanks; always take scrape-only flags.
 */
export function mergeScrapeKeepingOfficialFields<T extends Record<string, unknown>>(
  existing: T,
  scraped: Record<string, unknown>
): T {
  const next: Record<string, unknown> = { ...existing };

  for (const key of OFFICIAL_FIELD_KEYS) {
    if (key === "stats_source" || key === "stats_synced_at" || key === "oauth_connected") {
      continue;
    }
    const cur = existing[key];
    if (isBlankMetric(cur) && !isBlankMetric(scraped[key])) {
      next[key] = scraped[key];
    }
  }

  for (const key of SCRAPE_ONLY_FLAG_KEYS) {
    if (key in scraped) {
      next[key] = scraped[key];
    }
  }

  // Sticky admin public-hide must survive refresh.
  if (existing.engagement_display_hidden === true) {
    next.engagement_display_hidden = true;
  }

  return next as T;
}

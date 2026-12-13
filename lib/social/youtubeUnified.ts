/**
 * Google OAuth 2.0 + YouTube Data / Analytics APIs (official).
 * Tokens and client_secret stay server-side only.
 *
 * Docs:
 * - https://developers.google.com/identity/protocols/oauth2/web-server
 * - https://developers.google.com/youtube/v3/docs/channels/list
 * - https://developers.google.com/youtube/analytics/reference/reports/query
 */

import {
  accessTokenNeedsRefresh,
  fetchAuthorizedJson,
  mergeGrantedScopes,
  parseGrantedScopes,
  postUrlEncoded,
  postUrlEncodedJson,
  redactOAuthSecrets,
  tokenExpiryIsoFromSeconds,
} from "./oauthTokenHelpers";

export const YOUTUBE_AUTH_BASE = "https://accounts.google.com/o/oauth2/v2/auth";
export const YOUTUBE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const YOUTUBE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const YOUTUBE_DATA_API_BASE = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_ANALYTICS_API_BASE = "https://youtubeanalytics.googleapis.com/v2";

export const YOUTUBE_READONLY_SCOPE =
  "https://www.googleapis.com/auth/youtube.readonly";
export const YOUTUBE_ANALYTICS_READONLY_SCOPE =
  "https://www.googleapis.com/auth/yt-analytics.readonly";

export const YOUTUBE_DEFAULT_SCOPES = [YOUTUBE_READONLY_SCOPE] as const;

/** True when stored/granted scopes include YouTube Analytics read access. */
export function hasYouTubeAnalyticsScope(
  scopes: string[] | string | null | undefined
): boolean {
  const list = Array.isArray(scopes) ? scopes : parseGrantedScopes(scopes);
  return list.some(
    (s) =>
      s === YOUTUBE_ANALYTICS_READONLY_SCOPE ||
      s.includes("yt-analytics.readonly")
  );
}

export {
  accessTokenNeedsRefresh,
  mergeGrantedScopes,
  parseGrantedScopes,
  tokenExpiryIsoFromSeconds,
};

export const redactSecrets = redactOAuthSecrets;

const UPLOADS_PAGE_SIZE = 30;
const VIDEOS_LIST_CHUNK = 50;

export function youtubeOAuthClientId(): string {
  const id = (process.env.YOUTUBE_OAUTH_CLIENT_ID || "").trim();
  if (!id) throw new Error("YOUTUBE_OAUTH_CLIENT_ID is not configured");
  return id;
}

export function youtubeOAuthClientSecret(): string {
  const secret = (process.env.YOUTUBE_OAUTH_CLIENT_SECRET || "").trim();
  if (!secret) throw new Error("YOUTUBE_OAUTH_CLIENT_SECRET is not configured");
  return secret;
}

export function youtubeOAuthRedirectUri(): string {
  return (
    (process.env.YOUTUBE_OAUTH_REDIRECT_URI || "").trim() ||
    "https://www.influo.gr/api/social/youtube/callback"
  );
}

export function youtubeScopes(): string {
  return YOUTUBE_DEFAULT_SCOPES.join(" ");
}

/** Build Google OAuth authorize URL (offline + consent so refresh_token is returned). */
export function buildYouTubeAuthorizeUrl(state: string, opts?: { scopes?: string }): string {
  const url = new URL(YOUTUBE_AUTH_BASE);
  url.searchParams.set("client_id", youtubeOAuthClientId());
  url.searchParams.set("redirect_uri", youtubeOAuthRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", opts?.scopes ?? youtubeScopes());
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", state);
  return url.toString();
}

export type YouTubeTokenResult = {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  scope: string;
  tokenType: string;
};

export type YouTubeTokenError = {
  ok: false;
  error: string;
  errorCode?: string;
  httpStatus: number;
  /** True when the caller should re-authorize the user. */
  requiresReauth?: boolean;
};

type RawGoogleTokenBody = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
};

function isReauthTokenError(code: string): boolean {
  const c = code.toLowerCase();
  return (
    c.includes("invalid_grant") ||
    c.includes("access_denied") ||
    c.includes("invalid_token") ||
    c === "401"
  );
}

/**
 * Validate and normalize a Google OAuth token JSON body.
 * When requireRefreshToken is true (authorization_code), missing refresh_token fails.
 * When false (refresh_token grant), refresh may be omitted — caller keeps the prior one.
 */
export function parseYouTubeTokenResponse(
  body: unknown,
  httpStatus: number,
  opts?: { requireRefreshToken?: boolean }
): { ok: true; token: YouTubeTokenResult } | YouTubeTokenError {
  const requireRefresh = opts?.requireRefreshToken !== false;
  const payload = (body && typeof body === "object" ? body : {}) as RawGoogleTokenBody;

  if (payload.error) {
    const code = String(payload.error);
    return {
      ok: false,
      error: payload.error_description || code,
      errorCode: code,
      httpStatus,
      requiresReauth: isReauthTokenError(code),
    };
  }

  const accessToken = typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  const refreshToken =
    typeof payload.refresh_token === "string" ? payload.refresh_token.trim() : "";
  const expiresIn =
    typeof payload.expires_in === "number" ? payload.expires_in : Number.NaN;

  if (!accessToken) {
    return {
      ok: false,
      error: "invalid_token_response",
      httpStatus,
      requiresReauth: httpStatus === 401,
    };
  }
  if (requireRefresh && !refreshToken) {
    return { ok: false, error: "missing_refresh_token", httpStatus, requiresReauth: true };
  }
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    return { ok: false, error: "invalid_expires_in", httpStatus };
  }

  return {
    ok: true,
    token: {
      accessToken,
      expiresIn,
      refreshToken,
      scope: typeof payload.scope === "string" ? payload.scope : "",
      tokenType: typeof payload.token_type === "string" ? payload.token_type : "Bearer",
    },
  };
}

async function postTokenForm(
  params: Record<string, string>,
  opts?: { requireRefreshToken?: boolean }
): Promise<{ ok: true; token: YouTubeTokenResult } | YouTubeTokenError> {
  const fetched = await postUrlEncodedJson(YOUTUBE_TOKEN_URL, params);
  if (!fetched.ok) return fetched;

  const parsed = parseYouTubeTokenResponse(fetched.body, fetched.status, opts);
  if (!parsed.ok) return parsed;
  if (fetched.status < 200 || fetched.status >= 300) {
    return {
      ok: false,
      error: `token_http_${fetched.status}`,
      httpStatus: fetched.status,
      requiresReauth: fetched.status === 401,
    };
  }
  return parsed;
}

/** Exchange authorization code for access + refresh tokens (server-only). */
export async function exchangeYouTubeCodeForToken(
  code: string
): Promise<{ ok: true; token: YouTubeTokenResult } | YouTubeTokenError> {
  const trimmed = (code || "").trim();
  if (!trimmed) return { ok: false, error: "missing_code", httpStatus: 400 };

  return postTokenForm(
    {
      client_id: youtubeOAuthClientId(),
      client_secret: youtubeOAuthClientSecret(),
      code: trimmed,
      grant_type: "authorization_code",
      redirect_uri: youtubeOAuthRedirectUri(),
    },
    { requireRefreshToken: true }
  );
}

/**
 * Refresh access token. Google often omits refresh_token on refresh responses —
 * return empty refreshToken so the caller keeps the stored one.
 */
export async function refreshYouTubeAccessToken(
  refreshToken: string
): Promise<{ ok: true; token: YouTubeTokenResult } | YouTubeTokenError> {
  const trimmed = (refreshToken || "").trim();
  if (!trimmed) return { ok: false, error: "missing_refresh_token", httpStatus: 400 };

  const result = await postTokenForm(
    {
      client_id: youtubeOAuthClientId(),
      client_secret: youtubeOAuthClientSecret(),
      grant_type: "refresh_token",
      refresh_token: trimmed,
    },
    { requireRefreshToken: false }
  );
  if (!result.ok) return result;
  return {
    ok: true,
    token: {
      ...result.token,
      // Prefer newly returned refresh token; otherwise echo the one we refreshed with.
      refreshToken: result.token.refreshToken || trimmed,
    },
  };
}

/** Best-effort revoke (POST oauth2.googleapis.com/revoke). Prefer refresh token. */
export async function revokeYouTubeToken(
  token: string
): Promise<{ ok: true } | { ok: false; error: string; httpStatus: number }> {
  const trimmed = (token || "").trim();
  if (!trimmed) return { ok: false, error: "missing_token", httpStatus: 400 };

  const posted = await postUrlEncoded(YOUTUBE_REVOKE_URL, { token: trimmed }, {
    networkError: "revoke_failed",
  });
  if (!posted.ok) {
    return { ok: false, error: posted.error, httpStatus: posted.httpStatus };
  }
  if (!posted.res.ok) {
    return { ok: false, error: `revoke_http_${posted.res.status}`, httpStatus: posted.res.status };
  }
  return { ok: true };
}

export type YouTubeChannelProfile = {
  channelId: string;
  title: string | null;
  /** Handle without leading @, or null when only channel id is available. */
  handle: string | null;
  /** Username for Influo accounts: handle without @, else channel id. */
  username: string;
  avatarUrl: string | null;
  subscriberCount: number | null;
  hiddenSubscriberCount: boolean;
  viewCount: number | null;
  videoCount: number | null;
  uploadsPlaylistId: string | null;
};

export type YouTubeApiError = {
  ok: false;
  error: string;
  errorCode?: string;
  httpStatus: number;
  rateLimited?: boolean;
  requiresReauth?: boolean;
};

function asOptionalString(v: unknown): string | undefined {
  return typeof v === "string" && v.length ? v : undefined;
}

function asOptionalNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/** Strip leading @ from YouTube customUrl / handle. */
export function normalizeYouTubeHandle(raw: string | null | undefined): string | null {
  const bare = String(raw || "")
    .trim()
    .replace(/^@+/, "");
  return bare || null;
}

/**
 * Map channels.list item → profile. Prefer customUrl handle; fall back to channel id.
 * When hiddenSubscriberCount is true, subscriberCount is null.
 */
export function mapYouTubeChannelItem(
  raw: Record<string, unknown> | null | undefined
): YouTubeChannelProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const channelId = asOptionalString(raw.id);
  if (!channelId) return null;

  const snippet =
    raw.snippet && typeof raw.snippet === "object"
      ? (raw.snippet as Record<string, unknown>)
      : {};
  const statistics =
    raw.statistics && typeof raw.statistics === "object"
      ? (raw.statistics as Record<string, unknown>)
      : {};
  const contentDetails =
    raw.contentDetails && typeof raw.contentDetails === "object"
      ? (raw.contentDetails as Record<string, unknown>)
      : {};
  const related =
    contentDetails.relatedPlaylists && typeof contentDetails.relatedPlaylists === "object"
      ? (contentDetails.relatedPlaylists as Record<string, unknown>)
      : {};

  const handle = normalizeYouTubeHandle(asOptionalString(snippet.customUrl));
  const username = handle || channelId;

  const hidden = statistics.hiddenSubscriberCount === true;
  const subscriberCount = hidden
    ? null
    : (asOptionalNumber(statistics.subscriberCount) ?? null);

  const thumbs =
    snippet.thumbnails && typeof snippet.thumbnails === "object"
      ? (snippet.thumbnails as Record<string, { url?: string }>)
      : {};
  const avatarUrl =
    asOptionalString(thumbs.high?.url) ||
    asOptionalString(thumbs.medium?.url) ||
    asOptionalString(thumbs.default?.url) ||
    null;

  return {
    channelId,
    title: asOptionalString(snippet.title) ?? null,
    handle,
    username,
    avatarUrl,
    subscriberCount,
    hiddenSubscriberCount: hidden,
    viewCount: asOptionalNumber(statistics.viewCount) ?? null,
    videoCount: asOptionalNumber(statistics.videoCount) ?? null,
    uploadsPlaylistId: asOptionalString(related.uploads) ?? null,
  };
}

export async function fetchYouTubeMyChannel(
  accessToken: string
): Promise<{ ok: true; channel: YouTubeChannelProfile } | YouTubeApiError> {
  const token = (accessToken || "").trim();
  if (!token) return { ok: false, error: "missing_access_token", httpStatus: 400 };

  const url = new URL(`${YOUTUBE_DATA_API_BASE}/channels`);
  url.searchParams.set("part", "snippet,statistics,contentDetails");
  url.searchParams.set("mine", "true");

  const fetched = await fetchAuthorizedJson(url.toString(), token, {
    networkError: "channels_list_failed",
    httpErrorPrefix: "channels",
  });
  if (!fetched.ok) return fetched;

  const body = (fetched.body && typeof fetched.body === "object" ? fetched.body : {}) as {
    items?: Array<Record<string, unknown>>;
    error?: { code?: number; message?: string; status?: string };
  };

  if (fetched.status < 200 || fetched.status >= 300) {
    const msg = body.error?.message || `channels_http_${fetched.status}`;
    const status = body.error?.status || "";
    return {
      ok: false,
      error: redactSecrets(msg),
      errorCode: status || String(body.error?.code || fetched.status),
      httpStatus: fetched.status,
      rateLimited: fetched.status === 429,
      requiresReauth: fetched.status === 401 || status === "UNAUTHENTICATED",
    };
  }

  const item = Array.isArray(body.items) ? body.items[0] : null;
  const channel = mapYouTubeChannelItem(item);
  if (!channel) {
    return { ok: false, error: "no_channel", httpStatus: fetched.status };
  }
  return { ok: true, channel };
}

export type YouTubeVideoStats = {
  id: string;
  title: string | null;
  publishedAt: string | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  thumbnailUrl: string | null;
};

export async function fetchYouTubeUploadsPlaylistItems(
  accessToken: string,
  uploadsPlaylistId: string,
  maxItems = UPLOADS_PAGE_SIZE
): Promise<{ ok: true; videoIds: string[] } | YouTubeApiError> {
  const token = (accessToken || "").trim();
  const playlistId = (uploadsPlaylistId || "").trim();
  if (!token) return { ok: false, error: "missing_access_token", httpStatus: 400 };
  if (!playlistId) return { ok: false, error: "missing_uploads_playlist", httpStatus: 400 };

  const limit = Math.min(UPLOADS_PAGE_SIZE, Math.max(1, Math.floor(maxItems)));
  const url = new URL(`${YOUTUBE_DATA_API_BASE}/playlistItems`);
  url.searchParams.set("part", "contentDetails");
  url.searchParams.set("playlistId", playlistId);
  url.searchParams.set("maxResults", String(limit));

  const fetched = await fetchAuthorizedJson(url.toString(), token, {
    networkError: "playlist_items_failed",
    httpErrorPrefix: "playlist_items",
  });
  if (!fetched.ok) return fetched;

  const body = (fetched.body && typeof fetched.body === "object" ? fetched.body : {}) as {
    items?: Array<{ contentDetails?: { videoId?: string } }>;
    error?: { message?: string; status?: string; code?: number };
  };

  if (fetched.status < 200 || fetched.status >= 300) {
    return {
      ok: false,
      error: redactSecrets(body.error?.message || `playlist_items_http_${fetched.status}`),
      errorCode: body.error?.status || String(body.error?.code || fetched.status),
      httpStatus: fetched.status,
      rateLimited: fetched.status === 429,
      requiresReauth: fetched.status === 401,
    };
  }

  const videoIds: string[] = [];
  for (const item of body.items || []) {
    const id = String(item.contentDetails?.videoId || "").trim();
    if (id) videoIds.push(id);
  }
  return { ok: true, videoIds };
}

function mapYouTubeVideoItem(item: Record<string, unknown>): YouTubeVideoStats | null {
  const id = asOptionalString(item.id);
  if (!id) return null;
  const snippet =
    item.snippet && typeof item.snippet === "object"
      ? (item.snippet as Record<string, unknown>)
      : {};
  const statistics =
    item.statistics && typeof item.statistics === "object"
      ? (item.statistics as Record<string, unknown>)
      : {};
  const thumbs =
    snippet.thumbnails && typeof snippet.thumbnails === "object"
      ? (snippet.thumbnails as Record<string, { url?: string }>)
      : {};
  const thumbnailUrl =
    asOptionalString(thumbs.high?.url) ||
    asOptionalString(thumbs.medium?.url) ||
    asOptionalString(thumbs.default?.url) ||
    null;

  return {
    id,
    title: asOptionalString(snippet.title) ?? null,
    publishedAt: asOptionalString(snippet.publishedAt) ?? null,
    viewCount: asOptionalNumber(statistics.viewCount) ?? null,
    likeCount: asOptionalNumber(statistics.likeCount) ?? null,
    commentCount: asOptionalNumber(statistics.commentCount) ?? null,
    thumbnailUrl,
  };
}

async function fetchYouTubeVideosStatsChunk(
  token: string,
  chunk: string[]
): Promise<{ ok: true; videos: YouTubeVideoStats[] } | YouTubeApiError> {
  const url = new URL(`${YOUTUBE_DATA_API_BASE}/videos`);
  url.searchParams.set("part", "snippet,statistics");
  url.searchParams.set("id", chunk.join(","));

  const fetched = await fetchAuthorizedJson(url.toString(), token, {
    networkError: "videos_list_failed",
    httpErrorPrefix: "videos",
  });
  if (!fetched.ok) return fetched;

  const body = (fetched.body && typeof fetched.body === "object" ? fetched.body : {}) as {
    items?: Array<Record<string, unknown>>;
    error?: { message?: string; status?: string; code?: number };
  };

  if (fetched.status < 200 || fetched.status >= 300) {
    return {
      ok: false,
      error: redactSecrets(body.error?.message || `videos_http_${fetched.status}`),
      errorCode: body.error?.status || String(body.error?.code || fetched.status),
      httpStatus: fetched.status,
      rateLimited: fetched.status === 429,
      requiresReauth: fetched.status === 401,
    };
  }

  const videos: YouTubeVideoStats[] = [];
  for (const item of body.items || []) {
    const mapped = mapYouTubeVideoItem(item);
    if (mapped) videos.push(mapped);
  }
  return { ok: true, videos };
}

export async function fetchYouTubeVideosStats(
  accessToken: string,
  videoIds: string[]
): Promise<{ ok: true; videos: YouTubeVideoStats[] } | YouTubeApiError> {
  const token = (accessToken || "").trim();
  if (!token) return { ok: false, error: "missing_access_token", httpStatus: 400 };
  const ids = videoIds.map((id) => String(id || "").trim()).filter(Boolean);
  if (!ids.length) return { ok: true, videos: [] };

  const videos: YouTubeVideoStats[] = [];
  for (let i = 0; i < ids.length; i += VIDEOS_LIST_CHUNK) {
    const chunk = ids.slice(i, i + VIDEOS_LIST_CHUNK);
    const result = await fetchYouTubeVideosStatsChunk(token, chunk);
    if (!result.ok) return result;
    videos.push(...result.videos);
  }

  return { ok: true, videos };
}

export type YouTubeAnalyticsRow = {
  dimensions: string[];
  viewerPercentage: number;
};

/** Parse YouTube Analytics reports response into dimension + viewerPercentage rows. */
export function parseYouTubeAnalyticsRows(body: unknown): YouTubeAnalyticsRow[] {
  if (!body || typeof body !== "object") return [];
  const root = body as {
    columnHeaders?: Array<{ name?: string }>;
    rows?: unknown[];
  };
  const headers = Array.isArray(root.columnHeaders) ? root.columnHeaders : [];
  const metricIdx = headers.findIndex(
    (h) => String(h.name || "").toLowerCase() === "viewerpercentage"
  );
  if (metricIdx < 0) return [];
  const dimIndexes = headers
    .map((h, i) => ({ name: String(h.name || ""), i }))
    .filter((h) => h.i !== metricIdx);

  const out: YouTubeAnalyticsRow[] = [];
  for (const row of Array.isArray(root.rows) ? root.rows : []) {
    if (!Array.isArray(row)) continue;
    const pctRaw = row[metricIdx];
    let pct = Number.NaN;
    if (typeof pctRaw === "number") pct = pctRaw;
    else if (typeof pctRaw === "string") pct = Number(pctRaw);
    if (!Number.isFinite(pct) || pct < 0) continue;
    const dimensions = dimIndexes.map((d) => String(row[d.i] ?? ""));
    out.push({ dimensions, viewerPercentage: pct });
  }
  return out;
}

async function fetchYouTubeAnalyticsReport(
  accessToken: string,
  opts: { dimensions: string; startDate: string; endDate: string }
): Promise<{ ok: true; rows: YouTubeAnalyticsRow[] } | YouTubeApiError> {
  const token = (accessToken || "").trim();
  if (!token) return { ok: false, error: "missing_access_token", httpStatus: 400 };

  const url = new URL(`${YOUTUBE_ANALYTICS_API_BASE}/reports`);
  url.searchParams.set("ids", "channel==MINE");
  url.searchParams.set("metrics", "viewerPercentage");
  url.searchParams.set("dimensions", opts.dimensions);
  url.searchParams.set("startDate", opts.startDate);
  url.searchParams.set("endDate", opts.endDate);

  const fetched = await fetchAuthorizedJson(url.toString(), token, {
    networkError: "analytics_failed",
    httpErrorPrefix: "analytics",
  });
  if (!fetched.ok) return fetched;

  if (fetched.status < 200 || fetched.status >= 300) {
    const err = (fetched.body && typeof fetched.body === "object" ? fetched.body : {}) as {
      error?: { message?: string; status?: string; code?: number };
    };
    return {
      ok: false,
      error: redactSecrets(err.error?.message || `analytics_http_${fetched.status}`),
      errorCode: err.error?.status || String(err.error?.code || fetched.status),
      httpStatus: fetched.status,
      rateLimited: fetched.status === 429,
      requiresReauth: fetched.status === 401,
    };
  }

  return { ok: true, rows: parseYouTubeAnalyticsRows(fetched.body) };
}

function analyticsDateRange(days = 90, nowMs = Date.now()): { startDate: string; endDate: string } {
  const end = new Date(nowMs);
  const start = new Date(nowMs - days * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { startDate: fmt(start), endDate: fmt(end) };
}

/**
 * Best-effort ageGroup,gender + country analytics for the last 90 days.
 * Never throws; 403 / empty → empty result.
 */
export async function fetchYouTubeAudienceAnalytics(
  accessToken: string,
  opts?: { nowMs?: number }
): Promise<{
  ok: true;
  ageGenderRows: YouTubeAnalyticsRow[];
  countryRows: YouTubeAnalyticsRow[];
  ageGenderError?: string;
  countryError?: string;
}> {
  const range = analyticsDateRange(90, opts?.nowMs);
  const [ageGender, country] = await Promise.all([
    fetchYouTubeAnalyticsReport(accessToken, {
      dimensions: "ageGroup,gender",
      ...range,
    }),
    fetchYouTubeAnalyticsReport(accessToken, {
      dimensions: "country",
      ...range,
    }),
  ]);

  return {
    ok: true,
    ageGenderRows: ageGender.ok ? ageGender.rows : [],
    countryRows: country.ok ? country.rows : [],
    ageGenderError: ageGender.ok ? undefined : ageGender.error,
    countryError: country.ok ? undefined : country.error,
  };
}

export function isCompleteYouTubeTokenSet(token: {
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
}): boolean {
  return !!(
    token.accessToken &&
    token.refreshToken &&
    typeof token.expiresIn === "number" &&
    token.expiresIn > 0
  );
}

export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/** Public poster. YouTube serves this for any known video id. */
export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

/** Video id from a watch, shorts, or youtu.be URL. */
export function youtubeVideoIdFromUrl(raw: string): string | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0] || "";
      return id || null;
    }
    if (host !== "youtube.com" && host !== "m.youtube.com") return null;
    const fromQuery = url.searchParams.get("v");
    if (fromQuery) return fromQuery;
    const parts = url.pathname.split("/").filter(Boolean);
    if ((parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") && parts[1]) {
      return parts[1];
    }
    return null;
  } catch {
    return null;
  }
}

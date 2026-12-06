/**
 * Instagram Graph helpers for:
 * - Facebook Login for Business (config_id) → graph.facebook.com
 * - Instagram API with Instagram Login → graph.instagram.com
 * Tokens and app secrets stay server-side only.
 */

export const META_GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v21.0";

/** Stored in social_connections.config_id for Instagram Login rows (no DB migration). */
export const INSTAGRAM_LOGIN_CONFIG_MARKER = "instagram_login";

export const IG_LOGIN_SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_insights",
] as const;

/** Meta requires ≥100 followers for follower_demographics. */
export const IG_DEMOGRAPHICS_MIN_FOLLOWERS = 100;

export type IgLoginMode = "instagram" | "facebook";
export type IgGraphHost = "facebook" | "instagram";

export function metaAppId(): string {
  return process.env.META_APP_ID || process.env.INSTAGRAM_APP_ID || "1085701814491082";
}

export function metaAppSecret(): string {
  const s = process.env.META_APP_SECRET || process.env.INSTAGRAM_APP_SECRET || "";
  if (!s) throw new Error("META_APP_SECRET is not configured");
  return s;
}

export function metaIgConfigId(): string {
  return process.env.META_IG_CONFIG_ID || "1647951953401160";
}

export function metaIgRedirectUri(): string {
  return (
    process.env.META_IG_REDIRECT_URI ||
    "https://www.influo.gr/api/social/instagram/callback"
  );
}

export function instagramLoginAppId(): string {
  return (process.env.INSTAGRAM_LOGIN_APP_ID || "").trim();
}

export function instagramLoginAppSecret(): string {
  return (process.env.INSTAGRAM_LOGIN_APP_SECRET || "").trim();
}

export function instagramLoginRedirectUri(): string {
  return (
    (process.env.INSTAGRAM_LOGIN_REDIRECT_URI || "").trim() ||
    metaIgRedirectUri() ||
    "https://www.influo.gr/api/social/instagram/callback"
  );
}

export function isInstagramLoginConnection(configId: string | null | undefined): boolean {
  return String(configId || "").trim() === INSTAGRAM_LOGIN_CONFIG_MARKER;
}

export function graphHostFromConfigId(configId: string | null | undefined): IgGraphHost {
  return isInstagramLoginConnection(configId) ? "instagram" : "facebook";
}

/**
 * SOCIAL_IG_LOGIN_MODE=instagram|facebook. Default / unset = facebook.
 * Missing Instagram Login id/secret while mode=instagram → facebook + one-line warning.
 */
export function resolveIgLoginMode(
  env: NodeJS.ProcessEnv = process.env
): IgLoginMode {
  const raw = String(env.SOCIAL_IG_LOGIN_MODE || "")
    .trim()
    .toLowerCase();
  if (raw !== "instagram") return "facebook";
  const id = String(env.INSTAGRAM_LOGIN_APP_ID || "").trim();
  const secret = String(env.INSTAGRAM_LOGIN_APP_SECRET || "").trim();
  if (!id || !secret) {
    console.warn(
      "[ig-oauth] SOCIAL_IG_LOGIN_MODE=instagram but INSTAGRAM_LOGIN_APP_ID/SECRET missing; falling back to facebook"
    );
    return "facebook";
  }
  return "instagram";
}

export function graphBaseForHost(host: IgGraphHost = "facebook"): string {
  const domain = host === "instagram" ? "graph.instagram.com" : "graph.facebook.com";
  return `https://${domain}/${META_GRAPH_VERSION}`;
}

export function graphBase(): string {
  return graphBaseForHost("facebook");
}

/** Facebook Login for Business authorize URL — permissions come from config_id. */
export function buildUnifiedAuthorizeUrl(state: string): string {
  const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("redirect_uri", metaIgRedirectUri());
  url.searchParams.set("config_id", metaIgConfigId());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("override_default_response_type", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

/** Instagram API with Instagram Login (Business Login for Instagram) authorize URL. */
export function buildInstagramLoginAuthorizeUrl(
  state: string,
  opts?: { forceReauth?: boolean }
): string {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", instagramLoginAppId());
  url.searchParams.set("redirect_uri", instagramLoginRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", IG_LOGIN_SCOPES.join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("enable_fb_login", "false");
  if (opts?.forceReauth) url.searchParams.set("force_reauth", "true");
  return url.toString();
}

function envFlagTruthy(value: string | undefined): boolean {
  const v = String(value || "")
    .trim()
    .toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Creator-facing authorize URL — respects SOCIAL_IG_LOGIN_MODE (admin stays on Facebook). */
export function buildCreatorInstagramAuthorizeUrl(state: string): string {
  if (resolveIgLoginMode() === "instagram") {
    return buildInstagramLoginAuthorizeUrl(state, {
      forceReauth: envFlagTruthy(process.env.INSTAGRAM_LOGIN_FORCE_REAUTH),
    });
  }
  return buildUnifiedAuthorizeUrl(state);
}

/** Strip Meta's trailing `#_` from Instagram OAuth codes. */
export function stripInstagramOAuthCode(code: string): string {
  return String(code || "")
    .trim()
    .replace(/#_$/, "");
}

export function isProfessionalIgAccountType(accountType: string | null | undefined): boolean {
  const t = String(accountType || "")
    .trim()
    .toUpperCase();
  return t === "BUSINESS" || t === "MEDIA_CREATOR";
}

export type TokenExchangeResult = {
  accessToken: string;
  expiresIn: number | null;
  tokenType: string | null;
  /** Instagram Login short-lived exchange also returns the IG user id. */
  userId?: string | null;
};

function tokenResultFromBody(body: {
  access_token?: string;
  expires_in?: number;
  token_type?: string;
  user_id?: string | number;
}): TokenExchangeResult | null {
  if (!body.access_token) return null;
  return {
    accessToken: body.access_token,
    expiresIn: typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : null,
    tokenType: body.token_type || null,
    userId: body.user_id != null ? String(body.user_id) : null,
  };
}

export async function exchangeCodeForToken(code: string): Promise<TokenExchangeResult> {
  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("client_secret", metaAppSecret());
  url.searchParams.set("redirect_uri", metaIgRedirectUri());
  url.searchParams.set("code", code);

  const res = await fetch(url.toString(), { method: "GET", signal: AbortSignal.timeout(20_000) });
  const body = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
    error?: { message?: string; type?: string; code?: number };
  };
  if (!res.ok || body.error || !body.access_token) {
    const msg = body.error?.message || `token exchange HTTP ${res.status}`;
    throw new Error(msg);
  }
  return tokenResultFromBody(body)!;
}

/**
 * Exchange a short-lived (or existing long-lived) user token for a long-lived token
 * via grant_type=fb_exchange_token. Returns null when Meta declines (caller keeps prior token).
 */
export async function exchangeForLongLivedToken(
  accessToken: string
): Promise<TokenExchangeResult | null> {
  const trimmed = (accessToken || "").trim();
  if (!trimmed) return null;

  const url = new URL(`${graphBase()}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", metaAppId());
  url.searchParams.set("client_secret", metaAppSecret());
  url.searchParams.set("fb_exchange_token", trimmed);

  const res = await fetch(url.toString(), { method: "GET", signal: AbortSignal.timeout(20_000) });
  const body = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
    error?: { message?: string; type?: string; code?: number };
  };
  if (!res.ok || body.error || !body.access_token) {
    return null;
  }
  return tokenResultFromBody(body);
}

export type InstagramLoginTokenExchangeResult = TokenExchangeResult & {
  userId: string | null;
  permissions: string | null;
};

/** POST api.instagram.com/oauth/access_token (Instagram Login short-lived). */
export async function exchangeInstagramLoginCodeForToken(
  code: string
): Promise<InstagramLoginTokenExchangeResult> {
  const cleaned = stripInstagramOAuthCode(code);
  if (!cleaned) throw new Error("missing_oauth_code");

  const body = new URLSearchParams({
    client_id: instagramLoginAppId(),
    client_secret: instagramLoginAppSecret(),
    grant_type: "authorization_code",
    redirect_uri: instagramLoginRedirectUri(),
    code: cleaned,
  });

  const res = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json()) as {
    access_token?: string;
    user_id?: string | number;
    permissions?: string;
    data?: Array<{
      access_token?: string;
      user_id?: string | number;
      permissions?: string;
    }>;
    error_message?: string;
    error_type?: string;
    error?: { message?: string };
  };

  const row = Array.isArray(json.data) && json.data[0] ? json.data[0] : json;
  if (!res.ok || !row.access_token) {
    const msg =
      json.error?.message ||
      json.error_message ||
      `instagram login token exchange HTTP ${res.status}`;
    throw new Error(msg);
  }

  return {
    accessToken: row.access_token,
    expiresIn: null,
    tokenType: null,
    userId: row.user_id != null ? String(row.user_id) : null,
    permissions: typeof row.permissions === "string" ? row.permissions : null,
  };
}

/** Short → long-lived via grant_type=ig_exchange_token (graph.instagram.com, unversioned). */
export async function exchangeInstagramLoginForLongLivedToken(
  accessToken: string
): Promise<TokenExchangeResult | null> {
  const trimmed = (accessToken || "").trim();
  if (!trimmed) return null;

  const url = new URL("https://graph.instagram.com/access_token");
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", instagramLoginAppSecret());
  url.searchParams.set("access_token", trimmed);

  const res = await fetch(url.toString(), { method: "GET", signal: AbortSignal.timeout(20_000) });
  const body = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
    error?: { message?: string };
  };
  if (!res.ok || body.error || !body.access_token) return null;
  return tokenResultFromBody(body);
}

/**
 * Refresh a long-lived Instagram Login token (must be ≥24h old, still valid).
 * GET graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token
 */
export async function refreshInstagramLoginToken(
  accessToken: string
): Promise<TokenExchangeResult | null> {
  const trimmed = (accessToken || "").trim();
  if (!trimmed) return null;

  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", trimmed);

  const res = await fetch(url.toString(), { method: "GET", signal: AbortSignal.timeout(20_000) });
  const body = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
    error?: { message?: string };
  };
  if (!res.ok || body.error || !body.access_token) return null;
  return tokenResultFromBody(body);
}

function preferLongerLivedToken(
  current: TokenExchangeResult,
  longLived: TokenExchangeResult | null
): TokenExchangeResult {
  if (!longLived?.accessToken) return current;
  const longExpires = longLived.expiresIn;
  const shortExpires = current.expiresIn;
  if (longExpires != null && (shortExpires == null || longExpires >= shortExpires)) {
    return longLived;
  }
  if (longExpires == null && shortExpires == null) return longLived;
  return current;
}

/**
 * Prefer a long-lived token when the current token looks short-lived (expires_in < 2 days)
 * or has no expiry. Always keep a usable token — never drop a valid short-lived on failure.
 */
export async function preferLongLivedToken(
  token: TokenExchangeResult
): Promise<TokenExchangeResult> {
  const SHORT_LIVED_MAX_SEC = 2 * 24 * 60 * 60;
  const looksShortLived =
    token.expiresIn == null || token.expiresIn <= 0 || token.expiresIn < SHORT_LIVED_MAX_SEC;
  if (!looksShortLived) return token;
  return preferLongerLivedToken(token, await exchangeForLongLivedToken(token.accessToken));
}

/** Instagram Login: exchange short-lived → 60-day token when needed. */
export async function preferInstagramLoginLongLivedToken(
  token: TokenExchangeResult
): Promise<TokenExchangeResult> {
  const SHORT_LIVED_MAX_SEC = 2 * 24 * 60 * 60;
  const looksShortLived =
    token.expiresIn == null || token.expiresIn <= 0 || token.expiresIn < SHORT_LIVED_MAX_SEC;
  if (!looksShortLived) return token;
  return preferLongerLivedToken(
    token,
    await exchangeInstagramLoginForLongLivedToken(token.accessToken)
  );
}

export type GraphGetOpts = { host?: IgGraphHost };

/** Fetch a single follower_demographics breakdown (age | gender | …). */
export async function fetchFollowerDemographics(
  igUserId: string,
  accessToken: string,
  breakdown: string,
  opts?: GraphGetOpts
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const result = await graphGet<{ data?: unknown }>(
    `${igUserId}/insights`,
    accessToken,
    buildDemographicsInsightsParams(breakdown),
    opts
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data.data ?? result.data };
}

export async function graphGet<T>(
  path: string,
  accessToken: string,
  params?: Record<string, string>,
  opts?: GraphGetOpts
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; code?: number }> {
  const url = new URL(`${graphBaseForHost(opts?.host ?? "facebook")}/${path.replace(/^\//, "")}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  }
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json()) as T & { error?: { message?: string; code?: number } };
  if (!res.ok || body.error) {
    return {
      ok: false,
      status: res.status,
      error: body.error?.message || `HTTP ${res.status}`,
      code: body.error?.code,
    };
  }
  return { ok: true, data: body };
}

export type AssignedIgAccount = { id: string; username?: string };

export async function listAssignedInstagramAccounts(
  accessToken: string
): Promise<{ ok: true; accounts: AssignedIgAccount[] } | { ok: false; error: string }> {
  const accounts: AssignedIgAccount[] = [];
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const params: Record<string, string> = { fields: "id,username", limit: "50" };
    if (after) params.after = after;
    const result = await graphGet<{
      data?: Array<{ id?: string | number; username?: string }>;
      paging?: { cursors?: { after?: string } };
    }>("me/assigned_instagram_accounts", accessToken, params);
    if (!result.ok) return { ok: false, error: result.error };
    const rows = Array.isArray(result.data.data) ? result.data.data : [];
    for (const row of rows) {
      if (row.id == null) continue;
      accounts.push({ id: String(row.id), username: row.username });
    }
    const next = result.data.paging?.cursors?.after;
    if (!rows.length || !next || next === after) break;
    after = next;
  }
  return { ok: true, accounts };
}

const FB_IG_PROFILE_FIELDS =
  "id,username,name,profile_picture_url,followers_count,media_count,biography";

const IG_LOGIN_PROFILE_FIELDS =
  "user_id,username,name,account_type,followers_count,follows_count,media_count,profile_picture_url,biography";

/** Normalize Instagram Login profile so callers can read `id` like the Facebook path. */
export function normalizeIgLoginProfile(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const userId = raw.user_id != null ? String(raw.user_id) : null;
  const id = raw.id != null ? String(raw.id) : userId;
  return {
    ...raw,
    id: id ?? raw.id,
    user_id: userId ?? (id != null ? id : raw.user_id),
  };
}

export async function fetchIgProfile(
  igUserId: string,
  accessToken: string,
  opts?: GraphGetOpts
): Promise<{ ok: true; profile: Record<string, unknown> } | { ok: false; error: string }> {
  const host = opts?.host ?? "facebook";
  const fields = host === "instagram" ? IG_LOGIN_PROFILE_FIELDS : FB_IG_PROFILE_FIELDS;
  const result = await graphGet<Record<string, unknown>>(igUserId, accessToken, { fields }, opts);
  if (!result.ok) return { ok: false, error: result.error };
  const profile =
    host === "instagram" ? normalizeIgLoginProfile(result.data) : result.data;
  return { ok: true, profile };
}

/** Instagram Login /me profile (includes account_type + user_id). */
export async function fetchInstagramLoginMeProfile(
  accessToken: string
): Promise<{ ok: true; profile: Record<string, unknown> } | { ok: false; error: string }> {
  const result = await graphGet<Record<string, unknown>>(
    "me",
    accessToken,
    { fields: IG_LOGIN_PROFILE_FIELDS },
    { host: "instagram" }
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, profile: normalizeIgLoginProfile(result.data) };
}

export async function fetchClientBusinessId(
  accessToken: string
): Promise<{ ok: true; clientBusinessId: string | null } | { ok: false; error: string }> {
  const result = await graphGet<{ client_business_id?: string }>("me", accessToken, {
    fields: "client_business_id",
  });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, clientBusinessId: result.data.client_business_id ?? null };
}

/** Safe spike probes — never returns the access token. */
export type DayInsightsGroupKind = "reach_time_series" | "engagement_totals";

export type DayInsightsGroupResult = {
  kind: DayInsightsGroupKind;
  metrics: string;
  period: "day";
  /** Omitted for reach so Meta returns the default daily time series. */
  metricType: "total_value" | null;
  /** How consumers must interpret `data` — never treat totals as daily series. */
  representation: "time_series" | "total_value";
  ok: boolean;
  error?: string;
  data?: unknown;
};

export type DayInsightsStatus = "complete" | "partial" | "failed";

/**
 * Day insights aggregate.
 * `ok` is true only for complete success (all required groups ok) — backward-compatible
 * with status consumers that treat ok as full success.
 */
export type InsightsDayReport = {
  ok: boolean;
  status: DayInsightsStatus;
  error?: string;
  metricTried?: string;
  data?: unknown;
  groups: DayInsightsGroupResult[];
};

export type InsightsSpikeReport = {
  graphVersion: string;
  profile: { ok: boolean; error?: string; data?: Record<string, unknown> };
  insightsDay: InsightsDayReport;
  demographics: Array<{ ok: boolean; breakdown: string; error?: string; data?: unknown }>;
};

/** Required v21 day insight groups. `profile_views` is intentionally excluded (deprecated). */
export function buildDayInsightsRequestSpecs(): Array<{
  kind: DayInsightsGroupKind;
  metrics: string;
  period: "day";
  metricType: "total_value" | null;
  representation: "time_series" | "total_value";
  params: Record<string, string>;
}> {
  return [
    {
      kind: "reach_time_series",
      metrics: "reach",
      period: "day",
      metricType: null,
      representation: "time_series",
      params: { metric: "reach", period: "day" },
    },
    {
      kind: "engagement_totals",
      metrics: "views,accounts_engaged",
      period: "day",
      metricType: "total_value",
      representation: "total_value",
      params: {
        metric: "views,accounts_engaged",
        period: "day",
        metric_type: "total_value",
      },
    },
  ];
}

/** Unchanged demographics query params (working production path). */
export function buildDemographicsInsightsParams(breakdown: string): Record<string, string> {
  return {
    metric: "follower_demographics",
    period: "lifetime",
    metric_type: "total_value",
    timeframe: "last_90_days",
    breakdown,
  };
}

export function aggregateDayInsightsGroups(groups: DayInsightsGroupResult[]): InsightsDayReport {
  const required = groups.filter(
    (g) => g.kind === "reach_time_series" || g.kind === "engagement_totals"
  );
  const okCount = required.filter((g) => g.ok).length;
  const status: DayInsightsStatus =
    okCount === required.length && required.length > 0
      ? "complete"
      : okCount > 0
        ? "partial"
        : "failed";

  const metricTried = required.map((g) => g.metrics).join(" | ");
  const errors = required.filter((g) => !g.ok && g.error).map((g) => `${g.kind}: ${g.error}`);

  const data: Record<string, unknown> = {};
  for (const g of required) {
    if (!g.ok || g.data == null) continue;
    if (g.kind === "reach_time_series") {
      data.reach = { representation: "time_series", values: g.data };
    } else if (g.kind === "engagement_totals") {
      data.totals = { representation: "total_value", values: g.data };
    }
  }

  return {
    ok: status === "complete",
    status,
    metricTried,
    error: errors.length ? errors.join("; ") : undefined,
    data: Object.keys(data).length ? data : undefined,
    groups,
  };
}

export async function runInsightsSpike(
  igUserId: string,
  accessToken: string
): Promise<InsightsSpikeReport> {
  const report: InsightsSpikeReport = {
    graphVersion: META_GRAPH_VERSION,
    profile: { ok: false },
    insightsDay: { ok: false, status: "failed", groups: [] },
    demographics: [],
  };

  const profile = await fetchIgProfile(igUserId, accessToken);
  if (profile.ok) {
    report.profile = { ok: true, data: profile.profile };
  } else {
    report.profile = { ok: false, error: profile.error };
  }

  // Split v21-compatible day requests: reach time-series vs engagement totals.
  const dayGroups: DayInsightsGroupResult[] = [];
  for (const spec of buildDayInsightsRequestSpecs()) {
    const result = await graphGet<{ data?: unknown }>(
      `${igUserId}/insights`,
      accessToken,
      spec.params
    );
    const group: DayInsightsGroupResult = {
      kind: spec.kind,
      metrics: spec.metrics,
      period: spec.period,
      metricType: spec.metricType,
      representation: spec.representation,
      ok: result.ok,
      error: result.ok ? undefined : result.error,
      data: result.ok ? (result.data.data ?? result.data) : undefined,
    };
    dayGroups.push(group);
    console.info("[ig-oauth] day insights group", {
      igUserId,
      kind: group.kind,
      metrics: group.metrics,
      metricType: group.metricType,
      representation: group.representation,
      ok: group.ok,
      error: group.error ? redactSecrets(group.error) : undefined,
    });
  }
  report.insightsDay = aggregateDayInsightsGroups(dayGroups);
  console.info("[ig-oauth] day insights aggregate", {
    igUserId,
    status: report.insightsDay.status,
    ok: report.insightsDay.ok,
    metricTried: report.insightsDay.metricTried,
    error: report.insightsDay.error ? redactSecrets(report.insightsDay.error) : undefined,
  });

  for (const breakdown of ["age", "gender", "country", "city"]) {
    const demo = await graphGet<{ data?: unknown }>(
      `${igUserId}/insights`,
      accessToken,
      buildDemographicsInsightsParams(breakdown)
    );
    report.demographics.push(
      demo.ok
        ? { ok: true, breakdown, data: demo.data.data ?? demo.data }
        : { ok: false, breakdown, error: demo.error }
    );
  }

  return report;
}

/** Redact secrets from any accidental log string. */
export function redactSecrets(text: string): string {
  return text
    .replace(/access_token=[^&\s]+/gi, "access_token=REDACTED")
    .replace(/client_secret=[^&\s]+/gi, "client_secret=REDACTED")
    .replace(/code=[^&\s]+/gi, "code=REDACTED");
}

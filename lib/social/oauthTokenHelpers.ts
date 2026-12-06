/**
 * Shared OAuth token fetch / parse / redaction helpers for TikTok + YouTube.
 * Keep provider-specific token body parsers in the unified modules.
 */

export const OAUTH_FETCH_TIMEOUT_MS = 20_000;

/** True when access token should be refreshed (missing expiry → refresh). Default skew 5 minutes. */
export function accessTokenNeedsRefresh(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now(),
  skewSec = 300
): boolean {
  if (!expiresAtIso) return true;
  const t = Date.parse(expiresAtIso);
  if (!Number.isFinite(t)) return true;
  return t <= nowMs + skewSec * 1000;
}

export function tokenExpiryIsoFromSeconds(expiresIn: number, nowMs = Date.now()): string {
  return new Date(nowMs + expiresIn * 1000).toISOString();
}

export function parseGrantedScopes(scope: string | null | undefined): string[] {
  if (!scope || typeof scope !== "string") return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of scope.split(/[,\s]+/)) {
    const s = part.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/**
 * Prefer newly returned scopes; if the token response omits them,
 * keep the previously stored list (never erase known scopes with empty data).
 */
export function mergeGrantedScopes(
  previous: string[] | null | undefined,
  incomingScope: string | null | undefined
): string[] | null {
  const incoming = parseGrantedScopes(incomingScope);
  if (incoming.length > 0) return incoming;
  if (Array.isArray(previous) && previous.length > 0) {
    return previous.filter((s) => typeof s === "string" && s.trim().length > 0);
  }
  return null;
}

/** Redact secrets from any accidental log string (covers IG/TT/YT token shapes). */
export function redactOAuthSecrets(text: string): string {
  return text
    .replace(/access_token=[^&\s"']+/gi, "access_token=REDACTED")
    .replace(/refresh_token=[^&\s"']+/gi, "refresh_token=REDACTED")
    .replace(/client_secret=[^&\s"']+/gi, "client_secret=REDACTED")
    .replace(/client_id=[^&\s"']+/gi, "client_id=REDACTED")
    .replace(/client_key=[^&\s"']+/gi, "client_key=REDACTED")
    .replace(/\bcode=[^&\s"']+/gi, "code=REDACTED")
    .replace(/ya29\.[A-Za-z0-9._-]+/g, "ya29.REDACTED")
    .replace(/1\/\/[A-Za-z0-9_-]+/g, "1//REDACTED")
    .replace(/\bact\.[A-Za-z0-9._-]+/g, "act.REDACTED")
    .replace(/\brft\.[A-Za-z0-9._-]+/g, "rft.REDACTED");
}

export type OAuthHttpJsonOk = { ok: true; status: number; body: unknown };
export type OAuthHttpJsonErr = { ok: false; error: string; httpStatus: number };

/** POST application/x-www-form-urlencoded (no body parse). */
export async function postUrlEncoded(
  url: string,
  params: Record<string, string>,
  opts?: { timeoutMs?: number; networkError?: string }
): Promise<{ ok: true; res: Response } | OAuthHttpJsonErr> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(opts?.timeoutMs ?? OAUTH_FETCH_TIMEOUT_MS),
    });
    return { ok: true, res };
  } catch (e) {
    const message = e instanceof Error ? e.message : opts?.networkError || "token_request_failed";
    return { ok: false, error: redactOAuthSecrets(message), httpStatus: 0 };
  }
}

/**
 * POST application/x-www-form-urlencoded and parse JSON (token exchange / refresh).
 * Network failures → httpStatus 0 with redacted message.
 * Non-JSON body → token_http_{status}.
 */
export async function postUrlEncodedJson(
  url: string,
  params: Record<string, string>,
  opts?: { timeoutMs?: number; networkError?: string }
): Promise<OAuthHttpJsonOk | OAuthHttpJsonErr> {
  const posted = await postUrlEncoded(url, params, opts);
  if (!posted.ok) return posted;

  const { res } = posted;
  let body: unknown = {};
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: `token_http_${res.status}`, httpStatus: res.status };
  }
  return { ok: true, status: res.status, body };
}

/**
 * Authorized JSON fetch (Bearer). Used by Data API GETs / Display API POSTs.
 * Does not interpret provider error envelopes — callers map those.
 */
export async function fetchAuthorizedJson(
  url: string,
  accessToken: string,
  opts?: {
    method?: string;
    body?: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
    networkError?: string;
    httpErrorPrefix?: string;
  }
): Promise<OAuthHttpJsonOk | OAuthHttpJsonErr> {
  const method = opts?.method || "GET";
  const httpErrorPrefix = opts?.httpErrorPrefix || "http";
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(opts?.headers || {}),
      },
      body: opts?.body,
      signal: AbortSignal.timeout(opts?.timeoutMs ?? OAUTH_FETCH_TIMEOUT_MS),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : opts?.networkError || "request_failed";
    return { ok: false, error: redactOAuthSecrets(message), httpStatus: 0 };
  }

  let body: unknown = {};
  try {
    body = await res.json();
  } catch {
    return {
      ok: false,
      error: `${httpErrorPrefix}_http_${res.status}`,
      httpStatus: res.status,
    };
  }
  return { ok: true, status: res.status, body };
}

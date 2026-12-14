/**
 * Pure helpers for creator signup OAuth autofill (no network, no tokens).
 */

import type { CreatorSocialPrefill } from "@/lib/social/creatorPending";
import {
  creatorPlatformLabel,
  type CreatorSocialPlatform,
} from "@/lib/social/creatorOAuth";
import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";

const CREATOR_PLATFORMS: CreatorSocialPlatform[] = ["instagram", "tiktok", "youtube"];

export const CREATOR_SIGNUP_QUERY = "signup";
export const CREATOR_SIGNUP_INFLUENCER_VALUE = "influencer";
export const CREATOR_SIGNUP_DRAFT_STORAGE_KEY = "influo_creator_signup_draft_v1";

export type SignupAccountDraft = {
  platform: string;
  username: string;
  followers: string;
  engagement_rate?: string;
  avg_likes?: string;
  oauth_connected?: boolean;
};

export type CreatorSignupFormDraft = {
  v: 1;
  step?: number;
  displayName?: string;
  gender?: string;
  categories?: string[];
  skills?: string[];
  location?: string;
  birthDate?: string;
  bio?: string;
  email?: string;
  accounts?: SignupAccountDraft[];
  selectedLanguages?: string[];
  malePercent?: string;
  femalePercent?: string;
  topAge?: string;
  audienceNoAccess?: boolean;
  engagementRate?: string;
  avgLikes?: string;
  /** Portfolio link URLs only (no File blobs). */
  videoUrls?: string[];
};

export type SignupInsightsAudienceMode =
  | "manual"
  | "oauth_optional_screenshots"
  | "instagram_audience_verified";

function platformsMatch(a: string | null | undefined, b: CreatorSocialPlatform): boolean {
  return String(a || "")
    .trim()
    .toLowerCase() === b;
}

function hasAudienceSummary(
  audience: CreatorSocialPrefill["audience"] | null | undefined
): boolean {
  if (!audience) return false;
  return (
    typeof audience.malePercent === "number" &&
    typeof audience.femalePercent === "number" &&
    typeof audience.topAge === "string" &&
    audience.topAge.trim().length > 0
  );
}

/** Relative returnTo that reopens the creator signup modal on the homepage. */
export function buildCreatorSignupReturnTo(opts?: {
  pathname?: string | null;
  search?: string | null;
}): string {
  const rawPath = String(opts?.pathname || "/").trim() || "/";
  const path =
    rawPath.startsWith("/") && !rawPath.startsWith("//")
      ? rawPath === "/en" || rawPath.startsWith("/en/")
        ? "/en"
        : "/"
      : "/";
  const params = new URLSearchParams(String(opts?.search || "").replace(/^\?/, ""));
  for (const key of ["social", "platform", "reason", "yt_test"]) {
    params.delete(key);
  }
  params.set(CREATOR_SIGNUP_QUERY, CREATOR_SIGNUP_INFLUENCER_VALUE);
  return `${path}?${params.toString()}`;
}

export function stripCreatorSignupSocialQueryParams(search: string | null | undefined): string {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  for (const key of ["social", "platform", "reason", "yt_test"]) {
    params.delete(key);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export type PendingPrefillMap = {
  instagram?: CreatorSocialPrefill | null;
  tiktok?: CreatorSocialPrefill | null;
  youtube?: CreatorSocialPrefill | null;
};

export function connectedPlatformsFromPending(pending: PendingPrefillMap): CreatorSocialPlatform[] {
  return CREATOR_PLATFORMS.filter((p) => !!pending[p]?.username);
}

/**
 * Platforms still available to connect during signup (flag-gated).
 * Empty when nothing is connected yet (primary signup buttons handle that).
 */
export function otherConnectablePlatforms(
  connected: ReadonlyArray<CreatorSocialPlatform>,
  opts?: { instagramConnectEnabled?: boolean; youtubeConnectEnabled?: boolean }
): CreatorSocialPlatform[] {
  if (!connected.length) return [];
  const out: CreatorSocialPlatform[] = [];
  if (!connected.includes("tiktok")) out.push("tiktok");
  if (!connected.includes("instagram") && opts?.instagramConnectEnabled !== false) {
    out.push("instagram");
  }
  if (!connected.includes("youtube") && opts?.youtubeConnectEnabled === true) {
    out.push("youtube");
  }
  return out;
}

export function otherConnectablePlatform(
  connected: ReadonlyArray<CreatorSocialPlatform>,
  opts?: { instagramConnectEnabled?: boolean; youtubeConnectEnabled?: boolean }
): CreatorSocialPlatform | null {
  return otherConnectablePlatforms(connected, opts)[0] ?? null;
}

export function emptyManualInstagramAccount(): SignupAccountDraft {
  return {
    platform: "Instagram",
    username: "",
    followers: "",
    engagement_rate: "",
    avg_likes: "",
  };
}

export function hasInstagramAccountRow(
  accounts: ReadonlyArray<SignupAccountDraft>
): boolean {
  return accounts.some((a) => platformsMatch(a.platform, "instagram"));
}

/**
 * When Instagram OAuth is hidden, keep a manual Instagram row so a TikTok-connected
 * signup can still fill username + the usual IG fields (YouTube stays via "+ Add platform").
 */
export function ensureManualInstagramAccount(
  accounts: SignupAccountDraft[]
): SignupAccountDraft[] {
  if (hasInstagramAccountRow(accounts)) return accounts;
  return [...accounts, emptyManualInstagramAccount()];
}

function hasManualInstagramUsername(
  accounts: ReadonlyArray<SignupAccountDraft> | undefined
): boolean {
  return (accounts || []).some(
    (a) =>
      platformsMatch(a.platform, "instagram") &&
      String(a.username || "").trim().length > 0 &&
      a.oauth_connected !== true
  );
}

/**
 * Which step-3 insights / audience UI to show based on pending OAuth prefills.
 * - Instagram + audience → hide screenshots + self-declared audience
 * - Any OAuth without IG audience → screenshots optional, audience still required
 * - No OAuth → unchanged manual signup
 */
export function signupInsightsAudienceMode(
  pending: PendingPrefillMap,
  opts?: { accounts?: ReadonlyArray<SignupAccountDraft> }
): SignupInsightsAudienceMode {
  const ig = pending.instagram;
  const tt = pending.tiktok;
  const yt = pending.youtube;
  if (ig?.username && hasAudienceSummary(ig.audience)) {
    return "instagram_audience_verified";
  }
  if (yt?.username && hasAudienceSummary(yt.audience)) {
    return "instagram_audience_verified";
  }
  // Manual Instagram row (e.g. after TikTok OAuth) uses the same required
  // screenshot / audience fields as a fully manual signup.
  if (hasManualInstagramUsername(opts?.accounts)) {
    return "manual";
  }
  if (ig?.username || tt?.username || yt?.username) {
    return "oauth_optional_screenshots";
  }
  return "manual";
}

export function mergeOauthAccountEntry(
  accounts: SignupAccountDraft[],
  prefill: CreatorSocialPrefill
): SignupAccountDraft[] {
  const platform = prefill.platform;
  const username = normalizeAccountUsername(platform, prefill.username);
  const followers =
    typeof prefill.followers === "number" && Number.isFinite(prefill.followers)
      ? String(Math.round(prefill.followers))
      : "";
  const list = accounts.map((a) => ({ ...a }));
  const idx = list.findIndex((a) => platformsMatch(a.platform, platform));
  const entry: SignupAccountDraft = {
    platform: creatorPlatformLabel(platform),
    username,
    followers,
    engagement_rate: "",
    avg_likes: "",
    oauth_connected: true,
  };
  if (idx >= 0) {
    const prev = list[idx]!;
    list[idx] = {
      ...prev,
      ...entry,
      engagement_rate: prev.engagement_rate || "",
      avg_likes: prev.avg_likes || "",
      oauth_connected: true,
    };
    return list;
  }
  // Replace a single empty default Instagram row when first connecting.
  if (
    list.length === 1 &&
    !list[0]!.username.trim() &&
    !list[0]!.oauth_connected &&
    platformsMatch(list[0]!.platform, "instagram") &&
    platform === "instagram"
  ) {
    return [entry];
  }
  if (
    list.length === 1 &&
    !list[0]!.username.trim() &&
    !list[0]!.oauth_connected
  ) {
    return [entry];
  }
  return [...list, entry];
}

export type SignupPrefillFields = {
  displayName: string;
  bio: string;
  malePercent: string;
  femalePercent: string;
  topAge: string;
  audienceNoAccess: boolean;
  accounts: SignupAccountDraft[];
};

/**
 * Apply one platform prefill. Only fills empty text fields (second connect must not overwrite).
 * Always upserts that platform's accounts entry.
 */
export function applyCreatorSignupPrefill(
  current: SignupPrefillFields,
  prefill: CreatorSocialPrefill
): SignupPrefillFields {
  const next: SignupPrefillFields = {
    ...current,
    accounts: mergeOauthAccountEntry(current.accounts, prefill),
  };
  const name = String(prefill.displayName || "").trim();
  if (name && !String(current.displayName || "").trim()) {
    next.displayName = name;
  }
  const bio = String(prefill.bio || "").trim();
  if (bio && !String(current.bio || "").trim()) {
    next.bio = bio;
  }
  if (
    (prefill.platform === "instagram" || prefill.platform === "youtube") &&
    hasAudienceSummary(prefill.audience)
  ) {
    const aud = prefill.audience!;
    if (!String(current.malePercent || "").trim()) {
      next.malePercent = String(Math.round(aud.malePercent));
    }
    if (!String(current.femalePercent || "").trim()) {
      next.femalePercent = String(Math.round(aud.femalePercent));
    }
    if (!String(current.topAge || "").trim()) {
      next.topAge = String(aud.topAge).trim();
    }
    next.audienceNoAccess = false;
  }
  return next;
}

/** Apply every pending platform; Instagram first so its audience wins when present. */
export function applyAllCreatorSignupPrefills(
  current: SignupPrefillFields,
  pending: PendingPrefillMap,
  opts?: { instagramConnectEnabled?: boolean; youtubeConnectEnabled?: boolean }
): SignupPrefillFields {
  let next = current;
  for (const platform of CREATOR_PLATFORMS) {
    const prefill = pending[platform];
    if (!prefill?.username) continue;
    if (platform === "youtube" && opts?.youtubeConnectEnabled === false) continue;
    next = applyCreatorSignupPrefill(next, prefill);
  }
  if (opts?.instagramConnectEnabled === false) {
    next = { ...next, accounts: ensureManualInstagramAccount(next.accounts) };
  }
  return next;
}

/**
 * Undo OAuth prefills when the user presses «Αποσύνδεση» during signup.
 * - Drops oauth-connected account rows (and rows matching a pending platform username,
 *   e.g. a row whose flag was already stripped); falls back to the default empty Instagram row.
 * - Clears displayName / bio / audience fields only if they still equal a value the
 *   pending prefills would have written. User-typed values are kept.
 */
export function removeCreatorSignupPrefills(
  current: SignupPrefillFields,
  pending: PendingPrefillMap
): SignupPrefillFields {
  const pendingList = CREATOR_PLATFORMS.map((p) => pending[p]).filter(
    (p): p is CreatorSocialPrefill => !!p?.username
  );

  const fromOauth = (a: SignupAccountDraft): boolean => {
    if (a.oauth_connected === true) return true;
    return pendingList.some((p) => {
      if (!platformsMatch(a.platform, p.platform)) return false;
      const uname = normalizeAccountUsername(p.platform, p.username).toLowerCase();
      const rowName = normalizeAccountUsername(p.platform, a.username).toLowerCase();
      return !!uname && uname === rowName;
    });
  };
  let accounts = current.accounts.filter((a) => !fromOauth(a));
  if (accounts.length === 0) accounts = [emptyManualInstagramAccount()];

  const eq = (value: string, candidate: string) =>
    !!candidate && String(value || "").trim() === candidate;

  const names = pendingList.map((p) => String(p.displayName || "").trim());
  const bios = pendingList.map((p) => String(p.bio || "").trim());
  const auds = pendingList
    .filter((p) => (p.platform === "instagram" || p.platform === "youtube") && hasAudienceSummary(p.audience))
    .map((p) => p.audience!);

  const next: SignupPrefillFields = { ...current, accounts };
  if (names.some((n) => eq(current.displayName, n))) next.displayName = "";
  if (bios.some((b) => eq(current.bio, b))) next.bio = "";
  if (auds.some((a) => eq(current.malePercent, String(Math.round(a.malePercent))))) next.malePercent = "";
  if (auds.some((a) => eq(current.femalePercent, String(Math.round(a.femalePercent))))) next.femalePercent = "";
  if (auds.some((a) => eq(current.topAge, String(a.topAge).trim()))) next.topAge = "";
  return next;
}

/** Serialize draft for sessionStorage (never includes password or File blobs). */
export function serializeCreatorSignupDraft(draft: CreatorSignupFormDraft): string {
  const safe: CreatorSignupFormDraft = { ...draft, v: 1 };
  // Explicitly drop any accidental password-like keys.
  const blob = JSON.parse(JSON.stringify(safe)) as Record<string, unknown>;
  delete blob.password;
  delete blob.pass;
  delete blob.avatarFile;
  delete blob.insightFiles;
  return JSON.stringify(blob);
}

export function parseCreatorSignupDraft(raw: string | null | undefined): CreatorSignupFormDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CreatorSignupFormDraft;
    if (!parsed || parsed.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function primaryConnectedUsername(pending: PendingPrefillMap): {
  platform: CreatorSocialPlatform;
  username: string;
} | null {
  for (const platform of CREATOR_PLATFORMS) {
    const username = pending[platform]?.username;
    if (!username) continue;
    return { platform, username: String(username).replace(/^@+/, "") };
  }
  return null;
}

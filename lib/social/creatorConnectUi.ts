/**
 * Pure helpers for creator Instagram/TikTok/YouTube connect UI in profile edit.
 * No network; never handles tokens.
 */

import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";

export const CREATOR_EDIT_SECTION_QUERY = "edit";
export const CREATOR_EDIT_PLATFORMS_VALUE = "platforms";

export type CreatorSocialReturn =
  | { social: "ok"; platform: CreatorSocialPlatform; reason: null }
  | { social: "error"; platform: CreatorSocialPlatform; reason: string };

type Lang = "el" | "en";

type SearchLike = { get(name: string): string | null };

export function isCreatorConnectPlatform(
  value: string | null | undefined
): value is CreatorSocialPlatform {
  const p = String(value || "")
    .trim()
    .toLowerCase();
  return p === "instagram" || p === "tiktok" || p === "youtube";
}

/**
 * Relative returnTo that reopens the dashboard edit modal on the platforms section.
 * Preserves safe same-path query keys other than social callback noise.
 */
export function buildCreatorConnectReturnTo(opts?: {
  pathname?: string | null;
  search?: string | null;
}): string {
  const pathname = String(opts?.pathname || "/dashboard").trim() || "/dashboard";
  const path = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/dashboard";
  const params = new URLSearchParams(
    String(opts?.search || "").replace(/^\?/, "")
  );
  for (const key of ["social", "platform", "reason"]) {
    params.delete(key);
  }
  params.set(CREATOR_EDIT_SECTION_QUERY, CREATOR_EDIT_PLATFORMS_VALUE);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : `${path}?${CREATOR_EDIT_SECTION_QUERY}=${CREATOR_EDIT_PLATFORMS_VALUE}`;
}

export function parseCreatorSocialReturn(params: SearchLike | null | undefined): CreatorSocialReturn | null {
  if (!params) return null;
  const socialRaw = String(params.get("social") || "")
    .trim()
    .toLowerCase();
  if (socialRaw !== "ok" && socialRaw !== "error") return null;
  const platformRaw = String(params.get("platform") || "")
    .trim()
    .toLowerCase();
  if (!isCreatorConnectPlatform(platformRaw)) return null;
  if (socialRaw === "ok") {
    return { social: "ok", platform: platformRaw, reason: null };
  }
  const reason = String(params.get("reason") || "failed").trim() || "failed";
  return { social: "error", platform: platformRaw, reason };
}

/** True when URL asks to open the edit modal on platforms (OAuth return or deep link). */
export function shouldOpenCreatorPlatformsEdit(params: SearchLike | null | undefined): boolean {
  if (!params) return false;
  if (parseCreatorSocialReturn(params)) return true;
  return (
    String(params.get(CREATOR_EDIT_SECTION_QUERY) || "")
      .trim()
      .toLowerCase() === CREATOR_EDIT_PLATFORMS_VALUE
  );
}

/**
 * Drop social callback + edit=platforms flags from a search string.
 * Keeps unrelated keys (e.g. tab).
 */
export function stripCreatorSocialQueryParams(search: string | null | undefined): string {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  for (const key of ["social", "platform", "reason"]) {
    params.delete(key);
  }
  if (
    String(params.get(CREATOR_EDIT_SECTION_QUERY) || "")
      .trim()
      .toLowerCase() === CREATOR_EDIT_PLATFORMS_VALUE
  ) {
    params.delete(CREATOR_EDIT_SECTION_QUERY);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function creatorConnectPathAfterSocialReturn(opts: {
  pathname?: string | null;
  search?: string | null;
}): string {
  const pathname = String(opts.pathname || "/dashboard").trim() || "/dashboard";
  const path = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/dashboard";
  return `${path}${stripCreatorSocialQueryParams(opts.search)}`;
}

const SUCCESS_BY_PLATFORM: Record<CreatorSocialPlatform, Record<Lang, string>> = {
  instagram: { en: "Instagram connected.", el: "Το Instagram συνδέθηκε." },
  tiktok: { en: "TikTok connected.", el: "Το TikTok συνδέθηκε." },
  youtube: { en: "YouTube connected.", el: "Το YouTube συνδέθηκε." },
};

export function creatorSocialSuccessMessage(
  platform: CreatorSocialPlatform,
  lang: Lang
): string {
  return SUCCESS_BY_PLATFORM[platform][lang];
}

const ERROR_BY_REASON: Record<string, Record<Lang, string>> = {
  personal_account: {
    en: "Your Instagram account is personal or is not linked as a Creator/Business account. Connection only works with a professional account. Switch for free in Instagram: Profile → ☰ → Settings and privacy → Account type and tools → Switch to professional account → Creator. Then tap “Try again”.",
    el: "Ο λογαριασμός σου στο Instagram είναι προσωπικός ή δεν είναι συνδεδεμένος ως Creator/Business. Η σύνδεση λειτουργεί μόνο με επαγγελματικό λογαριασμό. Άλλαξέ τον δωρεάν από το Instagram: Προφίλ → ☰ → Ρυθμίσεις και απόρρητο → Τύπος λογαριασμού και εργαλεία → Εναλλαγή σε επαγγελματικό λογαριασμό → Δημιουργός (Creator). Μετά πάτησε «Δοκίμασε ξανά».",
  },
  already_linked: {
    en: "This account is already connected to another Influo profile. If it is yours, contact us.",
    el: "Αυτός ο λογαριασμός είναι ήδη συνδεδεμένος με άλλο προφίλ στο Influo. Αν είναι δικός σου, επικοινώνησε μαζί μας.",
  },
  instagram_connect_disabled: {
    en: "Instagram connect is temporarily unavailable. You can add your Instagram username manually.",
    el: "Η σύνδεση Instagram δεν είναι διαθέσιμη προς το παρόν. Μπορείς να προσθέσεις το Instagram username χειροκίνητα.",
  },
  youtube_connect_disabled: {
    en: "YouTube connect is temporarily unavailable. You can add your YouTube username manually.",
    el: "Η σύνδεση YouTube δεν είναι διαθέσιμη προς το παρόν. Μπορείς να προσθέσεις το YouTube username χειροκίνητα.",
  },
  denied: {
    en: "You cancelled the connection.",
    el: "Ακύρωσες τη σύνδεση.",
  },
};

const DEFAULT_CONNECT_ERROR: Record<Lang, string> = {
  en: "The connection could not be completed. Try again in a moment.",
  el: "Η σύνδεση δεν ολοκληρώθηκε. Δοκίμασε ξανά σε λίγο.",
};

export function creatorSocialErrorMessage(
  reason: string | null | undefined,
  platform: CreatorSocialPlatform,
  lang: Lang
): string {
  void platform;
  const r = String(reason || "failed")
    .trim()
    .toLowerCase();
  const mapped = ERROR_BY_REASON[r];
  if (mapped) return mapped[lang];
  return DEFAULT_CONNECT_ERROR[lang];
}

export function accountIsOauthConnected(account: {
  oauth_connected?: boolean | null;
} | null | undefined): boolean {
  return account?.oauth_connected === true;
}

export function platformKeyFromAccountLabel(
  platform: string | null | undefined
): CreatorSocialPlatform | null {
  const p = String(platform || "")
    .trim()
    .toLowerCase();
  if (p === "instagram" || p === "tiktok" || p === "youtube") return p;
  return null;
}

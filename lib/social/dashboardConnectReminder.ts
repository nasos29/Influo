/**
 * Creator dashboard reminder: connect Instagram/TikTok/YouTube for verified stats.
 * Pure helpers — dismiss state lives in localStorage (14 days).
 */

import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";
import { platformKeyFromAccountLabel } from "@/lib/social/creatorConnectUi";
import { isInstagramConnectEnabled } from "@/lib/social/instagramConnectEnabled";
import { isYouTubeConnectEnabled } from "@/lib/social/youtubeConnectEnabled";

export const CONNECT_REMINDER_DISMISS_DAYS = 14;
export const CONNECT_REMINDER_DISMISS_MS = CONNECT_REMINDER_DISMISS_DAYS * 24 * 60 * 60 * 1000;

export type ReminderAccount = {
  platform?: string | null;
  username?: string | null;
};

export type ReminderConnectionStatus = {
  connected: boolean;
  needsReauth: boolean;
};

export type ConnectReminderKind = "connect" | "reauth";

export type ConnectReminder = {
  kind: ConnectReminderKind;
  platform: CreatorSocialPlatform;
  platforms: CreatorSocialPlatform[];
};

type Lang = "el" | "en";

function platformDisplayName(platform: CreatorSocialPlatform): string {
  if (platform === "instagram") return "Instagram";
  if (platform === "tiktok") return "TikTok";
  return "YouTube";
}

/** Platforms on the profile that have a username (Instagram / TikTok / YouTube). */
export function listedConnectablePlatforms(
  accounts: ReminderAccount[] | null | undefined
): CreatorSocialPlatform[] {
  const out: CreatorSocialPlatform[] = [];
  const seen = new Set<string>();
  for (const acc of accounts || []) {
    if (!String(acc.username || "").trim()) continue;
    const key = platformKeyFromAccountLabel(acc.platform);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * Prefer reauth reminders over connect. One card at a time:
 * - needsReauth on a listed platform → reauth for that platform
 * - listed platform without active connection → connect (mention all missing)
 */
export function resolveConnectReminder(opts: {
  accounts: ReminderAccount[] | null | undefined;
  status: Partial<Record<CreatorSocialPlatform, ReminderConnectionStatus | null | undefined>>;
  instagramConnectEnabled?: boolean;
  youtubeConnectEnabled?: boolean;
}): ConnectReminder | null {
  let listed = listedConnectablePlatforms(opts.accounts);
  const instagramConnectEnabled =
    opts.instagramConnectEnabled ?? isInstagramConnectEnabled();
  const youtubeConnectEnabled =
    opts.youtubeConnectEnabled ?? isYouTubeConnectEnabled();
  if (!instagramConnectEnabled) {
    listed = listed.filter((p) => p !== "instagram");
  }
  if (!youtubeConnectEnabled) {
    listed = listed.filter((p) => p !== "youtube");
  }
  if (!listed.length) return null;

  const reauthPlatforms = listed.filter((p) => {
    const s = opts.status[p];
    return s?.connected === true && s.needsReauth === true;
  });
  if (reauthPlatforms.length) {
    const platform = reauthPlatforms[0]!;
    return { kind: "reauth", platform, platforms: reauthPlatforms };
  }

  const missing = listed.filter((p) => opts.status[p]?.connected !== true);
  if (!missing.length) return null;
  return { kind: "connect", platform: missing[0]!, platforms: missing };
}

export function connectReminderStorageKey(influencerId: string): string {
  return `influo:connect-reminder-dismiss:${String(influencerId || "").trim()}`;
}

export function isConnectReminderDismissed(
  raw: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!raw) return false;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms < CONNECT_REMINDER_DISMISS_MS;
}

export function connectReminderMessage(reminder: ConnectReminder, lang: Lang): string {
  if (reminder.kind === "reauth") {
    const label = platformDisplayName(reminder.platform);
    if (lang === "en") {
      return `Your ${label} connection expired — reconnect so your stats keep updating.`;
    }
    return `Η σύνδεση με το ${label} έληξε — σύνδεσε ξανά για να ενημερώνονται τα στατιστικά σου.`;
  }

  const names = reminder.platforms.map(platformDisplayName);
  const joined =
    names.length === 1
      ? names[0]!
      : names.length === 2
        ? `${names[0]}/${names[1]}`
        : `${names.slice(0, -1).join("/")}/${names[names.length - 1]}`;

  if (lang === "en") {
    return `Connect your ${joined} for “Verified stats” — brands trust them more.`;
  }
  return `Σύνδεσε το ${joined} σου για «Επαληθευμένα στατιστικά» — οι brands τα εμπιστεύονται περισσότερο.`;
}

export function connectReminderCta(lang: Lang): string {
  return lang === "en" ? "Connect" : "Σύνδεση";
}

export function connectReminderDismissLabel(lang: Lang): string {
  return lang === "en" ? "Dismiss" : "Απόκρυψη";
}

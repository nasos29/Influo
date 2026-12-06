/**
 * Pure helpers: skip AuditPro scraping when official OAuth stats are fresh.
 * Never touches tokens. Used by social-refresh-batch and approve-new-influencers.
 */

export const OFFICIAL_SCRAPE_SKIP_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type ScrapeSkipAccount = {
  platform?: string | null;
  username?: string | null;
  oauth_connected?: boolean | null;
  stats_source?: string | null;
  stats_synced_at?: string | null;
  [key: string]: unknown;
};

export type ScrapeSkipConnection = {
  platform?: string | null;
  is_active?: boolean | null;
  last_error?: string | null;
};

function platformKey(value: string | null | undefined): string {
  return String(value || "")
    .trim()
    .toLowerCase();
}

/** Active connection without a reauth_required last_error. */
export function connectionAllowsOfficialScrapeSkip(
  connection: ScrapeSkipConnection | null | undefined
): boolean {
  if (!connection || connection.is_active !== true) return false;
  const err = String(connection.last_error || "")
    .trim()
    .toLowerCase();
  return err !== "reauth_required";
}

/**
 * True when this account should not be handed to AuditPro for scraping:
 * oauth_connected + stats_source official + stats_synced_at within 3 days
 * + matching active connection without reauth error.
 */
export function shouldSkipOfficialAccountScrape(
  account: ScrapeSkipAccount | null | undefined,
  connection: ScrapeSkipConnection | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!account) return false;
  if (account.oauth_connected !== true) return false;
  if (account.stats_source !== "official") return false;
  if (!connectionAllowsOfficialScrapeSkip(connection)) return false;
  const syncedAt = typeof account.stats_synced_at === "string" ? account.stats_synced_at : "";
  if (!syncedAt) return false;
  const ms = Date.parse(syncedAt);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms < OFFICIAL_SCRAPE_SKIP_MAX_AGE_MS;
}

export function connectionByPlatform(
  connections: ScrapeSkipConnection[] | null | undefined
): Map<string, ScrapeSkipConnection> {
  const map = new Map<string, ScrapeSkipConnection>();
  for (const row of connections || []) {
    const key = platformKey(row.platform);
    if (!key) continue;
    // Prefer an active healthy connection if duplicates ever appear.
    const prev = map.get(key);
    if (!prev || (row.is_active === true && prev.is_active !== true)) {
      map.set(key, row);
    }
  }
  return map;
}

/**
 * Filter scrape payload accounts, dropping those covered by fresh official sync.
 * Instagram / TikTok / YouTube with active OAuth official stats are skipped.
 */
export function filterAccountsForAuditProScrape<T extends ScrapeSkipAccount>(
  accounts: T[],
  connections: ScrapeSkipConnection[] | null | undefined,
  nowMs: number = Date.now()
): { scrape: T[]; skippedOfficial: T[] } {
  const byPlatform = connectionByPlatform(connections);
  const scrape: T[] = [];
  const skippedOfficial: T[] = [];
  for (const account of accounts) {
    const key = platformKey(account.platform);
    if (key === "instagram" || key === "tiktok" || key === "youtube") {
      if (shouldSkipOfficialAccountScrape(account, byPlatform.get(key), nowMs)) {
        skippedOfficial.push(account);
        continue;
      }
    }
    scrape.push(account);
  }
  return { scrape, skippedOfficial };
}

/** Influencer whose remaining scrape list is empty after official skips. */
export function influencerFullyCoveredByOfficial(
  accounts: ScrapeSkipAccount[],
  connections: ScrapeSkipConnection[] | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!accounts.length) return false;
  const { scrape, skippedOfficial } = filterAccountsForAuditProScrape(accounts, connections, nowMs);
  return scrape.length === 0 && skippedOfficial.length > 0;
}

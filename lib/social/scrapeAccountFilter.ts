/**
 * Shared helpers to strip officially-synced accounts from AuditPro scrape lists.
 */

import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import {
  filterAccountsForAuditProScrape,
  type ScrapeSkipAccount,
  type ScrapeSkipConnection,
} from "@/lib/social/skipOfficialScrape";

export type AuditProScrapeAccount = {
  platform: string;
  username: string;
};

export type AccountWithOfficialMeta = ScrapeSkipAccount & {
  platform: string;
  username: string;
};

/** Like socialAccountsFromRow but keeps oauth / official meta for skip checks. */
export function socialAccountsWithOfficialMeta(accounts: unknown): AccountWithOfficialMeta[] {
  if (!Array.isArray(accounts)) return [];
  const out: AccountWithOfficialMeta[] = [];
  for (const acc of accounts) {
    if (!acc || typeof acc !== "object") continue;
    const row = acc as ScrapeSkipAccount;
    const platform = String(row.platform || "")
      .trim()
      .toLowerCase();
    if (!["instagram", "tiktok", "youtube"].includes(platform)) continue;
    const username = normalizeAccountUsername(platform, String(row.username || "")).replace(
      /^@+/,
      ""
    );
    if (!username) continue;
    out.push({
      ...row,
      platform,
      username,
    });
  }
  return out;
}

export function toAuditProAccounts(accounts: AccountWithOfficialMeta[]): AuditProScrapeAccount[] {
  return accounts.map((a) => ({ platform: a.platform, username: a.username }));
}

export function partitionScrapeAccounts(
  accounts: AccountWithOfficialMeta[],
  connections: ScrapeSkipConnection[] | null | undefined,
  nowMs: number = Date.now()
): {
  scrape: AuditProScrapeAccount[];
  skippedOfficial: AccountWithOfficialMeta[];
  fullyOfficial: boolean;
} {
  const { scrape, skippedOfficial } = filterAccountsForAuditProScrape(accounts, connections, nowMs);
  return {
    scrape: toAuditProAccounts(scrape),
    skippedOfficial,
    fullyOfficial: scrape.length === 0 && skippedOfficial.length > 0,
  };
}

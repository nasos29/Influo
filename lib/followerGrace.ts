import { normalizeSocialHandle } from "@/lib/socialAccountMissing";
import { alignFollowerSnapshotToCurrent } from "@/lib/parseFollowers";
import {
  buildFollowerGrowthSeries,
  FOLLOWER_GROWTH_WINDOW_DAYS,
  isFollowerCompositionBreak,
  isSameFollowerDisplayBucket,
  matchedFollowerTotals,
  type FollowerGrowthPoint,
  type FollowerSnapshotPoint,
  type SnapshotAccountFollowers,
} from "@/lib/followerGrowth";

/**
 * Days after a profile is created — and after a social account is first seen —
 * before that account may enter a follower-change window.
 * A change is shown only once a full `FOLLOWER_GROWTH_WINDOW_DAYS` window also
 * exists after this grace (baseline >= created_at+grace AND <= now−window).
 */
export const GRACE_DAYS = 15;

/**
 * Username edits are not new accounts.
 * On one platform, when exactly one handle disappears and exactly one appears
 * between two account-bearing snapshots at most this far apart, the new handle
 * keeps the earlier first-seen time. Example: instagram "angelic asim" → "angelic.asim".
 */
export const ACCOUNT_RENAME_WINDOW_MS = 48 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

export type GraceFollowerChange = {
  /** Like-for-like total when growth is set; otherwise the raw current total. */
  currentTotal: number;
  oldTotal: number | null;
  growth: number | null;
  growthPct: number | null;
  /** Like-for-like points from the baseline onward. Empty while ineligible. */
  series: FollowerGrowthPoint[];
  /** ISO time when a 15-day change can first be shown, if it is still hidden. */
  growthAvailableFrom: string | null;
};

type Identity = { platform: string; username: string };

type Lineage = {
  rootOf: Map<string, string>;
  firstSeen: Map<string, number>;
  identity: Map<string, Identity>;
  /** False when every snapshot predates per-account rows (accounts jsonb null). */
  anyAccounts: boolean;
  resolve: (key: string) => string;
};

export type GraceFollowerInput = {
  /** influencers.created_at in ms. Not approved_at (that is overwritten on re-approval). */
  profileCreatedAt: number;
  snapshots: FollowerSnapshotPoint[];
  currentAccounts: SnapshotAccountFollowers[];
  /** Full current total. Used for the legacy totals path and while growth is hidden. */
  currentTotalRaw?: number;
  now?: number;
};

function normalizePlatform(platform: string): string {
  return String(platform || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function accountKey(platform: string, username: string): string {
  const p = normalizePlatform(platform);
  const u = normalizeSocialHandle(username);
  if (!p || !u) return "";
  return `${p}:${u}`;
}

function resolveRoot(rootOf: Map<string, string>, key: string): string {
  let cur = key;
  const seen = new Set<string>();
  while (rootOf.has(cur)) {
    const next = rootOf.get(cur)!;
    if (next === cur || seen.has(cur)) return next === cur ? cur : next;
    seen.add(cur);
    cur = next;
  }
  return cur;
}

/**
 * First time each handle was seen.
 * If older snapshots have accounts NULL and the handle is on the first snapshot
 * that stores accounts, it is treated as known since profile creation — the
 * accounts column started being written on 2026-11-05, so those rows are not
 * "new accounts".
 */
function buildLineage(snapshots: FollowerSnapshotPoint[], profileCreatedAt: number): Lineage {
  const rootOf = new Map<string, string>();
  const firstSeen = new Map<string, number>();
  const identity = new Map<string, Identity>();
  const resolve = (key: string) => resolveRoot(rootOf, key);

  const ascending = [...snapshots]
    .filter((s) => Number.isFinite(s.at))
    .sort((a, b) => a.at - b.at);

  let prevKeys: string[] = [];
  let prevAt = 0;
  let seenAccounts = false;
  let nullBeforeFirst = false;
  let anyAccounts = false;

  const remember = (key: string, platform: string, username: string, at: number) => {
    if (!rootOf.has(key)) rootOf.set(key, key);
    const root = resolve(key);
    if (!identity.has(root)) identity.set(root, { platform, username });
    if (!firstSeen.has(root)) firstSeen.set(root, at);
  };

  for (const snap of ascending) {
    const rows = Array.isArray(snap.accounts) ? snap.accounts : [];
    const keyed: { key: string; platform: string; username: string }[] = [];
    const seenInSnap = new Set<string>();
    for (const row of rows) {
      const platform = normalizePlatform(row.platform);
      const username = normalizeSocialHandle(row.username);
      const key = platform && username ? `${platform}:${username}` : "";
      if (!key || seenInSnap.has(key)) continue;
      seenInSnap.add(key);
      keyed.push({ key, platform, username });
    }

    if (!keyed.length) {
      if (!seenAccounts) nullBeforeFirst = true;
      continue;
    }
    anyAccounts = true;
    const nextKeys = keyed.map((row) => row.key);

    if (!seenAccounts) {
      seenAccounts = true;
      const born =
        nullBeforeFirst && Number.isFinite(profileCreatedAt) ? profileCreatedAt : snap.at;
      for (const row of keyed) remember(row.key, row.platform, row.username, born);
      prevKeys = nextKeys;
      prevAt = snap.at;
      continue;
    }

    const prevSet = new Set(prevKeys);
    const nextSet = new Set(nextKeys);
    const dt = snap.at - prevAt;
    if (dt >= 0 && dt <= ACCOUNT_RENAME_WINDOW_MS) {
      const platforms = new Set<string>();
      for (const key of [...prevSet, ...nextSet]) {
        const sep = key.indexOf(":");
        if (sep > 0) platforms.add(key.slice(0, sep));
      }
      for (const platform of platforms) {
        const prefix = `${platform}:`;
        const disappeared = [...prevSet].filter((key) => key.startsWith(prefix) && !nextSet.has(key));
        const appeared = [...nextSet].filter((key) => key.startsWith(prefix) && !prevSet.has(key));
        // One handle replaced by one other handle on the same platform: a rename, not a new account.
        if (disappeared.length === 1 && appeared.length === 1) {
          const oldRoot = resolve(disappeared[0]);
          rootOf.set(appeared[0], oldRoot);
        }
      }
    }

    for (const row of keyed) remember(row.key, row.platform, row.username, snap.at);
    prevKeys = nextKeys;
    prevAt = snap.at;
  }

  return { rootOf, firstSeen, identity, anyAccounts, resolve };
}

function firstSeenOf(
  acc: SnapshotAccountFollowers,
  lineage: Lineage,
  profileCreatedAt: number
): number | null {
  const key = accountKey(acc.platform, acc.username);
  if (!key) return null;
  const root = lineage.resolve(key);
  const seen = lineage.firstSeen.get(root);
  if (seen != null) return seen;
  if (!lineage.anyAccounts && Number.isFinite(profileCreatedAt)) return profileCreatedAt;
  return null;
}

function canonAccounts(
  accounts: SnapshotAccountFollowers[],
  lineage: Lineage
): SnapshotAccountFollowers[] {
  const out: SnapshotAccountFollowers[] = [];
  const seen = new Set<string>();
  for (const acc of accounts) {
    const key = accountKey(acc.platform, acc.username);
    if (!key) continue;
    const root = lineage.resolve(key);
    if (seen.has(root)) continue;
    const id = lineage.identity.get(root);
    const platform = id?.platform ?? key.slice(0, key.indexOf(":"));
    const username = id?.username ?? key.slice(key.indexOf(":") + 1);
    const followers = Math.round(acc.followers);
    if (!(followers > 0)) continue;
    seen.add(root);
    out.push({ platform, username, followers });
  }
  return out;
}

function rawTotal(accounts: SnapshotAccountFollowers[], currentTotalRaw?: number): number {
  if (typeof currentTotalRaw === "number" && Number.isFinite(currentTotalRaw) && currentTotalRaw > 0) {
    return Math.round(currentTotalRaw);
  }
  return accounts.reduce((sum, acc) => {
    const n = Math.round(acc.followers);
    return sum + (n > 0 ? n : 0);
  }, 0);
}

function empty(currentTotal: number, growthAvailableFrom: string | null): GraceFollowerChange {
  return {
    currentTotal,
    oldTotal: null,
    growth: null,
    growthPct: null,
    series: [],
    growthAvailableFrom,
  };
}

function growthFromTotals(current: number, baseline: number): { growth: number; growthPct: number } {
  const growth = isSameFollowerDisplayBucket(current, baseline) ? 0 : Math.round(current - baseline);
  const growthPct =
    growth === 0 || !(baseline > 0) ? 0 : Math.round((growth / baseline) * 1000) / 10;
  return { growth, growthPct };
}

function toSeries(
  points: { at: number; total: number }[],
  currentTotal: number,
  now: number
): FollowerGrowthPoint[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.at) && p.at <= now && p.total > 0)
    .sort((a, b) => a.at - b.at);
  if (!sorted.length || !(currentTotal > 0)) return [];
  const spanDays = Math.max(90, Math.ceil((now - sorted[0].at) / DAY_MS) + 2);
  return buildFollowerGrowthSeries(
    sorted.map((p) => ({ at: p.at, total: p.total })),
    currentTotal,
    now,
    spanDays
  );
}

function sumMatched(
  snapshot: FollowerSnapshotPoint,
  matchedKeys: Set<string>,
  lineage: Lineage
): number | null {
  if (!matchedKeys.size || !snapshot.accounts?.length) return null;
  const found = new Map<string, number>();
  for (const row of snapshot.accounts) {
    const key = accountKey(row.platform, row.username);
    if (!key) continue;
    const root = lineage.resolve(key);
    if (!matchedKeys.has(root) || found.has(root)) continue;
    const followers = Math.round(row.followers);
    if (!(followers > 0)) continue;
    found.set(root, followers);
  }
  if (found.size !== matchedKeys.size) return null;
  let sum = 0;
  for (const n of found.values()) sum += n;
  return sum;
}

function snapshotHasRoot(
  snapshot: FollowerSnapshotPoint,
  acc: SnapshotAccountFollowers,
  lineage: Lineage
): boolean {
  const key = accountKey(acc.platform, acc.username);
  if (!key || !snapshot.accounts?.length) return false;
  const root = lineage.resolve(key);
  return snapshot.accounts.some((row) => lineage.resolve(accountKey(row.platform, row.username)) === root);
}

function growthAvailableFromIso(
  currentAccounts: SnapshotAccountFollowers[],
  snapshots: FollowerSnapshotPoint[],
  lineage: Lineage,
  profileCreatedAt: number
): string | null {
  if (!currentAccounts.length || !Number.isFinite(profileCreatedAt)) return null;
  const graceMs = GRACE_DAYS * DAY_MS;
  const ascending = [...snapshots].filter((s) => Number.isFinite(s.at)).sort((a, b) => a.at - b.at);
  let best: number | null = null;
  for (const acc of currentAccounts) {
    const first = firstSeenOf(acc, lineage, profileCreatedAt);
    if (first == null) continue;
    const threshold = Math.max(profileCreatedAt, first) + graceMs;
    const anchor = ascending.find((s) => {
      if (s.at < threshold) return false;
      if (!lineage.anyAccounts) return Number.isFinite(s.total) && s.total > 0;
      return snapshotHasRoot(s, acc, lineage);
    });
    const at = (anchor ? anchor.at : threshold) + FOLLOWER_GROWTH_WINDOW_DAYS * DAY_MS;
    if (best == null || at < best) best = at;
  }
  return best == null ? null : new Date(best).toISOString();
}

function legacyChange(
  snapshots: FollowerSnapshotPoint[],
  currentTotal: number,
  profileCreatedAt: number,
  now: number
): GraceFollowerChange | null {
  const graceMs = GRACE_DAYS * DAY_MS;
  const windowMs = FOLLOWER_GROWTH_WINDOW_DAYS * DAY_MS;
  const floor = profileCreatedAt + graceMs;
  const cutoff = now - windowMs;
  const ascending = snapshots
    .filter((s) => Number.isFinite(s.at) && Number.isFinite(s.total) && s.total > 0 && s.at >= floor && s.at <= now)
    .sort((a, b) => a.at - b.at);
  const aligned: { at: number; total: number }[] = [];
  for (const snap of ascending) {
    const total = alignFollowerSnapshotToCurrent(snap.total, currentTotal);
    if (total == null) continue;
    aligned.push({ at: snap.at, total });
  }
  if (!aligned.length) return null;

  let eraStart = 0;
  for (let i = 1; i < aligned.length; i++) {
    if (isFollowerCompositionBreak(aligned[i - 1].total, aligned[i].total)) eraStart = i;
  }
  const era = aligned.slice(eraStart);
  const baseline = [...era].reverse().find((s) => s.at <= cutoff && s.at >= floor);
  if (!baseline || !(baseline.total > 0)) return null;

  const { growth, growthPct } = growthFromTotals(currentTotal, baseline.total);
  return {
    currentTotal,
    oldTotal: baseline.total,
    growth,
    growthPct,
    series: toSeries(
      era.filter((s) => s.at >= baseline.at),
      currentTotal,
      now
    ),
    growthAvailableFrom: null,
  };
}

/**
 * 15-day follower change after the profile and per-account grace.
 * Shared by the public profile card, the admin influencer stats tab, and Top 10.
 * Series values are like-for-like totals of the accounts in the comparison, never raw snapshot totals.
 */
export function computeGraceFollowerChange(input: GraceFollowerInput): GraceFollowerChange {
  const now = input.now ?? Date.now();
  const profileCreatedAt = input.profileCreatedAt;
  const currentAccounts = input.currentAccounts || [];
  const snapshots = input.snapshots || [];
  const raw = rawTotal(currentAccounts, input.currentTotalRaw);

  if (!Number.isFinite(profileCreatedAt)) return empty(raw, null);

  const lineage = buildLineage(snapshots, profileCreatedAt);
  const availableFrom = growthAvailableFromIso(currentAccounts, snapshots, lineage, profileCreatedAt);
  if (!(raw > 0)) return empty(raw, availableFrom);

  const graceMs = GRACE_DAYS * DAY_MS;
  const windowMs = FOLLOWER_GROWTH_WINDOW_DAYS * DAY_MS;
  const floor = profileCreatedAt + graceMs;
  const cutoff = now - windowMs;

  if (lineage.anyAccounts) {
    const candidates = snapshots
      .filter(
        (s) =>
          Number.isFinite(s.at) &&
          s.at >= floor &&
          s.at <= cutoff &&
          Array.isArray(s.accounts) &&
          s.accounts.length > 0
      )
      .sort((a, b) => b.at - a.at);

    for (const candidate of candidates) {
      const comparable = currentAccounts.filter((acc) => {
        const first = firstSeenOf(acc, lineage, profileCreatedAt);
        return first != null && candidate.at >= Math.max(profileCreatedAt, first) + graceMs;
      });
      if (!comparable.length) continue;
      const currentCanon = canonAccounts(comparable, lineage);
      const baseCanon = canonAccounts(candidate.accounts || [], lineage);
      const matched = matchedFollowerTotals(currentCanon, baseCanon);
      if (!matched) continue;

      const baseKeys = new Set(baseCanon.map((acc) => accountKey(acc.platform, acc.username)));
      const matchedKeys = new Set(
        currentCanon
          .map((acc) => accountKey(acc.platform, acc.username))
          .filter((key) => key && baseKeys.has(key))
      );
      const { growth, growthPct } = growthFromTotals(matched.current, matched.baseline);
      const seriesPoints: { at: number; total: number }[] = [];
      for (const snap of snapshots) {
        if (!Number.isFinite(snap.at) || snap.at < candidate.at || snap.at > now) continue;
        const sum = sumMatched(snap, matchedKeys, lineage);
        if (sum == null) continue;
        seriesPoints.push({ at: snap.at, total: sum });
      }
      if (!seriesPoints.some((point) => point.at === candidate.at)) {
        seriesPoints.push({ at: candidate.at, total: matched.baseline });
      }
      return {
        currentTotal: matched.current,
        oldTotal: matched.baseline,
        growth,
        growthPct,
        series: toSeries(seriesPoints, matched.current, now),
        growthAvailableFrom: null,
      };
    }
    return empty(raw, availableFrom);
  }

  return legacyChange(snapshots, raw, profileCreatedAt, now) ?? empty(raw, availableFrom);
}

/** Parse influencer_follower_snapshots.accounts jsonb into compact rows. */
export function parseSnapshotAccounts(raw: unknown): SnapshotAccountFollowers[] | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out: SnapshotAccountFollowers[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const platform = normalizePlatform(String((row as { platform?: unknown }).platform || ""));
    const username = normalizeSocialHandle(String((row as { username?: unknown }).username || ""));
    const followers = Math.round(Number((row as { followers?: unknown }).followers));
    if (!platform || !username || !Number.isFinite(followers) || !(followers > 0)) continue;
    out.push({ platform, username, followers });
  }
  return out.length ? out : null;
}

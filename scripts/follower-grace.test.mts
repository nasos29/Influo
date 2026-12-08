// node --experimental-strip-types --import ./scripts/resolve-ts-imports.mjs --test scripts/follower-grace.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { GROWTH_MISSING_HINT } from "../lib/channelScore.ts";
import { computeGraceFollowerChange } from "../lib/followerGrace.ts";
import { computeFollowerGrowth } from "../lib/followerGrowth.ts";
import { growthPctFromSnapshots } from "../lib/topInfluencerScore.ts";

const DAY = 24 * 60 * 60 * 1000;
const P = Date.parse("2026-01-01T00:00:00.000Z");

function ig(username: string, followers: number) {
  return { platform: "instagram", username, followers };
}
function tt(username: string, followers: number) {
  return { platform: "tiktok", username, followers };
}

test("Asimakopoulou: one-day-old profile hides the 4000 → 1182 drop", () => {
  // 2026-12-07 22:26 Europe/Athens (EET, UTC+2).
  const createdAt = Date.parse("2026-12-07T20:26:00.000Z");
  const now = Date.parse("2026-12-08T12:00:00.000Z");
  const result = computeGraceFollowerChange({
    profileCreatedAt: createdAt,
    now,
    currentTotalRaw: 2364,
    currentAccounts: [ig("angelic.asim", 1182), tt("angelic.asim", 1182)],
    snapshots: [
      { total: 4000, at: createdAt + 60_000, accounts: [ig("angelic asim", 4000)] },
      { total: 4000, at: createdAt + 5 * 60_000, accounts: [ig("angelic.asim", 4000)] },
      { total: 1182, at: createdAt + 10 * 60_000, accounts: [ig("angelic.asim", 1182)] },
      { total: 1182, at: createdAt + 15 * 60_000, accounts: [tt("angelic.asim", 1182)] },
      { total: 1182, at: createdAt + 20 * 60_000, accounts: [ig("angelic.asim", 1182)] },
    ],
  });
  assert.equal(result.growth, null);
  assert.equal(result.growthPct, null);
  assert.deepEqual(result.series, []);
  assert.ok(result.growthAvailableFrom);
  assert.ok(Date.parse(result.growthAvailableFrom!) > now);
});

test("10-day-old profile with a 7-day-old snapshot stays hidden (no 7-day fallback)", () => {
  const now = P + 10 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("a", 1100)],
    currentTotalRaw: 1100,
    snapshots: [{ total: 1000, at: now - 7 * DAY, accounts: [ig("a", 1000)] }],
  });
  assert.equal(result.growth, null);
  assert.deepEqual(result.series, []);
});

test("computeFollowerGrowth does not use a snapshot younger than 15 days", () => {
  const now = Date.parse("2026-06-01T00:00:00.000Z");
  const result = computeFollowerGrowth(
    [{ total: 1000, at: now - 10 * DAY, accounts: [ig("a", 1000)] }],
    [ig("a", 1100)],
    1100,
    now
  );
  assert.equal(result, null);
});

test("20-day-old profile has no full post-grace window", () => {
  const now = P + 20 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("a", 1600)],
    snapshots: [
      { total: 1000, at: P, accounts: [ig("a", 1000)] },
      // 15 days before `now`, but still inside the first 15 days after creation.
      { total: 1500, at: P + 5 * DAY, accounts: [ig("a", 1500)] },
    ],
  });
  assert.equal(result.growth, null);
  assert.deepEqual(result.series, []);
});

test("31-day-old profile uses the snapshot at day 16, not the signup total", () => {
  const now = P + 31 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("a", 1100)],
    snapshots: [
      { total: 5000, at: P, accounts: [ig("a", 5000)] },
      { total: 1000, at: P + 16 * DAY, accounts: [ig("a", 1000)] },
    ],
  });
  assert.ok(result.growth != null);
  assert.equal(result.oldTotal, 1000);
  assert.equal(result.currentTotal, 1100);
  assert.equal(result.growth, 100);
  assert.equal(result.growthPct, 10);
  assert.ok(result.series.length >= 2);
  assert.equal(result.series[0].followers, 1000);
  assert.equal(result.series[result.series.length - 1].followers, 1100);
  assert.ok(result.series.every((point) => point.followers !== 5000));
  assert.equal(result.growthAvailableFrom, null);
});

test("TikTok added 3 days ago is excluded from card, chart, and Top 10", () => {
  const now = P + 80 * DAY;
  const input = {
    profileCreatedAt: P,
    now,
    currentTotalRaw: 91500,
    currentAccounts: [ig("ig", 10500), tt("tt", 81000)],
    snapshots: [
      { total: 10000, at: P, accounts: [ig("ig", 10000)] },
      { total: 10200, at: P + 50 * DAY, accounts: [ig("ig", 10200)] },
      { total: 10300, at: P + 64 * DAY, accounts: [ig("ig", 10300)] },
      {
        total: 90400,
        at: P + 77 * DAY,
        accounts: [ig("ig", 10400), tt("tt", 80000)],
      },
    ],
  };
  const card = computeGraceFollowerChange(input);
  const top = growthPctFromSnapshots(input.currentAccounts, input.snapshots, input.profileCreatedAt, now);
  assert.equal(card.growth, 200);
  assert.equal(card.growthPct, 1.9);
  assert.equal(card.currentTotal, 10500);
  assert.equal(card.oldTotal, 10300);
  assert.ok(card.series.length >= 2);
  assert.ok(card.series.every((point) => point.followers >= 10000 && point.followers <= 11000));
  assert.equal(top, card.growthPct);
});

test("rename angelic asim → angelic.asim within 48h keeps the earlier account", () => {
  const now = P + 31 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("angelic.asim", 4200)],
    snapshots: [
      { total: 4000, at: P, accounts: [ig("angelic asim", 4000)] },
      { total: 4100, at: P + 16 * DAY, accounts: [ig("angelic asim", 4100)] },
      { total: 4100, at: P + 16 * DAY + 2 * 60 * 60 * 1000, accounts: [ig("angelic.asim", 4100)] },
    ],
  });
  assert.equal(result.growth, 100);
  assert.equal(result.oldTotal, 4100);
  assert.equal(result.currentTotal, 4200);
  assert.equal(result.growthPct, 2.4);
  assert.ok(result.series.length >= 2);
  assert.equal(result.series[0].followers, 4100);
  assert.ok(result.series.every((point) => point.followers >= 4100 && point.followers <= 4200));
});

test("rename outside 48h starts a new grace and hides the change", () => {
  const now = P + 60 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("angelic.asim", 4600)],
    snapshots: [
      { total: 4000, at: P, accounts: [ig("angelic asim", 4000)] },
      { total: 4500, at: P + 40 * DAY, accounts: [ig("angelic asim", 4500)] },
      {
        total: 4500,
        at: P + 40 * DAY + 49 * 60 * 60 * 1000,
        accounts: [ig("angelic.asim", 4500)],
      },
    ],
  });
  assert.equal(result.growth, null);
  assert.deepEqual(result.series, []);
});

test("account on the first accounts snapshot inherits created_at when older rows have accounts null", () => {
  const now = P + 70 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentAccounts: [ig("a", 1200)],
    snapshots: [
      { total: 900, at: P + DAY, accounts: null },
      { total: 1000, at: P + 40 * DAY, accounts: [ig("a", 1000)] },
      { total: 1100, at: P + 50 * DAY, accounts: [ig("a", 1100)] },
    ],
  });
  assert.equal(result.growth, 100);
  assert.equal(result.oldTotal, 1100);
  assert.equal(result.series[0].followers, 1100);
  assert.ok(result.series.every((point) => point.followers !== 900));
});

test("legacy snapshots without account rows still use a post-grace 15-day baseline", () => {
  const now = P + 40 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentTotalRaw: 1200,
    currentAccounts: [ig("a", 1200)],
    snapshots: [
      { total: 800, at: P },
      { total: 1000, at: P + 20 * DAY },
      { total: 1100, at: P + 30 * DAY },
    ],
  });
  assert.equal(result.oldTotal, 1000);
  assert.equal(result.growth, 200);
  assert.equal(result.series[0].followers, 1000);
  assert.ok(result.series.every((point) => point.followers !== 800));
});

test("legacy totals still skip a lost-account cliff inside the grace window", () => {
  const now = P + 60 * DAY;
  const result = computeGraceFollowerChange({
    profileCreatedAt: P,
    now,
    currentTotalRaw: 16000,
    currentAccounts: [tt("a", 16000)],
    snapshots: [
      { total: 40000, at: P + 20 * DAY },
      { total: 15000, at: P + 22 * DAY },
      { total: 15500, at: P + 40 * DAY },
    ],
  });
  assert.equal(result.oldTotal, 15500);
  assert.equal(result.growth, 500);
  assert.ok(result.series.every((point) => point.followers !== 40000));
});

test("empty chart copy is the post-grace message in Greek and English", () => {
  const chart = readFileSync(new URL("../components/FollowerGrowthChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /Η μεταβολή followers εμφανίζεται μετά τις πρώτες ημέρες του προφίλ\./);
  assert.match(chart, /Follower change appears after the profile's first days\./);
  assert.equal(GROWTH_MISSING_HINT.el, "Η μεταβολή followers εμφανίζεται μετά τις πρώτες ημέρες του προφίλ.");
  assert.equal(GROWTH_MISSING_HINT.en, "Follower change appears after the profile's first days.");
});

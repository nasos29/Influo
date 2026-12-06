/**
 * PR5: official scrape-skip predicate, cron batch selection, dashboard reminder.
 */
import assert from "node:assert/strict";
import test from "node:test";

const {
  shouldSkipOfficialAccountScrape,
  connectionAllowsOfficialScrapeSkip,
  filterAccountsForAuditProScrape,
  influencerFullyCoveredByOfficial,
  OFFICIAL_SCRAPE_SKIP_MAX_AGE_MS,
} = await import("../lib/social/skipOfficialScrape.ts");

const {
  selectOfficialSyncBatch,
  OFFICIAL_SYNC_BATCH_SIZE,
  OFFICIAL_SYNC_MIN_AGE_MS,
} = await import("../lib/social/officialSyncBatch.ts");

const {
  resolveConnectReminder,
  isConnectReminderDismissed,
  connectReminderMessage,
  CONNECT_REMINDER_DISMISS_MS,
} = await import("../lib/social/dashboardConnectReminder.ts");

const now = Date.parse("2026-03-10T12:00:00.000Z");

test("skip predicate: fresh official + active connection skips scrape", () => {
  assert.equal(
    shouldSkipOfficialAccountScrape(
      {
        platform: "instagram",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      { platform: "instagram", is_active: true, last_error: null },
      now
    ),
    true
  );
});

test("skip predicate: stale official still scraped (fallback)", () => {
  assert.equal(
    shouldSkipOfficialAccountScrape(
      {
        platform: "tiktok",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - OFFICIAL_SCRAPE_SKIP_MAX_AGE_MS - 1000).toISOString(),
      },
      { platform: "tiktok", is_active: true, last_error: null },
      now
    ),
    false
  );
});

test("skip predicate: reauth_required does not skip", () => {
  assert.equal(
    connectionAllowsOfficialScrapeSkip({
      platform: "instagram",
      is_active: true,
      last_error: "reauth_required",
    }),
    false
  );
  assert.equal(
    shouldSkipOfficialAccountScrape(
      {
        platform: "instagram",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - 60 * 60 * 1000).toISOString(),
      },
      { platform: "instagram", is_active: true, last_error: "reauth_required" },
      now
    ),
    false
  );
});

test("skip predicate: inactive connection does not skip", () => {
  assert.equal(
    shouldSkipOfficialAccountScrape(
      {
        platform: "instagram",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - 60 * 60 * 1000).toISOString(),
      },
      { platform: "instagram", is_active: false, last_error: null },
      now
    ),
    false
  );
});

test("filterAccountsForAuditProScrape keeps YouTube and stale IG", () => {
  const { scrape, skippedOfficial } = filterAccountsForAuditProScrape(
    [
      {
        platform: "instagram",
        username: "fresh",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - 3600_000).toISOString(),
      },
      {
        platform: "tiktok",
        username: "stale",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(),
      },
      { platform: "youtube", username: "yt" },
    ],
    [
      { platform: "instagram", is_active: true, last_error: null },
      { platform: "tiktok", is_active: true, last_error: null },
    ],
    now
  );
  assert.equal(skippedOfficial.length, 1);
  assert.equal(skippedOfficial[0]!.username, "fresh");
  assert.deepEqual(
    scrape.map((a) => a.username),
    ["stale", "yt"]
  );
});

test("influencerFullyCoveredByOfficial when all IG/TT skippable", () => {
  assert.equal(
    influencerFullyCoveredByOfficial(
      [
        {
          platform: "instagram",
          username: "a",
          oauth_connected: true,
          stats_source: "official",
          stats_synced_at: new Date(now - 3600_000).toISOString(),
        },
      ],
      [{ platform: "instagram", is_active: true, last_error: null }],
      now
    ),
    true
  );
  assert.equal(
    influencerFullyCoveredByOfficial(
      [{ platform: "youtube", username: "yt" }],
      [],
      now
    ),
    false
  );
});

test("selectOfficialSyncBatch: oldest first, skip fresh <20h, cap batch", () => {
  const t0 = now - OFFICIAL_SYNC_MIN_AGE_MS - 60_000;
  const t1 = now - OFFICIAL_SYNC_MIN_AGE_MS - 120_000;
  const fresh = now - 60_000;
  const rows = [
    { id: "c", is_active: true, last_synced_at: new Date(t0).toISOString() },
    { id: "a", is_active: true, last_synced_at: null },
    { id: "b", is_active: true, last_synced_at: new Date(t1).toISOString() },
    { id: "fresh", is_active: true, last_synced_at: new Date(fresh).toISOString() },
    { id: "inactive", is_active: false, last_synced_at: null },
  ];
  const { due, skippedFresh } = selectOfficialSyncBatch(rows, {
    nowMs: now,
    batchSize: 2,
  });
  assert.equal(skippedFresh, 1);
  assert.equal(due.length, 2);
  // null last_synced_at first, then oldest timestamp
  assert.deepEqual(
    due.map((r) => r.id),
    ["a", "b"]
  );
  assert.equal(OFFICIAL_SYNC_BATCH_SIZE, 25);
});

test("reminder visibility: connect when listed without connection", () => {
  const reminder = resolveConnectReminder({
    accounts: [
      { platform: "Instagram", username: "me" },
      { platform: "TikTok", username: "me_tt" },
    ],
    status: {
      instagram: { connected: false, needsReauth: false },
      tiktok: { connected: false, needsReauth: false },
    },
    instagramConnectEnabled: true,
  });
  assert.ok(reminder);
  assert.equal(reminder!.kind, "connect");
  assert.deepEqual(reminder!.platforms, ["instagram", "tiktok"]);
  assert.match(connectReminderMessage(reminder!, "el"), /Επαληθευμένα στατιστικά/);
  assert.match(connectReminderMessage(reminder!, "en"), /Verified stats/);
});

test("reminder visibility: reauth preferred over connect", () => {
  const reminder = resolveConnectReminder({
    accounts: [
      { platform: "Instagram", username: "me" },
      { platform: "TikTok", username: "me_tt" },
    ],
    status: {
      instagram: { connected: true, needsReauth: true },
      tiktok: { connected: false, needsReauth: false },
    },
    instagramConnectEnabled: true,
  });
  assert.ok(reminder);
  assert.equal(reminder!.kind, "reauth");
  assert.equal(reminder!.platform, "instagram");
  assert.match(connectReminderMessage(reminder!, "el"), /έληξε/);
});

test("reminder visibility: hidden when all connected healthy", () => {
  assert.equal(
    resolveConnectReminder({
      accounts: [{ platform: "Instagram", username: "me" }],
      status: { instagram: { connected: true, needsReauth: false } },
      instagramConnectEnabled: true,
    }),
    null
  );
});

test("reminder dismiss persists for 14 days", () => {
  const dismissedAt = new Date(now - CONNECT_REMINDER_DISMISS_MS + 60_000).toISOString();
  assert.equal(isConnectReminderDismissed(dismissedAt, now), true);
  const expired = new Date(now - CONNECT_REMINDER_DISMISS_MS - 60_000).toISOString();
  assert.equal(isConnectReminderDismissed(expired, now), false);
  assert.equal(isConnectReminderDismissed(null, now), false);
});

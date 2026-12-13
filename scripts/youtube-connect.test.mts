/**
 * YouTube official connect: OAuth URL/state, token parse, channel map, stats,
 * demographics, flag gating, cron/scrape-skip, platform labels, already_linked.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

process.env.YOUTUBE_OAUTH_CLIENT_ID = "yt-client-id-test";
process.env.YOUTUBE_OAUTH_CLIENT_SECRET = "yt-client-secret-test";
process.env.YOUTUBE_OAUTH_REDIRECT_URI = "https://www.influo.gr/api/social/youtube/callback";
process.env.SOCIAL_TOKEN_ENCRYPTION_KEY =
  process.env.SOCIAL_TOKEN_ENCRYPTION_KEY ||
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.SOCIAL_OAUTH_STATE_SECRET =
  process.env.SOCIAL_OAUTH_STATE_SECRET || "social-oauth-state-secret-at-least-32chars";

const {
  buildYouTubeAuthorizeUrl,
  parseYouTubeTokenResponse,
  mapYouTubeChannelItem,
  parseYouTubeAnalyticsRows,
  isCompleteYouTubeTokenSet,
  accessTokenNeedsRefresh,
  redactSecrets,
  YOUTUBE_AUTH_BASE,
} = await import("../lib/social/youtubeUnified.ts");
const { isYouTubeConnectEnabled } = await import("../lib/social/youtubeConnectEnabled.ts");
const {
  computeYouTubeOfficialMetrics,
  platformVerifiedStatsTooltip,
} = await import("../lib/social/officialStats.ts");
const {
  mapYouTubeAgeGroup,
  summarizeYouTubeAudienceDemographics,
  summarizeYouTubeCountryDemographics,
} = await import("../lib/social/demographicsSummary.ts");
const {
  isCreatorConnectPlatform,
  platformKeyFromAccountLabel,
  creatorSocialSuccessMessage,
} = await import("../lib/social/creatorConnectUi.ts");
const {
  isAlreadyLinkedToOther,
  patchAccountsForOauthConnect,
} = await import("../lib/social/creatorOAuth.ts");
const { filterAccountsForAuditProScrape } = await import("../lib/social/skipOfficialScrape.ts");
const { resolveConnectReminder } = await import("../lib/social/dashboardConnectReminder.ts");
const { otherConnectablePlatforms } = await import("../lib/social/creatorSignupPrefill.ts");
const { signOAuthState, verifyOAuthState } = await import("../lib/social/tokenCrypto.ts");
const { selectOfficialSyncBatch } = await import("../lib/social/officialSyncBatch.ts");

test("isYouTubeConnectEnabled defaults off; true/1/yes on", () => {
  assert.equal(isYouTubeConnectEnabled(undefined), false);
  assert.equal(isYouTubeConnectEnabled(""), false);
  assert.equal(isYouTubeConnectEnabled("0"), false);
  assert.equal(isYouTubeConnectEnabled("false"), false);
  assert.equal(isYouTubeConnectEnabled("true"), true);
  assert.equal(isYouTubeConnectEnabled("1"), true);
  assert.equal(isYouTubeConnectEnabled("yes"), true);
});

test("buildYouTubeAuthorizeUrl includes offline consent scopes and state", () => {
  const state = signOAuthState({
    influencerId: "00000000-0000-4000-8000-000000000001",
    uid: "00000000-0000-4000-8000-000000000001",
    purpose: "creator_connect",
    returnTo: "/dashboard?edit=platforms",
  });
  const url = new URL(buildYouTubeAuthorizeUrl(state));
  assert.equal(url.origin + url.pathname, YOUTUBE_AUTH_BASE);
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  assert.equal(url.searchParams.get("include_granted_scopes"), "false");
  assert.equal(url.searchParams.get("client_id"), "yt-client-id-test");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "https://www.influo.gr/api/social/youtube/callback"
  );
  assert.ok(url.searchParams.get("scope")?.includes("youtube.readonly"));
  assert.ok(!url.searchParams.get("scope")?.includes("yt-analytics.readonly"));
  assert.equal(url.searchParams.get("state"), state);
  const parsed = verifyOAuthState(state);
  assert.ok(parsed);
  assert.equal(parsed!.purpose, "creator_connect");
});

test("parseYouTubeTokenResponse requires refresh_token on code exchange", () => {
  const ok = parseYouTubeTokenResponse(
    {
      access_token: "ya29.access",
      expires_in: 3600,
      refresh_token: "1//refresh",
      scope: "https://www.googleapis.com/auth/youtube.readonly",
      token_type: "Bearer",
    },
    200,
    { requireRefreshToken: true }
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.token.accessToken, "ya29.access");
    assert.equal(ok.token.refreshToken, "1//refresh");
    assert.equal(ok.token.expiresIn, 3600);
  }

  const missing = parseYouTubeTokenResponse(
    { access_token: "ya29.access", expires_in: 3600 },
    200,
    { requireRefreshToken: true }
  );
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.error, "missing_refresh_token");
    assert.equal(missing.requiresReauth, true);
  }
});

test("parseYouTubeTokenResponse invalid_grant marks reauth; refresh may omit refresh_token", () => {
  const bad = parseYouTubeTokenResponse(
    { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    400
  );
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.errorCode, "invalid_grant");
    assert.equal(bad.requiresReauth, true);
  }

  const refreshOk = parseYouTubeTokenResponse(
    { access_token: "ya29.new", expires_in: 3599, token_type: "Bearer" },
    200,
    { requireRefreshToken: false }
  );
  assert.equal(refreshOk.ok, true);
  if (refreshOk.ok) {
    assert.equal(refreshOk.token.refreshToken, "");
    assert.equal(isCompleteYouTubeTokenSet(refreshOk.token), false);
  }
});

test("mapYouTubeChannelItem handles hidden subscribers and missing handle", () => {
  const withHandle = mapYouTubeChannelItem({
    id: "UCabcdefghijklmnopqrstuv",
    snippet: {
      title: "Creator",
      customUrl: "@MyHandle",
      thumbnails: { high: { url: "https://yt3.ggpht.com/a.jpg" } },
    },
    statistics: {
      subscriberCount: "1200",
      hiddenSubscriberCount: false,
      viewCount: "999",
      videoCount: "40",
    },
    contentDetails: { relatedPlaylists: { uploads: "UUabcdefghijklmnopqrstuv" } },
  });
  assert.ok(withHandle);
  assert.equal(withHandle!.handle, "MyHandle");
  assert.equal(withHandle!.username, "MyHandle");
  assert.equal(withHandle!.subscriberCount, 1200);
  assert.equal(withHandle!.hiddenSubscriberCount, false);

  const hidden = mapYouTubeChannelItem({
    id: "UCabcdefghijklmnopqrstuv",
    snippet: { title: "PrivateSubs" },
    statistics: { hiddenSubscriberCount: true, subscriberCount: "500" },
    contentDetails: { relatedPlaylists: { uploads: "UUabcdefghijklmnopqrstuv" } },
  });
  assert.ok(hidden);
  assert.equal(hidden!.handle, null);
  assert.equal(hidden!.username, "UCabcdefghijklmnopqrstuv");
  assert.equal(hidden!.subscriberCount, null);
  assert.equal(hidden!.hiddenSubscriberCount, true);
});

test("computeYouTubeOfficialMetrics uses (likes+comments)/views medians", () => {
  const stats = computeYouTubeOfficialMetrics({
    followers: 10000,
    postsCount: 50,
    username: "yt_creator",
    posts: [
      {
        url: "https://www.youtube.com/watch?v=a",
        type: "video",
        likes: 100,
        comments: 10,
        views: 1000,
        posted_at: "2026-01-01T00:00:00.000Z",
      },
      {
        url: "https://www.youtube.com/watch?v=b",
        type: "video",
        likes: 300,
        comments: 30,
        views: 3000,
        posted_at: "2026-01-02T00:00:00.000Z",
      },
      {
        url: "https://www.youtube.com/watch?v=c",
        type: "video",
        likes: 200,
        comments: 20,
        views: 2000,
        posted_at: "2026-01-03T00:00:00.000Z",
      },
    ],
  });
  // med likes=200, comments=20, views=2000 → ER = 220/2000*100 = 11.00%
  assert.equal(stats.engagement_rate, "11.00%");
  assert.equal(stats.avg_likes, "200");
  assert.equal(stats.avg_comments, "20");
  assert.equal(stats.avg_views, 2000);
  assert.equal(stats.followers, "10000");
  assert.equal(stats.username, "yt_creator");
});

test("YouTube demographics mapping is best-effort; empty/incomplete → null", () => {
  assert.equal(mapYouTubeAgeGroup("age18-24"), "18-24");
  assert.equal(mapYouTubeAgeGroup("age65-"), "65+");
  assert.equal(mapYouTubeAgeGroup("age12-17"), null);

  const summary = summarizeYouTubeAudienceDemographics([
    { dimensions: ["age18-24", "female"], viewerPercentage: 40 },
    { dimensions: ["age18-24", "male"], viewerPercentage: 20 },
    { dimensions: ["age25-34", "female"], viewerPercentage: 15 },
    { dimensions: ["age25-34", "male"], viewerPercentage: 25 },
  ]);
  assert.ok(summary);
  assert.equal(summary!.topAge, "18-24");
  assert.equal(summary!.malePercent + summary!.femalePercent, 100);

  assert.equal(summarizeYouTubeAudienceDemographics([]), null);
  assert.equal(
    summarizeYouTubeAudienceDemographics([
      { dimensions: ["age18-24", "genderUserSpecified"], viewerPercentage: 100 },
    ]),
    null
  );

  const rows = parseYouTubeAnalyticsRows({
    columnHeaders: [
      { name: "ageGroup" },
      { name: "gender" },
      { name: "viewerPercentage" },
    ],
    rows: [["age18-24", "female", 55]],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.viewerPercentage, 55);

  const countries = summarizeYouTubeCountryDemographics([
    { dimensions: ["gr"], viewerPercentage: 40 },
    { dimensions: ["US"], viewerPercentage: 25.24 },
    { dimensions: ["us"], viewerPercentage: 5 },
    { dimensions: ["de"], viewerPercentage: 10 },
    { dimensions: ["not-a-country"], viewerPercentage: 90 },
    { dimensions: ["fr"], viewerPercentage: 0 },
  ]);
  assert.deepEqual(countries, [
    { code: "GR", percent: 40 },
    { code: "US", percent: 30.2 },
    { code: "DE", percent: 10 },
  ]);
});

test("platform label mapping and success message include youtube", () => {
  assert.equal(isCreatorConnectPlatform("youtube"), true);
  assert.equal(platformKeyFromAccountLabel("YouTube"), "youtube");
  assert.equal(creatorSocialSuccessMessage("youtube", "el"), "Το YouTube συνδέθηκε.");
  assert.equal(creatorSocialSuccessMessage("youtube", "en"), "YouTube connected.");
  assert.match(platformVerifiedStatsTooltip("youtube", "el"), /YouTube/);
  assert.match(platformVerifiedStatsTooltip("youtube", "en"), /YouTube/);
});

test("patchAccountsForOauthConnect uses YouTube label; already_linked helper", () => {
  const patched = patchAccountsForOauthConnect([], "youtube", "MyHandle");
  assert.equal(patched.length, 1);
  assert.equal(patched[0]!.platform, "YouTube");
  assert.equal(patched[0]!.oauth_connected, true);
  assert.ok(String(patched[0]!.username || "").includes("MyHandle"));

  assert.equal(
    isAlreadyLinkedToOther(
      [{ influencer_id: "a", is_active: true }],
      "b"
    ),
    true
  );
  assert.equal(
    isAlreadyLinkedToOther(
      [{ influencer_id: "a", is_active: true }],
      "a"
    ),
    false
  );
});

test("flag-off: reminder and otherConnectablePlatforms hide YouTube", () => {
  const reminder = resolveConnectReminder({
    accounts: [
      { platform: "YouTube", username: "me" },
      { platform: "TikTok", username: "me_tt" },
    ],
    status: {
      youtube: { connected: false, needsReauth: false },
      tiktok: { connected: false, needsReauth: false },
    },
    youtubeConnectEnabled: false,
    instagramConnectEnabled: false,
  });
  assert.ok(reminder);
  assert.deepEqual(reminder!.platforms, ["tiktok"]);

  assert.deepEqual(
    otherConnectablePlatforms(["tiktok"], {
      instagramConnectEnabled: false,
      youtubeConnectEnabled: false,
    }),
    []
  );
  assert.deepEqual(
    otherConnectablePlatforms(["tiktok"], {
      instagramConnectEnabled: false,
      youtubeConnectEnabled: true,
    }),
    ["youtube"]
  );
});

test("scrape-skip includes youtube; cron batch can select youtube rows", () => {
  const now = Date.parse("2026-12-07T12:00:00.000Z");
  const { scrape, skippedOfficial } = filterAccountsForAuditProScrape(
    [
      {
        platform: "youtube",
        username: "yt",
        oauth_connected: true,
        stats_source: "official",
        stats_synced_at: "2026-12-06T12:00:00.000Z",
      },
      { platform: "instagram", username: "ig" },
    ],
    [{ platform: "youtube", is_active: true, last_error: null }],
    now
  );
  assert.equal(skippedOfficial.length, 1);
  assert.equal(skippedOfficial[0]!.platform, "youtube");
  assert.equal(scrape.length, 1);
  assert.equal(scrape[0]!.platform, "instagram");

  const { due } = selectOfficialSyncBatch(
    [
      {
        id: "1",
        influencer_id: "inf",
        platform: "youtube",
        encrypted_access_token: "x",
        last_synced_at: null,
        is_active: true,
      },
    ],
    { nowMs: now, batchSize: 10, minAgeMs: 0 }
  );
  assert.equal(due.length, 1);
  assert.equal(due[0]!.platform, "youtube");
});

test("accessTokenNeedsRefresh uses 5-minute skew; redactSecrets strips tokens", () => {
  const soon = new Date(Date.now() + 60_000).toISOString();
  assert.equal(accessTokenNeedsRefresh(soon), true);
  const later = new Date(Date.now() + 10 * 60_000).toISOString();
  assert.equal(accessTokenNeedsRefresh(later), false);
  const redacted = redactSecrets(
    "access_token=ya29.secret&refresh_token=1//abc&client_secret=shh&code=xyz"
  );
  assert.ok(!redacted.includes("ya29.secret"));
  assert.ok(!redacted.includes("1//abc"));
  assert.ok(!redacted.includes("shh"));
  assert.match(redacted, /REDACTED/);
});

const {
  evaluateYouTubeConnectAccess,
  parseYouTubeTesterEmails,
  emailIsYouTubeTester,
  YOUTUBE_TESTER_QUERY_PARAM,
} = await import("../lib/social/youtubeConnectEnabled.ts");
const {
  providedTesterKeyMatches,
  youtubeTesterCookieToken,
  youtubeTesterCookieMatches,
} = await import("../lib/social/youtubeConnectAccess.ts");

test("parseYouTubeTesterEmails splits and lowercases", () => {
  assert.deepEqual(parseYouTubeTesterEmails(""), []);
  assert.deepEqual(parseYouTubeTesterEmails("  "), []);
  assert.deepEqual(parseYouTubeTesterEmails("A@X.com, b@y.com;C@Z.com"), [
    "a@x.com",
    "b@y.com",
    "c@z.com",
  ]);
  assert.deepEqual(parseYouTubeTesterEmails("not-an-email, ok@ok.com"), ["ok@ok.com"]);
});

test("emailIsYouTubeTester matches allowlist only", () => {
  const list = parseYouTubeTesterEmails("tester@example.com");
  assert.equal(emailIsYouTubeTester("tester@example.com", list), true);
  assert.equal(emailIsYouTubeTester("TESTER@example.com", list), true);
  assert.equal(emailIsYouTubeTester("other@example.com", list), false);
  assert.equal(emailIsYouTubeTester("", list), false);
  assert.equal(emailIsYouTubeTester(null, list), false);
});

test("evaluateYouTubeConnectAccess: public wins; testers when flag off; public disabled", () => {
  assert.deepEqual(
    evaluateYouTubeConnectAccess({ publicEnabled: true, isAdmin: false }),
    { allowed: true, reason: "public" }
  );
  assert.deepEqual(
    evaluateYouTubeConnectAccess({ publicEnabled: false, isAdmin: true }),
    { allowed: true, reason: "admin" }
  );
  assert.deepEqual(
    evaluateYouTubeConnectAccess({
      publicEnabled: false,
      email: "t@example.com",
      allowlist: ["t@example.com"],
    }),
    { allowed: true, reason: "allowlist" }
  );
  assert.deepEqual(
    evaluateYouTubeConnectAccess({ publicEnabled: false, keyMatches: true }),
    { allowed: true, reason: "tester_key" }
  );
  assert.deepEqual(
    evaluateYouTubeConnectAccess({ publicEnabled: false, cookieValid: true }),
    { allowed: true, reason: "tester_key" }
  );
  assert.deepEqual(
    evaluateYouTubeConnectAccess({ publicEnabled: false }),
    { allowed: false, reason: "disabled" }
  );
  // flag still defaults off
  assert.equal(isYouTubeConnectEnabled(undefined), false);
  assert.equal(YOUTUBE_TESTER_QUERY_PARAM, "yt_test");
});

test("tester key compare: empty expected never matches; valid key matches", () => {
  assert.equal(providedTesterKeyMatches("secret", ""), false);
  assert.equal(providedTesterKeyMatches("", "secret"), false);
  assert.equal(providedTesterKeyMatches(null, "secret"), false);
  assert.equal(providedTesterKeyMatches("secret", "secret"), true);
  assert.equal(providedTesterKeyMatches("wrong", "secret"), false);
  const token = youtubeTesterCookieToken("secret");
  assert.ok(token.length === 64);
  assert.equal(youtubeTesterCookieMatches(token, "secret"), true);
  assert.equal(youtubeTesterCookieMatches(token, "other"), false);
  assert.equal(youtubeTesterCookieMatches("", "secret"), false);
  assert.equal(youtubeTesterCookieToken(""), "");
});

test("YouTube callback does not reject testers when the public flag is off", () => {
  // Regression: start allows testers while NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED is off,
  // but handleCreatorYouTubeCallback used to call isYouTubeConnectEnabled() and redirect
  // to youtube_connect_disabled after Google consent.
  const src = fs.readFileSync(new URL("../lib/social/creatorCallback.ts", import.meta.url), "utf8");
  const start = src.indexOf("export async function handleCreatorYouTubeCallback");
  const end = src.indexOf("export async function handleCreatorOnlyOAuthCallbackGet");
  assert.ok(start >= 0 && end > start, "could not locate handleCreatorYouTubeCallback");
  const fn = src.slice(start, end);
  assert.equal(/isYouTubeConnectEnabled\s*\(/.test(fn), false);
  assert.equal(/redirectCreator\([\s\S]*youtube_connect_disabled/.test(fn), false);
});

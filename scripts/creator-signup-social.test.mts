/**
 * Creator signup OAuth autofill helpers — pure (no network).
 */
import assert from "node:assert/strict";
import test from "node:test";

const {
  buildCreatorSignupReturnTo,
  stripCreatorSignupSocialQueryParams,
  signupInsightsAudienceMode,
  applyCreatorSignupPrefill,
  applyAllCreatorSignupPrefills,
  mergeOauthAccountEntry,
  otherConnectablePlatform,
  connectedPlatformsFromPending,
  serializeCreatorSignupDraft,
  parseCreatorSignupDraft,
  primaryConnectedUsername,
  removeCreatorSignupPrefills,
  CREATOR_SIGNUP_QUERY,
  CREATOR_SIGNUP_INFLUENCER_VALUE,
} = await import("../lib/social/creatorSignupPrefill.ts");

const {
  isAllowedPendingAvatarHost,
  isAllowedPendingAvatarUrl,
  PENDING_AVATAR_MAX_BYTES,
} = await import("../lib/social/pendingAvatarHosts.ts");

const {
  shouldTrustInstagramOauthAudience,
  instagramOauthAudienceInsightsResult,
} = await import("../lib/social/approveNewSocialVerified.ts");

test("buildCreatorSignupReturnTo opens influencer signup on / and /en", () => {
  assert.equal(
    buildCreatorSignupReturnTo(),
    `/?${CREATOR_SIGNUP_QUERY}=${CREATOR_SIGNUP_INFLUENCER_VALUE}`
  );
  assert.equal(
    buildCreatorSignupReturnTo({ pathname: "/en", search: "?foo=1" }),
    `/en?foo=1&${CREATOR_SIGNUP_QUERY}=${CREATOR_SIGNUP_INFLUENCER_VALUE}`
  );
  assert.doesNotMatch(
    buildCreatorSignupReturnTo({
      pathname: "/",
      search: "?social=ok&platform=instagram&reason=failed",
    }),
    /social=/
  );
});

test("stripCreatorSignupSocialQueryParams keeps signup flag", () => {
  assert.equal(
    stripCreatorSignupSocialQueryParams(
      "?signup=influencer&social=ok&platform=tiktok&reason=denied"
    ),
    "?signup=influencer"
  );
});

test("signupInsightsAudienceMode modes", () => {
  assert.equal(signupInsightsAudienceMode({}), "manual");
  assert.equal(
    signupInsightsAudienceMode({
      tiktok: {
        platform: "tiktok",
        username: "tt",
        followers: 10,
      },
    }),
    "oauth_optional_screenshots"
  );
  assert.equal(
    signupInsightsAudienceMode({
      instagram: {
        platform: "instagram",
        username: "ig",
        followers: 10,
      },
    }),
    "oauth_optional_screenshots"
  );
  assert.equal(
    signupInsightsAudienceMode({
      instagram: {
        platform: "instagram",
        username: "ig",
        audience: { malePercent: 40, femalePercent: 60, topAge: "18-24" },
      },
    }),
    "instagram_audience_verified"
  );
});

test("applyCreatorSignupPrefill fills empty fields and locks account", () => {
  const base = {
    displayName: "",
    bio: "keep me",
    malePercent: "",
    femalePercent: "",
    topAge: "",
    audienceNoAccess: false,
    accounts: [
      { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" },
    ],
  };
  const next = applyCreatorSignupPrefill(base, {
    platform: "instagram",
    username: "maria",
    displayName: "Maria",
    bio: "from ig",
    followers: 1200,
    audience: { malePercent: 35, femalePercent: 65, topAge: "25-34" },
  });
  assert.equal(next.displayName, "Maria");
  assert.equal(next.bio, "keep me");
  assert.equal(next.malePercent, "35");
  assert.equal(next.femalePercent, "65");
  assert.equal(next.topAge, "25-34");
  assert.equal(next.accounts.length, 1);
  assert.equal(next.accounts[0]!.username, "maria");
  assert.equal(next.accounts[0]!.followers, "1200");
  assert.equal(next.accounts[0]!.oauth_connected, true);
});

test("second platform prefill only fills empty + adds its account", () => {
  const afterIg = applyCreatorSignupPrefill(
    {
      displayName: "Maria",
      bio: "bio",
      malePercent: "40",
      femalePercent: "60",
      topAge: "18-24",
      audienceNoAccess: false,
      accounts: [
        {
          platform: "Instagram",
          username: "maria",
          followers: "100",
          oauth_connected: true,
        },
      ],
    },
    {
      platform: "tiktok",
      username: "maria_tt",
      displayName: "Other Name",
      bio: "tt bio",
      followers: 5000,
    }
  );
  assert.equal(afterIg.displayName, "Maria");
  assert.equal(afterIg.bio, "bio");
  assert.equal(afterIg.accounts.length, 2);
  assert.equal(afterIg.accounts[1]!.platform, "TikTok");
  assert.equal(afterIg.accounts[1]!.username, "maria_tt");
  assert.equal(afterIg.accounts[1]!.followers, "5000");
  assert.equal(afterIg.accounts[1]!.oauth_connected, true);
});

test("applyAllCreatorSignupPrefills merges both platforms", () => {
  const out = applyAllCreatorSignupPrefills(
    {
      displayName: "",
      bio: "",
      malePercent: "",
      femalePercent: "",
      topAge: "",
      audienceNoAccess: false,
      accounts: [
        { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" },
      ],
    },
    {
      instagram: { platform: "instagram", username: "ig_user", displayName: "Ig Name", followers: 1 },
      tiktok: { platform: "tiktok", username: "tt_user", followers: 2 },
    }
  );
  assert.equal(out.displayName, "Ig Name");
  assert.equal(connectedPlatformsFromPending({
    instagram: { platform: "instagram", username: "ig_user" },
    tiktok: { platform: "tiktok", username: "tt_user" },
  }).length, 2);
  assert.equal(otherConnectablePlatform(["instagram"]), "tiktok");
  assert.equal(otherConnectablePlatform(["instagram", "tiktok"]), null);
  assert.deepEqual(primaryConnectedUsername({
    instagram: { platform: "instagram", username: "@ig" },
  }), { platform: "instagram", username: "ig" });
});

test("mergeOauthAccountEntry updates existing platform row", () => {
  const merged = mergeOauthAccountEntry(
    [
      { platform: "Instagram", username: "old", followers: "1" },
      { platform: "YouTube", username: "yt", followers: "" },
    ],
    { platform: "instagram", username: "new", followers: 99 }
  );
  assert.equal(merged[0]!.username, "new");
  assert.equal(merged[0]!.oauth_connected, true);
  assert.equal(merged[1]!.username, "yt");
});

test("signup draft serialize never keeps password keys", () => {
  const raw = serializeCreatorSignupDraft({
    v: 1,
    displayName: "A",
    email: "a@b.com",
  });
  const parsed = parseCreatorSignupDraft(raw);
  assert.ok(parsed);
  assert.equal(parsed!.displayName, "A");
  assert.equal(parseCreatorSignupDraft("{not json"), null);
});

test("pending avatar host allowlist", () => {
  assert.equal(isAllowedPendingAvatarHost("scontent.cdninstagram.com"), true);
  assert.equal(isAllowedPendingAvatarHost("scontent-atl3-1.xx.fbcdn.net"), true);
  assert.equal(isAllowedPendingAvatarHost("p16.tiktokcdn.com"), true);
  assert.equal(isAllowedPendingAvatarHost("evil-cdninstagram.com.attacker.net"), false);
  assert.equal(isAllowedPendingAvatarHost("img.youtube.com"), false);
  assert.equal(
    isAllowedPendingAvatarUrl("https://scontent.cdninstagram.com/v/t51.2885-19/x.jpg"),
    true
  );
  assert.equal(isAllowedPendingAvatarUrl("http://scontent.cdninstagram.com/x.jpg"), false);
  assert.equal(isAllowedPendingAvatarUrl("https://evil.example/x.jpg"), false);
  assert.ok(PENDING_AVATAR_MAX_BYTES >= 1024 * 1024);
});

test("approval trusts Instagram OAuth audience and skips insights vision path", () => {
  assert.equal(
    shouldTrustInstagramOauthAudience({
      hasActiveInstagramConnection: true,
      audience_male_percent: 40,
      audience_female_percent: 60,
      audience_top_age: "18-24",
    }),
    true
  );
  assert.equal(
    shouldTrustInstagramOauthAudience({
      hasActiveInstagramConnection: true,
      audience_male_percent: 40,
      audience_female_percent: 60,
      audience_top_age: "no_access",
    }),
    false
  );
  assert.equal(
    shouldTrustInstagramOauthAudience({
      hasActiveInstagramConnection: false,
      audience_male_percent: 40,
      audience_female_percent: 60,
      audience_top_age: "18-24",
    }),
    false
  );
  const result = instagramOauthAudienceInsightsResult();
  assert.equal(result.analytics_verified, true);
  assert.equal(result.passed, true);
  assert.equal(result.note, null);
});

test("removeCreatorSignupPrefills drops TikTok oauth row and prefilled name/bio", () => {
  const pending = {
    tiktok: { platform: "tiktok" as const, username: "influo.gr", displayName: "Influo.gr", bio: "tt bio", followers: 50 },
  };
  const applied = applyAllCreatorSignupPrefills(
    {
      displayName: "",
      bio: "",
      malePercent: "",
      femalePercent: "",
      topAge: "",
      audienceNoAccess: false,
      accounts: [
        { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" },
      ],
    },
    pending
  );
  const cleaned = removeCreatorSignupPrefills(applied, pending);
  assert.equal(cleaned.displayName, "");
  assert.equal(cleaned.bio, "");
  assert.deepEqual(cleaned.accounts, [
    { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" },
  ]);
});

test("removeCreatorSignupPrefills keeps user-edited name/bio and manual rows", () => {
  const pending = {
    instagram: {
      platform: "instagram" as const,
      username: "ig_user",
      displayName: "Ig Name",
      bio: "ig bio",
      followers: 10,
      audience: { malePercent: 35, femalePercent: 65, topAge: "25-34" },
    },
  };
  const cleaned = removeCreatorSignupPrefills(
    {
      displayName: "My own name",
      bio: "ig bio",
      malePercent: "35",
      femalePercent: "50",
      topAge: "25-34",
      audienceNoAccess: false,
      accounts: [
        { platform: "Instagram", username: "ig_user", followers: "10", oauth_connected: true },
        { platform: "TikTok", username: "manual_tt", followers: "5" },
      ],
    },
    pending
  );
  assert.equal(cleaned.displayName, "My own name");
  assert.equal(cleaned.bio, "");
  assert.equal(cleaned.malePercent, "");
  assert.equal(cleaned.femalePercent, "50");
  assert.equal(cleaned.topAge, "");
  assert.deepEqual(cleaned.accounts, [{ platform: "TikTok", username: "manual_tt", followers: "5" }]);
});

test("removeCreatorSignupPrefills also drops a stale row whose oauth flag was stripped", () => {
  const cleaned = removeCreatorSignupPrefills(
    {
      displayName: "",
      bio: "",
      malePercent: "",
      femalePercent: "",
      topAge: "",
      audienceNoAccess: false,
      accounts: [{ platform: "TikTok", username: "influo.gr", followers: "50" }],
    },
    { tiktok: { platform: "tiktok", username: "influo.gr", followers: 50 } }
  );
  assert.equal(cleaned.accounts.length, 1);
  assert.equal(cleaned.accounts[0]!.platform, "Instagram");
  assert.equal(cleaned.accounts[0]!.username, "");
});

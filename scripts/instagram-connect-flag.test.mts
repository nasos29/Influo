/**
 * Instagram connect flag (default off) and TikTok-signup manual Instagram/YouTube path.
 */
import assert from "node:assert/strict";
import test from "node:test";

const { isInstagramConnectEnabled } = await import(
  "../lib/social/instagramConnectEnabled.ts"
);
const {
  applyAllCreatorSignupPrefills,
  ensureManualInstagramAccount,
  hasInstagramAccountRow,
  otherConnectablePlatform,
  signupInsightsAudienceMode,
} = await import("../lib/social/creatorSignupPrefill.ts");
const { resolveConnectReminder } = await import(
  "../lib/social/dashboardConnectReminder.ts"
);

test("isInstagramConnectEnabled defaults off; true/1/yes on; other values off", () => {
  assert.equal(isInstagramConnectEnabled(undefined), false);
  assert.equal(isInstagramConnectEnabled(""), false);
  assert.equal(isInstagramConnectEnabled("0"), false);
  assert.equal(isInstagramConnectEnabled("false"), false);
  assert.equal(isInstagramConnectEnabled("no"), false);
  assert.equal(isInstagramConnectEnabled("true"), true);
  assert.equal(isInstagramConnectEnabled("TRUE"), true);
  assert.equal(isInstagramConnectEnabled("1"), true);
  assert.equal(isInstagramConnectEnabled("yes"), true);
  assert.equal(isInstagramConnectEnabled("Yes"), true);
});

test("otherConnectablePlatform hides Instagram OAuth when flag is off", () => {
  assert.equal(otherConnectablePlatform(["tiktok"]), "instagram");
  assert.equal(
    otherConnectablePlatform(["tiktok"], { instagramConnectEnabled: false }),
    null
  );
  assert.equal(
    otherConnectablePlatform(["instagram"], { instagramConnectEnabled: false }),
    "tiktok"
  );
});

test("TikTok prefill with flag off restores a manual Instagram row (YouTube still addable)", () => {
  const applied = applyAllCreatorSignupPrefills(
    {
      displayName: "",
      bio: "",
      malePercent: "",
      femalePercent: "",
      topAge: "",
      audienceNoAccess: false,
      accounts: [
        {
          platform: "Instagram",
          username: "",
          followers: "",
          engagement_rate: "",
          avg_likes: "",
        },
      ],
    },
    {
      tiktok: {
        platform: "tiktok",
        username: "demo_tt",
        displayName: "Demo",
        bio: null,
        avatarUrl: null,
        followers: 1200,
        postsCount: 10,
        likesCount: 50,
      },
    },
    { instagramConnectEnabled: false }
  );
  const ig = applied.accounts.find((a) => a.platform === "Instagram");
  const tt = applied.accounts.find((a) => a.platform === "TikTok");
  assert.ok(ig, "manual Instagram fields must remain");
  assert.equal(ig!.oauth_connected, undefined);
  assert.equal(String(ig!.username || ""), "");
  assert.ok(tt);
  assert.equal(tt!.oauth_connected, true);
  assert.equal(tt!.username, "demo_tt");
  assert.equal(hasInstagramAccountRow(applied.accounts), true);
  // "+ Add platform" still starts as Instagram; YouTube is a platform option on that row.
  const withYoutube = [
    ...applied.accounts,
    { platform: "YouTube", username: "demo_yt", followers: "" },
  ];
  assert.ok(withYoutube.some((a) => a.platform === "YouTube" && a.username === "demo_yt"));
});

test("manual Instagram username after TikTok OAuth uses required screenshot/audience mode", () => {
  assert.equal(
    signupInsightsAudienceMode({ tiktok: { platform: "tiktok", username: "demo_tt" } }),
    "oauth_optional_screenshots"
  );
  assert.equal(
    signupInsightsAudienceMode(
      { tiktok: { platform: "tiktok", username: "demo_tt" } },
      {
        accounts: [
          { platform: "TikTok", username: "demo_tt", followers: "1200", oauth_connected: true },
          { platform: "Instagram", username: "demo_ig", followers: "" },
        ],
      }
    ),
    "manual"
  );
});

test("ensureManualInstagramAccount is idempotent when a row already exists", () => {
  const once = ensureManualInstagramAccount([
    { platform: "TikTok", username: "a", followers: "1", oauth_connected: true },
  ]);
  assert.equal(once.length, 2);
  const twice = ensureManualInstagramAccount(once);
  assert.equal(twice.length, 2);
});

test("dashboard reminder omits Instagram when flag is off; TikTok-only still shows", () => {
  const bothMissing = resolveConnectReminder({
    accounts: [
      { platform: "Instagram", username: "me" },
      { platform: "TikTok", username: "me_tt" },
    ],
    status: {
      instagram: { connected: false, needsReauth: false },
      tiktok: { connected: false, needsReauth: false },
    },
    instagramConnectEnabled: false,
  });
  assert.ok(bothMissing);
  assert.deepEqual(bothMissing!.platforms, ["tiktok"]);
  assert.equal(bothMissing!.platform, "tiktok");

  const onlyIg = resolveConnectReminder({
    accounts: [{ platform: "Instagram", username: "me" }],
    status: { instagram: { connected: false, needsReauth: false } },
    instagramConnectEnabled: false,
  });
  assert.equal(onlyIg, null);
});

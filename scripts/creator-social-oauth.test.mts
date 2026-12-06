/**
 * Creator Instagram/TikTok OAuth foundation — pure helpers + crypto (no network).
 */
import assert from "node:assert/strict";
import test from "node:test";

process.env.SOCIAL_TOKEN_ENCRYPTION_KEY =
  process.env.SOCIAL_TOKEN_ENCRYPTION_KEY ||
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.SOCIAL_OAUTH_STATE_SECRET =
  process.env.SOCIAL_OAUTH_STATE_SECRET || "test-state-secret-at-least-32-chars!!";
process.env.META_APP_ID = process.env.META_APP_ID || "1085701814491082";
process.env.META_IG_CONFIG_ID = process.env.META_IG_CONFIG_ID || "1647951953401160";
process.env.META_IG_REDIRECT_URI =
  process.env.META_IG_REDIRECT_URI || "https://www.influo.gr/api/social/instagram/callback";
process.env.META_IG_TEST_INFLUENCER_ID = process.env.META_IG_TEST_INFLUENCER_ID || "ig-admin-test-uuid";
process.env.TIKTOK_CLIENT_KEY = process.env.TIKTOK_CLIENT_KEY || "tt_client_key_test";
process.env.TIKTOK_CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET || "tt_client_secret_test";
process.env.TIKTOK_REDIRECT_URI =
  process.env.TIKTOK_REDIRECT_URI || "https://www.influo.gr/api/social/tiktok/callback";
process.env.TIKTOK_TEST_INFLUENCER_ID =
  process.env.TIKTOK_TEST_INFLUENCER_ID || "tt-admin-test-uuid";

const { signOAuthState, verifyOAuthState, encryptSecret, decryptSecret } = await import(
  "../lib/social/tokenCrypto.ts"
);
const {
  evaluateAdminIgCallbackOwnership,
  evaluateAdminIgConnectAccess,
} = await import("../lib/social/instagramAdminConfig.ts");
const {
  evaluateAdminTtCallbackOwnership,
  ADMIN_TT_OAUTH_PURPOSE,
} = await import("../lib/social/tiktokAdminConfig.ts");
const {
  evaluateCreatorStartAccess,
  isSafeReturnTo,
  resolveCreatorReturnTo,
  isCreatorOAuthPurpose,
  isAlreadyLinkedToOther,
  patchAccountsForOauthConnect,
  patchAccountsForOauthDisconnect,
  buildCreatorCallbackUrl,
  DEFAULT_CREATOR_CONNECT_RETURN_TO,
  DEFAULT_CREATOR_SIGNUP_RETURN_TO,
  CREATOR_CONNECT_PURPOSE,
  CREATOR_SIGNUP_PURPOSE,
} = await import("../lib/social/creatorOAuth.ts");
const {
  encryptPendingPayload,
  decryptPendingPayload,
  publicPrefillFromPending,
  prefillContainsSecrets,
  encodePendingCookieValue,
  PENDING_COOKIE_SOFT_MAX_BYTES,
} = await import("../lib/social/creatorPending.ts");
const {
  summarizeFollowerDemographics,
  summarizeAgeDemographics,
  summarizeGenderDemographics,
} = await import("../lib/social/demographicsSummary.ts");
const { validateAudienceInput } = await import("../lib/audience.ts");
const { buildUnifiedAuthorizeUrl } = await import("../lib/social/instagramUnified.ts");
const { buildTikTokAuthorizeUrl } = await import("../lib/social/tiktokUnified.ts");

test("purpose dispatch: admin IG ownership unchanged for creator purposes", () => {
  assert.equal(
    evaluateAdminIgCallbackOwnership({
      purpose: CREATOR_CONNECT_PURPOSE,
      stateInfluencerId: "ig-admin-test-uuid",
      testInfluencerId: "ig-admin-test-uuid",
      stateUidIsAdmin: true,
    }).ok,
    false
  );
  assert.equal(
    evaluateAdminIgCallbackOwnership({
      purpose: "admin_ig_test",
      stateInfluencerId: "ig-admin-test-uuid",
      testInfluencerId: "ig-admin-test-uuid",
      stateUidIsAdmin: true,
    }).ok,
    true
  );
  assert.equal(
    evaluateAdminIgConnectAccess({
      hasUser: true,
      isAdmin: false,
      testInfluencerId: "ig-admin-test-uuid",
    }).status,
    403
  );
});

test("purpose dispatch: admin TT ownership rejects creator purposes", () => {
  assert.equal(
    evaluateAdminTtCallbackOwnership({
      purpose: CREATOR_SIGNUP_PURPOSE,
      stateInfluencerId: "tt-admin-test-uuid",
      testInfluencerId: "tt-admin-test-uuid",
      stateUidIsAdmin: true,
    }).ok,
    false
  );
  assert.equal(
    evaluateAdminTtCallbackOwnership({
      purpose: ADMIN_TT_OAUTH_PURPOSE,
      stateInfluencerId: "tt-admin-test-uuid",
      testInfluencerId: "tt-admin-test-uuid",
      stateUidIsAdmin: true,
    }).ok,
    true
  );
});

test("creator OAuth state purposes sign/verify with returnTo", () => {
  const connect = signOAuthState({
    influencerId: "inf-uuid",
    uid: "inf-uuid",
    purpose: CREATOR_CONNECT_PURPOSE,
    returnTo: "/dashboard/profile",
  });
  const parsedConnect = verifyOAuthState(connect);
  assert.ok(parsedConnect);
  assert.equal(parsedConnect!.purpose, CREATOR_CONNECT_PURPOSE);
  assert.equal(parsedConnect!.returnTo, "/dashboard/profile");
  assert.equal(isCreatorOAuthPurpose(parsedConnect!.purpose), true);

  const signup = signOAuthState({
    influencerId: "",
    uid: "",
    purpose: CREATOR_SIGNUP_PURPOSE,
    returnTo: "/?signup=influencer",
  });
  const parsedSignup = verifyOAuthState(signup);
  assert.ok(parsedSignup);
  assert.equal(parsedSignup!.purpose, CREATOR_SIGNUP_PURPOSE);
  assert.equal(parsedSignup!.influencerId, "");
  assert.equal(parsedSignup!.uid, "");
});

test("returnTo validation: same-site relative only", () => {
  assert.equal(isSafeReturnTo("/dashboard"), true);
  assert.equal(isSafeReturnTo("/?signup=influencer"), true);
  assert.equal(isSafeReturnTo("/en/dashboard?tab=social"), true);
  assert.equal(isSafeReturnTo("//evil.com"), false);
  assert.equal(isSafeReturnTo("https://evil.com"), false);
  assert.equal(isSafeReturnTo("http://evil.com/x"), false);
  assert.equal(isSafeReturnTo("dashboard"), false);
  assert.equal(isSafeReturnTo("/\\evil"), false);
  assert.equal(isSafeReturnTo(""), false);
  assert.equal(isSafeReturnTo(null), false);

  assert.equal(resolveCreatorReturnTo("connect", null), DEFAULT_CREATOR_CONNECT_RETURN_TO);
  assert.equal(resolveCreatorReturnTo("signup", undefined), DEFAULT_CREATOR_SIGNUP_RETURN_TO);
  assert.equal(resolveCreatorReturnTo("connect", "//evil"), DEFAULT_CREATOR_CONNECT_RETURN_TO);
  assert.equal(resolveCreatorReturnTo("signup", "/custom"), "/custom");
});

test("creator start auth gating", () => {
  assert.equal(
    evaluateCreatorStartAccess({ mode: "signup", hasUser: false, hasInfluencerRow: false }).status,
    200
  );
  assert.equal(
    evaluateCreatorStartAccess({ mode: "connect", hasUser: false, hasInfluencerRow: false }).status,
    401
  );
  assert.equal(
    evaluateCreatorStartAccess({ mode: "connect", hasUser: true, hasInfluencerRow: false }).status,
    404
  );
  assert.equal(
    evaluateCreatorStartAccess({ mode: "connect", hasUser: true, hasInfluencerRow: true }).status,
    200
  );
  assert.equal(
    evaluateCreatorStartAccess({ mode: "nope", hasUser: true, hasInfluencerRow: true }).status,
    400
  );
});

test("personal_account and already_linked mapping helpers", () => {
  // personal_account ≡ empty assigned_instagram_accounts (handled in callback); helper covered via empty list check.
  assert.equal(isAlreadyLinkedToOther([], "self"), false);
  assert.equal(
    isAlreadyLinkedToOther([{ influencer_id: "self", is_active: true }], "self"),
    false
  );
  assert.equal(
    isAlreadyLinkedToOther([{ influencer_id: "other", is_active: true }], "self"),
    true
  );
  assert.equal(
    isAlreadyLinkedToOther([{ influencer_id: "other", is_active: false }], "self"),
    false
  );
  // signup: any active link is already_linked
  assert.equal(
    isAlreadyLinkedToOther([{ influencer_id: "anyone", is_active: true }], null),
    true
  );
});

test("accounts patch sets oauth_connected without touching other entries", () => {
  const accounts = [
    { platform: "Instagram", username: "old_ig", followers: "1000" },
    { platform: "YouTube", username: "@yt", followers: "50" },
  ];
  const next = patchAccountsForOauthConnect(accounts, "instagram", "official_ig");
  assert.equal(next.length, 2);
  assert.equal(next[0]!.username, "official_ig");
  assert.equal(next[0]!.oauth_connected, true);
  assert.equal(next[0]!.followers, "1000");
  assert.equal(next[1]!.username, "@yt");
  assert.equal((next[1] as { oauth_connected?: boolean }).oauth_connected, undefined);

  const withTt = patchAccountsForOauthConnect(next, "tiktok", "tt_user");
  assert.equal(withTt.length, 3);
  assert.equal(withTt[2]!.platform, "TikTok");
  assert.equal(withTt[2]!.oauth_connected, true);

  const cleared = patchAccountsForOauthDisconnect(withTt, "instagram");
  assert.equal("oauth_connected" in cleared[0]!, false);
  assert.equal(cleared[0]!.username, "official_ig");
  assert.equal(cleared[2]!.oauth_connected, true);
});

test("pending cookie encrypts secrets; public prefill never contains tokens", () => {
  const accessToken = "IGAA.super.secret.access.token.value";
  const refreshToken = "rft.super.secret.refresh";
  const payload = {
    v: 1 as const,
    platform: "instagram" as const,
    accessToken,
    refreshToken,
    tokenExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    igUserId: "17841400000000000",
    prefill: {
      platform: "instagram" as const,
      username: "creator_handle",
      displayName: "Creator",
      bio: "hello",
      avatarUrl: "https://cdn.example/a.jpg",
      followers: 1200,
      postsCount: 40,
      audience: { malePercent: 40, femalePercent: 60, topAge: "18-24" },
    },
    createdAt: new Date().toISOString(),
  };

  const enc = encryptPendingPayload(payload);
  assert.notEqual(enc, accessToken);
  assert.equal(enc.includes(accessToken), false);
  assert.equal(enc.includes(refreshToken), false);

  const roundtrip = decryptPendingPayload(enc);
  assert.ok(roundtrip);
  assert.equal(roundtrip!.accessToken, accessToken);

  const pub = publicPrefillFromPending(roundtrip!);
  assert.equal(pub.username, "creator_handle");
  assert.equal(pub.audience?.topAge, "18-24");
  assert.equal(prefillContainsSecrets(pub), false);
  const pubJson = JSON.stringify(pub);
  assert.equal(pubJson.includes(accessToken), false);
  assert.equal(pubJson.includes("accessToken"), false);
  assert.equal(pubJson.includes(refreshToken), false);

  const encoded = encodePendingCookieValue(payload);
  assert.equal(encoded.ok, true);
  if (encoded.ok) {
    assert.ok(encoded.bytes < PENDING_COOKIE_SOFT_MAX_BYTES);
  }

  // Tampered cookie fails closed (flip a ciphertext hex nibble — trailing junk is ignored by Buffer.from hex)
  const parts = enc.split(":");
  assert.equal(parts.length, 3);
  const cipher = parts[2]!;
  const flipped = (cipher[0] === "0" ? "1" : "0") + cipher.slice(1);
  assert.equal(decryptPendingPayload(`${parts[0]}:${parts[1]}:${flipped}`), null);
  assert.equal(decryptPendingPayload("not-encrypted"), null);
});

test("demographics summary maps age/gender into validateAudienceInput shape", () => {
  const ageRaw = {
    data: [
      {
        total_value: {
          breakdowns: [
            {
              dimension_keys: ["timeframe", "age"],
              results: [
                { dimension_values: ["last_90_days", "13-17"], value: 10 },
                { dimension_values: ["last_90_days", "18-24"], value: 500 },
                { dimension_values: ["last_90_days", "25-34"], value: 200 },
              ],
            },
          ],
        },
      },
    ],
  };
  const genderRaw = {
    data: [
      {
        total_value: {
          breakdowns: [
            {
              dimension_keys: ["timeframe", "gender"],
              results: [
                { dimension_values: ["last_90_days", "F"], value: 600 },
                { dimension_values: ["last_90_days", "M"], value: 400 },
                { dimension_values: ["last_90_days", "U"], value: 50 },
              ],
            },
          ],
        },
      },
    ],
  };

  assert.equal(summarizeAgeDemographics(ageRaw), "18-24");
  const gender = summarizeGenderDemographics(genderRaw);
  assert.ok(gender);
  assert.equal(gender!.malePercent + gender!.femalePercent, 100);
  assert.equal(gender!.malePercent, 40);
  assert.equal(gender!.femalePercent, 60);

  const summary = summarizeFollowerDemographics(ageRaw, genderRaw);
  assert.ok(summary);
  const validated = validateAudienceInput(
    {
      noAccess: false,
      male: String(summary!.malePercent),
      female: String(summary!.femalePercent),
      topAge: summary!.topAge,
    },
    "en"
  );
  assert.equal(validated.ok, true);
  if (validated.ok) {
    assert.equal(validated.payload.audience_top_age, "18-24");
    assert.equal(validated.payload.audience_male_percent, 40);
    assert.equal(validated.payload.audience_female_percent, 60);
  }
});

test("creator authorize URLs reuse existing builders / redirect URIs", () => {
  const igState = signOAuthState({
    influencerId: "inf",
    uid: "inf",
    purpose: CREATOR_CONNECT_PURPOSE,
  });
  const igUrl = buildUnifiedAuthorizeUrl(igState);
  assert.match(igUrl, /facebook\.com\/.*\/dialog\/oauth/);
  assert.match(igUrl, /config_id=/);
  assert.match(igUrl, /redirect_uri=.*instagram%2Fcallback/);

  const ttState = signOAuthState({
    influencerId: "",
    uid: "",
    purpose: CREATOR_SIGNUP_PURPOSE,
  });
  const ttUrl = buildTikTokAuthorizeUrl(ttState);
  assert.match(ttUrl, /tiktok\.com\/v2\/auth\/authorize/);
  assert.match(ttUrl, /redirect_uri=.*tiktok%2Fcallback/);
});

test("creator callback redirect query never includes tokens", () => {
  const url = buildCreatorCallbackUrl("/dashboard", {
    social: "ok",
    platform: "instagram",
  });
  assert.match(url, /social=ok/);
  assert.match(url, /platform=instagram/);
  assert.doesNotMatch(url, /access_token|code=|token=/i);

  const errUrl = buildCreatorCallbackUrl("/?signup=influencer", {
    social: "error",
    platform: "tiktok",
    reason: "personal_account",
  });
  assert.match(errUrl, /social=error/);
  assert.match(errUrl, /reason=personal_account/);
  assert.doesNotMatch(errUrl, /access_token|IGAA|rft\./i);
});

test("encryptSecret still roundtrips (regression)", () => {
  const plain = "creator-token-value";
  assert.equal(decryptSecret(encryptSecret(plain)), plain);
});

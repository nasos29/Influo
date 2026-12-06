/**
 * Creator connect UI helpers — pure (no network).
 */
import assert from "node:assert/strict";
import test from "node:test";

const {
  buildCreatorConnectReturnTo,
  parseCreatorSocialReturn,
  shouldOpenCreatorPlatformsEdit,
  stripCreatorSocialQueryParams,
  creatorConnectPathAfterSocialReturn,
  creatorSocialSuccessMessage,
  creatorSocialErrorMessage,
  accountIsOauthConnected,
  platformKeyFromAccountLabel,
  CREATOR_EDIT_SECTION_QUERY,
  CREATOR_EDIT_PLATFORMS_VALUE,
} = await import("../lib/social/creatorConnectUi.ts");

test("buildCreatorConnectReturnTo sets edit=platforms", () => {
  assert.equal(
    buildCreatorConnectReturnTo(),
    `/dashboard?${CREATOR_EDIT_SECTION_QUERY}=${CREATOR_EDIT_PLATFORMS_VALUE}`
  );
  assert.equal(
    buildCreatorConnectReturnTo({ pathname: "/dashboard", search: "?tab=profile" }),
    `/dashboard?tab=profile&${CREATOR_EDIT_SECTION_QUERY}=${CREATOR_EDIT_PLATFORMS_VALUE}`
  );
});

test("buildCreatorConnectReturnTo drops social callback noise", () => {
  const url = buildCreatorConnectReturnTo({
    pathname: "/dashboard",
    search: "?social=error&platform=instagram&reason=denied&tab=overview",
  });
  assert.match(url, /edit=platforms/);
  assert.doesNotMatch(url, /social=/);
  assert.doesNotMatch(url, /reason=/);
  assert.match(url, /tab=overview/);
});

test("parseCreatorSocialReturn reads ok and error", () => {
  assert.deepEqual(
    parseCreatorSocialReturn(new URLSearchParams("social=ok&platform=tiktok")),
    { social: "ok", platform: "tiktok", reason: null }
  );
  assert.deepEqual(
    parseCreatorSocialReturn(
      new URLSearchParams("social=error&platform=instagram&reason=personal_account")
    ),
    { social: "error", platform: "instagram", reason: "personal_account" }
  );
  assert.equal(parseCreatorSocialReturn(new URLSearchParams("social=ok")), null);
  assert.equal(parseCreatorSocialReturn(new URLSearchParams("")), null);
});

test("shouldOpenCreatorPlatformsEdit for edit flag or social return", () => {
  assert.equal(
    shouldOpenCreatorPlatformsEdit(new URLSearchParams("edit=platforms")),
    true
  );
  assert.equal(
    shouldOpenCreatorPlatformsEdit(
      new URLSearchParams("social=ok&platform=instagram")
    ),
    true
  );
  assert.equal(shouldOpenCreatorPlatformsEdit(new URLSearchParams("tab=profile")), false);
});

test("stripCreatorSocialQueryParams cleans callback + edit", () => {
  assert.equal(
    stripCreatorSocialQueryParams(
      "?social=ok&platform=instagram&edit=platforms&tab=profile"
    ),
    "?tab=profile"
  );
  assert.equal(
    stripCreatorSocialQueryParams("?social=error&platform=tiktok&reason=denied"),
    ""
  );
  assert.equal(
    creatorConnectPathAfterSocialReturn({
      pathname: "/dashboard",
      search: "?social=ok&platform=instagram&edit=platforms",
    }),
    "/dashboard"
  );
});

test("creatorSocialErrorMessage covers required reasons", () => {
  const personal = creatorSocialErrorMessage("personal_account", "instagram", "el");
  assert.match(personal, /επαγγελματικό/);
  assert.match(creatorSocialErrorMessage("personal_account", "instagram", "en"), /professional/i);

  assert.match(creatorSocialErrorMessage("already_linked", "tiktok", "el"), /άλλο προφίλ/);
  assert.match(creatorSocialErrorMessage("denied", "instagram", "el"), /Ακύρωσες/);
  assert.match(creatorSocialErrorMessage("failed", "tiktok", "en"), /could not be completed/i);
  assert.match(creatorSocialErrorMessage("invalid_state", "instagram", "el"), /δεν ολοκληρώθηκε/);
});

test("creatorSocialSuccessMessage is platform-specific", () => {
  assert.match(creatorSocialSuccessMessage("instagram", "el"), /Instagram/);
  assert.match(creatorSocialSuccessMessage("tiktok", "en"), /TikTok/);
});

test("account oauth helpers", () => {
  assert.equal(accountIsOauthConnected({ oauth_connected: true }), true);
  assert.equal(accountIsOauthConnected({ oauth_connected: false }), false);
  assert.equal(accountIsOauthConnected({}), false);
  assert.equal(platformKeyFromAccountLabel("Instagram"), "instagram");
  assert.equal(platformKeyFromAccountLabel("TikTok"), "tiktok");
  assert.equal(platformKeyFromAccountLabel("YouTube"), "youtube");
  assert.equal(platformKeyFromAccountLabel("Facebook"), null);
});

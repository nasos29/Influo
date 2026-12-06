/**
 * Instagram API with Instagram Login — URL builders, parsing, flag fallback, host selection.
 * Mocked fetch only; no network.
 */
import assert from "node:assert/strict";
import test from "node:test";

process.env.SOCIAL_TOKEN_ENCRYPTION_KEY =
  process.env.SOCIAL_TOKEN_ENCRYPTION_KEY ||
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
process.env.SOCIAL_OAUTH_STATE_SECRET =
  process.env.SOCIAL_OAUTH_STATE_SECRET || "test-state-secret-at-least-32-chars!!";

const {
  INSTAGRAM_LOGIN_CONFIG_MARKER,
  IG_LOGIN_SCOPES,
  IG_DEMOGRAPHICS_MIN_FOLLOWERS,
  resolveIgLoginMode,
  buildInstagramLoginAuthorizeUrl,
  buildCreatorInstagramAuthorizeUrl,
  buildUnifiedAuthorizeUrl,
  stripInstagramOAuthCode,
  isProfessionalIgAccountType,
  isInstagramLoginConnection,
  graphHostFromConfigId,
  graphBaseForHost,
  normalizeIgLoginProfile,
  exchangeInstagramLoginCodeForToken,
  exchangeInstagramLoginForLongLivedToken,
  refreshInstagramLoginToken,
  META_GRAPH_VERSION,
} = await import("../lib/social/instagramUnified.ts");

async function withEnv<T>(
  patch: Record<string, string | undefined>,
  fn: () => T | Promise<T>
): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(patch)) {
    prev[key] = process.env[key];
    const v = patch[key];
    if (v === undefined) delete process.env[key];
    else process.env[key] = v;
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(patch)) {
      const v = prev[key];
      if (v === undefined) delete process.env[key];
      else process.env[key] = v;
    }
  }
}

test("resolveIgLoginMode defaults to facebook when unset", async () => {
  await withEnv({ SOCIAL_IG_LOGIN_MODE: undefined }, () => {
    assert.equal(resolveIgLoginMode(process.env), "facebook");
  });
  await withEnv({ SOCIAL_IG_LOGIN_MODE: "facebook" }, () => {
    assert.equal(resolveIgLoginMode(process.env), "facebook");
  });
});

test("resolveIgLoginMode falls back when instagram but secrets missing", async () => {
  await withEnv(
    {
      SOCIAL_IG_LOGIN_MODE: "instagram",
      INSTAGRAM_LOGIN_APP_ID: "",
      INSTAGRAM_LOGIN_APP_SECRET: undefined,
    },
    () => {
      assert.equal(resolveIgLoginMode(process.env), "facebook");
    }
  );
});

test("resolveIgLoginMode returns instagram when id+secret present", async () => {
  await withEnv(
    {
      SOCIAL_IG_LOGIN_MODE: "instagram",
      INSTAGRAM_LOGIN_APP_ID: "ig-app-id",
      INSTAGRAM_LOGIN_APP_SECRET: "ig-app-secret",
    },
    () => {
      assert.equal(resolveIgLoginMode(process.env), "instagram");
    }
  );
});

test("Instagram Login authorize URL builders", async () => {
  await withEnv(
    {
      SOCIAL_IG_LOGIN_MODE: "instagram",
      INSTAGRAM_LOGIN_APP_ID: "990602627938098",
      INSTAGRAM_LOGIN_APP_SECRET: "secret",
      INSTAGRAM_LOGIN_REDIRECT_URI: "https://www.influo.gr/api/social/instagram/callback",
      INSTAGRAM_LOGIN_FORCE_REAUTH: undefined,
    },
    () => {
      const url = buildInstagramLoginAuthorizeUrl("state.nonce");
      assert.match(url, /^https:\/\/www\.instagram\.com\/oauth\/authorize/);
      assert.match(url, /client_id=990602627938098/);
      assert.match(url, /response_type=code/);
      assert.match(url, /enable_fb_login=false/);
      assert.doesNotMatch(url, /force_reauth=/);
      for (const scope of IG_LOGIN_SCOPES) {
        assert.match(url, new RegExp(scope));
      }
      assert.match(url, /redirect_uri=.*instagram%2Fcallback/);
      assert.match(url, /state=state\.nonce/);

      const forced = buildInstagramLoginAuthorizeUrl("s", { forceReauth: true });
      assert.match(forced, /force_reauth=true/);

      const creator = buildCreatorInstagramAuthorizeUrl("creator-state");
      assert.match(creator, /instagram\.com\/oauth\/authorize/);
      assert.doesNotMatch(creator, /facebook\.com/);
      assert.doesNotMatch(creator, /config_id=/);
    }
  );
});

test("creator authorize falls back to Facebook Unified when mode facebook", async () => {
  await withEnv(
    {
      SOCIAL_IG_LOGIN_MODE: "facebook",
      META_APP_ID: "1085701814491082",
      META_IG_CONFIG_ID: "1647951953401160",
      META_IG_REDIRECT_URI: "https://www.influo.gr/api/social/instagram/callback",
    },
    () => {
      const url = buildCreatorInstagramAuthorizeUrl("abc");
      assert.equal(url, buildUnifiedAuthorizeUrl("abc"));
      assert.match(url, /facebook\.com\/.*\/dialog\/oauth/);
      assert.match(url, /config_id=1647951953401160/);
    }
  );
});

test("stripInstagramOAuthCode removes trailing #_", () => {
  assert.equal(stripInstagramOAuthCode("AQBx-hBsH3...#_"), "AQBx-hBsH3...");
  assert.equal(stripInstagramOAuthCode("plain-code"), "plain-code");
  assert.equal(stripInstagramOAuthCode("  code#_  "), "code");
});

test("personal-account detection via account_type", () => {
  assert.equal(isProfessionalIgAccountType("BUSINESS"), true);
  assert.equal(isProfessionalIgAccountType("MEDIA_CREATOR"), true);
  assert.equal(isProfessionalIgAccountType("media_creator"), true);
  assert.equal(isProfessionalIgAccountType("PERSONAL"), false);
  assert.equal(isProfessionalIgAccountType(""), false);
  assert.equal(isProfessionalIgAccountType(null), false);
});

test("config_id marker selects graph host", () => {
  assert.equal(isInstagramLoginConnection(INSTAGRAM_LOGIN_CONFIG_MARKER), true);
  assert.equal(isInstagramLoginConnection("1647951953401160"), false);
  assert.equal(graphHostFromConfigId(INSTAGRAM_LOGIN_CONFIG_MARKER), "instagram");
  assert.equal(graphHostFromConfigId("1647951953401160"), "facebook");
  assert.equal(
    graphBaseForHost("instagram"),
    `https://graph.instagram.com/${META_GRAPH_VERSION}`
  );
  assert.equal(
    graphBaseForHost("facebook"),
    `https://graph.facebook.com/${META_GRAPH_VERSION}`
  );
  assert.equal(IG_DEMOGRAPHICS_MIN_FOLLOWERS, 100);
});

test("normalizeIgLoginProfile maps user_id to id", () => {
  const n = normalizeIgLoginProfile({
    user_id: "17841400000000000",
    username: "creator",
    account_type: "MEDIA_CREATOR",
  });
  assert.equal(n.id, "17841400000000000");
  assert.equal(n.user_id, "17841400000000000");
  assert.equal(n.username, "creator");
});

test("exchangeInstagramLoginCodeForToken strips #_ and parses data[]", async () => {
  await withEnv(
    {
      INSTAGRAM_LOGIN_APP_ID: "app-id",
      INSTAGRAM_LOGIN_APP_SECRET: "app-secret",
      INSTAGRAM_LOGIN_REDIRECT_URI: "https://www.influo.gr/api/social/instagram/callback",
    },
    async () => {
      const originalFetch = globalThis.fetch;
      let seenBody = "";
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        assert.equal(String(input), "https://api.instagram.com/oauth/access_token");
        assert.equal(init?.method, "POST");
        seenBody = String(init?.body || "");
        assert.match(seenBody, /code=AQBx-clean/);
        assert.doesNotMatch(seenBody, /#_/);
        return new Response(
          JSON.stringify({
            data: [
              {
                access_token: "IGAA_SHORT",
                user_id: "1784140001",
                permissions: "instagram_business_basic,instagram_business_manage_insights",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as typeof fetch;

      try {
        const token = await exchangeInstagramLoginCodeForToken("AQBx-clean#_");
        assert.equal(token.accessToken, "IGAA_SHORT");
        assert.equal(token.userId, "1784140001");
        assert.match(token.permissions || "", /instagram_business_basic/);
        assert.match(seenBody, /grant_type=authorization_code/);
        assert.match(seenBody, /client_id=app-id/);
        assert.match(seenBody, /client_secret=app-secret/);
      } finally {
        globalThis.fetch = originalFetch;
      }
    }
  );
});

test("long-lived exchange and refresh hit graph.instagram.com", async () => {
  await withEnv({ INSTAGRAM_LOGIN_APP_SECRET: "app-secret" }, async () => {
    const originalFetch = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = String(input);
      urls.push(u);
      assert.match(u, /graph\.instagram\.com/);
      assert.doesNotMatch(u, /graph\.facebook\.com/);
      return new Response(
        JSON.stringify({
          access_token: "IGAA_LONG",
          token_type: "bearer",
          expires_in: 5184000,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const longLived = await exchangeInstagramLoginForLongLivedToken("IGAA_SHORT");
      assert.ok(longLived);
      assert.equal(longLived!.accessToken, "IGAA_LONG");
      assert.equal(longLived!.expiresIn, 5184000);
      assert.match(urls[0] || "", /grant_type=ig_exchange_token/);
      assert.match(urls[0] || "", /client_secret=/);

      const refreshed = await refreshInstagramLoginToken("IGAA_LONG");
      assert.ok(refreshed);
      assert.equal(refreshed!.accessToken, "IGAA_LONG");
      assert.match(urls[1] || "", /refresh_access_token/);
      assert.match(urls[1] || "", /grant_type=ig_refresh_token/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

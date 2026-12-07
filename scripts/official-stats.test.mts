import assert from "node:assert/strict";
import test from "node:test";

const {
  accountHasOfficialVerifiedStats,
  computeInstagramOfficialMetrics,
  publicStatPlatformVisible,
  youtubeAccountFieldsFromStats,
  computeTikTokOfficialMetrics,
  hasOfficialVerifiedStats,
  medianNumber,
  mergeScrapeKeepingOfficialFields,
  pickOfficialTopPosts,
  shouldProtectOfficialFromScrape,
} = await import("../lib/social/officialStats.ts");

test("medianNumber", () => {
  assert.equal(medianNumber([]), null);
  assert.equal(medianNumber([3]), 3);
  assert.equal(medianNumber([1, 3, 2]), 2);
  assert.equal(medianNumber([1, 2, 3, 4]), 2.5);
});

test("Instagram ER uses median likes+comments over followers", () => {
  const stats = computeInstagramOfficialMetrics({
    followers: 10000,
    postsCount: 120,
    username: "creator",
    posts: [
      {
        url: "https://www.instagram.com/p/a/",
        type: "image",
        likes: 100,
        comments: 10,
        views: null,
        posted_at: "2026-01-01T00:00:00.000Z",
      },
      {
        url: "https://www.instagram.com/p/b/",
        type: "image",
        likes: 300,
        comments: 30,
        views: null,
        posted_at: "2026-01-02T00:00:00.000Z",
      },
      {
        url: "https://www.instagram.com/reel/c/",
        type: "video",
        likes: 200,
        comments: 20,
        views: 5000,
        posted_at: "2026-01-03T00:00:00.000Z",
      },
    ],
  });

  // medians: likes=200, comments=20 → ER = 220/10000*100 = 2.20%
  assert.equal(stats.engagement_rate, "2.20%");
  assert.equal(stats.avg_likes, "200");
  assert.equal(stats.avg_comments, "20");
  assert.equal(stats.avg_views, 5000);
  assert.equal(stats.followers, "10000");
  assert.equal(stats.posts_count, 120);
  assert.equal(stats.username, "creator");
  assert.ok(Array.isArray(stats.top_posts));
  assert.equal(stats.top_posts![0]?.url, "https://www.instagram.com/reel/c/");
});

test("TikTok ER prefers likes/views when views present", () => {
  const stats = computeTikTokOfficialMetrics({
    followers: 50000,
    postsCount: 40,
    username: "tt_creator",
    posts: [
      {
        url: "https://www.tiktok.com/@tt_creator/video/1",
        type: "video",
        likes: 1000,
        comments: 50,
        shares: 10,
        views: 20000,
        posted_at: "2026-01-01T00:00:00.000Z",
      },
      {
        url: "https://www.tiktok.com/@tt_creator/video/2",
        type: "video",
        likes: 3000,
        comments: 100,
        shares: 20,
        views: 40000,
        posted_at: "2026-01-02T00:00:00.000Z",
      },
      {
        url: "https://www.tiktok.com/@tt_creator/video/3",
        type: "video",
        likes: 2000,
        comments: 80,
        shares: 15,
        views: 30000,
        posted_at: "2026-01-03T00:00:00.000Z",
      },
    ],
  });

  // median likes=2000, median views=30000 → 6.666...% → 6.67%
  assert.equal(stats.engagement_rate, "6.67%");
  assert.equal(stats.avg_likes, "2000");
  assert.equal(stats.avg_views, 30000);
  assert.equal(stats.top_posts![0]?.url, "https://www.tiktok.com/@tt_creator/video/2");
});

test("TikTok ER falls back to (likes+comments+shares)/followers without views", () => {
  const stats = computeTikTokOfficialMetrics({
    followers: 1000,
    postsCount: 5,
    username: "noviews",
    posts: [
      {
        url: "https://www.tiktok.com/@noviews/video/1",
        type: "video",
        likes: 40,
        comments: 5,
        shares: 5,
        views: null,
        posted_at: null,
      },
      {
        url: "https://www.tiktok.com/@noviews/video/2",
        type: "video",
        likes: 60,
        comments: 5,
        shares: 5,
        views: null,
        posted_at: null,
      },
    ],
  });
  // medians 50+5+5 = 60 / 1000 * 100 = 6.00%
  assert.equal(stats.engagement_rate, "6.00%");
  assert.equal(stats.avg_views, null);
});

test("pickOfficialTopPosts caps at 6 and ranks by views then engagement", () => {
  const posts = Array.from({ length: 8 }, (_, i) => ({
    url: `https://www.instagram.com/p/${i}/`,
    type: "image" as const,
    likes: i * 10,
    comments: i,
    views: i === 7 ? 9999 : null,
    posted_at: null,
  }));
  const top = pickOfficialTopPosts(posts);
  assert.equal(top.length, 6);
  assert.equal(top[0]?.url, "https://www.instagram.com/p/7/");
});

test("merge keeps scrape-only flags and fills missing official blanks", () => {
  const existing = {
    platform: "Instagram",
    username: "official_user",
    followers: "15000",
    engagement_rate: "3.21%",
    avg_likes: "400",
    stats_source: "official",
    stats_synced_at: "2026-03-01T00:00:00.000Z",
    oauth_connected: true,
    engagement_hidden: false,
    suspected_fake_penalty: false,
  };
  const scraped = {
    followers: "14000",
    engagement_rate: "2.00%",
    avg_likes: "300",
    avg_views: 1200,
    engagement_hidden: true,
    suspected_fake_penalty: true,
    fake_follower_percent: 12,
    top_posts: [{ url: "https://www.instagram.com/p/x/", type: "image", likes: 1, comments: 0, views: null, posted_at: null }],
  };
  const merged = mergeScrapeKeepingOfficialFields(existing, scraped);
  assert.equal(merged.followers, "15000");
  assert.equal(merged.engagement_rate, "3.21%");
  assert.equal(merged.avg_likes, "400");
  assert.equal(merged.avg_views, 1200); // filled blank
  assert.equal(merged.engagement_hidden, true);
  assert.equal(merged.suspected_fake_penalty, true);
  assert.equal(merged.fake_follower_percent, 12);
  assert.equal(merged.stats_source, "official");
  assert.equal(merged.oauth_connected, true);
});

test("shouldProtectOfficialFromScrape: fresh official protected, stale overwritten", () => {
  const now = Date.parse("2026-03-10T00:00:00.000Z");
  assert.equal(
    shouldProtectOfficialFromScrape(
      {
        stats_source: "official",
        oauth_connected: true,
        stats_synced_at: "2026-03-08T00:00:00.000Z",
      },
      now
    ),
    true
  );
  assert.equal(
    shouldProtectOfficialFromScrape(
      {
        stats_source: "official",
        oauth_connected: true,
        stats_synced_at: "2026-02-01T00:00:00.000Z",
      },
      now
    ),
    false
  );
  assert.equal(
    shouldProtectOfficialFromScrape(
      {
        stats_source: "official",
        oauth_connected: false,
        stats_synced_at: "2026-03-08T00:00:00.000Z",
      },
      now
    ),
    false
  );
  assert.equal(
    shouldProtectOfficialFromScrape({
      stats_source: "scrape",
      oauth_connected: true,
      stats_synced_at: "2026-03-08T00:00:00.000Z",
    }, now),
    false
  );
});

test("badge predicate requires stats_source official and oauth_connected", () => {
  assert.equal(
    accountHasOfficialVerifiedStats({
      stats_source: "official",
      oauth_connected: true,
    }),
    true
  );
  assert.equal(
    accountHasOfficialVerifiedStats({
      stats_source: "official",
      oauth_connected: false,
    }),
    false
  );
  assert.equal(
    accountHasOfficialVerifiedStats({
      stats_source: "scrape",
      oauth_connected: true,
    }),
    false
  );
  assert.equal(
    hasOfficialVerifiedStats([
      { stats_source: "scrape", oauth_connected: true },
      { stats_source: "official", oauth_connected: true },
    ]),
    true
  );
  assert.equal(hasOfficialVerifiedStats([{ stats_source: "official" }]), false);
});

test("fetch Instagram official stats with mocked Graph responses", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    assert.doesNotMatch(url, /access_token=/i);
    if (url.includes("/insights") && url.includes("metric=views")) {
      return new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 8000 }] }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/insights")) {
      // demographics
      return new Response(
        JSON.stringify({
          data: [
            {
              total_value: {
                breakdowns: [
                  {
                    dimension_keys: ["age"],
                    results: [{ dimension_values: ["18-24"], value: 10 }],
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/media")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "m1",
              media_type: "IMAGE",
              permalink: "https://www.instagram.com/p/m1/",
              like_count: 100,
              comments_count: 10,
              timestamp: "2026-01-01T00:00:00+0000",
            },
            {
              id: "m2",
              media_type: "VIDEO",
              media_product_type: "REELS",
              permalink: "https://www.instagram.com/reel/m2/",
              like_count: 200,
              comments_count: 20,
              timestamp: "2026-01-02T00:00:00+0000",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    // profile
    return new Response(
      JSON.stringify({
        id: "ig1",
        username: "ig_creator",
        followers_count: 10000,
        media_count: 50,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const { fetchInstagramOfficialStats } = await import("../lib/social/officialStats.ts");
    const result = await fetchInstagramOfficialStats({
      igUserId: "ig1",
      accessToken: "SECRET_TOKEN_DO_NOT_LOG",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.stats.followers, "10000");
    assert.equal(result.stats.username, "ig_creator");
    assert.equal(result.stats.avg_likes, "150");
    assert.ok(calls.some((u) => u.includes("/media")));
    assert.ok(calls.every((u) => u.includes("graph.facebook.com")));
    assert.ok(calls.every((u) => !u.includes("SECRET_TOKEN")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetch Instagram official stats uses graph.instagram.com for instagram_login", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("/media")) {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        user_id: "ig1",
        username: "ig_login_user",
        account_type: "BUSINESS",
        followers_count: 50,
        media_count: 3,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const { fetchInstagramOfficialStats } = await import("../lib/social/officialStats.ts");
    const result = await fetchInstagramOfficialStats({
      igUserId: "ig1",
      accessToken: "SECRET_TOKEN_DO_NOT_LOG",
      configId: "instagram_login",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.stats.username, "ig_login_user");
    assert.equal(result.stats.audience, null); // followers < 100 → skip demographics
    assert.ok(calls.length > 0);
    assert.ok(calls.every((u) => u.includes("graph.instagram.com")));
    assert.ok(calls.every((u) => !u.includes("graph.facebook.com")));
    assert.equal(
      calls.some((u) => u.includes("/insights") && u.includes("follower_demographics")),
      false
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetch TikTok official stats with mocked Display API", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    assert.doesNotMatch(url, /access_token=/i);
    if (url.includes("/user/info")) {
      return new Response(
        JSON.stringify({
          data: {
            user: {
              username: "tt_user",
              follower_count: 20000,
              video_count: 12,
              likes_count: 90000,
            },
          },
          error: { code: "ok", message: "" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/video/list")) {
      assert.equal(init?.method, "POST");
      return new Response(
        JSON.stringify({
          data: {
            videos: [
              {
                id: "111",
                like_count: 100,
                comment_count: 10,
                share_count: 5,
                view_count: 2000,
                create_time: 1700000000,
              },
              {
                id: "222",
                like_count: 300,
                comment_count: 20,
                share_count: 8,
                view_count: 6000,
                create_time: 1700001000,
              },
            ],
            has_more: false,
          },
          error: { code: "ok", message: "" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ error: { code: "unexpected", message: url } }), {
      status: 500,
    });
  }) as typeof fetch;

  try {
    const { fetchTikTokOfficialStats } = await import("../lib/social/officialStats.ts");
    const result = await fetchTikTokOfficialStats({
      accessToken: "TT_SECRET_TOKEN",
      username: "tt_user",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.stats.followers, "20000");
    assert.equal(result.stats.username, "tt_user");
    assert.equal(result.stats.top_posts![0]?.url, "https://www.tiktok.com/@tt_user/video/222");
    // median likes 200 / median views 4000 = 5.00%
    assert.equal(result.stats.engagement_rate, "5.00%");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("public stat rows keep an official channel with 0 followers", () => {
  const official = { stats_source: "official", oauth_connected: true };
  assert.equal(publicStatPlatformVisible({ followerCount: 0, account: official }), true);
  assert.equal(publicStatPlatformVisible({ followerCount: undefined, account: official }), true);
  assert.equal(
    publicStatPlatformVisible({ followerCount: 0, account: { platform: "YouTube", followers: "0" } }),
    false
  );
  assert.equal(
    publicStatPlatformVisible({ followerCount: 1200, account: { followers: "1200" } }),
    true
  );
});

test("youtube account fields keep channel, views, videos, and analytics audience", () => {
  const fields = youtubeAccountFieldsFromStats({
    followers: "0",
    engagement_rate: "N/A",
    avg_likes: "0",
    username: "MyHandle",
    audience: { malePercent: 40, femalePercent: 60, topAge: "25-34" },
    youtube: {
      channelId: "UCxxxxxxxxxxxxxxxxxxxxxx",
      title: "My Channel",
      avatarUrl: "https://yt3.ggpht.com/avatar.jpg",
      totalViews: 0,
      countries: [{ code: "GR", percent: 55 }],
      videos: [
        {
          id: "abc123",
          url: "https://www.youtube.com/watch?v=abc123",
          title: "Hello",
          thumbnailUrl: "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
          views: 10,
        },
      ],
    },
  });
  assert.equal(fields.channel_title, "My Channel");
  assert.equal(fields.total_views, 0);
  assert.equal((fields.yt_videos as Array<{ title: string }>)[0]?.title, "Hello");
  const audience = fields.yt_audience as { male_percent: number; countries: Array<{ code: string }> };
  assert.equal(audience.male_percent, 40);
  assert.equal(audience.countries[0]?.code, "GR");
  assert.deepEqual(youtubeAccountFieldsFromStats({ followers: "1", engagement_rate: "1%", avg_likes: "1" }), {});
});

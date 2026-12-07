import assert from "node:assert/strict";
import test from "node:test";

const { officialYouTubeDashboard } = await import("../lib/social/officialYouTubeDashboard.ts");
const { toPublicProfile } = await import("../lib/publicInfluencer.ts");

const officialYouTube = {
  platform: "YouTube",
  username: "@mychannel",
  followers: "0",
  posts_count: 3,
  avg_views: 1200,
  stats_source: "official",
  oauth_connected: true,
  stats_synced_at: "2026-06-01T12:00:00.000Z",
  top_posts: [
    {
      url: "https://www.youtube.com/watch?v=abcdefghijk",
      type: "video",
      likes: 4,
      comments: 1,
      views: 90,
      posted_at: "2026-05-01T00:00:00.000Z",
    },
  ],
};

test("dashboard reads stored official YouTube stats, including 0 subscribers", () => {
  const view = officialYouTubeDashboard({
    accounts: [officialYouTube],
    profileAvatarUrl: "https://cdn.example/avatar.jpg",
    analyticsVerified: false,
    audienceMale: 70,
    audienceFemale: 30,
    audienceTopAge: "18-24",
  });
  assert.ok(view);
  assert.equal(view!.subscribers, 0);
  assert.equal(view!.avgViews, 1200);
  assert.equal(view!.videoCount, 3);
  assert.equal(view!.handle, "@mychannel");
  assert.equal(view!.videos[0]?.thumbnailUrl, "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
  assert.equal(view!.videos[0]?.url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(view!.audience, null);
  assert.equal(view!.avatarUrl, "https://cdn.example/avatar.jpg");
});

test("form-entered demographics are not shown as YouTube Analytics", () => {
  const view = officialYouTubeDashboard({
    accounts: [officialYouTube],
    analyticsVerified: false,
    audienceMale: 55,
    audienceFemale: 45,
    audienceTopAge: "25-34",
  });
  assert.equal(view!.audience, null);
});

test("YouTube Analytics audience is shown, including countries stored on the account", () => {
  const view = officialYouTubeDashboard({
    accounts: [
      {
        ...officialYouTube,
        channel_title: "My Channel",
        channel_avatar_url: "https://yt3.ggpht.com/a.jpg",
        total_views: 5000,
        yt_audience: {
          male_percent: 40,
          female_percent: 60,
          top_age: "25-34",
          countries: [{ code: "GR", percent: 70 }],
        },
      },
    ],
    analyticsVerified: true,
    audienceMale: 10,
    audienceFemale: 90,
    audienceTopAge: "18-24",
  });
  assert.equal(view!.channelName, "My Channel");
  assert.equal(view!.avatarUrl, "https://yt3.ggpht.com/a.jpg");
  assert.equal(view!.totalViews, 5000);
  assert.equal(view!.audience?.malePercent, 40);
  assert.equal(view!.audience?.topAge, "25-34");
  assert.equal(view!.audience?.countries[0]?.code, "GR");
});

test("legacy analytics_verified audience is used only for a YouTube-only official channel", () => {
  const youtubeOnly = officialYouTubeDashboard({
    accounts: [officialYouTube],
    analyticsVerified: true,
    audienceMale: 20,
    audienceFemale: 80,
    audienceTopAge: "35-44",
  });
  assert.equal(youtubeOnly!.audience?.malePercent, 20);
  assert.deepEqual(youtubeOnly!.audience?.countries, []);

  const withInstagram = officialYouTubeDashboard({
    accounts: [
      officialYouTube,
      {
        platform: "Instagram",
        username: "ig",
        followers: "1000",
        stats_source: "official",
        oauth_connected: true,
      },
    ],
    analyticsVerified: true,
    audienceMale: 20,
    audienceFemale: 80,
    audienceTopAge: "35-44",
  });
  assert.equal(withInstagram!.audience, null);
});

test("a manual YouTube row does not open the official dashboard card", () => {
  assert.equal(
    officialYouTubeDashboard({
      accounts: [{ platform: "YouTube", username: "@manual", followers: "10" }],
    }),
    null
  );
});

test("public profile keeps official flags so a 0-subscriber channel stays visible", () => {
  const payload = toPublicProfile({
    id: "70fca8a9-1111-2222-3333-444444444444",
    display_name: "Creator",
    accounts: [officialYouTube, { platform: "YouTube", username: "secret", token: "sekret" }],
  });
  const accounts = payload.accounts as Array<Record<string, unknown>>;
  assert.equal(accounts[0]?.stats_source, "official");
  assert.equal(accounts[0]?.oauth_connected, true);
  assert.equal(accounts[0]?.followers, "0");
  assert.equal(JSON.stringify(payload).includes("sekret"), false);
});

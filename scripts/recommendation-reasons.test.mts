import assert from "node:assert/strict";
import test from "node:test";
import {
  FAST_RESPONSE_REASON_MAX_HOURS,
  HIGH_ENGAGEMENT_RATE,
  MATCH_REASON_MAX,
  UNMEASURED_RESPONSE_HOURS,
  buildMatchReasons,
  placesMatch,
  recommendInfluencers,
  visibleMatchReasons,
  type InfluencerProfile,
} from "../lib/recommendations.ts";

const brand = {
  id: "brand-1",
  brand_name: "Acme",
  industry: "Fashion & Style",
  category: "Fashion & Style",
  contact_email: "brand@example.com",
  location: "Αθήνα",
  brief: "Θέλουμε UGC στα ελληνικά για Instagram.",
  campaigns: [
    { title: "Summer", budget: 200, platforms: ["instagram", "tiktok"], location: "Athens" },
  ],
};

const creator: InfluencerProfile = {
  id: "inf-1",
  display_name: "Eleni",
  category: "Fashion & Style",
  categories: ["Fashion & Style"],
  engagement_rate: { instagram: "4.2%" },
  followers_count: "12k",
  min_rate: "180",
  from_price: 80,
  location: "Athens",
  languages: ["Ελληνικά", "English"],
  skills: ["ugc", "vlogs"],
  accounts: [
    { platform: "instagram", followers: "12K" },
    { platform: "youtube", followers: "1K" },
  ],
  past_brands: ["Nike"],
  verified: true,
  auditpr_audit: {
    positives: ["Δυνατό κοινό στη μόδα"],
    whyWorkWithThem: "Δουλεύει καλά με brands μόδας.",
    brandSafe: true,
  },
};

test("athens and αθήνα are the same place", () => {
  assert.equal(placesMatch("Athens", "Αθήνα"), true);
  assert.equal(placesMatch("Athens, Greece", "Paris"), false);
});

test("reasons are specific facts and skip audit copy", () => {
  const reasons = buildMatchReasons(brand, creator, ["ugc"], "el");
  assert.equal(reasons.length, MATCH_REASON_MAX);
  assert.ok(reasons.some((line) => line.includes("Μόδα & Στυλ")));
  assert.ok(reasons.some((line) => line.includes("budget") || line.includes("Από")));
  assert.equal(reasons.some((line) => line.includes("Δυνατό κοινό")), false);
  assert.equal(reasons.some((line) => line.includes("Δουλεύει καλά")), false);
  assert.equal(reasons.some((line) => line.includes("Καλή επιλογή")), false);
  assert.equal(reasons.some((line) => line.includes("Επαληθευμένος")), false);
  assert.equal(reasons.some((line) => /έδρα/i.test(line)), false);
});

test("a price above every campaign budget is not called a fit", () => {
  const reasons = buildMatchReasons(brand, { ...creator, from_price: 500, min_rate: "500" }, [], "en");
  assert.equal(reasons.some((line) => /within/i.test(line)), false);
});

test("a price inside a campaign budget names that campaign", () => {
  const reasons = buildMatchReasons(
    brand,
    { ...creator, location: "Paris", languages: [], skills: [], engagement_rate: "0.4%", past_brands: [] },
    [],
    "en"
  );
  assert.ok(reasons.some((line) => line.includes("From 80 €") && line.includes("Summer") && line.includes("200 €")));
  assert.equal(reasons.some((line) => line.includes("Paris")), false);
  assert.equal(reasons.some((line) => /speak/i.test(line)), false);
  assert.equal(reasons.some((line) => /skill/i.test(line)), false);
});

test("language, skills, platforms and a past collaboration are stated only when true", () => {
  const together = buildMatchReasons(
    {
      ...brand,
      brand_name: "Nike",
      industry: "Food & Drink",
      category: "Food & Drink",
      brief: "Greek creators",
      location: null,
      campaigns: [],
    },
    { ...creator, location: "Paris", from_price: null, min_rate: null, engagement_rate: null, past_brands: ["Nike"] },
    ["ugc"],
    "el"
  );
  assert.equal(together.length, 2);
  assert.ok(together.some((line) => line.includes("Έχετε ήδη συνεργαστεί")));
  assert.ok(together.some((line) => line.includes("UGC")));
  assert.equal(together.some((line) => /instagram/i.test(line) && line.includes("καμπάνιες")), false);

  const spoken = buildMatchReasons(
    {
      ...brand,
      brand_name: "Other",
      industry: "Food & Drink",
      category: "Food & Drink",
      brief: "Greek creators",
      location: null,
      campaigns: [],
    },
    { ...creator, location: "Paris", from_price: null, min_rate: null, engagement_rate: null, past_brands: [], skills: [] },
    [],
    "el"
  );
  assert.ok(spoken.some((line) => line.includes("Ελληνικά")));
});

test("visibleMatchReasons drops follower-count lines and keeps two", () => {
  assert.deepEqual(
    visibleMatchReasons([
      "12K ακόλουθοι στο Instagram",
      "Same area: Athens",
      "Matching skills: UGC",
      "12K followers on Instagram",
      "Strong audience on Instagram",
    ]),
    ["Same area: Athens", "Matching skills: UGC"]
  );
});

test("recommendInfluencers does not add a follower-count reason", () => {
  const matches = recommendInfluencers(brand, [creator], { minScore: 0, lang: "en" });
  assert.equal(matches.length, 1);
  assert.ok(matches[0].reasons.length <= 2);
  assert.equal(matches[0].reasons.some((line) => /follower|audience|ακόλουθ/i.test(line)), false);
});

test("recommendInfluencers does not invent a reason when nothing matches", () => {
  const matches = recommendInfluencers(
    { id: "b", brand_name: "Other", industry: "Tech & Gadgets", category: "Tech & Gadgets", contact_email: "a@b.c" },
    [{ id: "c", display_name: "No data", category: "Food & Drink", location: "Paris" }],
    { minScore: 1, lang: "en" }
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].reasons.some((line) => /good fit|verified|value/i.test(line)), false);
  assert.equal(matches[0].reasons.some((line) => line.includes("Paris")), false);
});

const sparseBrand = {
  id: "brand-sparse",
  brand_name: "OtherCo",
  industry: "Tech & Gadgets",
  category: "Tech & Gadgets",
  contact_email: "a@b.c",
  location: null as string | null,
  brief: "",
  campaigns: [] as { title?: string; budget?: number; platforms?: string[]; location?: string }[],
};

const sparseCreator: InfluencerProfile = {
  id: "sparse",
  display_name: "Nia",
  category: "Food & Drink",
  categories: ["Food & Drink"],
  location: "Paris",
  past_brands: [],
  accounts: [],
};

function firstTwo(brandArg: typeof sparseBrand, creatorArg: InfluencerProfile, skills: string[] = [], lang: "el" | "en" = "en") {
  return buildMatchReasons(brandArg, creatorArg, skills, lang);
}

test("priority order: each level beats the next and max two reasons", () => {
  const stacked: InfluencerProfile = {
    ...sparseCreator,
    past_brands: ["OtherCo"],
    from_price: 50,
    categories: ["Tech & Gadgets"],
    category: "Tech & Gadgets",
    analytics_verified: true,
    location: "Athens",
    engagement_rate: "5%",
    completion_rate: 100,
    avg_response_time: 2,
    accounts: [{ platform: "instagram", followers: "12K" }],
    skills: ["ugc"],
    languages: ["English"],
  };
  const stackedBrand = {
    ...sparseBrand,
    location: "Athens",
    brief: "UGC in English for Instagram",
    campaigns: [{ title: "Spring", budget: 200, platforms: ["instagram"], location: "Athens" }],
  };

  const top = firstTwo(stackedBrand, stacked, ["ugc"]);
  assert.equal(top.length, MATCH_REASON_MAX);
  assert.equal(top[0], "You have worked together before");
  assert.match(top[1], /within the “Spring” budget/);

  const withoutTogether = firstTwo(stackedBrand, { ...stacked, past_brands: ["Nike"] }, ["ugc"]);
  assert.match(withoutTogether[0], /within the “Spring” budget/);
  assert.match(withoutTogether[1], /Shared categories/);

  const withoutPrice = firstTwo(
    { ...stackedBrand, campaigns: [{ title: "Spring", budget: 10, platforms: ["instagram"], location: "Athens" }] },
    { ...stacked, past_brands: ["Nike"], from_price: 50 },
    ["ugc"]
  );
  assert.match(withoutPrice[0], /Shared categories/);
  assert.match(withoutPrice[1], /Stats verified by Influo/);

  const withoutCategory = firstTwo(
    { ...stackedBrand, campaigns: [] },
    { ...stacked, past_brands: ["Nike"], from_price: null, categories: ["Food & Drink"], category: "Food & Drink" },
    ["ugc"]
  );
  assert.equal(withoutCategory[0], "Stats verified by Influo");
  assert.match(withoutCategory[1], /Same area/);

  const withoutVerified = firstTwo(
    { ...stackedBrand, campaigns: [] },
    {
      ...stacked,
      past_brands: ["Nike"],
      from_price: null,
      categories: ["Food & Drink"],
      category: "Food & Drink",
      analytics_verified: false,
    },
    ["ugc"]
  );
  assert.match(withoutVerified[0], /Same area/);
  assert.match(withoutVerified[1], /Engagement 5/);

  const withoutArea = firstTwo(
    { ...stackedBrand, location: null, campaigns: [] },
    {
      ...stacked,
      past_brands: ["Nike"],
      from_price: null,
      categories: ["Food & Drink"],
      category: "Food & Drink",
      analytics_verified: false,
      location: "Paris",
    },
    ["ugc"]
  );
  assert.match(withoutArea[0], /Engagement 5/);
  assert.equal(withoutArea[1], "Completed collaborations on Influo");

  const withoutEngagement = firstTwo(
    { ...stackedBrand, location: null, campaigns: [] },
    {
      ...stacked,
      past_brands: ["Nike"],
      from_price: null,
      categories: ["Food & Drink"],
      category: "Food & Drink",
      analytics_verified: false,
      location: "Paris",
      engagement_rate: "0.4%",
    },
    ["ugc"]
  );
  assert.equal(withoutEngagement[0], "Completed collaborations on Influo");
  assert.equal(withoutEngagement[1], "Replies quickly in chat");

  const rest = firstTwo(
    { ...stackedBrand, location: null, campaigns: [{ platforms: ["instagram"] }] },
    {
      ...stacked,
      past_brands: ["Nike"],
      from_price: null,
      categories: ["Food & Drink"],
      category: "Food & Drink",
      analytics_verified: false,
      location: "Paris",
      engagement_rate: null,
      completion_rate: null,
      avg_response_time: UNMEASURED_RESPONSE_HOURS,
    },
    ["ugc"]
  );
  assert.match(rest[0], /Instagram, like your campaigns/);
  assert.match(rest[1], /Matching skills/);
});

test("related category is priority 3 when there is no shared category", () => {
  const reasons = buildMatchReasons(
    { ...sparseBrand, campaigns: [] },
    { ...sparseCreator, categories: ["Beauty & Makeup"], category: "Beauty & Makeup" },
    [],
    "el",
    { relatedCategories: ["Beauty & Makeup", "Lifestyle"] }
  );
  assert.ok(reasons.some((line) => line.startsWith("Σχετική κατηγορία")));
});

test("engagement below the high threshold is not a reason", () => {
  const justBelow = firstTwo(sparseBrand, {
    ...sparseCreator,
    engagement_rate: `${HIGH_ENGAGEMENT_RATE - 0.1}%`,
  });
  assert.equal(justBelow.some((line) => /Engagement/i.test(line)), false);

  const atThreshold = firstTwo(sparseBrand, {
    ...sparseCreator,
    engagement_rate: `${HIGH_ENGAGEMENT_RATE}%`,
  });
  assert.ok(atThreshold.some((line) => /Engagement/i.test(line)));
});

test("unmeasured or slow response time is not a fast-reply reason", () => {
  const defaults = firstTwo(sparseBrand, { ...sparseCreator, avg_response_time: UNMEASURED_RESPONSE_HOURS });
  assert.equal(defaults.some((line) => /Replies quickly|Απαντάει γρήγορα/i.test(line)), false);

  const atCutoff = firstTwo(sparseBrand, { ...sparseCreator, avg_response_time: FAST_RESPONSE_REASON_MAX_HOURS });
  assert.equal(atCutoff.some((line) => /Replies quickly/i.test(line)), false);

  const fast = firstTwo(sparseBrand, { ...sparseCreator, avg_response_time: FAST_RESPONSE_REASON_MAX_HOURS - 1 });
  assert.ok(fast.some((line) => line === "Replies quickly in chat"));
});

test("buildMatchReasons never emits a follower-count reason", () => {
  const reasons = buildMatchReasons(
    brand,
    { ...creator, followers_count: "120000", accounts: [{ platform: "instagram", followers: "120K" }] },
    ["ugc"],
    "en"
  );
  assert.equal(reasons.length, MATCH_REASON_MAX);
  assert.equal(reasons.some((line) => /follower|audience|ακόλουθ/i.test(line)), false);
});

test("legacy verified without analytics_verified is not a stats tick", () => {
  const reasons = firstTwo(sparseBrand, { ...sparseCreator, verified: true, analytics_verified: false });
  assert.equal(reasons.some((line) => /Stats verified|Στατιστικά ελεγμένα/i.test(line)), false);
});

test("no brand target-audience reason is invented", () => {
  const reasons = firstTwo(sparseBrand, {
    ...sparseCreator,
    audience_male_percent: 80,
    audience_female_percent: 20,
    audience_top_age: "18-24",
    gender: "Female",
  });
  assert.equal(reasons.some((line) => /target audience|κοινό|gender|age|country/i.test(line)), false);
});

test("equal creators show equal scores, no artificial staircase", () => {
  const pool = ["a", "b", "c"].map((id) => ({ ...creator, id, display_name: id }));
  const matches = recommendInfluencers(brand, pool, { minScore: 0, lang: "el" });
  assert.equal(matches.length, 3);
  assert.equal(new Set(matches.map((m) => m.score)).size, 1);
});

test("stale and paused creators rank lower or not at all", () => {
  const fresh = { ...creator, id: "fresh", last_seen: new Date().toISOString() };
  const stale = {
    ...creator,
    id: "stale",
    last_seen: new Date(Date.now() - 50 * 86_400_000).toISOString(),
  };
  const paused = { ...creator, id: "paused", availability_status: "unavailable" };
  const matches = recommendInfluencers(brand, [stale, paused, fresh], { minScore: 0, lang: "el" });
  assert.deepEqual(matches.map((m) => m.influencer.id), ["fresh", "stale"]);
  assert.ok(matches[0].score > matches[1].score);
});

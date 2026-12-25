import assert from "node:assert/strict";
import test from "node:test";
import { brandProfileHash, geminiRankForClient, parseGeminiRecommendation } from "../lib/brandRecommendationGemini.ts";

const allowed = ["a", "b", "c"];

test("a ranking keeps only candidate ids and exactly two reasons in each language", () => {
  const ranking = parseGeminiRecommendation(
    {
      influencers: [
        {
          id: "a",
          reasons_el: ["Ένας", "Δύο", "Τρεις", "Τέταρτος"],
          reasons_en: ["One", "Two", "Three", "Four"],
        },
        {
          id: "missing",
          reasons_el: ["Ένας", "Δύο", "Τρεις"],
          reasons_en: ["One", "Two", "Three"],
        },
        {
          id: "b",
          reasons_el: ["Μόνο ένας"],
          reasons_en: ["Only one", "Two", "Three"],
        },
        {
          id: "c",
          reasons_el: ["Κατηγορία", "Δεξιότητα", "Πόλη"],
          reasons_en: ["Category", "Skill", "City"],
        },
      ],
    },
    allowed
  );
  assert.deepEqual(
    ranking.map((row) => row.id),
    ["a", "c"]
  );
  assert.deepEqual(ranking[0].reasonsEl, ["Ένας", "Δύο"]);
  assert.equal(ranking[0].reasonsEn.length, 2);
  assert.equal(ranking[1].reasonsEl.length, 2);
});

test("display ranking drops follower-count reasons and keeps two", () => {
  const ranking = parseGeminiRecommendation(
    {
      influencers: [
        {
          id: "a",
          reasons_el: ["Κατηγορία μόδα", "Ίδια περιοχή: Αθήνα", "12K ακόλουθοι στο Instagram"],
          reasons_en: ["Fashion category", "Same area: Athens", "12K followers on Instagram"],
        },
      ],
    },
    ["a"]
  );
  assert.equal(ranking.length, 1);
  assert.equal(ranking[0].reasonsEl.length, 2);
  const shown = geminiRankForClient(ranking[0]);
  assert.deepEqual(shown.reasons_el, ["Κατηγορία μόδα", "Ίδια περιοχή: Αθήνα"]);
  assert.deepEqual(shown.reasons_en, ["Fashion category", "Same area: Athens"]);
});

test("the brand hash changes when the profile text changes", () => {
  const base = { name: "Acme", industry: "Food", bio: "Cafe", city: "Athens", instagram: "", website: "" };
  assert.equal(brandProfileHash(base), brandProfileHash({ ...base }));
  assert.notEqual(brandProfileHash(base), brandProfileHash({ ...base, bio: "Restaurant" }));
});

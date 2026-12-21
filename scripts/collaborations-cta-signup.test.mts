import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const listing = readFileSync(path.join(ROOT, "components", "CollaborationsListingPage.tsx"), "utf8");
const signup = readFileSync(path.join(ROOT, "app", "brand", "signup", "page.tsx"), "utf8");

test("collaborations listing CTA points to brand signup, not for-brands", () => {
  assert.match(
    listing,
    /const ctaHref = lang === "en" \? "\/brand\/signup\?lang=en" : "\/brand\/signup";/
  );
  assert.doesNotMatch(listing, /for-brands/);
  assert.doesNotMatch(listing, /\/en\/for-brands/);
});

test("brand signup page honors ?lang= query param from window.location.search", () => {
  assert.match(signup, /window\.location\.search/);
  assert.doesNotMatch(signup, /useSearchParams/);
  assert.match(signup, /queryLang === "en"/);
  assert.match(signup, /queryLang === "el"/);
  assert.match(signup, /setStoredLanguage\(queryLang\)/);
  assert.match(signup, /setLang\(queryLang\)/);
});

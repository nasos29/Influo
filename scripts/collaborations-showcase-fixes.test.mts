import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const loader = readFileSync(path.join(ROOT, "lib", "loadBrandCollaborationShowcases.ts"), "utf8");
const showcase = readFileSync(
  path.join(ROOT, "components", "FeaturedCollaborationsShowcase.tsx"),
  "utf8"
);
const listing = readFileSync(path.join(ROOT, "components", "CollaborationsListingPage.tsx"), "utf8");

function extractFunction(src: string, name: string): string {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} must exist`);
  const brace = src.indexOf("{", start);
  let depth = 0;
  for (let i = brace; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}`);
}

test("decorativePhotoForBrand returns cutouts only for Athos and Music Promotion", () => {
  const fn = extractFunction(loader, "decorativePhotoForBrand");
  assert.match(fn, /isAthosBrand\(brandId, brandName\)/);
  assert.match(fn, /athosPhoto \|\| DEFAULT_HOMEPAGE_BRAND_CTA_DECORATIVE_PHOTO/);
  assert.match(fn, /isMusicPromotionBrand\(brandId, brandName\)/);
  assert.match(fn, /return MUSIC_PROMOTION_DECORATIVE_PHOTO/);
  assert.match(fn, /return "";/);
  assert.doesNotMatch(fn, /coverUrl/);
  assert.doesNotMatch(fn, /startsWith\("\/"\)/);
  assert.match(loader, /MUSIC_PROMOTION_DECORATIVE_PHOTO = "\/images\/collaborations\/music-promotion\.webp"/);
  assert.doesNotMatch(
    loader,
    /return coverUrl && coverUrl\.startsWith\("\/"\) \? coverUrl : ""/
  );
  assert.match(
    loader,
    /decorativePhotoUrl: decorativePhotoForBrand\(\s*group\.brandId,\s*group\.brandName,\s*athosPhoto\s*\)/
  );
});

test("collaboration total views copy omits Ήδη and Already", () => {
  assert.doesNotMatch(showcase, /publicViewsLead/);
  assert.doesNotMatch(showcase, /Ήδη/);
  assert.doesNotMatch(showcase, /Already/);
  assert.match(showcase, /publicViews: "προβολές"/);
  assert.match(showcase, /publicViews: "views"/);

  const totalViewsBlock = showcase.slice(showcase.indexOf("{data.totalViews != null ? ("));
  assert.match(totalViewsBlock, /<CountUp\s+value=\{data\.totalViews\}/);
  assert.match(totalViewsBlock, /\{txt\.publicViews\}/);
  assert.doesNotMatch(totalViewsBlock.slice(0, 800), /publicViewsLead/);

  assert.doesNotMatch(listing, /publicViewsLead/);
  assert.doesNotMatch(loader, /publicViewsLead/);
});

test("1-video and multi-video collaborations always show per-video views and total views", () => {
  const heroBadge = showcase.slice(showcase.indexOf("{active.publicViews != null ? ("));
  const heroBadgeBlock = heroBadge.slice(0, heroBadge.indexOf(") : null}"));
  assert.match(heroBadgeBlock, /className=\{`pointer-events-none \$\{VIEWS_BADGE_CLASS\}`\}/);
  assert.doesNotMatch(heroBadgeBlock, /HERO_IDLE_HIDE_FINE/);
  assert.doesNotMatch(heroBadgeBlock, /heroCoarseChromeHideClass/);
  assert.match(heroBadgeBlock, /formatPerVideoViews\(active\.publicViews, lang\)/);

  const thumbBadge = showcase.slice(showcase.indexOf("{card.publicViews != null ? ("));
  const thumbBadgeBlock = thumbBadge.slice(0, thumbBadge.indexOf(") : null}"));
  assert.match(thumbBadgeBlock, /className=\{`pointer-events-none \$\{VIEWS_BADGE_CLASS\}`\}/);
  assert.doesNotMatch(thumbBadgeBlock, /HERO_IDLE_HIDE_FINE/);
  assert.match(thumbBadgeBlock, /formatPerVideoViews\(card\.publicViews, lang\)/);

  assert.match(showcase, /\{data\.totalViews != null \? \(/);
  const totalViewsRender = showcase.slice(
    showcase.indexOf("{data.totalViews != null ? ("),
    showcase.indexOf("{data.totalViews != null ? (") + 400
  );
  assert.doesNotMatch(totalViewsRender, /cards\.length/);
  assert.doesNotMatch(totalViewsRender, /thumbnails\.length/);

  assert.match(loader, /const viewsSum = cards\.reduce\(/);
  assert.match(loader, /totalViews: viewsSum > 0 \? viewsSum : null/);
  assert.doesNotMatch(loader, /cards\.length > 1[\s\S]{0,80}totalViews/);
});

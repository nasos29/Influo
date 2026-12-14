import assert from "node:assert/strict";
import test from "node:test";
import {
  isBrandNudgePersonalized,
  isBrandNudgeZohoChannel,
  normalizeBrandWebsite,
  extractSiteText,
  extractSiteStableText,
  validatePersonalLines,
  sanitizePersonalLines,
  industryPersonalLine,
  sourceHash,
  cleanBio,
} from "../lib/brandNudgePersonalization.ts";
import {
  personalizedNudgeMail,
  pickNudgeCreators,
  primaryAccount,
  mailToText,
  nudgeBrandProfile,
} from "../lib/brandNudgeCompose.ts";
import { noCampaignNudgeMail } from "../lib/brandCampaignReminderMail.ts";
import {
  brandCreatorGenderTarget,
  creatorMatchesGenderTarget,
  recommendInfluencers,
  type InfluencerProfile,
} from "../lib/recommendations.ts";

test("nudge channel defaults to per-brand Resend; Zoho only with BRAND_NUDGE_CHANNEL=zoho", () => {
  assert.equal(isBrandNudgeZohoChannel({}), false);
  assert.equal(isBrandNudgeZohoChannel({ BRAND_WEEKLY_NUDGE_ZOHO_ENABLED: "1" }), false);
  assert.equal(isBrandNudgeZohoChannel({ BRAND_NUDGE_CHANNEL: "zoho" }), true);
  assert.equal(isBrandNudgePersonalized({}), true);
  assert.equal(isBrandNudgePersonalized({ BRAND_NUDGE_PERSONALIZED: "0" }), false);
});

test("website normalization skips social profiles and junk", () => {
  assert.equal(normalizeBrandWebsite("vasilikisountou.com"), "https://vasilikisountou.com/");
  assert.equal(normalizeBrandWebsite("https://www.polymeri.gr"), "https://www.polymeri.gr/");
  assert.equal(normalizeBrandWebsite("instagram.com/mayabella.j?igsh=x"), null);
  assert.equal(normalizeBrandWebsite("-"), null);
  assert.equal(normalizeBrandWebsite(""), null);
  assert.equal(normalizeBrandWebsite("http://127.0.0.1/"), null);
});

test("site text extraction keeps title/meta and drops scripts", () => {
  const html = `<html><head><title>Polymeri</title><meta name="description" content="Ελληνικό womenswear brand"><script>var x=1</script><style>p{}</style></head>
  <body><nav>Αρχική</nav><h1>Διαχρονικά κομμάτια</h1><p>Για τη σύγχρονη γυναίκα &amp; το καθημερινό styling.</p><footer>© 2026</footer></body></html>`;
  const text = extractSiteText(html);
  assert.match(text, /Polymeri/);
  assert.match(text, /womenswear/);
  assert.match(text, /γυναίκα & το/);
  assert.doesNotMatch(text, /var x/);
  assert.doesNotMatch(text, /Αρχική/);
  assert.match(extractSiteStableText(html), /Ελληνικό womenswear brand/);
});

test("personal lines validation: Greek, plural, no links, bounded length", () => {
  assert.ok(validatePersonalLines("Τα φυσικά καλλυντικά σας από το Πήλιο μπορούν να παρουσιαστούν από creators ομορφιάς με αυθεντικό τρόπο."));
  assert.equal(validatePersonalLines("Check https://x.gr for more details about your lovely products today"), null);
  assert.equal(validatePersonalLines("Your products are great and creators can show them nicely to their audience."), null);
  assert.equal(validatePersonalLines("Γεια σου, δες τα προϊόντα σου με τους creators μας σήμερα κιόλας εδώ."), null);
  assert.equal(validatePersonalLines("μικρό"), null);
  assert.equal(validatePersonalLines(null), null);
});

test("sanitize strips stiff Influo openers and keeps a direct address", () => {
  const cases: [string, string][] = [
    [
      "Ως Influo, σας προσκαλούμε να δημιουργήσετε μια καμπάνια με creators για τα ελαστικά σας.",
      "Σας προσκαλούμε να δημιουργήσετε μια καμπάνια με creators για τα ελαστικά σας.",
    ],
    [
      "Ως Influo θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια με creators για τα προϊόντα σας.",
      "Θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια με creators για τα προϊόντα σας.",
    ],
    [
      "Ως το Influo, σας προσκαλούμε να δημιουργήσετε μια καμπάνια με creators, οι οποίοι θα μπορούσαν να παρουσιάσουν τις υπηρεσίες σας.",
      "Σας προσκαλούμε να δημιουργήσετε μια καμπάνια με creators, οι οποίοι θα μπορούσαν να παρουσιάσουν τις υπηρεσίες σας.",
    ],
    [
      "Ως πλατφόρμα του Influo, θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε μια καμπάνια όπου οι creators θα μπορούσαν να παρουσιάσουν τα ρούχα σας.",
      "Θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε μια καμπάνια όπου οι creators θα μπορούσαν να παρουσιάσουν τα ρούχα σας.",
    ],
    [
      "Εμείς στην Influo, θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια με creators για τα προϊόντα σας.",
      "Θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια με creators για τα προϊόντα σας.",
    ],
    [
      "Επικοινωνούμε από το Influo για να σας προσκαλέσουμε να δημιουργήσετε μια καμπάνια με creators για τα προϊόντα σας.",
      "Σας προσκαλούμε να δημιουργήσετε μια καμπάνια με creators για τα προϊόντα σας.",
    ],
    [
      "Η πλατφόρμα μας θα ήθελε να σας προσκαλέσει να δημιουργήσετε μια καμπάνια με creators για τα προϊόντα σας.",
      "Θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε μια καμπάνια με creators για τα προϊόντα σας.",
    ],
  ];
  for (const [input, expected] of cases) {
    assert.equal(sanitizePersonalLines(input), expected);
    assert.equal(sanitizePersonalLines(sanitizePersonalLines(input)), expected);
    const validated = validatePersonalLines(input);
    assert.equal(validated, expected);
    assert.doesNotMatch(validated || "", /Ως Influo|Ως το Influo|Ως πλατφόρμα|Επικοινωνούμε από το Influo|Η πλατφόρμα μας/);
  }
  const good = "Μέσω του Influo, οι creators μπορούν να παρουσιάσουν τα προϊόντα σας στο κοινό τους.";
  assert.equal(sanitizePersonalLines(good), good);
  assert.equal(sanitizePersonalLines(sanitizePersonalLines(good)), good);
  const latin = "Mέσω του Influo θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια για τα προϊόντα σας.";
  const fixed = "Μέσω του Influo θα θέλαμε να σας προσκαλέσουμε να δημιουργήσετε καμπάνια για τα προϊόντα σας.";
  assert.equal(sanitizePersonalLines(latin), fixed);
  assert.equal(sanitizePersonalLines(fixed), fixed);
});

test("industry fallback line only for known non-general categories", () => {
  assert.match(industryPersonalLine("Food & Drink") || "", /φαγητού και ποτού/);
  assert.equal(industryPersonalLine("Γενικά"), null);
  assert.equal(industryPersonalLine(null), null);
});

test("source hash changes when the source text or bio changes", () => {
  const a = sourceHash("site", "title", "bio");
  assert.equal(a, sourceHash("site", "title", "bio"));
  assert.notEqual(a, sourceHash("site", "title changed", "bio"));
  assert.notEqual(a, sourceHash("site", "title", "bio changed"));
  assert.equal(cleanBio("short"), null);
});

test("personalized mail = greeting + lines + creators + standard body + button + unsubscribe", () => {
  const base = { brandEmail: "b@example.com", brandName: "Polymeri", brandId: "11111111-1111-1111-1111-111111111111" };
  const standard = noCampaignNudgeMail(base);
  const mail = personalizedNudgeMail({
    ...base,
    lines: "Οι συλλογές womenswear σας μπορούν να παρουσιαστούν από creators μόδας με φυσικό τρόπο.",
    creators: [
      { id: "c1", name: "Μαρία", handle: "maria", platform: "Instagram", followers: 12345, gender: "Female", slug: "maria" },
      { id: "c2", name: "Ελένη", handle: "eleni", platform: "TikTok", followers: 800, gender: "Female", slug: null },
      { id: "c3", name: "Άννα", handle: "anna", platform: "YouTube", followers: 0, gender: "Female", slug: null },
    ],
  });
  assert.equal(mail.subject, standard.subject);
  assert.match(mail.html, /Γεια σας Polymeri,/);
  assert.match(mail.html, /womenswear σας/);
  assert.match(mail.html, /@maria\) · Instagram · 12\.345 ακόλουθοι/);
  assert.match(mail.html, /\/in\/maria/);
  assert.match(mail.html, /\/influencer\/c2/);
  assert.match(mail.html, /Δεν έχετε ενεργή ανοιχτή καμπάνια/);
  assert.match(mail.html, /Δημιουργία καμπάνιας/);
  const footer = standard.html.slice(standard.html.indexOf('<p style="margin-top: 28px; font-size: 11px;'));
  assert.ok(footer.length > 20 && mail.html.includes(footer));
  assert.ok(mail.html.indexOf("womenswear σας") < mail.html.indexOf("Δεν έχετε ενεργή ανοιχτή"));
  assert.match(mailToText(mail.html), /Μαρία/);
});

test("gender target from bio / campaign requirement", () => {
  const polymeri = "Το Polymeri είναι ένα ελληνικό womenswear brand με διαχρονικά κομμάτια για τη σύγχρονη γυναίκα. Αναζητούμε γυναίκες 35–55.";
  assert.equal(brandCreatorGenderTarget({ brand_name: "Polymeri", brief: polymeri, campaigns: [] }), "Female");
  assert.equal(brandCreatorGenderTarget({ brand_name: "Leo xxxl", brief: "οικογενειακή επιχείρηση ανδρικών ρούχων", campaigns: [] }), "Male");
  assert.equal(brandCreatorGenderTarget({ brand_name: "X", brief: "ρούχα για άνδρες και γυναίκες", campaigns: [] }), null);
  assert.equal(brandCreatorGenderTarget({ brand_name: "X", brief: "καφές", campaigns: [] }), null);
  assert.equal(brandCreatorGenderTarget({ brand_name: "X", brief: polymeri, campaigns: [{ required_gender: "Male" }] }), "Male");
  assert.equal(creatorMatchesGenderTarget("Male", "Female"), false);
  assert.equal(creatorMatchesGenderTarget("Female", "Female"), true);
  assert.equal(creatorMatchesGenderTarget(null, "Female"), true);
  assert.equal(creatorMatchesGenderTarget("Male", null), true);
});

function creator(id: string, gender: string, followers: string): InfluencerProfile {
  return {
    id,
    display_name: "Creator " + id,
    category: "Fashion & Style",
    categories: ["Fashion & Style"],
    gender,
    accounts: [{ platform: "Instagram", followers, username: "user" + id } as { platform: string; followers: string }],
    analytics_verified: true,
    location: null,
  };
}

test("recommendInfluencers drops men for a womenswear brand (Polymeri case)", () => {
  const pool = [creator("m1", "Male", "50000"), creator("f1", "Female", "12000"), creator("f2", "Female", "9000"), creator("f3", "Female", "7000")];
  const brand = nudgeBrandProfile(
    { id: "b", brand_name: "Polymeri", contact_email: "", industry: "Fashion & Style", bio: "ελληνικό womenswear brand για τη σύγχρονη γυναίκα" },
    []
  );
  const res = recommendInfluencers(brand, pool, { limit: 10, minScore: 0 });
  assert.ok(res.length >= 3);
  assert.ok(res.every((m) => m.influencer.gender !== "Male"));
  const neutral = recommendInfluencers({ ...brand, brief: "ρούχα" , brand_name: "Shop" }, pool, { limit: 10, minScore: 0 });
  assert.ok(neutral.some((m) => m.influencer.gender === "Male"));
  const picked = pickNudgeCreators(brand, pool, 3);
  assert.equal(picked.length, 3);
  assert.ok(picked.every((c) => c.gender === "Female"));
  assert.equal(picked[0].platform, "Instagram");
});

test("primary account is the one with most followers", () => {
  const acc = primaryAccount([
    { platform: "TikTok", username: "@tt", followers: "100" },
    { platform: "Instagram", username: "ig", followers: "2.5k" },
  ]);
  assert.equal(acc?.platform, "Instagram");
  assert.equal(acc?.handle, "ig");
});

test("unreachable site keeps cached site lines", async () => {
  const { resolvePersonalLines, sourceHash } = await import("../lib/brandNudgePersonalization.ts");
  const cached = {
    brand_id: "b1",
    personal_lines_el: "Θα χαρούμε πολύ να συνεργαστούμε μαζί σας για τα χειροποίητα χαλιά σας με creators.",
    source: "site" as const,
    source_hash: sourceHash("site", "old", null),
    generated_at: null,
  };
  const r = await resolvePersonalLines(
    null,
    { id: "b1", brand_name: "Drossos Carpets", website: "https://drossos-carpets.gr", bio: null },
    cached,
    { allowGenerate: true, writeCache: false, siteText: null }
  );
  assert.equal(r.source, "site");
  assert.equal(r.lines, cached.personal_lines_el);
  assert.equal(r.aiCalled, false);
});

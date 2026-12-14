/**
 * Ops tool for personalized brand nudges. NEVER sends email.
 *
 *   node --experimental-strip-types --import ./scripts/resolve-ts-imports.mjs scripts/brand-nudge-personalized.mts pregenerate [--all]
 *   node --experimental-strip-types --import ./scripts/resolve-ts-imports.mjs scripts/brand-nudge-personalized.mts dryrun [--at ISO]
 *
 * pregenerate: generate + cache personal lines (one flash-lite call per brand whose source changed).
 *              Default: brands currently eligible for a nudge; --all: every brand with an email.
 * dryrun:      runs the cron logic with dryRun=1 at --at (default now) and prints tier/subject/lines/creators.
 *
 * Env: SUPABASE_SERVICE_ROLE_KEY + SUPABASE_INTERNAL_URL/NEXT_PUBLIC_SUPABASE_URL, GEMINI_API_KEY.
 */
import { createClient } from "@supabase/supabase-js";
import { runBrandCampaignReminders } from "../lib/brandCampaignRemindersRun.ts";
import {
  fetchBrandSiteText,
  loadPersonalizationRows,
  resolvePersonalLines,
  nudgeAiModel,
  type AiUsage,
  type BrandNudgeSourceInput,
} from "../lib/brandNudgePersonalization.ts";
import { industryPersonalLine } from "../lib/brandNudgePersonalization.ts";

const mode = process.argv[2] || "dryrun";
const all = process.argv.includes("--all");
const atIdx = process.argv.indexOf("--at");
const nowMs = atIdx > 0 ? Date.parse(process.argv[atIdx + 1]) : Date.now();

const url = process.env.SUPABASE_INTERNAL_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !key) {
  console.error("missing supabase env");
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

if (mode === "dryrun") {
  const res = await runBrandCampaignReminders(admin, { dryRun: true, nowMs });
  const due = res.due.filter((d) => d.kind === "no_campaign_nudge");
  console.log(JSON.stringify({ at: new Date(nowMs).toISOString(), channel: res.nudgeChannel, dueNudges: due.length, otherDue: res.due.length - due.length, skipped: res.skipped.length, errors: res.errors }));
  const counts: Record<string, number> = {};
  for (const p of res.nudgePreviews || []) {
    counts[p.tier] = (counts[p.tier] || 0) + 1;
    console.log("\n===== " + p.brandName + " | tier=" + p.tier + " | to=" + (p.redirected ? "TEST(" + p.to + ")" : p.to));
    console.log("Subject: " + p.subject);
    if (p.lines) console.log("Lines: " + p.lines);
    for (const c of p.creators) console.log("  - " + c);
  }
  console.log("\nTIERS " + JSON.stringify(counts));
  console.log("AI " + JSON.stringify(res.aiUsage || { calls: 0 }));
} else if (mode === "pregenerate") {
  const dry = await runBrandCampaignReminders(admin, { dryRun: true, nowMs });
  const eligible = new Set(dry.due.filter((d) => d.kind === "no_campaign_nudge").map((d) => d.brandId));
  const { data, error } = await admin.from("brands").select("id, brand_name, contact_email, website, bio, industry, reminders_email_opted_out");
  if (error) throw error;
  const brands = ((data || []) as Array<BrandNudgeSourceInput & { contact_email: string | null; reminders_email_opted_out: boolean | null }>).filter(
    (b) => (b.contact_email || "").includes("@") && (all || eligible.has(b.id))
  );
  const cache = await loadPersonalizationRows(admin, brands.map((b) => b.id));
  const usage: AiUsage = { calls: 0, promptTokens: 0, outputTokens: 0 };
  const summary: Record<string, number> = {};
  for (const b of brands) {
    const siteText = await fetchBrandSiteText(b.website);
    const r = await resolvePersonalLines(admin, b, cache.get(b.id), { allowGenerate: true, writeCache: true, usage, siteText });
    let tier: string;
    if (r.lines && r.source) tier = r.source + (r.cached ? "_cached" : "_new");
    else if (industryPersonalLine(b.industry)) tier = "industry";
    else tier = "standard";
    summary[tier] = (summary[tier] || 0) + 1;
    console.log([b.brand_name, tier, siteText ? "site_ok" : "no_site", r.aiCalled ? "ai" : ""].join(" | "));
    if (r.lines) console.log("    " + r.lines);
  }
  console.log("SUMMARY " + JSON.stringify(summary));
  console.log("MODEL " + nudgeAiModel());
  console.log("AI " + JSON.stringify(usage));
} else {
  console.error("unknown mode");
  process.exit(1);
}

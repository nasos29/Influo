/**
 * Compose the personalized no-campaign nudge (per-brand Resend email).
 * Tiers: site/bio lines + 3 creators → industry line + 3 creators → current standard text exactly.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { recommendInfluencers, type BrandCampaignHint, type BrandProfile, type InfluencerProfile } from "@/lib/recommendations";
import { parseStoredCategories } from "@/lib/categories";
import { parseFollowerString, formatFollowerCompact } from "@/lib/parseFollowers";
import { lowestListedPrice } from "@/lib/publicInfluencer";
import { noCampaignNudgeMail, type ReminderMail } from "@/lib/brandCampaignReminderMail";
import { emailNextSteps } from "@/lib/emailNextSteps";
import { buttonHtml, shell, tipsHtml } from "@/lib/proposalMail";
import { escapeHtml } from "@/lib/proposalParty";
import { publicProfilePath } from "@/lib/profileSlug";
import {
  industryPersonalLine,
  loadPersonalizationRows,
  resolvePersonalLines,
  type AiUsage,
  type NudgePersonalizationRow,
} from "@/lib/brandNudgePersonalization";

export type NudgeBrandRow = {
  id: string;
  brand_name: string | null;
  contact_email: string | null;
  website?: string | null;
  bio?: string | null;
  industry?: string | null;
  city?: string | null;
};

export type NudgeCreator = {
  id: string;
  name: string;
  handle: string;
  platform: string;
  followers: number;
  gender: string | null;
  slug: string | null;
};

export type PersonalizedNudge = {
  tier: "site" | "bio" | "industry" | "standard";
  mail: ReminderMail;
  lines: string | null;
  creators: NudgeCreator[];
  aiCalled: boolean;
  cached: boolean;
};

const PLATFORM_LABEL: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };

export function platformLabel(p: string): string {
  const k = String(p || "").toLowerCase();
  return PLATFORM_LABEL[k] || (k ? k[0].toUpperCase() + k.slice(1) : "");
}

type AccountLike = { platform?: string; username?: string; followers?: string };

export function primaryAccount(accounts: unknown): { platform: string; handle: string; followers: number } | null {
  let best: { platform: string; handle: string; followers: number } | null = null;
  for (const a of Array.isArray(accounts) ? (accounts as AccountLike[]) : []) {
    if (!a?.platform) continue;
    const followers = parseFollowerString(a.followers);
    const handle = String(a.username || "").trim().replace(/^@+/, "");
    if (!best || followers > best.followers) best = { platform: String(a.platform), handle, followers };
  }
  return best;
}

const APPROVED_SELECT =
  "id, display_name, category, accounts, location, gender, avg_rating, total_reviews, verified, analytics_verified, auditpr_audit, skills, min_rate, service_packages, rate_card, languages, avg_response_time, completion_rate, profile_slug";

/** Same pool as the dashboard «Προτάσεις» tab: approved creators (dashboard caps at 200 newest). */
export async function loadNudgeCreatorPool(admin: SupabaseClient): Promise<InfluencerProfile[]> {
  const { data, error } = await admin
    .from("influencers")
    .select(APPROVED_SELECT)
    .eq("approved", true)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => {
    const cats = parseStoredCategories(r.category);
    const audit = (r.auditpr_audit && typeof r.auditpr_audit === "object" ? r.auditpr_audit : {}) as Record<string, unknown>;
    const accounts = Array.isArray(r.accounts) ? (r.accounts as Array<{ platform: string; followers: string; engagement_rate?: string }>) : null;
    const er: Record<string, string> = {};
    let max = 0;
    for (const a of accounts || []) {
      if (!a?.platform) continue;
      max = Math.max(max, parseFollowerString(a.followers));
      if (a.engagement_rate) er[String(a.platform).toLowerCase()] = a.engagement_rate;
    }
    const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
    return {
      id: String(r.id),
      display_name: String(r.display_name || ""),
      category: cats[0] || (typeof r.category === "string" ? r.category : undefined),
      categories: cats,
      accounts,
      engagement_rate: Object.keys(er).length ? er : null,
      followers_count: String(max),
      location: typeof r.location === "string" ? r.location : null,
      gender: typeof r.gender === "string" ? r.gender : undefined,
      avg_rating: num(r.avg_rating),
      total_reviews: typeof r.total_reviews === "number" ? r.total_reviews : 0,
      verified: Boolean(r.analytics_verified || r.verified),
      analytics_verified: Boolean(r.analytics_verified),
      avg_response_time: num(r.avg_response_time),
      completion_rate: num(r.completion_rate),
      min_rate: typeof r.min_rate === "string" ? r.min_rate : null,
      from_price: lowestListedPrice({ service_packages: r.service_packages, rate_card: r.rate_card, min_rate: r.min_rate, accounts: r.accounts }),
      languages: (r.languages as InfluencerProfile["languages"]) ?? null,
      skills: Array.isArray(r.skills) ? (r.skills as string[]) : null,
      profile_slug: typeof r.profile_slug === "string" ? r.profile_slug : null,
      past_brands: [],
      auditpr_audit: {
        brandSafe: audit.brandSafe === true,
        niche: typeof audit.niche === "string" ? audit.niche : null,
        niche_en: typeof audit.niche_en === "string" ? audit.niche_en : null,
      },
    } as InfluencerProfile;
  });
}

export async function loadNudgeBrands(admin: SupabaseClient, ids: string[]): Promise<Map<string, NudgeBrandRow>> {
  const out = new Map<string, NudgeBrandRow>();
  if (!ids.length) return out;
  const { data, error } = await admin.from("brands").select("id, brand_name, contact_email, website, bio, industry, city").in("id", ids);
  if (error) return out;
  for (const row of (data || []) as NudgeBrandRow[]) out.set(row.id, row);
  return out;
}

export async function loadNudgeCampaignHints(admin: SupabaseClient, ids: string[]): Promise<Map<string, BrandCampaignHint[]>> {
  const out = new Map<string, BrandCampaignHint[]>();
  if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await admin
      .from("brand_campaigns")
      .select("brand_id, title, budget, platforms, location, category, description, required_gender")
      .in("brand_id", ids.slice(i, i + 100));
    for (const row of (data || []) as Array<Record<string, unknown>>) {
      const id = String(row.brand_id);
      const list = out.get(id) || [];
      const budget = Number(row.budget);
      list.push({
        title: typeof row.title === "string" ? row.title : null,
        budget: Number.isFinite(budget) && budget > 0 ? budget : null,
        platforms: Array.isArray(row.platforms) ? (row.platforms as unknown[]).filter((x): x is string => typeof x === "string") : [],
        location: typeof row.location === "string" ? row.location : null,
        category: typeof row.category === "string" ? row.category : null,
        description: typeof row.description === "string" ? row.description : null,
        required_gender: typeof row.required_gender === "string" ? row.required_gender : null,
      });
      out.set(id, list);
    }
  }
  return out;
}

/** Same BrandProfile shape the dashboard builds for «Προτάσεις». */
export function nudgeBrandProfile(brand: NudgeBrandRow, campaigns: BrandCampaignHint[]): BrandProfile {
  return {
    id: brand.id,
    brand_name: brand.brand_name || "Επιχείρηση",
    industry: brand.industry ?? null,
    category: brand.industry ?? null,
    contact_email: brand.contact_email || "",
    location: typeof brand.city === "string" ? brand.city : null,
    campaigns,
    brief: [brand.bio, brand.industry, ...campaigns.flatMap((c) => [c.title, c.description, c.category])].filter(Boolean).join("\n"),
  };
}

export function pickNudgeCreators(brand: BrandProfile, pool: InfluencerProfile[], count = 3): NudgeCreator[] {
  let matches = recommendInfluencers(brand, pool, { limit: 30, minScore: 40, lang: "el" });
  if (matches.length < count) {
    // Relax the threshold rather than show fewer creators, but keep the ranking.
    const relaxed = recommendInfluencers(brand, pool, { limit: 30, minScore: 0, lang: "el" });
    const seen = new Set(matches.map((m) => String(m.influencer.id)));
    matches = [...matches, ...relaxed.filter((m) => !seen.has(String(m.influencer.id)))];
  }
  const out: NudgeCreator[] = [];
  for (const m of matches) {
    const inf = m.influencer;
    const acc = primaryAccount(inf.accounts);
    if (!acc || !acc.handle) continue;
    out.push({
      id: String(inf.id),
      name: String(inf.display_name || "").trim() || "@" + acc.handle,
      handle: acc.handle,
      platform: platformLabel(acc.platform),
      followers: acc.followers,
      gender: inf.gender ?? null,
      slug: inf.profile_slug ?? null,
    });
    if (out.length >= count) break;
  }
  return out;
}

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://influo.gr").replace(/\/$/, "");
}

function newCampaignLink(email: string): string {
  return siteBase() + "/login?redirect=" + encodeURIComponent("/brand/dashboard?tab=campaigns&new=1") + "&email=" + encodeURIComponent(email);
}

function creatorProfileLink(c: NudgeCreator): string {
  return siteBase() + publicProfilePath(c.slug, c.id);
}

export function creatorsListHtml(creators: NudgeCreator[]): string {
  const items = creators
    .map(
      (c) =>
        '<li style="margin: 4px 0;"><a href="' + escapeHtml(creatorProfileLink(c)) + '" style="color:#2563eb;text-decoration:none;"><strong>' +
        escapeHtml(c.name) + "</strong></a> (@" + escapeHtml(c.handle) + ") · " + escapeHtml(c.platform) + " · " +
        escapeHtml(formatFollowerCompact(c.followers)) + " ακόλουθοι</li>"
    )
    .join("\n");
  return '<p style="margin-top: 16px;"><strong>Creators που μπορεί να σας ταιριάζουν</strong></p>\n<ul style="margin: 8px 0 16px; padding-left: 18px; color: #334155;">\n' + items + "\n</ul>";
}

/** Unsubscribe footer identical to the standard Resend nudge (imported indirectly through the standard mail). */
function standardBodyHtml(brandName: string): string {
  return (
    "<p>Δεν έχετε ενεργή ανοιχτή καμπάνια αυτή τη στιγμή. Με μια καμπάνια στο Influo μπορείτε να λάβετε αιτήσεις από creators που ταιριάζουν στο brand σας — χωρίς να κυνηγάτε χειροκίνητα profiles.</p>\n" +
    '       <p><strong>Τι κερδίζετε</strong></p>\n' +
    '       <ul style="margin: 8px 0 16px; padding-left: 18px; color: #334155;">\n' +
    "         <li>Αιτήσεις από creators που βλέπουν την ανοιχτή σας καμπάνια</li>\n" +
    "         <li>Συγκεντρωμένη αξιολόγηση (shortlist / αποδοχή) στο brand dashboard</li>\n" +
    "         <li>Συμφωνίες και παράδοση μέσα στην πλατφόρμα</li>\n" +
    "       </ul>\n" +
    '       <p><strong>Πώς (σύντομα)</strong></p>\n' +
    '       <ol style="margin: 8px 0 16px; padding-left: 18px; color: #334155;">\n' +
    "         <li>Ανοίξτε Καμπάνιες στο brand dashboard</li>\n" +
    "         <li>Συμπληρώστε τίτλο, περιγραφή, θέσεις και προθεσμία</li>\n" +
    "         <li>Πατήστε Δημοσίευση — οι creators μπορούν να κάνουν αίτηση</li>\n" +
    "       </ol>"
  );
  void brandName;
}

export function personalizedNudgeMail(input: {
  brandEmail: string;
  brandName: string;
  brandId: string;
  lines: string;
  creators: NudgeCreator[];
}): ReminderMail {
  const standard = noCampaignNudgeMail({ brandEmail: input.brandEmail, brandName: input.brandName, brandId: input.brandId });
  // Reuse the standard mail's footer (unsubscribe link) so both variants stay identical there.
  const footerStart = standard.html.indexOf('<p style="margin-top: 28px; font-size: 11px;');
  const tail = footerStart >= 0 ? standard.html.slice(footerStart) : "";
  const body =
    "<p>Γεια σας " + escapeHtml(input.brandName) + ",</p>\n" +
    "<p>" + escapeHtml(input.lines) + "</p>\n" +
    creatorsListHtml(input.creators) + "\n" +
    standardBodyHtml(input.brandName) + "\n" +
    buttonHtml(newCampaignLink(input.brandEmail), "Δημιουργία καμπάνιας") + "\n" +
    emailNextSteps("brand_reminder_no_campaign") + "\n" +
    tipsHtml(["Αν δεν σας ενδιαφέρουν πλέον αυτές οι υπενθυμίσεις, χρησιμοποιήστε τον σύνδεσμο διαγραφής παρακάτω."]) + "\n" +
    tail;
  return {
    subject: standard.subject,
    html: shell("Δημιουργήστε την επόμενη καμπάνια σας", body),
  };
}

export type NudgeContext = {
  pool: InfluencerProfile[];
  brands: Map<string, NudgeBrandRow>;
  campaigns: Map<string, BrandCampaignHint[]>;
  cache: Map<string, NudgePersonalizationRow>;
};

export async function loadNudgeContext(admin: SupabaseClient, brandIds: string[]): Promise<NudgeContext> {
  const [pool, brands, campaigns, cache] = await Promise.all([
    loadNudgeCreatorPool(admin),
    loadNudgeBrands(admin, brandIds),
    loadNudgeCampaignHints(admin, brandIds),
    loadPersonalizationRows(admin, brandIds),
  ]);
  return { pool, brands, campaigns, cache };
}

export async function buildPersonalizedNudge(
  admin: SupabaseClient | null,
  ctx: NudgeContext,
  input: { brandId: string; brandName: string; brandEmail: string },
  opts: { allowGenerate: boolean; writeCache: boolean; env?: NodeJS.ProcessEnv; usage?: AiUsage }
): Promise<PersonalizedNudge> {
  const standard = noCampaignNudgeMail({ brandEmail: input.brandEmail, brandName: input.brandName, brandId: input.brandId });
  const fallback: PersonalizedNudge = { tier: "standard", mail: standard, lines: null, creators: [], aiCalled: false, cached: false };
  try {
    const brand = ctx.brands.get(input.brandId);
    if (!brand || !ctx.pool.length) return fallback;
    const profile = nudgeBrandProfile(brand, ctx.campaigns.get(input.brandId) || []);
    const creators = pickNudgeCreators(profile, ctx.pool, 3);
    if (creators.length < 3) return fallback;

    const personal = await resolvePersonalLines(admin, brand, ctx.cache.get(input.brandId), opts);
    if (personal.lines && personal.source) {
      return {
        tier: personal.source,
        mail: personalizedNudgeMail({ ...input, lines: personal.lines, creators }),
        lines: personal.lines,
        creators,
        aiCalled: personal.aiCalled,
        cached: personal.cached,
      };
    }
    const industry = industryPersonalLine(brand.industry);
    if (industry) {
      return {
        tier: "industry",
        mail: personalizedNudgeMail({ ...input, lines: industry, creators }),
        lines: industry,
        creators,
        aiCalled: personal.aiCalled,
        cached: personal.cached,
      };
    }
    return { ...fallback, aiCalled: personal.aiCalled };
  } catch {
    return fallback;
  }
}

/** Plain-text summary of a rendered mail (for dry runs). */
export function mailToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|li|h1|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Footer from "@/components/Footer";
import SiteHeader from "@/components/SiteHeader";
import CollaborationShowcaseCard from "@/components/CollaborationShowcaseCard";
import { categoryLabel } from "@/lib/categories";
import { displayServiceType } from "@/lib/campaignServiceLabel";
import type { RecentCollaborationCard } from "@/lib/loadRecentCollaborations";

type Lang = "el" | "en";

const PREVIEW_LIMIT = 8;

const COPY = {
  el: {
    eyebrow: "Πραγματικά αποτελέσματα",
    title: "Συνεργασίες",
    lead: "Ολοκληρωμένες συνεργασίες brands και creators, με πραγματικά βίντεο και αποτελέσματα.",
    empty: "Δεν υπάρχουν ακόμα δημόσιες συνεργασίες προς προβολή.",
    emptyHint:
      "Όταν μια ολοκληρωμένη συνεργασία εγκριθεί για δημόσια προβολή, θα εμφανιστεί εδώ αυτόματα.",
    cta: "Ξεκινήστε την καμπάνια σας",
    videos: (n: number) => `${n} βίντεο`,
    brands: (n: number) => (n === 1 ? "1 brand" : `${n} brands`),
    creators: (n: number) => (n === 1 ? "1 creator" : `${n} creators`),
    views: (formatted: string) => `${formatted} προβολές`,
    showAll: (n: number) => `Δείτε όλα (${n})`,
    showLess: "Εμφάνιση λιγότερων",
    bottomTitle: "Θέλετε κι εσείς τέτοια αποτελέσματα;",
    bottomLead: "Δημοσιεύστε την καμπάνια σας και βρείτε τους κατάλληλους creators στο Influo.",
  },
  en: {
    eyebrow: "Real results",
    title: "Collaborations",
    lead: "Completed brand and creator partnerships, with real video and results.",
    empty: "No public collaborations to show yet.",
    emptyHint:
      "When a completed collaboration is approved for public showcase, it will appear here automatically.",
    cta: "Start your campaign",
    videos: (n: number) => (n === 1 ? "1 video" : `${n} videos`),
    brands: (n: number) => (n === 1 ? "1 brand" : `${n} brands`),
    creators: (n: number) => (n === 1 ? "1 creator" : `${n} creators`),
    views: (formatted: string) => `${formatted} views`,
    showAll: (n: number) => `Show all (${n})`,
    showLess: "Show less",
    bottomTitle: "Want results like these?",
    bottomLead: "Publish your campaign and find the right creators on Influo.",
  },
} as const;

type BrandGroup = {
  key: string;
  brandName: string;
  brandLogoUrl: string | null;
  category: string | null;
  items: RecentCollaborationCard[];
  totalViews: number;
  latestCompletedAt: number;
};

function completedTime(value: string | null): number {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function compareShowcaseOrder(a: RecentCollaborationCard, b: RecentCollaborationCard): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return completedTime(b.completedAt) - completedTime(a.completedAt);
}

function formatCompactViews(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB", {
    notation: "compact",
    compactDisplay: "short",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatCategoryPill(category: string, lang: Lang): string {
  const service = displayServiceType(category, lang);
  const labeled = categoryLabel(service, lang);
  return labeled || service;
}

function brandInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function mostCommonCategory(items: RecentCollaborationCard[]): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  let bestCount = 0;
  for (const item of items) {
    const category = item.category?.trim();
    if (!category) continue;
    const next = (counts.get(category) ?? 0) + 1;
    counts.set(category, next);
    if (next > bestCount) {
      best = category;
      bestCount = next;
    }
  }
  return best;
}

function groupCollaborationsByBrand(items: RecentCollaborationCard[]): BrandGroup[] {
  const groups = new Map<string, RecentCollaborationCard[]>();
  for (const item of items) {
    const key = item.brandName.trim().toLowerCase();
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }

  const result: BrandGroup[] = [];
  for (const [key, groupedItems] of groups) {
    const ordered = groupedItems.slice().sort(compareShowcaseOrder);
    const brandName = ordered[0]?.brandName.trim() || "Brand";
    const brandLogoUrl =
      ordered.find((item) => item.brandLogoUrl?.trim())?.brandLogoUrl?.trim() ?? null;
    const totalViews = ordered.reduce(
      (sum, item) => sum + (item.selfReportedViews != null && item.selfReportedViews > 0 ? item.selfReportedViews : 0),
      0
    );
    result.push({
      key: key || brandName.toLowerCase(),
      brandName,
      brandLogoUrl,
      category: mostCommonCategory(ordered),
      items: ordered,
      totalViews,
      latestCompletedAt: ordered.reduce(
        (latest, item) => Math.max(latest, completedTime(item.completedAt)),
        0
      ),
    });
  }

  result.sort((a, b) => {
    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return b.latestCompletedAt - a.latestCompletedAt;
  });
  return result;
}

function BrandMark({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl: string | null;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- brand logos come from mixed remote origins
      <img
        src={logoUrl}
        alt={name}
        width={48}
        height={48}
        className="h-12 w-12 shrink-0 rounded-xl object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-semibold text-white"
    >
      {brandInitials(name)}
    </span>
  );
}

function BrandSection({
  group,
  lang,
}: {
  group: BrandGroup;
  lang: Lang;
}) {
  const txt = COPY[lang];
  const [expanded, setExpanded] = useState(false);
  const canToggle = group.items.length > PREVIEW_LIMIT;
  const visibleItems = canToggle && !expanded ? group.items.slice(0, PREVIEW_LIMIT) : group.items;
  const headingId = `collab-brand-${encodeURIComponent(group.key).replace(/%/g, "") || "brand"}`;
  const viewsLabel = txt.views(formatCompactViews(group.totalViews, lang));

  return (
    <section
      className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8"
      aria-labelledby={headingId}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-4">
        <BrandMark name={group.brandName} logoUrl={group.brandLogoUrl} />
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="truncate text-xl font-semibold text-slate-900">
            {group.brandName}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {group.category ? (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                {formatCategoryPill(group.category, lang)}
              </span>
            ) : null}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              {txt.videos(group.items.length)}
            </span>
            {group.totalViews > 0 ? (
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                {viewsLabel}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
        {visibleItems.map((item) => (
          <li key={item.id} className="min-w-0 w-full max-w-[290px] sm:max-w-none">
            <CollaborationShowcaseCard item={item} lang={lang} variant="listing" />
          </li>
        ))}
      </ul>

      {canToggle ? (
        <div className="mt-6">
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? txt.showLess : txt.showAll(group.items.length)}
          </button>
        </div>
      ) : null}
    </section>
  );
}

export default function CollaborationsListingPage({
  items,
  lang,
}: {
  items: RecentCollaborationCard[];
  lang: Lang;
}) {
  const txt = COPY[lang];
  const ctaHref = lang === "en" ? "/en/for-brands" : "/for-brands";
  const groups = useMemo(() => groupCollaborationsByBrand(items), [items]);
  const stats = useMemo(() => {
    const creatorIds = new Set(items.map((item) => item.influencerId).filter(Boolean));
    const totalViews = items.reduce(
      (sum, item) => sum + (item.selfReportedViews != null && item.selfReportedViews > 0 ? item.selfReportedViews : 0),
      0
    );
    return {
      videos: items.length,
      brands: groups.length,
      creators: creatorIds.size,
      totalViews,
    };
  }, [groups.length, items]);

  const ctaClass =
    "inline-flex items-center justify-center rounded-full bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader lang={lang} />
      <main>
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <section className="relative mt-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50 px-5 py-8 shadow-sm sm:mt-8 sm:px-8 sm:py-10">
            <div
              className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-indigo-200/40 blur-3xl"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute -bottom-24 -left-10 h-48 w-48 rounded-full bg-sky-200/35 blur-3xl"
              aria-hidden
            />
            <div className="relative">
              <p className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-700">
                {txt.eyebrow}
              </p>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                {txt.title}
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
                {txt.lead}
              </p>
              {items.length > 0 ? (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 sm:text-sm">
                    {txt.videos(stats.videos)}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 sm:text-sm">
                    {txt.brands(stats.brands)}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 sm:text-sm">
                    {txt.creators(stats.creators)}
                  </span>
                  {stats.totalViews > 0 ? (
                    <span className="rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 sm:text-sm">
                      {txt.views(formatCompactViews(stats.totalViews, lang))}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-6">
                <Link href={ctaHref} className={ctaClass}>
                  {txt.cta}
                </Link>
              </div>
            </div>
          </section>

          {groups.length > 0 ? (
            <div className="mt-8 space-y-8" aria-label={txt.title}>
              {groups.map((group) => (
                <BrandSection key={group.key} group={group} lang={lang} />
              ))}
            </div>
          ) : (
            <section className="mt-8 rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-8">
              <p className="text-base font-medium text-slate-700">{txt.empty}</p>
              <p className="mt-3 text-sm leading-relaxed text-slate-500">{txt.emptyHint}</p>
            </section>
          )}

          <section className="relative mt-8 mb-16 overflow-hidden rounded-3xl bg-slate-900 px-6 py-10 text-white sm:px-10">
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-indigo-500/20 blur-3xl"
              aria-hidden
            />
            <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-2xl font-semibold tracking-tight">{txt.bottomTitle}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
                  {txt.bottomLead}
                </p>
              </div>
              <Link
                href={ctaHref}
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-100"
              >
                {txt.cta}
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

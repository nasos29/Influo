import Link from "next/link";
import Footer from "@/components/Footer";
import SiteHeader from "@/components/SiteHeader";
import FeaturedCollaborationsShowcase from "@/components/FeaturedCollaborationsShowcase";
import type { FeaturedCollaborationsShowcaseData } from "@/lib/loadFeaturedCollaborations";

type Lang = "el" | "en";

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
    bottomTitle: "Want results like these?",
    bottomLead: "Publish your campaign and find the right creators on Influo.",
  },
} as const;

function formatCompactViews(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB", {
    notation: "compact",
    compactDisplay: "short",
    maximumFractionDigits: 1,
  }).format(value);
}

function listingStats(showcases: FeaturedCollaborationsShowcaseData[]) {
  const creatorKeys = new Set<string>();
  let videos = 0;
  let totalViews = 0;
  for (const showcase of showcases) {
    videos += showcase.cards.length;
    for (const card of showcase.cards) {
      if (card.influencerProfileHref) creatorKeys.add(card.influencerProfileHref);
      if (card.publicViews != null && card.publicViews > 0) totalViews += card.publicViews;
    }
  }
  return {
    videos,
    brands: showcases.length,
    creators: creatorKeys.size,
    totalViews,
  };
}

export default function CollaborationsListingPage({
  showcases,
  lang,
}: {
  showcases: FeaturedCollaborationsShowcaseData[];
  lang: Lang;
}) {
  const txt = COPY[lang];
  const ctaHref = lang === "en" ? "/en/for-brands" : "/for-brands";
  const stats = listingStats(showcases);

  const ctaClass =
    "inline-flex items-center justify-center rounded-full bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800";

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 text-slate-900">
      <SiteHeader lang={lang} />
      <main>
        <div className="mx-auto max-w-page px-6">
          <section className="relative mt-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-b from-white to-slate-50 px-5 py-6 shadow-sm sm:mt-8 sm:px-8 sm:py-7">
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
              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                {txt.title}
              </h1>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-slate-600">
                {txt.lead}
              </p>
              {showcases.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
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
              <div className="mt-5">
                <Link href={ctaHref} className={ctaClass}>
                  {txt.cta}
                </Link>
              </div>
            </div>
          </section>
        </div>

        {showcases.length > 0 ? (
          <div
            className="mx-auto mt-12 max-w-page space-y-28 px-6 pt-8 sm:mt-16 sm:space-y-36 sm:pt-10 lg:mt-20 lg:space-y-44"
            aria-label={txt.title}
          >
            {showcases.map((showcase) => (
              <FeaturedCollaborationsShowcase
                key={`${showcase.brandName}:${showcase.initialHeroApplicationId}`}
                data={showcase}
                lang={lang}
              />
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-page px-6">
            <section className="mt-8 rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center shadow-sm sm:px-8">
              <p className="text-base font-medium text-slate-700">{txt.empty}</p>
              <p className="mt-3 text-sm leading-relaxed text-slate-500">{txt.emptyHint}</p>
            </section>
          </div>
        )}

        <div className="mx-auto max-w-page px-6">
          <section className="relative mt-24 mb-16 overflow-hidden rounded-3xl bg-slate-900 px-6 py-10 text-white sm:mt-28 sm:px-10">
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

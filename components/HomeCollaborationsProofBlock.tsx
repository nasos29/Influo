"use client";

import type { CollaborationsProofMetrics } from "@/lib/collaborationsProofMetrics";

type Lang = "el" | "en";

const COPY = {
  el: {
    eyebrow: "ΠΡΑΓΜΑΤΙΚΕΣ ΣΥΝΕΡΓΑΣΙΕΣ",
    title: "Δείτε πραγματικά βίντεο & αποτελέσματα από καμπάνιες επιχειρήσεων",
    subline: "Ολοκληρωμένες συνεργασίες brands και creators, με πραγματικά βίντεο και προβολές.",
    cta: "Δείτε πρόσφατες συνεργασίες →",
    videos: (n: number, formatted: string) => (n === 1 ? "1 βίντεο" : `${formatted} βίντεο`),
    brands: (n: number, formatted: string) => (n === 1 ? "1 brand" : `${formatted} brands`),
    views: (formatted: string) => `${formatted} προβολές`,
  },
  en: {
    eyebrow: "REAL COLLABORATIONS",
    title: "See real videos & results from brand campaigns",
    subline: "Completed brand and creator partnerships, with real videos and view results.",
    cta: "See recent collaborations →",
    videos: (n: number, formatted: string) => (n === 1 ? "1 video" : `${formatted} videos`),
    brands: (n: number, formatted: string) => (n === 1 ? "1 brand" : `${formatted} brands`),
    views: (formatted: string) => `${formatted} views`,
  },
} as const;

function formatInt(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB").format(value);
}

function formatCompactViews(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB", {
    notation: "compact",
    compactDisplay: "short",
    maximumFractionDigits: 1,
  }).format(value);
}

function positive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export default function HomeCollaborationsProofBlock({
  lang,
  metrics,
  standalone = false,
}: {
  lang: Lang;
  metrics: CollaborationsProofMetrics;
  /** When the brand CTA section is hidden, keep this block visible with its own spacing. */
  standalone?: boolean;
}) {
  const txt = COPY[lang];
  const href = lang === "en" ? "/en/collaborations" : "/collaborations";
  const pills: Array<{ key: string; label: string }> = [];

  if (positive(metrics.videos)) {
    pills.push({
      key: "videos",
      label: txt.videos(metrics.videos, formatInt(metrics.videos, lang)),
    });
  }
  if (positive(metrics.brands)) {
    pills.push({
      key: "brands",
      label: txt.brands(metrics.brands, formatInt(metrics.brands, lang)),
    });
  }
  if (positive(metrics.totalViews)) {
    pills.push({
      key: "views",
      label: txt.views(formatCompactViews(metrics.totalViews, lang)),
    });
  }

  return (
    <div
      className={
        standalone
          ? "home-section-cv bg-slate-50 px-6 py-10 md:py-12"
          : "mb-10 md:mb-12"
      }
    >
      <div className={standalone ? "max-w-page mx-auto" : undefined}>
        <aside
          className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-950 via-blue-950 to-violet-950 px-5 py-7 text-white shadow-xl shadow-indigo-950/30 sm:px-8 sm:py-8"
          aria-labelledby="home-collaborations-proof-title"
        >
          <div
            className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-blue-400/25 blur-3xl"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-12 h-52 w-52 rounded-full bg-violet-500/30 blur-3xl"
            aria-hidden
          />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 max-w-2xl">
              <p className="inline-flex rounded-full border border-indigo-300/35 bg-indigo-400/15 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-indigo-100">
                {txt.eyebrow}
              </p>
              <h2
                id="home-collaborations-proof-title"
                className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl"
              >
                {txt.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-indigo-100/85 sm:text-base">{txt.subline}</p>
              {pills.length > 0 ? (
                <ul className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  {pills.map((pill) => (
                    <li
                      key={pill.key}
                      className="rounded-full border border-indigo-200/20 bg-indigo-400/10 px-3 py-1 text-xs font-medium text-indigo-50 sm:text-sm"
                    >
                      {pill.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {/* Native <a>: works before hydration and gives browser loading feedback on the dynamic listing. */}
            <a
              href={href}
              className="relative z-10 inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-950/40 transition hover:from-blue-500 hover:to-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-950"
            >
              {txt.cta}
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}

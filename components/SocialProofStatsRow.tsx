"use client";

import type { CSSProperties } from "react";
import CountUp from "@/components/CountUp";
import type { SocialProofStats } from "@/lib/loadSocialProofStats";
import { openCampaignsLabel } from "@/lib/pluralize";
import { Building2, Eye, Handshake, Megaphone, Star, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
type Lang = "el" | "en";

/** Light neutral surface; optional whisper of lavender (CSS only, no images). */
const STATS_SECTION_BG_STYLE: CSSProperties = {
  backgroundColor: "#fafafa",
  backgroundImage: [
    "radial-gradient(ellipse 90% 70% at 50% -10%, rgba(167, 139, 250, 0.08) 0%, transparent 55%)",
    "linear-gradient(180deg, #ffffff 0%, #f7f6fa 50%, #f3f2f6 100%)",
  ].join(", "),
  backgroundSize: "100% 100%, 100% 100%",
  backgroundPosition: "center, center",
};

const COPY = {
  el: {
    completed: "ολοκληρωμένες συνεργασίες",
    creators: "ενεργοί creators",
    brands: "brands",
    rating: "μέση αξιολόγηση",
    views: "συνολικές προβολές στα social",
  },
  en: {
    completed: "completed collaborations",
    creators: "active creators",
    brands: "brands",
    rating: "average rating",
    views: "total social views",
  },
} as const;

const STAT_ICONS: Record<string, LucideIcon> = {
  completed: Handshake,
  creators: Users,
  brands: Building2,
  openCampaigns: Megaphone,
  views: Eye,
  rating: Star,
};

const GRADIENT_NUMBER =
  "bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-800 bg-clip-text text-transparent";

function gridLayoutClass(count: number): string {
  if (count === 1) {
    return "grid grid-cols-1 max-w-sm mx-auto";
  }
  if (count === 2) {
    return "grid grid-cols-2 gap-4 max-w-xl mx-auto lg:max-w-3xl lg:gap-5";
  }
  if (count === 3) {
    return "grid grid-cols-1 gap-4 max-w-sm mx-auto sm:grid-cols-3 sm:max-w-4xl sm:gap-5";
  }
  if (count === 4) {
    return "grid grid-cols-2 gap-4 max-w-2xl mx-auto lg:grid-cols-4 lg:max-w-6xl lg:gap-5";
  }
  return "grid grid-cols-2 gap-4 max-w-2xl mx-auto sm:grid-cols-3 lg:grid-cols-5 lg:max-w-6xl lg:gap-4";
}

export default function SocialProofStatsRow({
  stats,
  lang,
  openCampaignsCount,
  showAverageRating = true,
}: {
  stats: SocialProofStats;
  lang: Lang;
  openCampaignsCount?: number | null;
  /** When false, never show the rating stat (e.g. marketing pages matching homepage’s four metrics). */
  showAverageRating?: boolean;
}) {
  const txt = COPY[lang];
  const items: Array<{ key: string; value: number; label: string; kind: "int" | "rating" | "views" }> = [];

  if (typeof stats.completedCollaborations === "number" && stats.completedCollaborations > 0) {
    items.push({
      key: "completed",
      value: stats.completedCollaborations,
      label: txt.completed,
      kind: "int",
    });
  }
  if (typeof stats.activeCreators === "number" && stats.activeCreators > 0) {
    items.push({ key: "creators", value: stats.activeCreators, label: txt.creators, kind: "int" });
  }
  if (typeof stats.brandsCount === "number" && stats.brandsCount > 0) {
    items.push({ key: "brands", value: stats.brandsCount, label: txt.brands, kind: "int" });
  }
  if (typeof stats.totalViews === "number" && stats.totalViews > 0) {
    items.push({ key: "views", value: stats.totalViews, label: txt.views, kind: "views" });
  }
  if (typeof openCampaignsCount === "number" && openCampaignsCount > 0) {
    items.push({
      key: "openCampaigns",
      value: openCampaignsCount,
      label: openCampaignsLabel(openCampaignsCount, lang),
      kind: "int",
    });
  }
  if (
    showAverageRating &&
    typeof stats.averageRating === "number" &&
    stats.averageRating > 0
  ) {
    items.push({
      key: "rating",
      value: stats.averageRating,
      label: txt.rating,
      kind: "rating",
    });
  }

  if (items.length === 0) return null;

  const fifthAloneOnMobile = items.length === 5;

  return (
    <section
      className="relative w-full overflow-hidden border-y border-slate-200/80 py-10 md:py-12"
      aria-label={lang === "el" ? "Στατιστικά πλατφόρμας" : "Platform statistics"}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={STATS_SECTION_BG_STYLE}
        aria-hidden
      />

      <div className="relative w-full max-w-page mx-auto px-4 sm:px-6">
        <ul className={`w-full ${gridLayoutClass(items.length)}`}>
          {items.map((item, index) => {
            const Icon = STAT_ICONS[item.key];
            const centerFifthOnMobile = fifthAloneOnMobile && index === 4;

            return (
              <li
                key={item.key}
                className={`flex min-w-0 flex-col items-center justify-center rounded-2xl px-3 py-5 text-center backdrop-blur-md sm:px-5 sm:py-6 md:px-6 ${
                  item.key === "views"
                    ? "border border-indigo-400/40 bg-gradient-to-br from-indigo-600 via-violet-600 to-indigo-800 shadow-xl shadow-indigo-600/30 ring-1 ring-white/30"
                    : "border border-white/70 bg-white/92 shadow-lg shadow-indigo-950/10 ring-1 ring-white/50"
                } ${
                  centerFifthOnMobile ? "col-span-2 max-w-xs justify-self-center sm:col-span-1 sm:max-w-none" : ""
                }`}
              >
                {Icon ? (
                  <div
                    className={`mb-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl sm:h-14 sm:w-14 ${
                      item.key === "views"
                        ? "bg-white/20 ring-1 ring-white/40"
                        : "bg-gradient-to-br from-indigo-500/15 via-indigo-600/12 to-indigo-800/20 ring-1 ring-indigo-200/60"
                    }`}
                    aria-hidden
                  >
                    <Icon
                      className={`h-6 w-6 sm:h-7 sm:w-7 ${item.key === "views" ? "text-white" : "text-indigo-600"}`}
                      strokeWidth={2.25}
                    />
                  </div>
                ) : null}
                <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl md:text-[2.75rem] md:leading-none">
                  {item.kind === "rating" ? (
                    <>
                      <span className={GRADIENT_NUMBER}>{item.value.toFixed(1)}</span>
                      <span className="ml-0.5 text-2xl text-amber-500 sm:text-3xl" aria-hidden>
                        ★
                      </span>
                    </>
                  ) : item.kind === "views" ? (
                    <span className="text-white">
                      {new Intl.NumberFormat(lang === "el" ? "el-GR" : "en-GB", {
                        notation: "compact",
                        compactDisplay: "short",
                        maximumFractionDigits: 1,
                      }).format(item.value)}
                    </span>
                  ) : (
                    <CountUp value={item.value} className={GRADIENT_NUMBER} />
                  )}
                </p>
                <p className={`mt-2 px-0.5 text-xs font-medium leading-snug sm:text-sm md:text-base ${item.key === "views" ? "text-indigo-100" : "text-slate-600"}`}>
                  {item.label}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
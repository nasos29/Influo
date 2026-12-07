"use client";

import { formatFollowerCompact } from "@/lib/parseFollowers";
import {
  officialYouTubeDashboard,
  type OfficialYouTubeAudienceView,
  type OfficialYouTubeDashboard,
} from "@/lib/social/officialYouTubeDashboard";

type Lang = "el" | "en";

const COPY = {
  el: {
    title: "Επίσημα στατιστικά YouTube",
    badge: "Επαληθευμένο μέσω YouTube API",
    subscribers: "Συνδρομητές",
    totalViews: "Συνολικές προβολές",
    avgViews: "Μ.Ο. προβολών",
    videos: "Βίντεο",
    synced: "Τελευταίος συγχρονισμός",
    topVideos: "Κορυφαία βίντεο",
    audience: "Κοινό από YouTube Analytics",
    age: "Κορυφαία ηλικία",
    male: "Άνδρες",
    female: "Γυναίκες",
    countries: "Χώρες",
    emptyAudience:
      "Δεν υπάρχουν ακόμη στοιχεία κοινού από το YouTube Analytics για αυτό το κανάλι. Θα εμφανιστούν εδώ αυτόματα μόλις το YouTube Analytics έχει δεδομένα.",
    untitled: "Βίντεο YouTube",
    unavailable: "—",
  },
  en: {
    title: "Official YouTube stats",
    badge: "Verified via YouTube API",
    subscribers: "Subscribers",
    totalViews: "Total views",
    avgViews: "Avg views",
    videos: "Videos",
    synced: "Last sync",
    topVideos: "Top videos",
    audience: "Audience from YouTube Analytics",
    age: "Top age",
    male: "Male",
    female: "Female",
    countries: "Countries",
    emptyAudience:
      "No YouTube Analytics audience data yet for this channel. It will appear here automatically once YouTube Analytics has data.",
    untitled: "YouTube video",
    unavailable: "—",
  },
} as const;

function formatCount(value: number | null, empty: string): string {
  if (value == null) return empty;
  return formatFollowerCompact(value);
}

function formatSyncedAt(iso: string | null, lang: Lang, empty: string): string {
  if (!iso) return empty;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return empty;
  return new Intl.DateTimeFormat(lang === "el" ? "el-GR" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ms));
}

function countryName(code: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang === "el" ? "el" : "en"], { type: "region" }).of(code) || code;
  } catch {
    return code;
  }
}

function AudienceBlock({
  audience,
  lang,
}: {
  audience: OfficialYouTubeAudienceView | null;
  lang: Lang;
}) {
  const copy = COPY[lang];
  if (!audience) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-sm leading-relaxed text-slate-600">
        {copy.emptyAudience}
      </p>
    );
  }
  const hasSplit = audience.malePercent != null || audience.femalePercent != null || audience.topAge;
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-slate-900">{copy.audience}</h4>
      {hasSplit ? (
        <dl className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{copy.age}</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">{audience.topAge || copy.unavailable}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{copy.male}</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
              {audience.malePercent == null ? copy.unavailable : `${audience.malePercent}%`}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{copy.female}</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
              {audience.femalePercent == null ? copy.unavailable : `${audience.femalePercent}%`}
            </dd>
          </div>
        </dl>
      ) : null}
      {audience.countries.length ? (
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{copy.countries}</p>
          <ul className="mt-2 space-y-1.5">
            {audience.countries.map((country) => (
              <li key={country.code} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-700">{countryName(country.code, lang)}</span>
                <span className="tabular-nums font-medium text-slate-900">{country.percent}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function StatsCard({ model, lang }: { model: OfficialYouTubeDashboard; lang: Lang }) {
  const copy = COPY[lang];
  const metrics = [
    { label: copy.subscribers, value: formatCount(model.subscribers, copy.unavailable) },
    { label: copy.totalViews, value: formatCount(model.totalViews, copy.unavailable) },
    { label: copy.avgViews, value: formatCount(model.avgViews, copy.unavailable) },
    { label: copy.videos, value: formatCount(model.videoCount, copy.unavailable) },
  ];
  return (
    <section
      aria-labelledby="official-yt-stats-title"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {model.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- YouTube CDN avatars are not in next/image remotePatterns
            <img
              src={model.avatarUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
            />
          ) : (
            <span
              aria-hidden
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-600 text-sm font-bold text-white"
            >
              YT
            </span>
          )}
          <div className="min-w-0">
            <h3 id="official-yt-stats-title" className="text-base font-semibold text-slate-900">
              {copy.title}
            </h3>
            <p className="truncate text-sm text-slate-700">{model.channelName}</p>
            {model.handle ? (
              model.channelUrl ? (
                <a
                  href={model.channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-red-700 hover:underline"
                >
                  {model.handle}
                </a>
              ) : (
                <p className="text-sm font-medium text-slate-600">{model.handle}</p>
              )
            ) : null}
          </div>
        </div>
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
          </svg>
          {copy.badge}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{metric.label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums tracking-tight text-slate-900">{metric.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        {copy.synced}: {formatSyncedAt(model.syncedAt, lang, copy.unavailable)}
      </p>

      {model.videos.length ? (
        <div className="mt-4">
          <h4 className="text-sm font-semibold text-slate-900">{copy.topVideos}</h4>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {model.videos.map((video) => (
              <li key={video.url}>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex gap-3 rounded-lg border border-slate-200 p-2 hover:border-slate-300 hover:bg-slate-50"
                >
                  {video.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- i.ytimg.com posters
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      className="h-14 w-24 shrink-0 rounded-md object-cover bg-slate-100"
                    />
                  ) : (
                    <span className="h-14 w-24 shrink-0 rounded-md bg-slate-100" />
                  )}
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-medium text-slate-900">
                      {video.title || copy.untitled}
                    </span>
                    <span className="mt-1 block text-xs tabular-nums text-slate-500">
                      {formatCount(video.views, copy.unavailable)}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 border-t border-slate-100 pt-4">
        <AudienceBlock audience={model.audience} lang={lang} />
      </div>
    </section>
  );
}

export default function OfficialYouTubeStatsCard({
  lang,
  accounts,
  profileAvatarUrl,
  analyticsVerified,
  audienceMale,
  audienceFemale,
  audienceTopAge,
}: {
  lang: Lang;
  accounts: unknown;
  profileAvatarUrl?: string | null;
  analyticsVerified?: boolean | null;
  audienceMale?: number | null;
  audienceFemale?: number | null;
  audienceTopAge?: string | null;
}) {
  const model = officialYouTubeDashboard({
    accounts,
    profileAvatarUrl,
    analyticsVerified,
    audienceMale,
    audienceFemale,
    audienceTopAge,
  });
  if (!model) return null;
  return <StatsCard model={model} lang={lang} />;
}

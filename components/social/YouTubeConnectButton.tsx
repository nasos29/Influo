"use client";

import { isYouTubeConnectEnabled } from "@/lib/social/youtubeConnectEnabled";

export const YOUTUBE_CONNECT_CONSENT = {
  el: "Συνδέοντας το YouTube, συμφωνείς με την Πολιτική Απορρήτου μας και τους Όρους Παροχής Υπηρεσιών του YouTube (https://www.youtube.com/t/terms).",
  en: "By connecting YouTube, you agree to our Privacy Policy and the YouTube Terms of Service (https://www.youtube.com/t/terms).",
} as const;

type Lang = "el" | "en";

/** Consent line shown near YouTube connect / signup controls. Hidden when the feature flag is off. */
export function YouTubeConnectConsent({
  lang,
  enabled,
  className = "text-xs text-slate-500 leading-relaxed",
}: {
  lang: Lang;
  enabled?: boolean;
  className?: string;
}) {
  if (!(enabled ?? isYouTubeConnectEnabled())) return null;
  return <p className={className}>{YOUTUBE_CONNECT_CONSENT[lang]}</p>;
}

/** Signup / connect CTA for YouTube (flag-gated). */
export function YouTubeConnectButton({
  label,
  disabled,
  onClick,
  className,
  enabled,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  enabled?: boolean;
}) {
  if (!(enabled ?? isYouTubeConnectEnabled())) return null;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={
        className ||
        "inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-sm hover:bg-slate-50 disabled:opacity-60 sm:col-span-2"
      }
    >
      {label}
    </button>
  );
}

"use client";

import { FaYoutube } from "react-icons/fa";
import { isYouTubeConnectEnabled } from "@/lib/social/youtubeConnectEnabled";

export const YOUTUBE_CONNECT_CONSENT = {
  el: "Συνδέοντας το YouTube, συμφωνείς με την Πολιτική Απορρήτου μας και τους Όρους Παροχής Υπηρεσιών του YouTube.",
  en: "By connecting YouTube, you agree to our Privacy Policy and the YouTube Terms of Service.",
} as const;

const YOUTUBE_TERMS_URL = "https://www.youtube.com/t/terms";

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

  const privacyHref = lang === "en" ? "/en/privacy" : "/privacy";
  const linkClass = "underline underline-offset-2 hover:text-slate-700";

  if (lang === "el") {
    return (
      <p className={className}>
        Συνδέοντας το YouTube, συμφωνείς με την{" "}
        <a href={privacyHref} className={linkClass}>
          Πολιτική Απορρήτου
        </a>{" "}
        μας και τους{" "}
        <a
          href={YOUTUBE_TERMS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Όρους Παροχής Υπηρεσιών του YouTube
        </a>
        .
      </p>
    );
  }

  return (
    <p className={className}>
      By connecting YouTube, you agree to our{" "}
      <a href={privacyHref} className={linkClass}>
        Privacy Policy
      </a>{" "}
      and the{" "}
      <a
        href={YOUTUBE_TERMS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        YouTube Terms of Service
      </a>
      .
    </p>
  );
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
        "inline-flex min-h-10 w-full min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 shadow-sm hover:bg-slate-50 disabled:opacity-60 sm:min-h-11 sm:gap-2 sm:px-3 sm:text-sm"
      }
    >
      <FaYoutube aria-hidden className="h-4 w-4 shrink-0 text-[#FF0000]" />
      <span className="text-center leading-tight">{label}</span>
    </button>
  );
}

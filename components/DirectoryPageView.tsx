"use client";

import { Suspense, useState, useEffect } from "react";
import Directory, { type Influencer } from "@/components/Directory";
import DirectoryTopicLinks from "@/components/DirectoryTopicLinks";
import Footer from "@/components/Footer";
import SiteHeader from "@/components/SiteHeader";
import { usePathname } from "next/navigation";
import { getStoredLanguage } from "@/lib/language";

type Lang = "el" | "en";

const t = {
  el: {
    title: "Κατάλογος Δημιουργών",
    subtitle: "Ανακαλύψτε τους καλύτερους influencers και content creators",
    stats_note: "Όλα τα προφίλ έχουν στατιστικά πρόσφατα ελεγμένα από το Influo · το μπλε τικ σημαίνει ότι έχουν ελεγχθεί και τα audience analytics",
  },
  en: {
    title: "Influencer Directory",
    subtitle: "Discover the best content creators",
    stats_note: "All profiles have stats recently checked by Influo · the blue tick means audience analytics are verified too",
  }
};

export default function DirectoryPageView({
  initialInfluencers = [],
  initialTotal = 0,
  heading,
  preset,
}: {
  initialInfluencers?: Influencer[];
  initialTotal?: number;
  heading?: { h1: string; subtitle: string };
  preset?: { skills?: string[]; location?: string; platform?: string; category?: string };
}) {
  const pathname = usePathname();
  const [lang, setLang] = useState<Lang>(pathname?.startsWith("/en") ? "en" : getStoredLanguage());

  useEffect(() => {
    setLang(pathname?.startsWith("/en") ? "en" : getStoredLanguage());
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden bg-gradient-to-br from-slate-50 via-white to-blue-50/30">
      <SiteHeader lang={lang} onLangChange={setLang} />

      {/* Content */}
      <main className="flex-1 min-w-0">
        <div className="max-w-page mx-auto px-4 sm:px-6 py-8 min-w-0">
          <div className="mb-8">
            <h1 className="text-4xl font-bold text-slate-900 mb-2">{heading?.h1 || t[lang].title}</h1>
            <p className="text-lg text-slate-600">{heading?.subtitle || t[lang].subtitle}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-slate-500">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-white" aria-hidden>
                <svg className="h-2.5 w-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                </svg>
              </span>
              {t[lang].stats_note}
            </p>
          </div>

          <Suspense fallback={<div className="h-40 rounded-2xl bg-white/60 animate-pulse" aria-hidden />}>
            <Directory lang={lang} initialInfluencers={initialInfluencers} initialTotal={initialTotal} preset={preset} />
          </Suspense>
        </div>
      </main>

      <DirectoryTopicLinks lang={lang} />

      {/* Footer */}
      <Footer lang={lang} />
    </div>
  );
}

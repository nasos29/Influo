"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import BrandSignupForm from "@/components/BrandSignupForm";
import SiteHeader from "@/components/SiteHeader";
import { getStoredLanguage, setStoredLanguage, type Language } from "@/lib/language";
import { resolveSignupFormLang } from "@/lib/signupFormLang";

export default function BrandSignupPage() {
  const pathname = usePathname();
  const [lang, setLang] = useState<Language>(() =>
    resolveSignupFormLang(undefined, pathname, "el")
  );

  useEffect(() => {
    const queryLang = new URLSearchParams(window.location.search).get("lang");
    if (queryLang === "en" || queryLang === "el") {
      setStoredLanguage(queryLang);
      setLang(queryLang);
      return;
    }
    setLang(resolveSignupFormLang(undefined, pathname, getStoredLanguage()));
  }, [pathname]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50">
      <SiteHeader
        lang={lang}
        onLangChange={(next) => {
          setStoredLanguage(next);
          setLang(next);
        }}
      />
      <div className="flex items-center justify-center p-4 py-10">
        <div className="w-full max-w-4xl">
          <BrandSignupForm lang={lang} />
        </div>
      </div>
    </div>
  );
}

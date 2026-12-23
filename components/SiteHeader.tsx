"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import InfluoLogo from "@/components/InfluoLogo";
import SignupChoiceModal from "@/components/SignupChoiceModal";
import { usePathname, useRouter } from "next/navigation";
import { setStoredLanguage } from "@/lib/language";
import { alternateLocalePath, usePublicAccountNav } from "@/lib/publicAccountNav";

type Lang = "el" | "en";

const NAV = {
  el: {
    home: "Αρχική",
    influencers: "Δημιουργοί",
    campaigns: "Καμπάνιες",
    forBrands: "Για brands",
    collaborations: "Πρόσφατες Συνεργασίες",
    forInfluencers: "Για influencers",
    docs: "Οδηγός",
    signup: "Εγγραφή",
    menu: "Μενού",
    close: "Κλείσιμο",
  },
  en: {
    home: "Home",
    influencers: "Influencers",
    campaigns: "Campaigns",
    forBrands: "For brands",
    collaborations: "Recent Collaborations",
    forInfluencers: "For influencers",
    docs: "Guide",
    signup: "Sign up",
    menu: "Menu",
    close: "Close",
  },
} as const;

function navHref(lang: Lang, elPath: string, enPath: string): string {
  return lang === "en" ? enPath : elPath;
}

function pathMatches(pathname: string, candidates: string[]): boolean {
  const path = (pathname || "/").split("?")[0] || "/";
  return candidates.some((c) => {
    if (c === "/" || c === "/en") return path === c;
    return path === c || path.startsWith(`${c}/`);
  });
}

function linkClass(active: boolean): string {
  const hover = "rounded-lg px-3 py-1.5 transition-colors hover:bg-slate-100 hover:text-slate-900";
  return active ? `${hover} text-slate-900 font-semibold` : `${hover} text-slate-700`;
}

function avatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "U";
  return trimmed.charAt(0).toUpperCase();
}

function AccountAvatar({
  href,
  imageUrl,
  name,
  label,
  lang,
}: {
  href: string;
  imageUrl: string;
  name: string;
  label: string;
  lang: Lang;
}) {
  const alt = name.trim() || (lang === "el" ? "Προφίλ" : "Profile");
  const safeUrl = /^https:\/\//i.test(imageUrl) && !/["'()\\\s]/.test(imageUrl) ? imageUrl : "";
  return (
    <Link
      href={href}
      aria-label={label || alt}
      className="inline-flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-slate-300 bg-slate-100 transition-opacity hover:opacity-80"
      style={safeUrl ? { backgroundImage: `url("${safeUrl}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
    >
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={alt}
          width={40}
          height={40}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-500 to-purple-500 text-sm font-semibold text-white">
          {avatarInitial(name)}
        </span>
      )}
    </Link>
  );
}

export default function SiteHeader({
  lang,
  onLangChange,
  onSignup,
}: {
  lang: Lang;
  /** Opens the page's own signup role choice; when omitted the header shows its own SignupChoiceModal. */
  onSignup?: () => void;
  /** Called when language toggles (useful on pages without `/en` mirrors). */
  onLangChange?: (lang: Lang) => void;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  const { identityReady, userKind, dashboardPath, dashboardLabel, avatarUrl, avatarName } = usePublicAccountNav(lang);
  const t = NAV[lang];

  const items = [
    {
      key: "home",
      label: t.home,
      href: navHref(lang, "/", "/en"),
      active: pathMatches(pathname, ["/", "/en"]),
    },
    {
      key: "influencers",
      label: t.influencers,
      href: navHref(lang, "/directory", "/en/directory"),
      active: pathMatches(pathname, ["/directory", "/en/directory", "/in", "/influencer"]),
    },
    {
      key: "campaigns",
      label: t.campaigns,
      href: navHref(lang, "/campaigns", "/en/campaigns"),
      active: pathMatches(pathname, ["/campaigns", "/en/campaigns"]),
    },
    {
      key: "for-brands",
      label: t.forBrands,
      href: navHref(lang, "/for-brands", "/en/for-brands"),
      active: pathMatches(pathname, ["/for-brands", "/en/for-brands"]),
    },
    {
      key: "collaborations",
      label: t.collaborations,
      href: navHref(lang, "/collaborations", "/en/collaborations"),
      active: pathMatches(pathname, ["/collaborations", "/en/collaborations"]),
    },
    {
      key: "for-influencers",
      label: t.forInfluencers,
      href: navHref(lang, "/for-influencers", "/en/for-influencers"),
      active: pathMatches(pathname, ["/for-influencers", "/en/for-influencers"]),
    },
    {
      key: "docs",
      label: t.docs,
      href: navHref(lang, "/docs", "/en/docs"),
      active: pathMatches(pathname, ["/docs", "/en/docs"]),
    },
  ].filter((item) => {
    const signedIn = identityReady && userKind !== "none";
    if (item.key === "docs") return signedIn;
    if (item.key === "for-brands" || item.key === "for-influencers") return !signedIn;
    return true;
  });

  const switchLang = () => {
    const next: Lang = lang === "el" ? "en" : "el";
    setStoredLanguage(next);
    onLangChange?.(next);
    const href = alternateLocalePath(pathname, next);
    if (href !== pathname) router.push(href);
    setMobileOpen(false);
  };

  // Pending + hot-slot stay in the DOM for the head boot script (cached avatar /
  // likely session) so guests keep «Σύνδεση» in SSR HTML with no grey-circle flash.
  const bootSlots = (
    <>
      <span
        className={`header-avatar-pending h-10 w-10 rounded-full bg-slate-200 animate-pulse ${identityReady ? "hidden" : "inline-block"}`}
        aria-hidden
      />
      <a
        href="/dashboard"
        className="header-avatar-hot-slot hidden h-10 w-10 overflow-hidden rounded-full border-2 border-slate-300 bg-slate-100"
        aria-label={lang === "el" ? "Προφίλ" : "Profile"}
        suppressHydrationWarning
      />
    </>
  );

  const accountLink = !identityReady ? (
    bootSlots
  ) : userKind === "none" ? (
    <>
      {bootSlots}
      <Link
        href={dashboardPath}
        className="header-login-link inline-flex min-h-[44px] items-center text-sm font-medium text-blue-600 hover:underline whitespace-nowrap"
      >
        {dashboardLabel}
      </Link>
    </>
  ) : (
    <AccountAvatar
      href={dashboardPath}
      imageUrl={avatarUrl}
      name={avatarName}
      label={dashboardLabel}
      lang={lang}
    />
  );

  const showSignup = identityReady && userKind === "none";
  const openSignup = () => {
    setMobileOpen(false);
    if (onSignup) onSignup();
    else setSignupOpen(true);
  };

  const langButton = (
    <button
      type="button"
      onClick={switchLang}
      className="inline-flex min-h-[44px] items-center text-xs font-medium border border-slate-200 px-3 rounded hover:bg-slate-50 text-slate-600 transition-colors"
      aria-label="Toggle language"
    >
      {lang === "el" ? "EN" : "EL"}
    </button>
  );

  return (
    <header className="site-header sticky top-0 z-40 border-b border-slate-200/50 bg-white/92 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <div className="max-w-page mx-auto flex justify-between items-center px-4 sm:px-6 py-4 gap-3">
        <Link href={lang === "en" ? "/en" : "/"} className="flex items-center gap-2 shrink-0" aria-label="Influo Home">
          <InfluoLogo className="h-10 w-auto" title="Influo" />
        </Link>

        <nav className="hidden md:flex items-center gap-6 min-w-0" aria-label="Main navigation">
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium">
            {items.map((item) => (
              <li key={item.key}>
                <Link href={item.href} className={linkClass(item.active)} aria-current={item.active ? "page" : undefined}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3 shrink-0">
            {showSignup ? (
              <button
                type="button"
                onClick={openSignup}
                className="header-signup-btn inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                {t.signup}
              </button>
            ) : null}
            {accountLink}
            {langButton}
          </div>
        </nav>

        <div className="flex items-center gap-2 md:hidden shrink-0">
          {accountLink}
          {langButton}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="p-2 text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label={mobileOpen ? t.close : t.menu}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav className="md:hidden border-t border-slate-200 bg-white" aria-label="Mobile navigation">
          <ul className="px-4 py-3 space-y-1">
            {showSignup ? (
              <li>
                <button
                  type="button"
                  onClick={openSignup}
                  className="header-signup-btn block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  {t.signup}
                </button>
              </li>
            ) : null}
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`block rounded-lg px-3 py-2 text-sm transition-colors hover:bg-slate-100 hover:text-slate-900 ${
                    item.active ? "bg-slate-100 text-slate-900 font-semibold" : "text-slate-700"
                  }`}
                  aria-current={item.active ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {onSignup ? null : <SignupChoiceModal open={signupOpen} onClose={() => setSignupOpen(false)} lang={lang} />}
    </header>
  );
}

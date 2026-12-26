"use client";

import { useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getStoredLanguage } from "@/lib/language";
import Footer from "../../components/Footer";
import SiteHeader from "@/components/SiteHeader";
import DocsToc, { type DocsTocGroup } from "@/components/DocsToc";
import { FaChevronDown } from "react-icons/fa";
import { NEW_BADGE_MAX_DAYS } from "@/lib/badges";

type Lang = "el" | "en";

const t = {
  el: {
    title: "Οδηγός Χρήστη",
    subtitle: "Για creators και επιχειρήσεις",
    back: "Επιστροφή",
    nav_home: "Αρχική",
    back_top: "Πίσω στην κορυφή",
    see_campaigns: "Δες τις ανοιχτές καμπάνιες",
    manage_campaigns: "Διαχείριση καμπανιών",
  },
  en: {
    title: "User Guide",
    subtitle: "For creators and businesses",
    back: "Back",
    nav_home: "Home",
    back_top: "Back to top",
    see_campaigns: "See open campaigns",
    manage_campaigns: "Manage campaigns",
  }
};

const TOC_GROUPS: DocsTocGroup[] = [
  {
    title: { el: "Για creators", en: "For creators" },
    items: [
      { id: "services", label: { el: "Υπηρεσίες και τιμές", en: "Services and prices" } },
      { id: "profile", label: { el: "Προφίλ και στατιστικά", en: "Profile and stats" } },
      { id: "influencer-tools", label: { el: "Εργαλεία creator", en: "Creator tools" } },
      { id: "counter", label: { el: "Αντιπροσφορά", en: "Counter-proposal" } },
    ],
  },
  {
    title: { el: "Για επιχειρήσεις", en: "For businesses" },
    items: [
      { id: "hire", label: { el: "Συνεργασία και πρόσκληση", en: "Collaborate and invite" } },
      { id: "campaigns", label: { el: "Καμπάνιες", en: "Campaigns" } },
      { id: "proposals", label: { el: "Προσφορές", en: "Proposals" } },
      { id: "brand-tools", label: { el: "Εργαλεία επιχείρησης", en: "Business tools" } },
    ],
  },
  {
    title: { el: "Γενικά", en: "General" },
    items: [
      { id: "badges", label: { el: "Badges", en: "Badges" } },
      { id: "agreement", label: { el: "Συμφωνία", en: "Agreement" } },
      { id: "messages", label: { el: "Μηνύματα", en: "Messages" } },
      { id: "notifications", label: { el: "Ειδοποιήσεις", en: "Notifications" } },
      { id: "report", label: { el: "Αναφορά χρήστη", en: "Report a user" } },
      { id: "reviews", label: { el: "Reviews", en: "Reviews" } },
      { id: "tips", label: { el: "Συμβουλές", en: "Tips" } },
      { id: "faq", label: { el: "FAQ", en: "FAQ" } },
      { id: "support", label: { el: "Υποστήριξη", en: "Support" } },
    ],
  },
];

function IconBox({ children }: { children: ReactNode }) {
  return (
    <div className="w-10 h-10 shrink-0 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
      {children}
    </div>
  );
}

function SectionHeading({
  id,
  icon,
  children,
}: {
  id: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <h2
      id={id}
      className="scroll-mt-28 text-2xl font-bold text-slate-900 mb-6 flex items-center gap-3 tracking-tight"
    >
      <IconBox>{icon}</IconBox>
      <span>{children}</span>
    </h2>
  );
}

function NumberedSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-3 my-6">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3 items-start min-w-0 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
          <span className="shrink-0 w-8 h-8 rounded-full bg-slate-900 text-white text-sm font-semibold flex items-center justify-center" aria-hidden>
            {i + 1}
          </span>
          <span className="pt-1 text-slate-700 text-sm md:text-base leading-relaxed min-w-0">{step}</span>
        </li>
      ))}
    </ol>
  );
}

function StatusPill({ label, tone, desc }: { label: string; tone: string; desc: string }) {
  return (
    <li className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3 min-w-0">
      <span className={`inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>
        {label}
      </span>
      <span className="text-sm text-slate-700 leading-relaxed min-w-0">{desc}</span>
    </li>
  );
}

const icons = {
  badge: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  ),
  profile: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  ),
  proposals: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  campaigns: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.993 3.993 0 01-1.564-.317z" />
    </svg>
  ),
  tools: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  counter: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zM8 10.5h6M8 13.5h4.5M15.5 8.4A4 4 0 0 0 13 7.5a4.5 4.5 0 0 0 0 9 4 4 0 0 0 2.5-.9" />
    </svg>
  ),
  agreement: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  messages: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
    </svg>
  ),
  reviews: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.364 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.364-1.118L2.98 9.72c-.783-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    </svg>
  ),
  tips: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
    </svg>
  ),
  faq: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  report: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 2H21l-3 6 3 6h-8.5l-1-2H5a2 2 0 00-2 2z" />
    </svg>
  ),
  support: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </svg>
  ),
};

type FaqEntry = { q: Record<Lang, string>; a: Record<Lang, string> };

/** FAQ — ενημερώνεται μαζί με νέες λειτουργίες πλατφόρμας */
const FAQ_ITEMS: FaqEntry[] = [
  {
    q: {
      el: "Πώς ορίζω τιμές και τι σημαίνει «Από 50 €»;",
      en: "How do I set prices, and what does “From 50 €” mean?",
    },
    a: {
      el: "Στην εγγραφή ή στο Dashboard βάζετε έναν ακέραιο σε ευρώ ανά υπηρεσία, για παράδειγμα 50 €. Κενό σημαίνει ότι δεν την προσφέρετε. Οι υπηρεσίες Instagram, TikTok και YouTube ανοίγουν μόνο με δηλωμένο λογαριασμό. UGC και «Άλλα» μένουν διαθέσιμα. Το «Από» είναι η φθηνότερη υπηρεσία· οι επιπλέον χρεώσεις δεν μετρούν. Οι τιμές φαίνονται σε όλους.",
      en: "At signup or in the Dashboard you enter one whole number in euros per service, for example 50 €. Empty means you do not offer it. Instagram, TikTok, and YouTube services open only when that account is added. UGC and Other stay available. “From” is the cheapest service; extra charges do not count. Prices are visible to everyone.",
    },
  },
  {
    q: {
      el: "Πώς στέλνω πρόσκληση σε καμπάνια και πού τη βλέπει ο creator;",
      en: "How do I invite someone to a campaign, and where does the creator see it?",
    },
    a: {
      el: "Στο προφίλ, το κουμπί «Πρόσκληση σε καμπάνια» ανοίγει τις ανοιχτές και πρόχειρες καμπάνιες σας. Χωρίς καμπάνια, σας ζητά να δημιουργήσετε μία. Με την αποστολή, ο creator παίρνει πρόταση με υπηρεσία «Καμπάνια: …» και μήνυμα. Στις καμπάνιες του φαίνεται ως πρόσκληση όταν η πρόσκληση καταγραφεί.",
      en: "On the profile, Invite to campaign opens your open and draft campaigns. With none, it asks you to create one. After you send it, the creator gets a proposal whose service is “Campaign: …” plus a message. On their campaign list it shows as an invite when the invite is recorded.",
    },
  },
  {
    q: {
      el: "Πώς υπολογίζεται το CPM και τι είναι τα κορυφαία posts;",
      en: "How is CPM calculated, and what are top posts?",
    },
    a: {
      el: "Το CPM είναι η τιμή του βίντεο της πλατφόρμας διά τις μέσες προβολές της ίδιας πλατφόρμας, επί 1.000. Instagram: Reel. TikTok και YouTube: Video. Φαίνεται μόνο με τουλάχιστον 100 μέσες προβολές. Στην καρτέλα Στατιστικά φαίνονται 3 κορυφαία posts· αν υπάρχουν σε περισσότερους λογαριασμούς, μπαίνει πρώτα ένα από κάθε λογαριασμό. Ανοίγουν όπως το portfolio. Η ανανέωση κάθε 15 ημέρες τα κρατά όταν η απάντηση τα περιλαμβάνει.",
      en: "CPM is that platform’s video price divided by its own average views, times 1,000. Instagram uses the Reel. TikTok and YouTube use the Video. It appears only with at least 100 average views. Stats shows 3 top posts; when more than one account has them, one from each account comes first. They open like the portfolio. The 15-day refresh keeps them when the response includes them.",
    },
  },
  {
    q: {
      el: "Πώς εγγράφομαι από τη σελίδα σύνδεσης;",
      en: "How do I sign up from the login page?",
    },
    a: {
      el: "Κάτω από το κουμπί εισόδου, το «Εγγραφείτε» ανοίγει την ίδια επιλογή με την αρχική: λογαριασμός creator ή λογαριασμός επιχείρησης.",
      en: "Under the sign-in button, Sign up opens the same choice as the homepage: a creator account or a business account.",
    },
  },
  {
    q: {
      el: "Πώς μπορώ να αυξήσω το engagement rate μου;",
      en: "How can I increase my engagement rate?",
    },
    a: {
      el: "Συνεπής δημοσίευση, ποιοτικό περιεχόμενο που «μιλάει» στο κοινό σας, αλληλεπίδραση με σχόλια και μηνύματα, σωστή χρήση hashtags και αναλύσεις για το τι αποδίδει καλύτερα στα δικά σας posts.",
      en: "Post consistently, create quality content your audience cares about, reply to comments and DMs, use hashtags thoughtfully, and review what performs best to double down on what works.",
    },
  },
  {
    q: {
      el: "Πώς ξέρω αν ένας influencer είναι αξιόπιστος;",
      en: "How do I know if an influencer is trustworthy?",
    },
    a: {
      el: "Ελέγξτε το επαληθευμένο προφίλ (verified), reviews και rating, συνέπεια περιεχομένου, ρεαλιστικό engagement, σήματα όπως «Ιδιωτικό», «Ύποπτο ER», «Εκτίμηση» ή «Λίγα δεδομένα» στον κατάλογο, και πραγματικό χρόνο απόκρισης στο προφίλ (όχι πάντα 24h).",
      en: "Check verification, reviews and rating, content consistency, realistic engagement, directory signals like Private, Suspicious ER, Estimate, or Few posts, and real response time on the profile (not always 24h).",
    },
  },
  {
    q: {
      el: "Μπορώ να απορρίψω μια προσφορά;",
      en: "Can I reject a proposal?",
    },
    a: {
      el: "Ναι. Μπορείτε να την απορρίψετε ή να προτείνετε διαφορετικούς όρους μέσω αντιπροσφοράς (counter-proposal), ανάλογα με το τι σας ταιριάζει.",
      en: "Yes. You can reject it or suggest different terms via a counter-proposal, depending on what works for you.",
    },
  },
  {
    q: {
      el: "Πώς γίνομαι επαληθευμένος (verified) influencer;",
      en: "How do I become a verified influencer?",
    },
    a: {
      el: "Υποβάλλετε πλήρες προφίλ με αληθινά στοιχεία και συνδέσμους κοινωνικών δικτύων. Η ομάδα ελέγχει το αίτημα· μετά την έγκριση είστε εγκεκριμένος influencer, εμφανίζεστε στον κατάλογο με ✓ «Στατιστικά ελεγμένα από το Influo» και μπορείτε να κάνετε αίτηση σε ανοιχτές καμπάνιες.",
      en: "Complete your profile with accurate info and social links. Our team reviews applications; once approved you are an approved influencer, appear in the directory with the ✓ “Stats checked by Influo” mark, and can apply to open campaigns.",
    },
  },
  {
    q: {
      el: "Τι είναι οι καμπάνιες και πώς κάνω αίτηση ως influencer;",
      en: "What are campaigns and how do I apply as an influencer?",
    },
    a: {
      el: "Οι καμπάνιες είναι briefs που δημοσιεύουν επαληθευμένα brands. Όλοι βλέπουν τις ανοιχτές καμπάνιες στη δημόσια σελίδα /campaigns· αίτηση κάνουν μόνο οι εγκεκριμένοι influencers, με προτεινόμενη τιμή, links προηγούμενης δουλειάς (μόνο από social δίκτυα, π.χ. Instagram/TikTok/YouTube) και προαιρετικό μήνυμα. Το brand ενημερώνει την κατάσταση (εκκρεμεί, shortlist, απόρριψη). Αν μπείτε σε shortlist, μπορείτε να υποβάλετε link παράδοσης (deliverable) και το brand να το εγκρίνει ή να ζητήσει αλλαγές.",
      en: "Campaigns are briefs published by verified brands. Everyone can browse open campaigns on /en/campaigns; only approved influencers can apply, with a proposed rate, links to past work (social networks only, e.g. Instagram/TikTok/YouTube) and an optional message. The brand updates status (pending, shortlisted, rejected). If shortlisted, you can submit a deliverable URL and the brand can approve it or request changes.",
    },
  },
  {
    q: {
      el: "Πώς δημοσιεύω καμπάνια ως brand;",
      en: "How do I publish campaigns as a brand?",
    },
    a: {
      el: "Από το Brand Dashboard, στο tab Καμπάνιες, δημιουργείτε καμπάνια με τίτλο, περιγραφή, budget και προαιρετικά προθεσμία και deliverables. Το brand σας πρέπει να είναι επαληθευμένο. Όταν η κατάσταση είναι «Ανοιχτή», οι εγκεκριμένοι influencers τη βλέπουν και μπορούν να κάνουν αίτηση. Στις αιτήσεις σε shortlist μπορείτε να ελέγξετε και να εγκρίνετε την παράδοση περιεχομένου.",
      en: "From Brand Dashboard → Campaigns, create a campaign with title, description, budget, and optional deadline and deliverables. Your brand must be verified. When status is Open, approved influencers can see it and apply. For shortlisted applications you can review and approve content deliverables.",
    },
  },
  {
    q: {
      el: "Είναι δωρεάν η εγγραφή και η χρήση του Influo;",
      en: "Is signing up and using Influo free?",
    },
    a: {
      el: "Η εγγραφή, η δημοσίευση καμπάνιας και η αίτηση είναι δωρεάν. Το Influo δεν παίρνει προμήθεια. Η πληρωμή της συνεργασίας γίνεται απευθείας μεταξύ επιχείρησης και creator. Ελέγξτε τους όρους χρήσης για εμπορικές λεπτομέρειες.",
      en: "Signing up, publishing a campaign, and applying are free. Influo takes no commission. Payment for a collaboration happens directly between the business and the creator. See the Terms of Service for commercial details.",
    },
  },
  {
    q: {
      el: "Πώς λειτουργούν τα μηνύματα και οι ειδοποιήσεις;",
      en: "How do messages and notifications work?",
    },
    a: {
      el: "Τα brands ξεκινούν συνομιλία από προφίλ ή προσφορά· οι influencers απαντούν στην υπάρχουσα συνομιλία. Μπορείτε να επισυνάψετε εικόνες, PDF ή αρχεία κειμένου (έως 10MB) και βίντεο (MP4, MOV, WebM, M4V, 3GP, έως 2GB)· τα μεγάλα βίντεο ανεβαίνουν στο παρασκήνιο με γραμμή προόδου. Λαμβάνετε email και, αν ενεργοποιηθεί, push για νέα μηνύματα.",
      en: "Brands start chats from a profile or proposal; influencers reply in that thread. You can attach images, PDFs, or text files (up to 10MB) and videos (MP4, MOV, WebM, M4V, 3GP, up to 2GB); large videos upload in the background with a progress bar. You get email and, if enabled, push for new messages.",
    },
  },
  {
    q: {
      el: "Πώς ορίζω αν είμαι διαθέσιμος για συνεργασίες;",
      en: "How do I set whether I’m available for collaborations?",
    },
    a: {
      el: "Στο Influencer Dashboard → Προφίλ επιλέγετε «Διαθέσιμος» ή «Μη διαθέσιμος προσωρινά». Η κατάσταση φαίνεται στο δημόσιο προφίλ και τα brands μπορούν να φιλτράρουν τον κατάλογο ώστε να βλέπουν κυρίως διαθέσιμους creators.",
      en: "In Influencer Dashboard → Profile choose Available or Temporarily unavailable. Status shows on your public profile and brands can filter the directory to focus on available creators.",
    },
  },
  {
    q: {
      el: "Τι σημαίνει ο χρόνος απάντησης στο προφίλ;",
      en: "What does response time on the profile mean?",
    },
    a: {
      el: "Υπολογίζεται από πραγματικές συνομιλίες (μήνυμα brand → απάντηση influencer). Αν δεν υπάρχουν αρκετά δεδομένα, εμφανίζεται παύλα (—) αντί για ψεύτικο «24h». Το ποσοστό ολοκλήρωσης βασίζεται στις προσφορές σας.",
      en: "It’s computed from real chats (brand message → influencer reply). If there isn’t enough data, you’ll see a dash (—) instead of a fake “24h”. Completion rate is based on your proposals.",
    },
  },
  {
    q: {
      el: "Πού βρίσκω τα εργαλεία ως influencer;",
      en: "Where do I find tools as an influencer?",
    },
    a: {
      el: "Dashboard → tab «Εργαλεία». Μετά την έγκριση: προσωπικό link (και σύντομο slug), κείμενο για bio, QR code και media kit PDF (Εκτύπωση → Αποθήκευση ως PDF).",
      en: "Dashboard → Tools tab. After approval: personal profile link (and short slug), bio text, QR code, and media kit PDF (Print → Save as PDF).",
    },
  },
  {
    q: {
      el: "Τι κάνουν τα εργαλεία brand στο dashboard;",
      en: "What do brand tools in the dashboard do?",
    },
    a: {
      el: "Brand Dashboard → «Εργαλεία»: budget estimator, export/σύγκριση shortlist, checklist, UTM, brief, ROI log, brand kit PDF και έτοιμα μηνύματα. Πολλά βασίζονται στη shortlist· checklist/ROI/snippets μένουν στον browser σας.",
      en: "Brand Dashboard → Tools: budget estimator, shortlist export/compare, checklist, UTM, brief, ROI log, brand kit PDF, and message snippets. Many use the shortlist; checklist/ROI/snippets stay in your browser.",
    },
  },
  {
    q: {
      el: "Μπορώ να «εγκαταστήσω» το Influo ως εφαρμογή στο κινητό;",
      en: "Can I install Influo as an app on my phone?",
    },
    a: {
      el: "Ναι. Ανοίξτε το influo.gr από Chrome (Android) ή Safari (iPhone) και χρησιμοποιήστε «Εγκατάσταση» / «Προσθήκη στην αρχική οθόνη» για εμπειρία παρόμοια με εφαρμογή (PWA), χωρίς Play Store ή App Store.",
      en: "Yes. Open influo.gr in Chrome (Android) or Safari (iOS) and use Install / Add to Home Screen for an app-like PWA experience without an app store download.",
    },
  },
  {
    q: {
      el: "Πώς αφήνω review μετά από συνεργασία;",
      en: "How do I leave a review after a collaboration?",
    },
    a: {
      el: "Αξιολογεί μόνο brand που συνεργάστηκε μέσα από το Influo: είτε με αποδεκτή συμφωνία συνεργασίας σε προσφορά, είτε με εγκεκριμένη παράδοση σε καμπάνια. Συνδεθείτε ως brand, ανοίξτε το προφίλ του influencer → tab Reviews και υποβάλετε βαθμολογία και κείμενο.",
      en: "Only a brand that collaborated through Influo can review: either via an accepted collaboration agreement on a proposal, or an approved campaign deliverable. Sign in as a brand, open the influencer’s profile → Reviews, and submit a rating and text.",
    },
  },
  {
    q: {
      el: "Τι σημαίνει «επαληθευμένο» brand;",
      en: "What does a verified brand mean?",
    },
    a: {
      el: "Σημαίνει ότι η ομάδα έχει ελέγξει στοιχεία της επιχείρησης ώστε να εμφανίζονται δημόσια καμπάνιες και να υπάρχει εμπιστοσύνη για τους influencers. Μόνο verified brands δημοσιεύουν ανοιχτές καμπάνιες.",
      en: "It means our team has reviewed business details so public campaigns are shown and influencers can trust who they apply to. Only verified brands publish open campaigns.",
    },
  },
  {
    q: {
      el: "Πόσο μένει ανοιχτή μια καμπάνια;",
      en: "How long does a campaign stay open?",
    },
    a: {
      el: "Επιλέγετε παράθυρο αιτήσεων 3, 7 ή 14 ημέρες (προεπιλογή 7) από το άνοιγμα· η προθεσμία αποθηκεύεται αυτόματα. Η κάρτα δείχνει «Κλείνει αυτόματα σε N μέρες» ή «Λήγει σε…». 3 μέρες πριν το brand παίρνει υπενθύμιση· στο κλείσιμο ενημερώνονται brand και αιτούντες σε εκκρεμότητα. Οι ληγμένες δεν εμφανίζονται δημόσια. Για ξανάνοιγμα: κατάσταση «Ανοιχτή» με νέο παράθυρο αιτήσεων.",
      en: "You choose a 3, 7, or 14-day application window (default 7) from opening; the close time is saved automatically. The card shows “Closes automatically in N days” or “Ends in…”. Three days before, the brand gets a reminder; on close, brand and pending applicants are emailed. Expired campaigns leave the public list. To reopen, set status to Open with a new application window.",
    },
  },
  {
    q: {
      el: "Πώς επικοινωνώ με την υποστήριξη;",
      en: "How do I contact support?",
    },
    a: {
      el: "Στείλτε email στο support@influo.gr ή χρησιμοποιήστε τη φόρμα επικοινωνίας / help desk της ιστοσελίδας. Ωράριο ενδεικτικά: Δευτέρα–Παρασκευή, 10:00–18:00 (ώρα Ελλάδας).",
      en: "Email support@influo.gr or use the site’s contact / help desk form. Indicative hours: Monday–Friday, 10:00–18:00 (Greece time).",
    },
  },
  {
    q: {
      el: "Τα προσωπικά μου δεδομένα είναι ασφαλή;",
      en: "Is my personal data secure?",
    },
    a: {
      el: "Η πλατφόρμα χρησιμοποιεί σύγχρονη υποδομή (HTTPS), ασφαλή authentication και πρακτικές σύμφωνα με την πολιτική απορρήτου. Διαβάστε την Πολιτική Απορρήτου για λεπτομέρειες επεξεργασίας και δικαιωμάτων σας.",
      en: "We use HTTPS, secure authentication, and practices described in our Privacy Policy. Read it for details on processing and your rights.",
    },
  },
  {
    q: {
      el: "Μπορώ να έχω ταυτόχρονα λογαριασμό influencer και brand;",
      en: "Can I have both an influencer and a brand account?",
    },
    a: {
      el: "Συνήθως πρόκειται για ξεχωριστούς ρόλους και λογαριασμούς (διαφορετικό email/εγγραφή ανά ρόλο). Ακολουθήστε τις οδηγίες εγγραφής για κάθε τύπο λογαριασμού ώστε το προφίλ και τα δικαιώματα να είναι σωστά.",
      en: "Usually these are separate roles and accounts (different signup per role). Follow the signup flow for each so your profile and permissions stay correct.",
    },
  },
  {
    q: {
      el: "Πώς λειτουργεί η αντιπροσφορά (counter-proposal);",
      en: "How does a counter-proposal work?",
    },
    a: {
      el: "Όταν λάβετε προσφορά από brand, μπορείτε να προτείνετε διαφορετικό budget ή όρους. Το brand βλέπει την αντιπροσφορά και μπορεί να την αποδεχτεί ή να την απορρίψει. Έτσι συμφωνείτε χωρίς να ξεκινάτε από την αρχή.",
      en: "When you receive a brand proposal, you can suggest different budget or terms. The brand accepts or rejects your counter. That way you align without restarting from scratch.",
    },
  },
  {
    q: {
      el: "Τι είναι η συμφωνία συνεργασίας (agreement) και γιατί χρειάζεται;",
      en: "What is the collaboration agreement and why does it matter?",
    },
    a: {
      el: "Μετά την αποδοχή προσφοράς, εμφανίζονται όροι που πρέπει να αποδεχτούν και οι δύο πλευρές. Μόνο όταν γίνει αμοιβαία αποδοχή η συνεργασία καταγράφεται επίσημα (π.χ. Past Brands). Προστατεύει brand και influencer με κοινούς κανόνες.",
      en: "After a proposal is accepted, terms appear that both sides must accept. Only after mutual acceptance is the collaboration recorded officially (e.g. Past Brands). It protects both parties with shared rules.",
    },
  },
  {
    q: {
      el: "Πώς ακυρώνω μια συμφωνία;",
      en: "How do I cancel an agreement?",
    },
    a: {
      el: "Όσο η δουλειά δεν έχει ολοκληρωθεί, επιχείρηση ή δημιουργός πατά «Ακύρωση συμφωνίας» (στις Προσφορές, στις Καμπάνιες ή στη συνομιλία). Ο λόγος είναι υποχρεωτικός (τουλάχιστον 10 χαρακτήρες) και κοινοποιείται στην άλλη πλευρά, με μήνυμα και email. Αν την ακυρώσει η ομάδα Influo, φαίνεται ως ακύρωση από τη Διαχείριση. Μια εκκρεμή πρόταση την αποσύρει μόνο το brand με «Απόσυρση πρότασης», χωρίς υποχρεωτικό λόγο.",
      en: "While the work is not yet finished, the brand or creator uses Cancel agreement (in Proposals, Campaigns, or the conversation). A reason is required (at least 10 characters) and is shared with the other party, in the thread and by email. If the Influo team cancels it, it is shown as cancelled by Admin. A pending proposal can be withdrawn only by the brand with Withdraw proposal, without a required reason.",
    },
  },
  {
    q: {
      el: "Πώς κάνω αναφορά χρήστη;",
      en: "How do I report a user?",
    },
    a: {
      el: "Συνδεθείτε και πατήστε την κόκκινη σημαία στο προφίλ ενός creator (δίπλα στην κοινή χρήση), ή «Αναφορά» στο μενού της συνομιλίας — εκεί μπορείτε να αναφέρετε creator ή επιχείρηση. Διαλέγετε λόγο και, αν βάλετε «Άλλο», γράφετε υποχρεωτικά σχόλιο. Η αναφορά πηγαίνει στην ομάδα Influo· ο άλλος χρήστης δεν ειδοποιείται και το προφίλ δεν κρύβεται αυτόματα. Δεν μπορείτε να αναφέρετε τον εαυτό σας, και όσο μια αναφορά είναι ανοιχτή δεν υποβάλλετε δεύτερη για το ίδιο προφίλ.",
      en: "Sign in and tap the red flag on a creator’s profile (next to Share), or Report in the conversation menu — there you can report a creator or a business. Choose a reason; if you pick Other, a comment is required. The report goes to the Influo team; the other user is not notified and the profile is not hidden automatically. You cannot report yourself, and while a report is still open you cannot submit another one for the same profile.",
    },
  },
  {
    q: {
      el: "Πού αλλάζω τις ειδοποιήσεις μου;",
      en: "Where do I change my notifications?",
    },
    a: {
      el: "Στο Dashboard, στην καρτέλα «Ειδοποιήσεις» (και στη σελίδα /notifications/preferences). Μπορείτε να κλείσετε τα email για ταιριαστές καμπάνιες/προτάσεις, τις υπενθυμίσεις και τις ενημερώσεις Influo, καθώς και ορισμένες ειδοποιήσεις εντός πλατφόρμας. Τα απαραίτητα για τις συνεργασίες (μηνύματα, νέα πρόταση, αποδοχή συμφωνίας, παράδοση) μένουν πάντα ενεργά. Οι ανακοινώσεις στο καμπανάκι εμφανίζονται πάντα.",
      en: "In the Dashboard, open the Notifications tab (or /notifications/preferences). You can turn off emails for matching campaigns/proposals, reminders, and Influo updates, plus some in-site alerts. Essential collaboration notices (messages, new proposals, agreement acceptance, deliverables) stay on. Bell announcements always appear.",
    },
  },
];

export default function DocsPage() {
  const pathname = usePathname();
  const [lang, setLang] = useState<Lang>(pathname?.startsWith("/en") ? "en" : getStoredLanguage());
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const txt = t[lang];

  useEffect(() => {
    setLang(pathname?.startsWith("/en") ? "en" : getStoredLanguage());
  }, [pathname]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/30">
      <SiteHeader lang={lang} onLangChange={setLang} />

      {/* Content */}
      <div className="max-w-page mx-auto px-4 sm:px-6 py-12 overflow-x-hidden">
        {/* Title */}
        <div className="mb-8" id="top">
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900 mb-2 tracking-tight">{txt.title}</h1>
          <p className="text-lg text-slate-600">{txt.subtitle}</p>
        </div>

        <div className="lg:hidden">
          <DocsToc lang={lang} groups={TOC_GROUPS} variant="mobile" />
        </div>

        <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10 lg:items-start">
          <div className="hidden lg:block">
            <DocsToc lang={lang} groups={TOC_GROUPS} variant="desktop" />
          </div>
          {/* Documentation Content */}
          <div className="min-w-0 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-8 md:p-10">
          
          <section className="mb-12">
            <SectionHeading id="services" icon={icons.counter}>
              {lang === "el" ? "Υπηρεσίες και τιμές" : "Services and prices"}
            </SectionHeading>
            <p className="text-slate-600 mb-6 max-w-prose">
              {lang === "el"
                ? "Οι τιμές στο προφίλ είναι δημόσιες. Τις βλέπουν όλοι, και χωρίς σύνδεση."
                : "Prices on a profile are public. Anyone can see them, including visitors who are not signed in."}
            </p>
            <div className="grid md:grid-cols-2 gap-4 my-6">
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === "el" ? "Μία σταθερή τιμή" : "One fixed price"}
                </h3>
                <p className="text-sm text-slate-700 mb-0">
                  {lang === "el"
                    ? "Κάθε υπηρεσία έχει έναν ακέραιο αριθμό σε ευρώ, για παράδειγμα 50 €. Κενό πεδίο σημαίνει ότι δεν την προσφέρετε. Εύρος τιμών δεν γίνεται δεκτό."
                    : "Each service has one whole number in euros, for example 50 €. An empty field means you do not offer it. A price range is not accepted."}
                </p>
              </div>
              <div className="border border-blue-200 rounded-xl p-5 bg-blue-50/80">
                <h3 className="font-bold text-blue-900 mt-0 mb-2">
                  {lang === "el" ? "Ποιες υπηρεσίες ανοίγουν" : "Which services open"}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === "el"
                      ? "Instagram, TikTok και YouTube ανοίγουν μόνο αν έχετε δηλώσει τον αντίστοιχο λογαριασμό."
                      : "Instagram, TikTok, and YouTube open only when you have added that account."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "Το UGC (βίντεο και φωτογραφίες) και τα «Άλλα» (παρουσία σε event, link in bio, giveaway) μένουν διαθέσιμα χωρίς λογαριασμό."
                      : "UGC (video and photos) and Other (event appearance, link in bio, giveaway) stay available without an account."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "Οι επιπλέον χρεώσεις (δικαιώματα χρήσης 30 ημερών, αποκλειστικότητα, raw footage, γρήγορη παράδοση) είναι προαιρετικές και δεν μπαίνουν στο «Από»."
                      : "Extra charges (usage rights for 30 days, exclusivity, raw footage, fast delivery) are optional and are not part of the “from” price."}
                  </li>
                </ul>
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-5">
              <h3 className="font-bold text-emerald-900 mt-0 mb-2">
                {lang === "el" ? "Τι σημαίνει «Από 50 €»" : "What “From 50 €” means"}
              </h3>
              <p className="text-sm text-slate-700 mb-0">
                {lang === "el"
                  ? "Είναι η φθηνότερη δηλωμένη υπηρεσία. Οι επιπλέον χρεώσεις δεν μετρούν. Αν δεν υπάρχει τιμή υπηρεσίας, χρησιμοποιείται η ελάχιστη τιμή του προφίλ. Στο κουτί συνεργασίας, η λέξη «Από» μένει μόνο όσο το επιλεγμένο πακέτο έχει αυτή τη φθηνότερη τιμή."
                  : "It is the cheapest listed service. Extra charges do not count. If there is no service price, the profile’s minimum price is used. In the collaboration box, the word “From” stays only while the selected package is that cheapest price."}
              </p>
            </div>
          </section>

          {/* Badges System */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="badges" icon={icons.badge}>
              {lang === 'el' ? 'Badges' : 'Badges'}
            </SectionHeading>
            <p className="text-slate-600 mb-4 max-w-prose">
              {lang === 'el' 
                ? 'Τα badges στις κάρτες αναγνωρίζουν την απόδοση των influencers (εμφανίζεται το υψηλότερης προτεραιότητας).'
                : 'Card badges recognize influencer performance (the highest-priority badge is shown).'}
            </p>
            <p className="text-sm text-slate-600 mb-6 max-w-prose rounded-lg border border-slate-200 bg-slate-50 p-4">
              {lang === 'el'
                ? 'Το ✓ δίπλα στο avatar σημαίνει «Στατιστικά ελεγμένα από το Influo» — δεν είναι badge κάρτας και δεν εμφανίζεται ως «Επαληθευμένος».'
                : 'The ✓ next to the avatar means “Stats checked by Influo” — it is not a card badge and is not labeled “Verified”.'}
            </p>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-4">
              {lang === 'el' ? 'Τύποι Badges' : 'Badge Types'}
            </h3>

            {/* Badge Cards */}
            <div className="grid md:grid-cols-2 gap-4 my-6">
              {/* New Badge */}
              <div className="border border-blue-200 rounded-lg p-4 bg-blue-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">✨</span>
                  <h4 className="font-bold text-blue-900 m-0">
                    {lang === 'el' ? 'Νέος (New)' : 'New'}
                  </h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? `Όταν το account είναι λιγότερο από ${NEW_BADGE_MAX_DAYS} ημέρες και δεν υπάρχει ήδη badge υψηλότερης προτεραιότητας` : `When the account is less than ${NEW_BADGE_MAX_DAYS} days old and no higher-priority badge is already shown`}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Νέος influencer στην πλατφόρμα' : 'Meaning: New influencer on the platform'}
                </p>
              </div>

              {/* Rising Badge */}
              <div className="border border-green-200 rounded-lg p-4 bg-green-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">📈</span>
                  <h4 className="font-bold text-green-900 m-0">
                    {lang === 'el' ? 'Ανερχόμενος (Rising)' : 'Rising'}
                  </h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Account 30-90 ημέρες, engagement rate >3%, followers <50k' : 'Account 30-90 days, engagement rate >3%, followers <50k'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Σταθερή ανάπτυξη και καλή απόδοση' : 'Meaning: Steady growth and good performance'}
                </p>
              </div>

              {/* Top Performer Badge */}
              <div className="border border-purple-300 rounded-lg p-4 bg-purple-50 border-purple-200">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🏆</span>
                  <h4 className="font-bold text-purple-900 m-0">Top Performer</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Engagement rate >5% + followers >10,000' : 'Engagement rate >5% + followers >10,000'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Εξαιρετική απόδοση και engagement' : 'Meaning: Excellent performance and engagement'}
                </p>
              </div>

              {/* Pro Badge */}
              <div className="border border-amber-300 rounded-lg p-4 bg-amber-50 border-amber-200">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">⭐</span>
                  <h4 className="font-bold text-amber-900 m-0">Pro</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? '5+ συνεργασίες ή 10+ reviews με rating 4,0 ή υψηλότερο' : '5+ collaborations or 10+ reviews with a rating of 4.0 or higher'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Επαγγελματική εμπειρία και αξιολόγηση' : 'Meaning: Professional experience and evaluation'}
                </p>
              </div>

              {/* Elite Badge */}
              <div className="border border-indigo-300 rounded-lg p-4 bg-indigo-50 border-indigo-200">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">💎</span>
                  <h4 className="font-bold text-indigo-900 m-0">Elite</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? '500k+ followers ή 20+ συνεργασίες με rating 4,5 ή υψηλότερο' : '500k+ followers, or 20+ collaborations with a rating of 4.5 or higher'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Κορυφαίος influencer με εξαιρετική φήμη' : 'Meaning: Top influencer with excellent reputation'}
                </p>
              </div>

              {/* VIP Badge */}
              <div className="border border-yellow-400 rounded-lg p-4 bg-yellow-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">👑</span>
                  <h4 className="font-bold text-yellow-900 m-0">VIP</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? '1M+ followers ή ελάχιστη τιμή από 5.000 € ή 50+ συνεργασίες με rating 4,8 ή υψηλότερο' : '1M+ followers, or a minimum price of 5,000 € or more, or 50+ collaborations with a rating of 4.8 or higher'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Premium influencer, top tier' : 'Meaning: Premium influencer, top tier'}
                </p>
              </div>

              <p className="text-sm font-semibold text-slate-800 mt-2 mb-0 md:col-span-2">
                {lang === 'el' ? 'Badges συμπεριφοράς (εμφανίζονται μαζί με το παραπάνω badge):' : 'Behaviour badges (shown alongside the badge above):'}
              </p>

              <div className="border border-orange-300 rounded-lg p-4 bg-orange-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🌟</span>
                  <h4 className="font-bold text-orange-900 m-0">{lang === 'el' ? 'Top Rated' : 'Top Rated'}</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Μέση βαθμολογία 4,8+ με τουλάχιστον 3 αξιολογήσεις από brands' : 'Average rating 4.8+ with at least 3 brand reviews'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Τα brands είναι πολύ ικανοποιημένα' : 'Meaning: Brands are very satisfied'}
                </p>
              </div>

              <div className="border border-teal-300 rounded-lg p-4 bg-teal-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">⚡</span>
                  <h4 className="font-bold text-teal-900 m-0">{lang === 'el' ? 'Απαντάει γρήγορα' : 'Fast responder'}</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Μέσος χρόνος απάντησης σε μηνύματα brands κάτω από 4 ώρες, σε τουλάχιστον 3 συνομιλίες' : 'Average reply to brand messages under 4 hours, across at least 3 conversations'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Γρήγορη και αξιόπιστη επικοινωνία' : 'Meaning: Fast, reliable communication'}
                </p>
              </div>

              <div className="border border-emerald-300 rounded-lg p-4 bg-emerald-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🟢</span>
                  <h4 className="font-bold text-emerald-900 m-0">{lang === 'el' ? 'Ενεργός/ή' : 'Active'}</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Σύνδεση στο Influo τις τελευταίες 7 ημέρες' : 'Logged in to Influo within the last 7 days'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Είναι διαθέσιμος/η τώρα για συνεργασίες' : 'Meaning: Currently around for collaborations'}
                </p>
              </div>

              <div className="border border-rose-300 rounded-lg p-4 bg-rose-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🧩</span>
                  <h4 className="font-bold text-rose-900 m-0">{lang === 'el' ? 'Πλήρες προφίλ' : 'Complete profile'}</h4>
                </div>
                <p className="text-sm text-slate-700 mb-2">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Φωτογραφία, ημερομηνία γέννησης, portfolio, τιμές και κατηγορίες συμπληρωμένα' : 'Photo, date of birth, portfolio, prices and categories filled in'}
                </p>
                <p className="text-sm text-slate-600">
                  {lang === 'el' ? 'Σημασία: Ο brand βλέπει όλα όσα χρειάζεται' : 'Meaning: Brands see everything they need'}
                </p>
              </div>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">{lang === 'el' ? 'Badges για brands' : 'Brand badges'}</h3>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="border border-lime-300 rounded-lg p-4 bg-lime-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🌱</span>
                  <h4 className="font-bold text-lime-900 m-0">{lang === 'el' ? 'Νέο Brand' : 'New brand'}</h4>
                </div>
                <p className="text-sm text-slate-700 m-0">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? 'Εγγραφή στο Influo τις τελευταίες 30 ημέρες' : 'Joined Influo within the last 30 days'}
                </p>
              </div>
              <div className="border border-sky-300 rounded-lg p-4 bg-sky-50">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-2xl">🤝</span>
                  <h4 className="font-bold text-sky-900 m-0">{lang === 'el' ? 'Συχνός συνεργάτης' : 'Frequent partner'}</h4>
                </div>
                <p className="text-sm text-slate-700 m-0">
                  <strong>{lang === 'el' ? 'Πότε αποκτάται:' : 'When earned:'}</strong> {lang === 'el' ? '3+ ολοκληρωμένες συνεργασίες στο Influo (ολοκληρωμένες προτάσεις ή creators που έγιναν δεκτοί σε καμπάνιες)' : '3+ completed collaborations on Influo (completed proposals or creators accepted on campaigns)'}
                </p>
              </div>
            </div>
          </section>

          {/* Availability, trust, rate card, metrics */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="profile" icon={icons.profile}>
              {lang === 'el' ? 'Προφίλ, κατάλογος και στατιστικά' : 'Profile, directory, and stats'}
            </SectionHeading>
            <p className="text-slate-600 mb-6">
              {lang === 'el'
                ? 'Νέες λειτουργίες που βοηθούν brands να βρίσκουν διαθέσιμους creators και να αξιολογούν προφίλ με διαφάνεια.'
                : 'New features that help brands find available creators and evaluate profiles with more transparency.'}
            </p>

            <div className="grid md:grid-cols-2 gap-4 my-6">
              <div className="border border-emerald-200 rounded-xl p-5 bg-emerald-50/80">
                <h3 className="font-bold text-emerald-900 mt-0 mb-2">
                  {lang === 'el' ? 'Διαθεσιμότητα' : 'Availability'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Influencer: Dashboard → Προφίλ → «Διαθέσιμος» ή «Μη διαθέσιμος προσωρινά».'
                      : 'Influencer: Dashboard → Profile → Available or Temporarily unavailable.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Η κατάσταση εμφανίζεται στο δημόσιο προφίλ και στις κάρτες καταλόγου.'
                      : 'Status appears on the public profile and directory cards.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Brand: φίλτρο διαθεσιμότητας στον Κατάλογο (προεπιλογή: διαθέσιμοι).'
                      : 'Brand: availability filter in the Directory (default: available).'}
                  </li>
                </ul>
              </div>

              <div className="border border-amber-200 rounded-xl p-5 bg-amber-50/80">
                <h3 className="font-bold text-amber-900 mt-0 mb-2">
                  {lang === 'el' ? 'Σήματα εμπιστοσύνης' : 'Trust signals'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Στις κάρτες καταλόγου μπορεί να εμφανιστεί «Ιδιωτικό» (ιδιωτικός λογαριασμός), «Ύποπτο ER» (υπερβολικό ή έντονα διορθωμένο ποσοστό), «Εκτίμηση» (κρυφά likes) ή «Λίγα δεδομένα» (πολύ λίγα posts).'
                      : 'Directory cards may show Private, Suspicious ER (an extreme or sharply reduced rate), Estimate (hidden likes), or Few posts.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Σκοπός: καλύτερη αξιολόγηση πριν την επαφή — όχι τιμωρία του creator.'
                      : 'Goal: better evaluation before outreach — not to punish the creator.'}
                  </li>
                </ul>
              </div>

              <div className="border border-blue-200 rounded-xl p-5 bg-blue-50/80">
                <h3 className="font-bold text-blue-900 mt-0 mb-2">
                  {lang === "el" ? "Τιμές στο προφίλ" : "Prices on the profile"}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === "el"
                      ? "Στην εγγραφή και στο Dashboard → τιμές υπηρεσιών ορίζετε μία σταθερή τιμή ανά υπηρεσία."
                      : "At signup and in Dashboard → service prices you set one fixed price per service."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "Στο δημόσιο προφίλ οι υπηρεσίες χωρίζονται σε καρτέλες: Όλα, και μία καρτέλα για κάθε πλατφόρμα που έχει τιμή (Instagram, TikTok, YouTube, UGC, Άλλα)."
                      : "On the public profile, services are tabs: All, plus one tab for each platform that has a price (Instagram, TikTok, YouTube, UGC, Other)."}
                  </li>
                </ul>
              </div>

              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === 'el' ? 'Χρόνος απάντησης & ολοκλήρωση' : 'Response time & completion'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Υπολογίζονται από πραγματική δραστηριότητα (μηνύματα / προσφορές), όχι από σταθερό «24h».'
                      : 'Computed from real activity (messages / proposals), not a fixed “24h”.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Αν δεν υπάρχουν αρκετά δεδομένα, εμφανίζεται «—».'
                      : 'If there isn’t enough data, you’ll see “—”.'}
                  </li>
                </ul>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-5 bg-white mb-6">
              <h3 className="font-bold text-slate-900 mt-0 mb-2">
                {lang === "el" ? "Portfolio" : "Portfolio"}
              </h3>
              <p className="text-sm text-slate-700 mb-0">
                {lang === "el"
                  ? "Στο προφίλ μπορείτε να δείξετε έως 6 στοιχεία συνολικά (βίντεο και φωτογραφίες). Το Influo μπορεί να κατεβάσει και να φιλοξενήσει αυτό το υλικό στους διακομιστές του, για σταθερή αναπαραγωγή στο προφίλ. Αν έχετε ήδη περισσότερα από 6, τα κρατάτε και μπορείτε μόνο να αφαιρέσετε μέχρι να μείνουν 6 ή λιγότερα."
                  : "Your profile can show up to 6 items in total (videos and photos). Influo may download and host this media on its own servers, so it plays reliably on your profile. If you already have more than 6, you keep them and may only remove items until you are at 6 or fewer."}
              </p>
              <p className="text-sm text-slate-700 mt-3 mb-0">
                {lang === "el"
                  ? "Προσθήκη υλικού: βάλτε σύνδεσμο από TikTok, Instagram ή YouTube, ή ανεβάστε αρχείο από Επεξεργασία προφίλ → Portfolio ή κατά την εγγραφή. Στο κινητό επιλέγετε από «Αρχεία» ή τη συλλογή (όχι μόνο κάμερα)· στον υπολογιστή μπορείτε επίσης να σύρετε το αρχείο. Βίντεο έως 500 MB και 3 λεπτά, φωτογραφίες JPG, PNG, HEIC ή WebP έως 20 MB. Το ανέβασμα δείχνει ποσοστό και συνεχίζει στο παρασκήνιο αν κλείσετε το παράθυρο επεξεργασίας — το αρχείο εμφανίζεται στο portfolio όταν τελειώσει η επεξεργασία. Προειδοποίηση αν φύγετε από τη σελίδα εμφανίζεται μόνο όσο μεταφέρονται ακόμα bytes από το κινητό/υπολογιστή. Οι σύνδεσμοι TikTok και Instagram αντιγράφονται αυτόματα στο Influo· τα YouTube παίζουν από το YouTube."
                  : "Adding media: paste a TikTok, Instagram, or YouTube link, or upload a file from Edit profile → Portfolio or during signup. On mobile you can pick from Files or your library (not camera-only); on a computer you can also drag the file in. Videos up to 500 MB and 3 minutes, JPG, PNG, HEIC, or WebP photos up to 20 MB. Uploads show progress and continue in the background if you close the edit window—the item appears in your portfolio when processing finishes. A leave-page warning appears only while bytes are still uploading from your device. TikTok and Instagram links are copied to Influo automatically; YouTube plays from YouTube."}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-4 mb-6">
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === "el" ? "Κορυφαία posts" : "Top posts"}
                </h3>
                <p className="text-sm text-slate-700 mb-0">
                  {lang === "el"
                    ? "Στα Στατιστικά, αν υπάρχουν, φαίνονται 3 κορυφαία posts από Instagram, TikTok ή YouTube. Αν υπάρχουν posts σε περισσότερους λογαριασμούς, μπαίνει πρώτα ένα από κάθε λογαριασμό. Ανοίγουν με το ίδιο πρόγραμμα αναπαραγωγής όπως το portfolio, με ένα πάτημα. Η ανανέωση στατιστικών κάθε 15 ημέρες αποθηκεύει έως 3 ανά λογαριασμό όταν η απάντηση τα περιλαμβάνει και δεν σβήνει όσα υπάρχουν ήδη αν λείπουν από την απάντηση. Posts που δεν είναι διαθέσιμα κρύβονται, όπως τα βίντεο του portfolio."
                    : "On Stats, when they exist, 3 top posts from Instagram, TikTok, or YouTube are shown. When more than one account has posts, one from each account comes first. They open in the same player as the portfolio, with one tap. The stats refresh every 15 days saves up to 3 per account when the response includes them, and does not delete posts already saved if the response omits them. Posts that are not available are hidden, the same way as portfolio videos."}
                </p>
              </div>
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">CPM</h3>
                <p className="text-sm text-slate-700 mb-0">
                  {lang === "el"
                    ? "Για Instagram, TikTok και YouTube ξεχωριστά: τιμή του βίντεο της πλατφόρμας διά τις μέσες προβολές της ίδιας πλατφόρμας, επί 1.000. Στο Instagram μετρά το Reel, στο TikTok και στο YouTube το Video. Εμφανίζεται μόνο όταν οι μέσες προβολές είναι τουλάχιστον 100. Stories, UGC, «Άλλα», επιπλέον χρεώσεις και σκέτη ελάχιστη τιμή δεν μπαίνουν στον υπολογισμό."
                    : "For Instagram, TikTok, and YouTube separately: that platform’s video price divided by its own average views, times 1,000. Instagram uses the Reel. TikTok and YouTube use the Video. It is shown only when average views are at least 100. Stories, UGC, Other, extra charges, and a bare minimum price are not included."}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5">
              <h4 className="font-bold text-slate-900 mb-2 mt-0">
                {lang === 'el' ? 'Shortlist brands («Οι influencers μου»)' : 'Brand shortlist (“My influencers”)'}
              </h4>
              <p className="text-sm text-slate-700 mb-0">
                {lang === 'el'
                  ? 'Από προτάσεις ή προφίλ, τα brands μπορούν να αποθηκεύσουν creators με σημείωση και να τους ανοίξουν αργότερα από το Brand Dashboard → tab shortlist / «Οι influencers μου».'
                  : 'From recommendations or a profile, brands can save creators with a note and open them later from Brand Dashboard → shortlist / “My influencers”.'}
              </p>
            </div>
          </section>

          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="hire" icon={icons.messages}>
              {lang === "el" ? "Συνεργασία, μήνυμα και πρόσκληση" : "Collaborate, message, and invite"}
            </SectionHeading>
            <p className="text-slate-600 mb-6 max-w-prose">
              {lang === "el"
                ? "Στο προφίλ ενός άλλου creator εμφανίζεται το κουτί συνεργασίας. Δεν φαίνεται στο δικό σας προφίλ."
                : "On someone else’s creator profile, a collaboration box is shown. It is hidden on your own profile."}
            </p>
            <div className="grid md:grid-cols-2 gap-4 my-6">
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === "el" ? "Κουτί και μπάρα" : "Box and bar"}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === "el"
                      ? "Σε μεγάλη οθόνη το κουτί είναι δεξιά, πάνω από τη «Σύνδεση», και μένει ορατό στο scroll. Δεν εμφανίζεται στην καρτέλα Στατιστικά."
                      : "On a large screen the box sits on the right, above Connect, and stays visible as you scroll. It is hidden on the Stats tab."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "Στο κινητό, μπάρα στο κάτω μέρος μένει σε όλες τις καρτέλες: τιμή, εικονίδιο μηνύματος και «Συνεργασία»."
                      : "On a phone, a bar stays at the bottom on every tab: the price, a message icon, and Contact for Work."}
                  </li>
                </ul>
              </div>
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === "el" ? "Τι κάνουν τα κουμπιά" : "What the buttons do"}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === "el"
                      ? "«Συνεργασία» ανοίγει την πρόταση με το επιλεγμένο πακέτο."
                      : "Contact for Work opens the proposal with the selected package."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "«Μήνυμα» ζητά σύνδεση ως επιχείρηση και ανοίγει τη συνομιλία."
                      : "Message asks you to sign in as a brand and opens the conversation."}
                  </li>
                  <li>
                    {lang === "el"
                      ? "«Διαπραγμάτευση πακέτου», στο κουτί και στο τέλος της λίστας, ανοίγει φόρμα για δικό σας πακέτο και τιμή."
                      : "Negotiate a package, in the box and at the end of the list, opens a form for your own package and price."}
                  </li>
                </ul>
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-5 mb-6">
              <p className="text-sm text-slate-700 mb-0">
                {lang === "el"
                  ? "Το Influo δεν παίρνει προμήθεια. Η πληρωμή γίνεται απευθείας μεταξύ επιχείρησης και creator."
                  : "Influo takes no commission. Payment happens directly between the business and the creator."}
              </p>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 mt-2 mb-3">
              {lang === "el" ? "Πρόσκληση σε καμπάνια" : "Invite to a campaign"}
            </h3>
            <NumberedSteps
              steps={
                lang === "el"
                  ? [
                      "Το κουμπί φαίνεται σε επισκέπτες και σε συνδεδεμένες επιχειρήσεις. Δεν φαίνεται σε creator.",
                      "Χωρίς ανοιχτή ή πρόχειρη καμπάνια, ανοίγει παράθυρο για να δημιουργήσετε μία. Αλλιώς διαλέγετε καμπάνια και προαιρετικό μήνυμα.",
                      "Ο creator τη βλέπει ως πρόταση, με υπηρεσία «Καμπάνια: …», και στα μηνύματα. Στη λίστα καμπανιών του σημειώνεται ως πρόσκληση όταν η πρόσκληση καταγραφεί. Πρόσκληση μπορεί να σταλεί και από τις καμπάνιες στο dashboard της επιχείρησης.",
                    ]
                  : [
                      "The button is shown to visitors and to signed-in businesses. Creators do not see it.",
                      "With no open or draft campaign, a window asks you to create one. Otherwise you pick a campaign and an optional message.",
                      "The creator sees it as a proposal, with the service “Campaign: …”, and in messages. On their campaign list it is marked as an invite when the invite is recorded. An invite can also be sent from Campaigns in the business dashboard.",
                    ]
              }
            />
            <p className="text-sm text-slate-600 max-w-prose">
              {lang === "el"
                ? "Η εγγραφή ξεκινά και από τη σελίδα σύνδεσης: κάτω από το κουμπί εισόδου, το «Εγγραφείτε» ανοίγει την επιλογή λογαριασμού creator ή επιχείρησης."
                : "You can also start signup from the login page: under the sign-in button, Sign up opens the choice between a creator account and a business account."}
            </p>
          </section>

          {/* Proposals Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="proposals" icon={icons.proposals}>
              {lang === 'el' ? 'Προσφορές — Για Brands' : 'Proposals — For Brands'}
            </SectionHeading>

            <h3 className="text-xl font-bold text-slate-900 mt-6 mb-4">
              {lang === 'el' ? 'Πώς Δημιουργείτε Προσφορά' : 'How to Create a Proposal'}
            </h3>

            <NumberedSteps
              steps={
                lang === 'el'
                  ? [
                      'Αναζήτηση creator: Κατάλογος → φίλτρα → κλικ στο προφίλ.',
                      'Στο προφίλ: «Συνεργασία» στο κουτί (ή στη μπάρα στο κινητό) και φόρμα με το επιλεγμένο πακέτο.',
                      'Αποστολή: η προσφορά πάει στον creator· λαμβάνετε email ειδοποίησης.',
                    ]
                  : [
                      'Search for a creator: Directory → filters → open the profile.',
                      'On the profile: Contact for Work in the box (or the phone bar) opens the form with the selected package.',
                      'Send: the proposal goes to the creator; you get an email notification.',
                    ]
              }
            />

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Η ροή βήμα-βήμα' : 'The flow, step by step'}
            </h3>
            <NumberedSteps
              steps={
                lang === 'el'
                  ? [
                      'Στέλνετε την πρόταση από το προφίλ ή με πρόσκληση σε καμπάνια.',
                      'Ο creator τη βλέπει στο Dashboard → Προσφορές και μπορεί να την αποδεχτεί, να την απορρίψει, να κάνει αντιπροσφορά ή να στείλει μήνυμα.',
                      'Όσο είναι εκκρεμής και δεν υπάρχει ανοιχτή αντιπροσφορά, μπορείτε να την αποσύρετε με «Απόσυρση πρότασης». Ο δημιουργός ενημερώνεται στην πλατφόρμα· δεν ζητείται λόγος.',
                      'Μετά την αποδοχή, και οι δύο αποδέχεστε τη συμφωνία συνεργασίας.',
                      'Ο creator επικολλά το παραδοτέο στο σχετικό πεδίο. Εσείς εγκρίνετε ή ζητάτε αλλαγές· μπορεί να επανυποβάλει.',
                      'Η συνεργασία ολοκληρώνεται όταν εγκρίνετε το δημοσιευμένο link, ή όταν επιβεβαιωθεί η παρουσία σε εκδήλωση (αν χρειαστεί, με βοήθεια της ομάδας Influo).',
                      'Χωρίς παραδοτέο, η συνεργασία δεν φαίνεται στο προφίλ και στα στατιστικά του creator και το brand δεν μπορεί να τον αξιολογήσει.',
                      'Χωρίς παραδοτέο, η συνεργασία δεν φαίνεται στο προφίλ και στα στατιστικά του creator και το brand δεν μπορεί να τον αξιολογήσει.',
                    ]
                  : [
                      'You send the proposal from the profile or by inviting the creator to a campaign.',
                      'The creator sees it in Dashboard → Proposals and can accept, reject, counter-propose, or send a message.',
                      'While it is still pending and no counter-proposal is open, you can withdraw it with Withdraw proposal. The creator is notified in-app; no reason is required.',
                      'After acceptance, both sides accept the collaboration agreement.',
                      'The creator pastes the deliverable in the field. You approve or request changes; they can resubmit.',
                      'The collaboration is completed when you approve the published link, or when event attendance is confirmed (the Influo team may help confirm an event).',
                      'Without a deliverable, the collaboration does not appear on the creator profile or stats, and the brand cannot review them.',
                      'Without a deliverable, the collaboration does not appear on the creator profile or stats, and the brand cannot review them.',
                    ]
              }
            />

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 mb-6">
              <h4 className="font-semibold text-slate-900 mb-3">
                {lang === 'el' ? 'Τι δείχνουν οι καταστάσεις' : 'What the statuses mean'}
              </h4>
              <ul className="space-y-3 list-none pl-0 mb-3">
                <StatusPill
                  label={lang === 'el' ? 'Εκκρεμεί / Αναμονή απάντησης / Πρόταση' : 'Pending / Awaiting reply / Proposal'}
                  tone="bg-amber-100 text-amber-900"
                  desc={lang === 'el' ? 'Η πρόταση περιμένει απάντηση. Στο dashboard, το brand βλέπει «Αναμονή απάντησης» και ο creator «Πρόταση».' : 'The proposal is waiting for a reply. On the dashboard, the brand sees “Awaiting reply” and the creator sees “Proposal”.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Αναμονή συμφωνίας / Ξεκίνησε συνεργασία' : 'Awaiting agreement / Collaboration started'}
                  tone="bg-amber-100 text-amber-800"
                  desc={lang === 'el' ? 'Η προσφορά έγινε αποδεκτή· εκκρεμεί η αποδοχή των όρων και από τις δύο πλευρές. Στο dashboard εμφανίζεται «Ξεκίνησε συνεργασία».' : 'The offer was accepted; both sides still need to accept the terms. The dashboard shows “Collaboration started”.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Σε εξέλιξη / Αναμονή έγκρισης' : 'In progress / Awaiting approval'}
                  tone="bg-blue-100 text-blue-800"
                  desc={lang === 'el' ? 'Η συμφωνία κλείδωσε και τρέχει η δουλειά, ή έχει υποβληθεί link και περιμένει έγκριση. Αν ζητήσετε αλλαγές, η συνεργασία μένει σε εξέλιξη μέχρι τη νέα υποβολή.' : 'The agreement is locked and work is underway, or a link was submitted and is waiting for approval. If you request changes, it stays in progress until a resubmission.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Ολοκληρώθηκε' : 'Completed'}
                  tone="bg-emerald-100 text-emerald-800"
                  desc={lang === 'el' ? 'Η παράδοση εγκρίθηκε ή επιβεβαιώθηκε.' : 'Delivery was approved or confirmed.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Απορρίφθηκε / Ακυρώθηκε' : 'Rejected / Cancelled'}
                  tone="bg-rose-100 text-rose-800"
                  desc={lang === 'el' ? 'Απορρίφθηκε από τον creator (ή την αντιπροσφορά το brand), αποσύρθηκε όσο ήταν εκκρεμής, ή ακυρώθηκε η συμφωνία.' : 'Rejected by the creator (or the counter by the brand), withdrawn while pending, or the agreement was cancelled.'}
                />
              </ul>
              <p className="text-sm text-slate-600 mb-0">
                {lang === 'el'
                  ? 'Οι ενεργές συμφωνίες φαίνονται και ως κάρτες συνεργασίας στο dashboard, ώστε να παρακολουθείτε παράδοση και έγκριση χωρίς να ψάχνετε τη λίστα.'
                  : 'Active agreements also appear as collaboration tiles on the dashboard, so you can follow delivery and approval without hunting through the list.'}
              </p>
            </div>
          </section>

          {/* Brand campaigns & applications */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="campaigns" icon={icons.campaigns}>
              {lang === 'el' ? 'Καμπάνιες με αιτήσεις' : 'Campaigns with applications'}
            </SectionHeading>
            <p className="text-slate-600 mb-4 max-w-prose">
              {lang === 'el'
                ? 'Από το Brand Dashboard δημοσιεύετε καμπάνιες (τίτλος, περιγραφή, budget, προθεσμία) — δωρεάν, χωρίς προμήθεια. Όλοι βλέπουν τις ανοιχτές καμπάνιες στη δημόσια σελίδα Καμπάνιες (/campaigns)· αίτηση κάνουν μόνο οι εγκεκριμένοι influencers.'
                : 'From the Brand Dashboard you publish campaigns (title, description, budget, deadline) — free, no commission. Everyone can browse open campaigns on the public Campaigns page (/en/campaigns); only approved influencers can apply.'}
            </p>
            <p className="text-slate-700 mb-6 max-w-prose">
              {lang === 'el'
                ? 'Η αίτηση περιλαμβάνει προτεινόμενη τιμή, links προηγούμενης δουλειάς (μόνο από social δίκτυα, π.χ. Instagram/TikTok/YouTube) και προαιρετικό μήνυμα.'
                : 'An application includes a proposed rate, links to past work (social networks only, e.g. Instagram/TikTok/YouTube) and an optional message.'}
            </p>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Ροή αίτησης' : 'Application flow'}
            </h3>
            <NumberedSteps
              steps={
                lang === 'el'
                  ? [
                      'Το brand δημοσιεύει καμπάνια με κατάσταση «Ανοιχτή».',
                      'Ο εγκεκριμένος influencer υποβάλλει αίτηση (τιμή, social links δουλειάς, προαιρετικό μήνυμα).',
                      'Το brand ενημερώνει την κατάσταση και μπορεί να μιλήσει μέσω μηνυμάτων Influo.',
                    ]
                  : [
                      'The brand publishes a campaign with status Open.',
                      'An approved influencer applies (rate, social work links, optional message).',
                      'The brand updates status and can message via Influo.',
                    ]
              }
            />

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Τι λαμβάνετε εσείς ως brand' : 'What you get as a brand'}
            </h3>
            <p className="text-slate-700 mb-4 max-w-prose">
              {lang === 'el'
                ? 'Για κάθε καμπάνια βλέπετε λίστα με τις αιτήσεις. Μπορείτε να αλλάξετε την κατάσταση κάθε αίτησης από το μενού κατάστασης (δίπλα στον influencer).'
                : 'For each campaign you see a list of applications. You can change each application’s status from the status menu (next to the influencer).'}
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 mb-6">
              <h4 className="font-semibold text-slate-900 mb-3">
                {lang === 'el' ? 'Καταστάσεις αίτησης' : 'Application statuses'}
              </h4>
              <ul className="space-y-3 list-none pl-0 mb-0">
                <StatusPill
                  label={lang === 'el' ? 'Εκκρεμεί' : 'Pending'}
                  tone="bg-amber-100 text-amber-900"
                  desc={lang === 'el' ? 'Η αίτηση μόλις υποβλήθηκε· ο influencer περιμένει απάντηση.' : 'Just submitted; the influencer is waiting for your response.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Σε λίστα' : 'Shortlisted'}
                  tone="bg-emerald-100 text-emerald-800"
                  desc={lang === 'el' ? 'Θετικό ενδιαφέρον για περαιτέρω συζήτηση ή συνεργασία.' : 'Positive interest for further discussion or collaboration.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Αποδεκτή' : 'Accepted'}
                  tone="bg-blue-100 text-blue-800"
                  desc={lang === 'el' ? 'Η αίτηση έγινε αποδεκτή. Ανοίγει συνομιλία και συμφωνία, και πιάνεται μία θέση (αν υπάρχει όριο).' : 'The application was accepted. A conversation and agreement open, and one spot is taken (if there is a limit).'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Απόρριψη' : 'Rejected'}
                  tone="bg-rose-100 text-rose-800"
                  desc={lang === 'el' ? 'Η αίτηση δεν προχωρά για αυτή την καμπάνια.' : 'The application will not proceed for this campaign.'}
                />
                <StatusPill
                  label={lang === 'el' ? 'Αποσύρθηκε' : 'Withdrawn'}
                  tone="bg-slate-200 text-slate-700"
                  desc={lang === 'el' ? 'Ο influencer απέσυρε την αίτηση — χωρίς ενέργεια από εσάς.' : 'The influencer withdrew — no action needed from you.'}
                />
              </ul>
            </div>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Κουμπί για άμεσο μήνυμα στον influencer από την αίτηση.'
                  : 'A button to message the influencer directly from an application.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Ειδοποίηση push (αν ενεργοποιημένη) και email όταν υπάρχει νέα αίτηση.'
                  : 'Push (if enabled) and email when there is a new application.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3" id="deliverable">
              {lang === 'el' ? 'Παράδοση περιεχομένου' : 'Content deliverables'}
            </h3>
            <NumberedSteps
              steps={
                lang === 'el'
                  ? [
                      'Brand: αποδέχεται τον creator (ή ολοκληρώνεται η πρόταση).',
                      'UGC: ο creator ανεβάζει draft βίντεο/φωτο στο Παραδοτέο (έως 2 γύροι διόρθωσης). Το brand εγκρίνει ή ζητά αλλαγές.',
                      'Μετά την έγκριση draft: ο creator δημοσιεύει και επικόλλησε το live link (reel / TikTok / post). Το brand εγκρίνει το link για ολοκλήρωση.',
                      'Προϊόν: διεύθυνση αποστολής → αποστολή με tracking → επιβεβαίωση παραλαβής.',
                    ]
                  : [
                      'Brand: accepts the creator (or the proposal completes).',
                      'UGC: the creator uploads a draft video/photo in Deliverable (up to 2 revision rounds). The brand approves or requests changes.',
                      'After draft approval: the creator publishes and pastes the live link. The brand approves the link to complete.',
                      'Product: shipping address → shipped with tracking → receipt confirmed.',
                    ]
              }
            />
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6 max-w-prose">
              <h4 className="font-semibold text-slate-900 mb-2">
                {lang === 'el' ? 'Πώς παραδίδω τη δουλειά μου' : 'How do I deliver my work'}
              </h4>
              <p className="text-slate-700 text-sm leading-relaxed mb-0">
                {lang === 'el'
                  ? 'Για UGC: πρώτα draft στο πεδίο «Παραδοτέο» (όχι WeTransfer μόνο στο chat). Μετά την έγκριση, επικόλλησε το δημοσιευμένο link. Το brand μπορεί να βλέπει promo/UTM/Spark codes και να κατεβάζει το processed MP4. Τα δικαιώματα διαφήμισης (30η/90η/μόνιμα) ισχύουν μόνο αν έχουν συμφωνηθεί ως extras.'
                  : 'For UGC: upload a draft in Deliverable first (not WeTransfer-only in chat). After approval, paste the published link. The brand may see promo/UTM/Spark codes and download the processed MP4. Ads usage rights (30d/90d/perpetual) apply only when agreed as priced extras.'}
              </p>
            </div>
            <p className="text-slate-700 mb-6 max-w-prose">
              {lang === 'el'
                ? 'Αν η αίτηση έχει γίνει «Αποδεκτή» και η δουλειά δεν έχει ολοκληρωθεί, και οι δύο πλευρές μπορούν να πατήσουν «Ακύρωση συμφωνίας». Ισχύουν τα ίδια με τις προσφορές: υποχρεωτικός λόγος που κοινοποιείται στην άλλη πλευρά.'
                : 'Once an application is Accepted and the work is not finished, either side can use Cancel agreement. The same rules as proposals apply: a required reason, shared with the other party.'}
            </p>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Δημιουργία καμπάνιας' : 'Creating a campaign'}
            </h3>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Φόρμα σε 3 βήματα: Βασικά, Παραδοτέα & αμοιβή, Προεπισκόπηση. Κάθε πεδίο δείχνει το λάθος του ακριβώς από κάτω, στα ελληνικά.'
                  : 'A 3-step form: Basics, Deliverables & pay, Preview. Each field shows its error right below it.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Το προσχέδιο αποθηκεύεται αυτόματα στον browser σας (για 14 μέρες). Αν κλείσετε τη σελίδα, θα σας ζητηθεί να το συνεχίσετε.'
                  : 'Your draft is saved automatically in your browser (for 14 days). If you leave the page, you can pick it up again.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Έτοιμα πακέτα: Launch προϊόντος, Τοπική επιχείρηση, UGC βίντεο, Event. Γεμίζουν τη φόρμα με ένα κλικ και αλλάζετε ό,τι θέλετε.'
                  : 'Ready templates: Product launch, Local business, UGC video, Event. They fill the form in one click and you can change anything.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Θέσεις: πόσοι creators χρειάζεστε. Προεπιλογή «Χωρίς όριο». Με όριο, η κάρτα δείχνει π.χ. «2/5 θέσεις» και όταν γεμίσουν εμφανίζεται «Οι θέσεις συμπληρώθηκαν» και δεν γίνονται νέες αιτήσεις. Μια θέση πιάνεται όταν δεχτείτε μια αίτηση.'
                  : 'Spots: how many creators you need. Default is “No limit”. With a limit, the card shows e.g. “2/5 spots”; when full it shows “All spots are filled” and no new applications are accepted. A spot is taken when you accept an application.'}
              </li>
              <li>
                {lang === 'el'
                  ? '«Απαιτείται φυσική παρουσία»: τσεκάρετε όταν ο creator πρέπει να έρθει σε κατάστημα ή εκδήλωση και γράφετε συγκεκριμένη περιοχή. Τότε ειδοποιούνται με email και προτείνονται μόνο creators της περιοχής, και η καμπάνια δείχνει σχετικό σήμα. Χωρίς αυτό (ή με «Πανελλαδικά»), η περιοχή δεν αποκλείει κανέναν.'
                  : '“In-person presence required”: tick it when the creator must visit a store or event, and enter a specific area. Then only creators in that area are emailed and suggested, and the campaign shows a badge. Without it (or with “Nationwide”), location excludes no one.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Δημιουργία με AI' : 'Create with AI'}
            </h3>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Το κουμπί «Δημιουργία με AI» ρωτά λίγα πράγματα με επιλογές: στόχο, προϊόν/κατηγορία, κοινό, αν χρειάζεται φυσική παρουσία, πλατφόρμες και είδος περιεχομένου, budget και θέσεις, πότε ξεκινά.'
                  : 'The “Create with AI” button asks a few multiple-choice questions: goal, product/category, audience, whether in-person presence is needed, platforms and content type, budget and spots, and timing.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Ή «Δημιούργησε την καμπάνια σου από το website σου»: γράφετε τη διεύθυνση του site σας, διαβάζουμε μόνο δημόσιες πληροφορίες και φτιάχνουμε την καμπάνια με το λογότυπο και τα χρώματά σας στην προεπισκόπηση. Αν το site δεν διαβάζεται, συνεχίζετε με τις ερωτήσεις.'
                  : "Or “Create your campaign from your website”: enter your site address, we read public information only and build the campaign, with your logo and colors in the preview. If the site can't be read, you continue with the questions."}
              </li>
              <li>
                {lang === 'el'
                  ? 'Παίρνετε τίτλο, περιγραφή, παραδοτέα, προτεινόμενη αμοιβή ανά creator και 2-3 προτεινόμενα πακέτα, μαζί με creators που ταιριάζουν. Όλα είναι προτάσεις: επιλέγετε, αλλάζετε ό,τι θέλετε στη φόρμα και μετά δημοσιεύετε.'
                  : 'You get a title, description, deliverables, a suggested fee per creator and 2-3 suggested packages, plus matching creators. Everything is a suggestion: pick, edit anything in the form, then publish.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Ειδοποιήσεις' : 'Notifications'}
            </h3>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Μόλις δημοσιευτεί μια καμπάνια, όλοι οι εγκεκριμένοι creators παίρνουν ειδοποίηση push.'
                  : 'When a campaign is published, every approved creator gets a push notification.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Οι creators της σχετικής κατηγορίας (και συναφών κατηγοριών) παίρνουν και email.'
                  : 'Creators in the relevant category (and related ones) also get an email.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Για κάθε νέα αίτηση, το brand παίρνει push και ειδοποίηση μέσα στην πλατφόρμα.'
                  : 'For every new application, the brand gets a push and an in-app notice.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Διάρκεια & κλείσιμο καμπάνιας' : 'Duration & campaign close'}
            </h3>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Στο φόρμα επιλέγετε παράθυρο αιτήσεων 3, 7 ή 14 ημέρες (προεπιλογή 7)· κλείνει αυτόματα τόσες μέρες μετά το άνοιγμα ή το ξανάνοιγμα. Η κάρτα δείχνει «Κλείνει αυτόματα σε N μέρες» ή «Λήγει σε…».'
                  : 'In the form you pick a 3, 7, or 14-day application window (default 7); it closes automatically that many days after opening or reopening. The card shows “Closes automatically in N days” or “Ends in…”.'}
              </li>
              <li>
                {lang === 'el'
                  ? '3 μέρες πριν το κλείσιμο, το brand λαμβάνει υπενθύμιση με email. Όταν κλείσει, ενημερώνονται με email το brand και οι influencers που έχουν αίτηση σε εκκρεμότητα.'
                  : 'Three days before close, the brand gets an email reminder. When it closes, the brand and influencers with a pending application are emailed.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Οι καμπάνιες που έχουν λήξει δεν εμφανίζονται στη δημόσια λίστα.'
                  : 'Expired campaigns do not appear on the public list.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Οι καμπάνιες δεν διαγράφονται, μόνο κλείνουν. Για ξανάνοιγμα: επεξεργασία, κατάσταση «Ανοιχτή» και νέο παράθυρο αιτήσεων 3, 7 ή 14 ημερών.'
                  : 'Campaigns are not deleted — only closed. To reopen, edit, set status to Open, and pick a new 3, 7, or 14-day application window.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Φόρμα, εικόνες & θέσεις' : 'Form, images & slots'}
            </h3>
            <ul className="list-disc list-inside space-y-2 text-slate-700 mb-6 max-w-prose">
              <li>
                {lang === 'el'
                  ? 'Αν πατήσετε «Πίσω» ή αλλάξετε σελίδα ενώ συμπληρώνετε την καμπάνια ή τον βοηθό AI, τα στοιχεία που γράψατε μένουν στη φόρμα. Καθαρίζουν όταν δημοσιεύσετε ή ακυρώσετε.'
                  : 'If you press Back or leave the page while filling in a campaign or the AI wizard, what you typed stays in the form. It clears when you publish or cancel.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Όταν ανεβάζετε λογότυπο ή εξώφυλλο, ανοίγει εργαλείο περικοπής για να διαλέξετε το κομμάτι που θα φαίνεται. Προτεινόμενα μεγέθη: λογότυπο 512×512, εξώφυλλο 1200×900.'
                  : 'When you upload a logo or cover, a crop tool opens so you can choose the part that shows. Recommended sizes: logo 512×512, cover 1200×900.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Το εξώφυλλο εμφανίζεται ολόκληρο σε κάρτες και σελίδα καμπάνιας, χωρίς να κόβεται.'
                  : 'The cover is shown in full on cards and the campaign page, without being cut off.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Κάθε καμπάνια έχει ετικέτα κατάστασης: πράσινη όταν δέχεται αιτήσεις, κόκκινη όταν έχει κλείσει ή γέμισε.'
                  : 'Each campaign has a status label: green while it accepts applications, red when it is closed or full.'}
              </li>
              <li>
                {lang === 'el'
                  ? 'Όταν η καμπάνια έχει όριο θέσεων, η κάρτα δείχνει πόσες έχουν καλυφθεί (π.χ. «1/2 θέσεις»). Όταν γεμίσουν, η ετικέτα γίνεται κόκκινη και δεν γίνονται νέες αιτήσεις.'
                  : 'When a campaign has a slot limit, the card shows how many are filled (e.g. “1/2 slots”). Once full, the label turns red and no new applications are accepted.'}
              </li>
            </ul>

            <h3 className="text-lg font-semibold text-slate-900 mt-8 mb-3">
              {lang === 'el' ? 'Κανόνες περιεχομένου' : 'Content rules'}
            </h3>
            <p className="text-slate-700 mb-6 max-w-prose">
              {lang === 'el'
                ? 'Στα κείμενα της καμπάνιας και στα μηνύματα των αιτήσεων δεν επιτρέπονται links, email και τηλέφωνα. Η επικοινωνία γίνεται με τα μηνύματα του Influo. Μόνο τα links δουλειάς από social δίκτυα επιτρέπονται στην αίτηση.'
                : 'Campaign text and application messages may not include links, emails, or phone numbers. Communication happens through Influo messages. Only social-network work links are allowed on the application.'}
            </p>

            <div className="flex flex-col sm:flex-row flex-wrap gap-3 mt-8">
              <Link
                href={lang === 'en' ? '/en/campaigns' : '/campaigns'}
                className="inline-flex justify-center px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                {txt.see_campaigns}
              </Link>
              <Link
                href="/brand/dashboard?tab=campaigns"
                className="inline-flex justify-center px-5 py-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold border border-slate-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                {txt.manage_campaigns}
              </Link>
            </div>
          </section>

          {/* Influencer tools */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="influencer-tools" icon={icons.tools}>
              {lang === 'el' ? 'Εργαλεία Influencer' : 'Influencer tools'}
            </SectionHeading>
            <p className="text-slate-600 mb-6">
              {lang === 'el'
                ? 'Μετά την έγκριση του προφίλ σας, ανοίξτε Dashboard → tab «Εργαλεία» (ή /dashboard?tab=tools). Εκεί έχετε ό,τι χρειάζεστε για να μοιραστείτε το Influo προφίλ σας με brands.'
                : 'After your profile is approved, open Dashboard → “Tools” tab (or /dashboard?tab=tools). Everything you need to share your Influo profile with brands is there.'}
            </p>

            <div className="grid md:grid-cols-2 gap-4 my-6">
              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === 'el' ? 'Προσωπικό link' : 'Personal profile link'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Αντιγράψτε το δημόσιο URL του προφίλ σας και βάλτε το στο bio Instagram / TikTok.'
                      : 'Copy your public profile URL and put it in your Instagram / TikTok bio.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Μπορείτε να ορίσετε σύντομο όνομα (slug): influo.gr/in/το-ονόμα-σας (λατινικοί χαρακτήρες).'
                      : 'You can set a short slug: influo.gr/in/your-name (Latin characters).'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Έτοιμο κείμενο για bio: αντιγραφή με ένα κλικ μαζί με το link.'
                      : 'Ready-made bio text: one-click copy together with the link.'}
                  </li>
                </ul>
              </div>

              <div className="border border-indigo-200 rounded-xl p-5 bg-indigo-50/80">
                <h3 className="font-bold text-indigo-900 mt-0 mb-2">QR code</h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Σαρώσιμο QR που οδηγεί στο Influo προφίλ σας.'
                      : 'Scannable QR that opens your Influo profile.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Κατεβάστε PNG για stories, media kit ή εκδηλώσεις.'
                      : 'Download a PNG for stories, media kits, or events.'}
                  </li>
                </ul>
              </div>

              <div className="border border-blue-200 rounded-xl p-5 bg-blue-50/80 md:col-span-2">
                <h3 className="font-bold text-blue-900 mt-0 mb-2">Media kit PDF</h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Από «Άνοιγμα media kit» ανοίγει μία σελίδα με φωτο, bio, socials, τιμές και το Influo link.'
                      : '“Open media kit” opens a one-pager with photo, bio, socials, rates, and your Influo link.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Στον browser: Εκτύπωση → «Αποθήκευση ως PDF» για να το στείλετε σε brands.'
                      : 'In the browser: Print → “Save as PDF” to send to brands.'}
                  </li>
                </ul>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
              <p className="text-sm text-slate-700 mb-0">
                {lang === 'el'
                  ? 'Σημείωση: πριν την έγκριση του προφίλ, το tab Εργαλεία εμφανίζει μήνυμα ότι το link θα ενεργοποιηθεί μόλις είστε live.'
                  : 'Note: before profile approval, the Tools tab explains that your link activates once you are live.'}
              </p>
            </div>
          </section>

          {/* Brand tools */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="brand-tools" icon={icons.tools}>
              {lang === 'el' ? 'Εργαλεία Brand' : 'Brand tools'}
            </SectionHeading>
            <p className="text-slate-600 mb-6">
              {lang === 'el'
                ? 'Στο Brand Dashboard → tab «Εργαλεία» (/brand/dashboard?tab=tools) έχετε βοηθήματα καμπάνιας. Πολλά δουλεύουν με τη shortlist («Οι influencers μου»). Με τα βέλη ↑ ↓ αλλάζετε τη σειρά των καρτών· «Επαναφορά σειράς» επαναφέρει την προεπιλογή. Checklist, ROI και snippets αποθηκεύονται στον browser σας για το συγκεκριμένο brand.'
                : 'In Brand Dashboard → “Tools” (/brand/dashboard?tab=tools) you get campaign helpers. Many use your shortlist (“My influencers”). Use ↑ ↓ to reorder cards; “Reset order” restores the default. Checklist, ROI, and snippets are saved in your browser for that brand.'}
            </p>

            <div className="space-y-4 my-6">
              {[
                {
                  title: { el: 'Budget estimator', en: 'Budget estimator' },
                  body: {
                    el: 'Ορίζει μονάδες ανά creator και υπολογίζει εκτίμηση «από» βάσει των ελάχιστων τιμών στη shortlist. Αντιγραφή σύνοψης με ένα κλικ.',
                    en: 'Set units per creator and get a “from” estimate using minimum rates on your shortlist. One-click copy of the summary.',
                  },
                },
                {
                  title: { el: 'Export shortlist', en: 'Export shortlist' },
                  body: {
                    el: 'Εξαγωγή CSV ή εκτύπωση / PDF της λίστας creators (όνομα, κατηγορία, followers, ER, τιμές, σημειώσεις).',
                    en: 'Export CSV or print / PDF your creator list (name, category, followers, ER, rates, notes).',
                  },
                },
                {
                  title: { el: 'Σύγκριση creators', en: 'Compare creators' },
                  body: {
                    el: 'Επιλέξτε έως 4 από τη shortlist και συγκρίνετε δίπλα-δίπλα κατηγορία, followers, ER, τιμή, χρόνο απάντησης και completion.',
                    en: 'Pick up to 4 from the shortlist and compare category, followers, ER, rate, response time, and completion side by side.',
                  },
                },
                {
                  title: { el: 'Campaign checklist', en: 'Campaign checklist' },
                  body: {
                    el: 'Τσεκάρετε βήματα (brief, budget, creators, deliverables, UTM, όροι) πριν το launch.',
                    en: 'Tick steps (brief, budget, creators, deliverables, UTM, terms) before launch.',
                  },
                },
                {
                  title: { el: 'UTM builder', en: 'UTM builder' },
                  body: {
                    el: 'Φτιάξτε tracking links με source / medium / campaign και αντιγράψτε τα για stories ή bio.',
                    en: 'Build tracking links with source / medium / campaign and copy them for stories or bio.',
                  },
                },
                {
                  title: { el: 'Campaign brief', en: 'Campaign brief' },
                  body: {
                    el: 'Συμπληρώστε στόχο, κοινό, deliverables και χρονοδιάγραμμα· αντιγράψτε έτοιμο κείμενο brief για μηνύματα ή καμπάνιες.',
                    en: 'Fill goal, audience, deliverables, and timeline; copy a ready brief for messages or campaigns.',
                  },
                },
                {
                  title: { el: 'ROI / αποτελέσματα', en: 'ROI / results log' },
                  body: {
                    el: 'Καταγράψτε spend και αποτελέσματα ανά καμπάνια τοπικά στον browser για γρήγορη υπενθύμιση απόδοσης.',
                    en: 'Log spend and results per campaign locally in the browser for a quick performance reminder.',
                  },
                },
                {
                  title: { el: 'Brand kit', en: 'Brand kit' },
                  body: {
                    el: 'Εκτύπωση / PDF με στοιχεία brand και shortlist — χρήσιμο για εσωτερική έγκριση ή παρουσίαση. Στο παράθυρο πατήστε Εκτύπωση / Αποθήκευση ως PDF.',
                    en: 'Print / PDF with brand details and shortlist — useful for internal approval or decks. In the window use Print / Save as PDF.',
                  },
                },
                {
                  title: { el: 'Έτοιμα μηνύματα', en: 'Message snippets' },
                  body: {
                    el: 'Πρότυπα για πρώτη επαφή, διαπραγμάτευση, υπενθύμιση deliverable και έγκριση. Αντιγράψτε και επεξεργαστείτε πριν την αποστολή.',
                    en: 'Templates for outreach, negotiation, deliverable reminder, and approval. Copy and edit before sending.',
                  },
                },
              ].map((item) => (
                <div key={item.title.en} className="border border-slate-200 rounded-xl p-5 bg-white">
                  <h3 className="font-bold text-slate-900 mt-0 mb-2">{item.title[lang]}</h3>
                  <p className="text-sm text-slate-700 mb-0">{item.body[lang]}</p>
                </div>
              ))}
            </div>

            <div className="bg-green-50 border border-green-200 rounded-xl p-5">
              <h4 className="font-bold text-green-900 mb-2 mt-0">
                {lang === 'el' ? 'Συμβουλή ροής εργασίας' : 'Workflow tip'}
              </h4>
              <p className="text-sm text-slate-700 mb-0">
                {lang === 'el'
                  ? 'Προσθέστε creators στη shortlist → συγκρίνετε / budget → brief & checklist → UTM → επικοινωνία με snippets → brand kit για έγκριση → καταγραφή ROI.'
                  : 'Add creators to the shortlist → compare / budget → brief & checklist → UTM → outreach with snippets → brand kit for approval → log ROI.'}
              </p>
            </div>
          </section>

          {/* Counter-Proposal Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="counter" icon={icons.counter}>
              {lang === 'el' ? 'Αντιπροσφορά — Για Influencers' : 'Counter-proposal — For Influencers'}
            </SectionHeading>

            <h3 className="text-xl font-bold text-slate-900 mt-6 mb-4">
              {lang === 'el' ? 'Πώς Κάνετε Αντιπροσφορά' : 'How to Make Counter-Proposal'}
            </h3>

            <NumberedSteps
              steps={
                lang === 'el'
                  ? [
                      'Dashboard → Proposals: δείτε τις προσφορές.',
                      'Επιλέξτε Αποδοχή, Αντιπροσφορά ή Μήνυμα.',
                      'Στην αντιπροσφορά συμπληρώστε νέο budget και μήνυμα· το brand αποδέχεται ή απορρίπτει.',
                    ]
                  : [
                      'Dashboard → Proposals: review offers.',
                      'Choose Accept, Counter-propose, or Message.',
                      'For a counter, set a new budget and message; the brand accepts or rejects.',
                    ]
              }
            />

            <div className="bg-purple-50 border border-purple-200 rounded-xl p-6">
              <h4 className="font-semibold text-purple-900 mb-3">
                {lang === 'el' ? 'Συμβουλές για αντιπροσφορές' : 'Tips for counter-proposals'}
              </h4>
              <ul className="space-y-2 text-slate-700 list-disc list-inside">
                <li>{lang === 'el' ? 'Ζητήστε δίκαιες τιμές βάσει του engagement rate και των followers σας' : 'Request fair prices based on your engagement rate and followers'}</li>
                <li>{lang === 'el' ? 'Εξηγήστε γιατί ζητάτε περισσότερο (π.χ. περισσότερο content, exclusivity)' : 'Explain why you\'re asking for more (e.g., more content, exclusivity)'}</li>
                <li>{lang === 'el' ? 'Είστε ευγενικοί - η αντιπροσφορά είναι συνήθης πρακτική' : 'Be polite - counter-proposal is common practice'}</li>
              </ul>
            </div>
          </section>

          {/* Agreement Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="agreement" icon={icons.agreement}>
              {lang === 'el' ? 'Συμφωνία συνεργασίας' : 'Collaboration agreement'}
            </SectionHeading>

            <div className="grid md:grid-cols-2 gap-6 my-6">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
                <h3 className="font-bold text-blue-900 mb-4">
                  {lang === 'el' ? 'Για Influencers' : 'For Influencers'}
                </h3>
                <ol className="list-decimal list-inside space-y-3 text-slate-700 text-sm">
                  <li>{lang === 'el' ? 'Όταν αποδέχεστε προσφορά, εμφανίζεται modal με όρους' : 'When accepting proposal, terms modal appears'}</li>
                  <li>{lang === 'el' ? 'Διαβάστε προσεκτικά, ελέγξτε checkbox, αποδεχτείτε' : 'Read carefully, check checkbox, accept'}</li>
                  <li>{lang === 'el' ? 'Το brand προστίθεται στο Past Brands (αν και οι δύο αποδεχτούν)' : 'Brand added to Past Brands (if both accept)'}</li>
                </ol>
              </div>

              <div className="bg-green-50 border border-green-200 rounded-xl p-6">
                <h3 className="font-bold text-green-900 mb-4">
                  {lang === 'el' ? 'Για Brands' : 'For Brands'}
                </h3>
                <ol className="list-decimal list-inside space-y-3 text-slate-700 text-sm">
                  <li>{lang === 'el' ? 'Παίρνετε email όταν ο influencer αποδέχεται' : 'You receive email when influencer accepts'}</li>
                  <li>{lang === 'el' ? 'Brand Dashboard → Proposals → Pending agreements' : 'Brand Dashboard → Proposals → Pending agreements'}</li>
                  <li>{lang === 'el' ? 'Αποδεχτείτε τους όρους, η συνεργασία είναι επίσημη' : 'Accept terms, collaboration is official'}</li>
                </ol>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-6">
              <h4 className="font-semibold text-amber-900 mb-2">{lang === 'el' ? 'Σημαντικό' : 'Important'}</h4>
              <p className="text-slate-700">
                {lang === 'el' 
                  ? 'Και οι δύο πλευρές πρέπει να αποδεχτούν τους όρους. Μόνο τότε η συνεργασία προστίθεται στο Past Brands. Οι όροι προστατεύουν και τις δύο πλευρές.'
                  : 'Both parties must accept terms. Only then collaboration is added to Past Brands. Terms protect both parties.'}
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 mt-6" id="how-to-deliver">
              <h4 className="font-semibold text-slate-900 mb-2">
                {lang === 'el' ? 'Πώς παραδίδω τη δουλειά μου' : 'How do I deliver my work'}
              </h4>
              <p className="text-slate-700 mb-0">
                {lang === 'el'
                  ? 'Όταν δημοσιεύσεις το περιεχόμενο, επικόλλησε το δημόσιο link στο πεδίο «Παραδοτέο» (Dashboard → Καμπάνιες ή Προσφορές). Το brand εγκρίνει ή ζητά αλλαγές εκεί· μπορείς να επανυποβάλεις. Για εκδήλωση, η ολοκλήρωση γίνεται με επιβεβαίωση (αν χρειαστεί, από την ομάδα Influo). Links στο chat ή WeTransfer δεν αντικαθιστούν το πεδίο Παραδοτέο.'
                  : 'When you publish, paste the public link in the Deliverable field (Dashboard → Campaigns or Proposals). The brand approves or requests changes there; you can resubmit. For an event, completion happens with a confirmation (the Influo team may confirm if needed). Chat or WeTransfer links do not replace the Deliverable field.'}
              </p>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-xl p-6 mt-6" id="cancel">
              <h3 className="font-bold text-red-900 mt-0 mb-3">
                {lang === 'el' ? 'Ακύρωση συμφωνίας' : 'Cancel agreement'}
              </h3>
              <ul className="space-y-2 text-slate-700 text-sm list-disc list-inside mb-0">
                <li>
                  {lang === 'el'
                    ? 'Διαθέσιμη σε επιχείρηση και δημιουργό όσο η συμφωνία έχει ξεκινήσει και η παράδοση δεν έχει ολοκληρωθεί. Το κουμπί «Ακύρωση συμφωνίας» είναι στις Προσφορές, στις Καμπάνιες και στη συνομιλία.'
                    : 'Available to the brand and the creator once the agreement has started and delivery is not finished. The Cancel agreement button is in Proposals, Campaigns, and the conversation.'}
                </li>
                <li>
                  {lang === 'el'
                    ? 'Ο λόγος είναι υποχρεωτικός (τουλάχιστον 10 χαρακτήρες) και κοινοποιείται στην άλλη πλευρά, στο νήμα και με email.'
                    : 'A reason is required (at least 10 characters) and is shared with the other party, in the thread and by email.'}
                </li>
                <li>
                  {lang === 'el'
                    ? 'Αν την ακυρώσει η ομάδα Influo, η άλλη πλευρά βλέπει ότι την ακύρωσε η Διαχείριση («Η ομάδα Influo ακύρωσε τη συμφωνία»).'
                    : 'If the Influo team cancels it, the other party sees that Admin cancelled it (“The Influo team cancelled the agreement”).'}
                </li>
                <li>
                  {lang === 'el'
                    ? 'Μετά την ολοκλήρωση της παράδοσης η ακύρωση δεν είναι διαθέσιμη. Μια πρόταση που ακόμη εκκρεμεί την αποσύρει μόνο το brand με «Απόσυρση πρότασης», χωρίς υποχρεωτικό λόγο.'
                    : 'After delivery is completed, cancellation is no longer available. A still-pending proposal can be withdrawn only by the brand with Withdraw proposal, without a required reason.'}
                </li>
              </ul>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 mt-6" id="recent-collaborations">
              <h3 className="font-bold text-slate-900 mt-0 mb-3">
                {lang === 'el' ? 'Πρόσφατες συνεργασίες' : 'Recent collaborations'}
              </h3>
              <p className="text-slate-700 text-sm mb-0">
                {lang === 'el'
                  ? 'Μια ολοκληρωμένη συνεργασία μπορεί να εμφανιστεί δημόσια στις «Πρόσφατες συνεργασίες» όταν υπάρχει έγκυρο δημόσιο video ή post link και έχουν συναινέσει και οι δύο πλευρές. Η συναίνεση είναι προεπιλεγμένη στην παράδοση ή την έγκριση· μπορείτε να την απενεργοποιήσετε εκεί. Αργότερα μπορείτε να την αποσύρετε από τον σύνδεσμο «Δεν θέλω δημόσια προβολή» στο σχετικό email.'
                  : 'A completed collaboration may appear publicly in Recent collaborations when there is a valid public video or post link and both sides have consented. Consent is selected by default at delivery or approval; you can turn it off there. Later you can withdraw it with the “I don’t want a public listing” link in the related email.'}
              </p>
            </div>
          </section>

          {/* Messaging Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="messages" icon={icons.messages}>
              {lang === 'el' ? 'Σύστημα μηνυμάτων' : 'Messaging system'}
            </SectionHeading>

            <h3 className="text-xl font-bold text-slate-900 mt-6 mb-4">
              {lang === 'el' ? 'Πώς Στέλνετε Μήνυμα' : 'How to Send Message'}
            </h3>

            <ul className="list-disc list-inside space-y-3 text-slate-700 mb-6">
              <li>{lang === 'el' ? 'Από το προφίλ (επιχείρηση): «Μήνυμα» ανοίγει τη συνομιλία. Χωρίς λογαριασμό επιχείρησης ζητείται σύνδεση ή εγγραφή.' : 'From a profile (business): Message opens the conversation. Without a business account you are asked to sign in or register.'}</li>
              <li>{lang === 'el' ? 'Από Dashboard: Influencers → Messages, Brands → Conversations / Messages' : 'From Dashboard: Influencers → Messages, Brands → Conversations / Messages'}</li>
              <li>{lang === 'el' ? 'Οι influencers απαντούν σε υπάρχουσα συνομιλία (δεν ξεκινούν cold message σε τυχαίο brand).' : 'Influencers reply in an existing thread (they do not cold-message arbitrary brands).'}</li>
            </ul>

            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-6">
              <h4 className="font-bold text-indigo-900 mb-3">
                {lang === 'el' ? 'Χαρακτηριστικά' : 'Features'}
              </h4>
              <ul className="space-y-2 text-slate-700 list-disc list-inside mb-0">
                <li>{lang === 'el' ? 'Real-time messaging: Άμεση επικοινωνία' : 'Real-time messaging: Instant communication'}</li>
                <li>{lang === 'el' ? 'Attachments: εικόνες, PDF ή κείμενο (έως 10MB) και βίντεο (MP4, MOV, WebM, M4V, 3GP, έως 2GB) με το κουμπί 📎 — μεγάλα βίντεο στο παρασκήνιο με πρόοδο' : 'Attachments: images, PDFs, or text (up to 10MB) and videos (MP4, MOV, WebM, M4V, 3GP, up to 2GB) via the 📎 button — large videos upload in the background with a progress bar'}</li>
                <li>{lang === 'el' ? 'Notifications: Email και προαιρετικά push για νέα μηνύματα' : 'Notifications: Email and optional push for new messages'}</li>
                <li>{lang === 'el' ? 'Proposal linking: Μηνύματα συνδέονται με προσφορές όπου ισχύει' : 'Proposal linking: Messages linked to proposals where relevant'}</li>
              </ul>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 mt-6" id="notifications">
              <h3 className="font-bold text-slate-900 mt-0 mb-3">
                {lang === 'el' ? 'Προτιμήσεις ειδοποιήσεων' : 'Notification preferences'}
              </h3>
              <p className="text-slate-700 text-sm mb-0">
                {lang === 'el'
                  ? 'Στο Dashboard, ανοίξτε την καρτέλα «Ειδοποιήσεις» (ή τη σελίδα /notifications/preferences). Μπορείτε να κλείσετε τα email για ταιριαστές καμπάνιες ή προτάσεις, τις υπενθυμίσεις και τις ενημερώσεις Influo, καθώς και ορισμένες ειδοποιήσεις εντός πλατφόρμας. Τα απαραίτητα για τις συνεργασίες — νέα μηνύματα, νέα πρόταση, αποδοχή συμφωνίας και παράδοση — μένουν πάντα ενεργά. Οι ανακοινώσεις στο καμπανάκι εμφανίζονται πάντα.'
                  : 'In the Dashboard, open the Notifications tab (or /notifications/preferences). You can turn off emails for matching campaigns or proposals, reminders, and Influo updates, plus some in-site alerts. Essential collaboration notices — new messages, new proposals, agreement acceptance, and deliverables — stay on. Bell announcements always appear.'}
              </p>
            </div>
          </section>


          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="report" icon={icons.report}>
              {lang === 'el' ? 'Αναφορά χρήστη' : 'Report a user'}
            </SectionHeading>
            <p className="text-slate-600 mb-6 max-w-prose">
              {lang === 'el'
                ? 'Αν κάτι δεν πάει καλά με ένα προφίλ ή μια συνομιλία, μπορείτε να το αναφέρετε διακριτικά στην ομάδα Influo.'
                : 'If something is wrong with a profile or a conversation, you can report it discreetly to the Influo team.'}
            </p>
            <div className="grid md:grid-cols-2 gap-4 my-6">
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === 'el' ? 'Πού τη βρίσκω' : 'Where to find it'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-2 list-disc list-inside mb-0">
                  <li>
                    {lang === 'el'
                      ? 'Στο προφίλ creator, δίπλα στην κοινή χρήση, εμφανίζεται μια διακριτική κόκκινη σημαία όταν είστε συνδεδεμένοι και δεν είναι το δικό σας προφίλ.'
                      : 'On a creator profile, next to Share, a discreet red flag appears when you are signed in and it is not your own profile.'}
                  </li>
                  <li>
                    {lang === 'el'
                      ? 'Στη συνομιλία, από το μενού επιλέγετε «Αναφορά». Από εκεί μια επιχείρηση αναφέρει creator και ο creator αναφέρει επιχείρηση.'
                      : 'In a conversation, choose Report from the menu. From there a brand reports a creator, and a creator reports a brand.'}
                  </li>
                </ul>
              </div>
              <div className="border border-slate-200 rounded-xl p-5 bg-white">
                <h3 className="font-bold text-slate-900 mt-0 mb-2">
                  {lang === 'el' ? 'Λόγοι αναφοράς' : 'Report reasons'}
                </h3>
                <ul className="text-sm text-slate-700 space-y-1 list-disc list-inside mb-0">
                  <li>{lang === 'el' ? 'Ψεύτικο προφίλ / πλαστοπροσωπία' : 'Fake profile / impersonation'}</li>
                  <li>{lang === 'el' ? 'Ψεύτικοι followers ή στατιστικά' : 'Fake followers or stats'}</li>
                  <li>{lang === 'el' ? 'Ανάρμοστο ή προσβλητικό περιεχόμενο' : 'Inappropriate or offensive content'}</li>
                  <li>{lang === 'el' ? 'Spam ή απάτη' : 'Spam or fraud'}</li>
                  <li>{lang === 'el' ? 'Παρενόχληση ή ενοχλητικά μηνύματα' : 'Harassment or unsolicited messages'}</li>
                  <li>{lang === 'el' ? 'Δεν τήρησε τη συνεργασία' : 'Did not honor the collaboration'}</li>
                  <li>{lang === 'el' ? 'Άλλο (με υποχρεωτικό σχόλιο)' : 'Other (a comment is required)'}</li>
                </ul>
              </div>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-6">
              <h4 className="font-semibold text-amber-900 mb-2">
                {lang === 'el' ? 'Τι γίνεται μετά' : 'What happens next'}
              </h4>
              <ul className="space-y-2 text-slate-700 text-sm list-disc list-inside mb-0">
                <li>
                  {lang === 'el'
                    ? 'Η αναφορά εξετάζεται από την ομάδα μας, στην καρτέλα «Αναφορές». Ο χρήστης που αναφέρατε δεν ενημερώνεται.'
                    : 'Our team reviews the report in the Reports tab. The person you reported is not notified.'}
                </li>
                <li>
                  {lang === 'el'
                    ? 'Το προφίλ δεν κρύβεται αυτόματα. Χρειάζεστε λογαριασμό για να υποβάλετε αναφορά και δεν μπορείτε να αναφέρετε τον εαυτό σας.'
                    : 'The profile is not hidden automatically. You need an account to submit a report, and you cannot report yourself.'}
                </li>
                <li>
                  {lang === 'el'
                    ? 'Το σχόλιο είναι προαιρετικό, εκτός αν επιλέξετε «Άλλο». Όσο μια αναφορά είναι ακόμη ανοιχτή, δεν μπορείτε να υποβάλετε δεύτερη για το ίδιο προφίλ.'
                    : 'The comment is optional, unless you choose Other. While a report is still open, you cannot submit another one for the same profile.'}
                </li>
              </ul>
            </div>
          </section>

          {/* Reviews Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="reviews" icon={icons.reviews}>
              {lang === 'el' ? 'Reviews & Ratings' : 'Reviews & Ratings'}
            </SectionHeading>

            <div className="grid md:grid-cols-2 gap-6 my-6">
              <div className="bg-purple-50 border border-purple-200 rounded-xl p-6">
                <h3 className="font-bold text-purple-900 mb-4">
                  {lang === 'el' ? 'Για Brands - Πώς Αφήνετε Review' : 'For Brands - How to Leave Review'}
                </h3>
                <p className="text-slate-700 text-sm mb-3">
                  {lang === 'el'
                    ? 'Αξιολογεί brand που συνεργάστηκε μέσα από το Influo (συμφωνία συνεργασίας ή εγκεκριμένη παράδοση σε καμπάνια), μετά την ολοκλήρωση.'
                    : 'A brand that collaborated through Influo can review (collaboration agreement or approved campaign deliverable), after completion.'}
                </p>
                <ol className="list-decimal list-inside space-y-2 text-slate-700 text-sm">
                  <li>{lang === 'el' ? 'Συνδεθείτε ως brand και ανοίξτε το προφίλ του creator, καρτέλα Reviews — ή τον σύνδεσμο από το email υπενθύμισης.' : 'Sign in as a brand and open the creator profile, Reviews tab — or the link from the reminder email.'}</li>
                  <li>{lang === 'el' ? 'Μετά την ολοκλήρωση μπορεί να εμφανιστεί και πλαίσιο υπενθύμισης στο dashboard.' : 'After completion, a reminder panel may also appear on the dashboard.'}</li>
                  <li>{lang === 'el' ? 'Συμπληρώστε βαθμολογία (1-5) και κείμενο.' : 'Add a rating (1-5) and a written review.'}</li>
                </ol>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
                <h3 className="font-bold text-blue-900 mb-4">
                  {lang === 'el' ? 'Για Influencers' : 'For Influencers'}
                </h3>
                <ul className="space-y-2 text-slate-700 text-sm list-disc list-inside">
                  <li>{lang === 'el' ? 'Αξιολογείτε την επιχείρηση από το Dashboard → Προσφορές, μετά την ολοκλήρωση.' : 'You review the brand from Dashboard → Proposals, after completion.'}</li>
                  <li>{lang === 'el' ? 'Τα reviews σας φαίνονται στη σελίδα προφίλ και ο μέσος όρος στα στατιστικά.' : 'Your reviews appear on the profile page and the average is shown in statistics.'}</li>
                  <li>{lang === 'el' ? 'Για να σας αξιολογήσει το brand πρέπει πρώτα να ανεβάσετε το παραδοτέο και να επιβεβαιωθεί η παράδοση.' : 'For the brand to review you, you must first upload the deliverable and have delivery confirmed.'}</li>
                  <li>{lang === 'el' ? 'Καλά reviews = περισσότερες προσφορές' : 'Good reviews = more proposals'}</li>
                </ul>
              </div>
            </div>
          </section>

          {/* Tips Section */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="tips" icon={icons.tips}>
              {lang === 'el' ? 'Συμβουλές για επιτυχία' : 'Tips for success'}
            </SectionHeading>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-6">
                <h3 className="font-bold text-blue-900 mb-4">
                  {lang === 'el' ? 'Για Influencers' : 'For Influencers'}
                </h3>
                <ul className="space-y-3 text-slate-700 text-sm list-disc list-inside">
                  <li>{lang === 'el' ? 'Συμπληρώστε το προφίλ από τα Επόμενα βήματα: φωτογραφία, bio, κανάλια, portfolio (έως 6), στοιχεία κοινού, τιμές και δεξιότητες' : 'Complete your profile from Next steps: photo, bio, channels, portfolio (up to 6), audience demographics, prices, and skills'}</li>
                  <li>{lang === 'el' ? 'Τα στοιχεία κοινού είναι υποχρεωτικά στην εγγραφή. Τα βρίσκεις στα Insights του Instagram ή στα Analytics του TikTok (με δωρεάν επαγγελματικό/δημιουργού λογαριασμό). Αν δεν έχεις πρόσβαση, επίλεξε «Δεν έχω πρόσβαση»' : 'Audience demographics are required at signup. Find them in Instagram Insights or TikTok Analytics (after switching to a free professional/creator account). If you have no access, choose “I don’t have access”'}</li>
                  <li>{lang === 'el' ? 'Ορίστε διαθεσιμότητα όταν είστε ανοιχτοί σε deals' : 'Set availability when you are open to deals'}</li>
                  <li>{lang === 'el' ? 'Βάλτε το Influo link στο bio (Dashboard → Εργαλεία) και μοιραστείτε QR / media kit' : 'Put your Influo link in your bio (Dashboard → Tools) and share QR / media kit'}</li>
                  <li>{lang === 'el' ? 'Καλή Απόδοση: Υψηλό engagement, consistent posting' : 'Good Performance: High engagement, consistent posting'}</li>
                  <li>{lang === 'el' ? 'Επαγγελματική Συμπεριφορά: γρήγορες απαντήσεις, παράδοση σε καμπάνιες όταν είστε shortlisted' : 'Professional Behavior: fast replies, deliver on campaigns when shortlisted'}</li>
                  <li>{lang === 'el' ? 'Αξιολόγηση: Ζητήστε reviews, καλά reviews = περισσότερες προσφορές' : 'Evaluation: Request reviews, good reviews = more proposals'}</li>
                  <li>{lang === 'el' ? 'Ανεβάστε πάντα το παραδοτέο: χωρίς αυτό η συνεργασία δεν φαίνεται στο προφίλ και στα στατιστικά σας και το brand δεν μπορεί να σας αξιολογήσει' : 'Always upload the deliverable: without it the collaboration does not appear on your profile or stats and the brand cannot review you'}</li>
                </ul>
              </div>

              <div className="bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 rounded-xl p-6">
                <h3 className="font-bold text-green-900 mb-4">
                  {lang === 'el' ? 'Για Brands' : 'For Brands'}
                </h3>
                <ul className="space-y-3 text-slate-700 text-sm list-disc list-inside">
                  <li>{lang === 'el' ? 'Καλή Αναζήτηση: φίλτρα (διαθεσιμότητα, engagement, reviews), trust signals' : 'Good Search: filters (availability, engagement, reviews), trust signals'}</li>
                  <li>{lang === 'el' ? 'Αποθηκεύστε υποψηφίους στη shortlist με σημειώσεις' : 'Save candidates to your shortlist with notes'}</li>
                  <li>{lang === 'el' ? 'Χρησιμοποιήστε Εργαλεία: σύγκριση, budget, brief, checklist, UTM, brand kit' : 'Use Tools: compare, budget, brief, checklist, UTM, brand kit'}</li>
                  <li>{lang === 'el' ? 'Σαφείς Προσφορές / καμπάνιες: brief, budget, deadline, deliverables' : 'Clear Proposals / campaigns: brief, budget, deadline, deliverables'}</li>
                  <li>{lang === 'el' ? 'Επικοινωνία: απαντήστε εγκαίρως, χρησιμοποιήστε attachments για briefs' : 'Communication: reply promptly, use attachments for briefs'}</li>
                  <li>{lang === 'el' ? 'Αξιολόγηση: αφήστε reviews μετά συμφωνία ή εγκεκριμένη παράδοση καμπάνιας' : 'Evaluation: leave reviews after an agreement or approved campaign deliverable'}</li>
                </ul>
              </div>
            </div>
          </section>

          {/* FAQ Section — accordion */}
          <section className="mb-12 border-t border-slate-200 pt-12">
            <SectionHeading id="faq" icon={icons.faq}>
              {lang === "el" ? "Συχνές ερωτήσεις (FAQ)" : "Frequently asked questions (FAQ)"}
            </SectionHeading>
            <p className="text-slate-600 text-sm mb-8 max-w-2xl">
              {lang === "el"
                ? "Πατήστε μια ερώτηση για να δείτε την απάντηση. Όλες οι απαντήσεις είναι ενδεικτικές· για λεπτομέρειες ισχύουν οι όροι χρήσης και η πολιτική απορρήτου."
                : "Tap a question to reveal the answer. Answers are indicative; the Terms of Service and Privacy Policy apply for details."}
            </p>

            <div className="max-w-3xl space-y-2">
              {FAQ_ITEMS.map((item, i) => {
                const open = openFaqIndex === i;
                return (
                  <div
                    key={i}
                    className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm transition-shadow hover:shadow-md"
                  >
                    <button
                      type="button"
                      id={`faq-trigger-${i}`}
                      aria-expanded={open}
                      aria-controls={`faq-panel-${i}`}
                      onClick={() => setOpenFaqIndex((prev) => (prev === i ? null : i))}
                      className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left font-semibold text-slate-900 transition-colors hover:bg-slate-50/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                    >
                      <span className="min-w-0 flex-1 pt-0.5 leading-snug">{item.q[lang]}</span>
                      <FaChevronDown
                        className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-300 ease-out ${open ? "rotate-180" : ""}`}
                        aria-hidden
                      />
                    </button>
                    <div
                      id={`faq-panel-${i}`}
                      role="region"
                      aria-labelledby={`faq-trigger-${i}`}
                      className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-4">
                          <p className="text-sm leading-relaxed text-slate-700">{item.a[lang]}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Support Section */}
          <section className="border-t border-slate-200 pt-12">
            <SectionHeading id="support" icon={icons.support}>
              {lang === 'el' ? 'Υποστήριξη' : 'Support'}
            </SectionHeading>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 md:p-8 text-center max-w-prose mx-auto">
              <p className="text-slate-700 mb-4">
                {lang === 'el' 
                  ? 'Για ερωτήσεις ή βοήθεια:'
                  : 'For questions or help:'}
              </p>
              <p className="text-lg font-semibold text-blue-700 mb-2">
                <a href="mailto:support@influo.gr" className="hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 rounded">
                  support@influo.gr
                </a>
              </p>
              <p className="text-sm text-slate-600">
                {lang === 'el' 
                  ? 'Ώρες: Δευτέρα–Παρασκευή, 10:00–18:00 (ώρα Ελλάδας)'
                  : 'Hours: Monday–Friday, 10:00–18:00 (Greece time)'}
              </p>
            </div>
          </section>

            <div className="mt-10 pt-6 border-t border-slate-200 flex justify-center">
              <a
                href="#top"
                className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 rounded"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                </svg>
                {txt.back_top}
              </a>
            </div>

          </div>
        </div>
      </div>

      {/* Footer */}
      <Footer lang={lang} />
    </div>
  );
}


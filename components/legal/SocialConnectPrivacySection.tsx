import { Fragment, type ReactNode } from "react";

type Lang = "el" | "en";

const LINK_CLASS = "text-blue-600 hover:text-blue-700 underline break-all";
const LEGAL_TOKEN_RE = /(https:\/\/[^\s)]+)/g;

function withLegalLinks(text: string): ReactNode {
  const parts = text.split(LEGAL_TOKEN_RE);
  if (parts.length === 1) return text;
  return parts.map((part, index) => {
    if (!part.startsWith("https://")) return <Fragment key={index}>{part}</Fragment>;
    return (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className={LINK_CLASS}
      >
        {part}
      </a>
    );
  });
}

const COPY = {
  title: {
    el: "11. ΣΥΝΔΕΣΗ ΛΟΓΑΡΙΑΣΜΩΝ ΚΟΙΝΩΝΙΚΩΝ ΔΙΚΤΥΩΝ / YOUTUBE API SERVICES",
    en: "11. SOCIAL ACCOUNT CONNECT / YOUTUBE API SERVICES",
  },
  ig_tt: {
    el: "Όταν συνδέεις Instagram ή TikTok μέσω επίσημης σύνδεσης OAuth, λαμβάνουμε δημόσια στοιχεία προφίλ και στατιστικά (π.χ. username, followers, engagement) με σκοπό την εμφάνιση επαληθευμένων στατιστικών στο προφίλ σου, τα οποία βλέπουν οι επισκέπτες της πλατφόρμας, συμπεριλαμβανομένων των brands. Τα tokens αποθηκεύονται κρυπτογραφημένα· μπορείς να αποσυνδέσεις οποιαδήποτε στιγμή από την επεξεργασία προφίλ.",
    en: "When you connect Instagram or TikTok via official OAuth, we receive public profile details and stats (e.g. username, followers, engagement) to show verified stats on your profile, which are visible to visitors of the platform, including brands. Tokens are stored encrypted; you can disconnect anytime from profile edit.",
  },
  yt_what: {
    el: "Με τη σύνδεση YouTube (Google OAuth) αποκτούμε πρόσβαση μόνο με δικαιώματα ανάγνωσης (youtube.readonly και yt-analytics.readonly) στα εξής: ταυτότητα καναλιού (channel ID, τίτλος, handle και φωτογραφία προφίλ)· αριθμοί συνδρομητών, προβολών και βίντεο· στατιστικά πρόσφατων μεταφορτώσεων του καναλιού (τίτλος, μικρογραφία, ημερομηνία δημοσίευσης και αριθμοί προβολών/likes/σχολίων)· και συγκεντρωτικά δημογραφικά κοινού (ηλικιακή ομάδα, φύλο και χώρα), όταν το YouTube Analytics έχει επαρκή δεδομένα.",
    en: "Connecting YouTube (Google OAuth) grants read-only access (youtube.readonly and yt-analytics.readonly) to: your channel identity (channel ID, title, handle, and profile photo); subscriber, view, and video counts; statistics of your channel's recent uploads (title, thumbnail, publish date, and view/like/comment counts); and aggregated audience demographics (age group, gender, and country) when YouTube Analytics has enough data.",
  },
  yt_why: {
    el: "Χρησιμοποιούμε αυτά τα δεδομένα για να συμπληρώνουμε το προφίλ Influo (όνομα, handle και φωτογραφία) και για να εμφανίζουμε επαληθευμένα στατιστικά, κορυφαία βίντεο και στοιχεία κοινού στο δημόσιο προφίλ σου μετά την έγκριση. Αυτά τα πεδία είναι ορατά στους επισκέπτες της πλατφόρμας, συμπεριλαμβανομένων των brands που αναζητούν δημιουργούς. Όσο η σύνδεση παραμένει ενεργή, ανανεώνουμε περιοδικά τα ίδια δεδομένα ανάγνωσης.",
    en: "We use this data to prefill your Influo profile (name, handle, and photo) and to display verified statistics, top videos, and audience insights on your public Influo profile after it is approved. Those profile fields are visible to visitors of the platform, including brands looking for creators. While the connection remains active, we periodically refresh the same read-only data.",
  },
  yt_store: {
    el: "Αποθηκεύουμε κρυπτογραφημένα OAuth tokens, το channel ID, το handle, τον τίτλο, αντίγραφο της φωτογραφίας προφίλ του καναλιού στους διακομιστές μας, συγκεντρωτικά στατιστικά, μεταδεδομένα πρόσφατων μεταφορτώσεων που χρησιμοποιούνται για μέσους όρους και top videos, και δημογραφικά κοινού όταν υπάρχουν. Δεν κατεβάζουμε ούτε αποθηκεύουμε τα ίδια τα αρχεία βίντεο και δεν διαβάζουμε ούτε αποθηκεύουμε το κείμενο των σχολίων. Δεν μπορούμε να ανεβάσουμε, να επεξεργαστούμε, να διαγράψουμε ή να αλλάξουμε οτιδήποτε στο κανάλι σου.",
    en: "We store encrypted OAuth tokens, the channel ID, handle, title, a copy of the channel profile photo on our servers, aggregated statistics, recent-upload metadata used for averages and top videos, and audience demographics when available. We do not download or store the video files themselves, and we do not read or store comment text. We cannot upload, edit, delete, or otherwise change anything on your YouTube channel.",
  },
  yt_nosell: {
    el: "Δεν πουλάμε αυτά τα δεδομένα, δεν τα χρησιμοποιούμε για διαφημίσεις και δεν εκπαιδεύουμε μοντέλα τεχνητής νοημοσύνης με αυτά.",
    en: "We do not sell this data, use it for advertising, or train AI models on it.",
  },
  yt_retention: {
    el: "Διατηρούμε τη σύνδεση μέχρι να την αποσυνδέσεις ή να διαγράψεις τον λογαριασμό σου στο Influo. Με την αποσύνδεση, ανακαλούμε το token της Google (στο μέτρο του εφικτού) και διαγράφουμε αμέσως τα αποθηκευμένα tokens, ενώ αφαιρείται η ένδειξη «Επαληθευμένα στατιστικά». Αριθμοί που έχουν ήδη εμφανιστεί στο προφίλ (π.χ. συνδρομητές, στατιστικά βίντεο ή στοιχεία κοινού) μπορεί να παραμείνουν ως μη επαληθευμένοι μέχρι να τους επεξεργαστείς ή να τους αφαιρέσεις, ή να διαγράψεις τον λογαριασμό σου. Αν διαγράψεις τον λογαριασμό Influo, διαγράφονται τα αποθηκευμένα tokens και τα δεδομένα προφίλ που προέρχονται από το YouTube.",
    en: "We keep the connection until you disconnect it or delete your Influo account. On disconnect, we revoke the Google token (best effort) and delete the stored tokens immediately, and the “Verified stats” mark is removed. Public profile figures that were already shown (such as subscriber counts, video statistics, or audience insights) may remain on your profile as unverified until you edit or remove them, or delete your account. If you delete your Influo account, we delete the stored tokens and the YouTube-derived profile data.",
  },
  yt_revoke: {
    el: "Μπορείς να ανακαλέσεις την πρόσβαση από το κουμπί Αποσύνδεση στην επεξεργασία προφίλ, από τη σελίδα ρυθμίσεων ασφαλείας της Google (https://security.google.com/settings/security/permissions), ή επικοινωνώντας μαζί μας μέσω της σελίδας Επικοινωνία.",
    en: "You can revoke access via the Disconnect button in profile edit, from Google's security settings page (https://security.google.com/settings/security/permissions), or by contacting us through the Contact page.",
  },
  yt_google_policy: {
    el: "Influo's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
    en: "Influo's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
  },
  yt_terms: {
    el: "Οι YouTube API Services χρησιμοποιούνται σύμφωνα με τους YouTube Terms of Service (https://www.youtube.com/t/terms) και την Google Privacy Policy (https://policies.google.com/privacy). Η πολιτική Limited Use της Google: https://developers.google.com/terms/api-services-user-data-policy",
    en: "YouTube API Services are used subject to the YouTube Terms of Service (https://www.youtube.com/t/terms) and the Google Privacy Policy (https://policies.google.com/privacy). Google Limited Use policy: https://developers.google.com/terms/api-services-user-data-policy",
  },
} as const;

const BODY_KEYS = [
  "ig_tt",
  "yt_what",
  "yt_why",
  "yt_store",
  "yt_nosell",
  "yt_retention",
  "yt_revoke",
  "yt_google_policy",
  "yt_terms",
] as const;

export default function SocialConnectPrivacySection({ lang }: { lang: Lang }) {
  return (
    <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
      <h2 className="text-2xl font-bold text-slate-900 mb-4">{COPY.title[lang]}</h2>
      {BODY_KEYS.map((key) => (
        <p
          key={key}
          className={
            key === "yt_terms"
              ? "text-slate-700 leading-relaxed"
              : key === "yt_google_policy"
                ? "text-slate-700 leading-relaxed mb-3 font-medium"
                : "text-slate-700 leading-relaxed mb-3"
          }
        >
          {withLegalLinks(COPY[key][lang])}
        </p>
      ))}
    </section>
  );
}

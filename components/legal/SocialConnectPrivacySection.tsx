type Lang = "el" | "en";

const COPY = {
  title: {
    el: "11. ΣΥΝΔΕΣΗ ΛΟΓΑΡΙΑΣΜΩΝ ΚΟΙΝΩΝΙΚΩΝ ΔΙΚΤΥΩΝ / YOUTUBE API SERVICES",
    en: "11. SOCIAL ACCOUNT CONNECT / YOUTUBE API SERVICES",
  },
  ig_tt: {
    el: "Όταν συνδέεις Instagram ή TikTok μέσω επίσημης σύνδεσης OAuth, λαμβάνουμε δημόσια στοιχεία προφίλ και στατιστικά (π.χ. username, followers, engagement) με σκοπό την εμφάνιση επαληθευμένων στατιστικών σε brands. Τα tokens αποθηκεύονται κρυπτογραφημένα· μπορείς να αποσυνδέσεις οποιαδήποτε στιγμή από την επεξεργασία προφίλ.",
    en: "When you connect Instagram or TikTok via official OAuth, we receive public profile details and stats (e.g. username, followers, engagement) to show verified stats to brands. Tokens are stored encrypted; you can disconnect anytime from profile edit.",
  },
  yt_what: {
    el: "Με τη σύνδεση YouTube (Google OAuth) αποκτούμε πρόσβαση μόνο με δικαιώματα ανάγνωσης (youtube.readonly και yt-analytics.readonly) σε δημόσια στοιχεία καναλιού, αριθμούς συνδρομητών/προβολών, στατιστικά βίντεο και συγκεντρωτικά δημογραφικά κοινού.",
    en: "Connecting YouTube (Google OAuth) grants read-only access (youtube.readonly and yt-analytics.readonly) to public channel info, subscriber/view counts, video statistics, and aggregated audience analytics.",
  },
  yt_why: {
    el: "Χρησιμοποιούμε αυτά τα δεδομένα για να εμφανίζουμε επαληθευμένα στατιστικά σε brands στην πλατφόρμα Influo.",
    en: "We use this data to display verified stats to brands on the Influo platform.",
  },
  yt_store: {
    el: "Αποθηκεύουμε κρυπτογραφημένα OAuth tokens, το channel id και συγκεντρωτικά στατιστικά. Δεν έχουμε πρόσβαση σε ιδιωτικά βίντεο, περιεχόμενο σχολίων ή δυνατότητα εγγραφής/τροποποίησης στο κανάλι σου.",
    en: "We store encrypted OAuth tokens, the channel id, and aggregated stats. We do not access private videos, comment content, or any write capabilities on your channel.",
  },
  yt_nosell: {
    el: "Δεν πουλάμε αυτά τα δεδομένα, δεν τα χρησιμοποιούμε για διαφημίσεις και δεν εκπαιδεύουμε μοντέλα τεχνητής νοημοσύνης με αυτά.",
    en: "We do not sell this data, use it for advertising, or train AI models on it.",
  },
  yt_retention: {
    el: "Διατηρούμε τη σύνδεση μέχρι να την αποσυνδέσεις ή να διαγράψεις τον λογαριασμό σου. Τα παράγωγα στατιστικά αφαιρούνται εντός 30 ημερών από την αποσύνδεση ή τη διαγραφή.",
    en: "We keep the connection until you disconnect or delete your account. Derived stats are removed within 30 days of disconnect or account deletion.",
  },
  yt_revoke: {
    el: "Μπορείς να ανακαλέσεις την πρόσβαση από το κουμπί Αποσύνδεση στην επεξεργασία προφίλ, από τη σελίδα δικαιωμάτων Google (https://myaccount.google.com/permissions), ή επικοινωνώντας μαζί μας μέσω της σελίδας Επικοινωνία.",
    en: "You can revoke access via the Disconnect button in profile edit, Google’s permissions page (https://myaccount.google.com/permissions), or by contacting us through the Contact page.",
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
          {COPY[key][lang]}
        </p>
      ))}
    </section>
  );
}

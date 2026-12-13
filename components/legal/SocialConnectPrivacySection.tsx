import { withLegalText } from "@/lib/legalTextLinks";

type Lang = "el" | "en";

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
    el: "Με τη σύνδεση YouTube (Google OAuth) αποκτούμε πρόσβαση μόνο με δικαιώματα ανάγνωσης μέσω του youtube.readonly στα εξής: channel ID, handle, τίτλος καναλιού, φωτογραφία προφίλ καναλιού, αριθμοί συνδρομητών/προβολών/βίντεο, και στατιστικά πρόσφατων μεταφορτώσεων (τίτλος, μικρογραφία, ημερομηνία δημοσίευσης, προβολές/likes/σχόλια). Δεν ζητάμε scope δημογραφικών ή analytics. Δεν μπορούμε να τροποποιήσουμε το κανάλι σου.",
    en: "Connecting YouTube (Google OAuth) grants read-only access via youtube.readonly to: channel ID, handle, title, channel avatar, subscriber/view/video counts, and statistics of recent uploads (title, thumbnail, publish date, views/likes/comments). No demographics or analytics scope is requested. We cannot modify the channel.",
  },
  yt_why: {
    el: "Χρησιμοποιούμε αυτά τα δεδομένα για να συμπληρώνουμε το προφίλ Influo (όνομα, handle και φωτογραφία) και για να εμφανίζουμε επαληθευμένα στατιστικά και κορυφαία βίντεο στο δημόσιο προφίλ σου μετά την έγκριση. Αυτά τα πεδία είναι ορατά στους επισκέπτες της πλατφόρμας, συμπεριλαμβανομένων των brands που αναζητούν δημιουργούς. Όσο η σύνδεση παραμένει ενεργή, ανανεώνουμε περιοδικά τα ίδια δεδομένα ανάγνωσης.",
    en: "We use this data to prefill your Influo profile (name, handle, and photo) and to display verified statistics and top videos on your public Influo profile after it is approved. Those profile fields are visible to visitors of the platform, including brands looking for creators. While the connection remains active, we periodically refresh the same read-only data.",
  },
  yt_store: {
    el: "Αποθηκεύουμε τα δεδομένα στους διακομιστές μας στην ΕΕ (Contabo), στην αυτο-φιλοξενούμενη βάση PostgreSQL του Supabase: OAuth tokens, channel ID, handle, τίτλο, αντίγραφο της φωτογραφίας προφίλ του καναλιού, συγκεντρωτικά στατιστικά και μεταδεδομένα πρόσφατων μεταφορτώσεων για μέσους όρους και top videos. Δεν κατεβάζουμε ούτε αποθηκεύουμε τα ίδια τα αρχεία βίντεο και δεν διαβάζουμε ούτε αποθηκεύουμε το κείμενο των σχολίων. Προστασία: HTTPS/TLS κατά τη μεταφορά· τα OAuth tokens κρυπτογραφούνται σε ηρεμία (AES-256-GCM)· η πρόσβαση περιορίζεται σε πιστοποιημένες server-side διεργασίες με αρχή ελάχιστων δικαιωμάτων (least privilege).",
    en: "We store this data on our servers hosted in the EU (Contabo) in our self-hosted Supabase PostgreSQL database: OAuth tokens, channel ID, handle, title, a copy of the channel profile photo, aggregated statistics, and recent-upload metadata used for averages and top videos. We do not download or store the video files themselves, and we do not read or store comment text. Protection: HTTPS/TLS in transit; OAuth tokens encrypted at rest (AES-256-GCM); access restricted to authenticated server-side processes; least-privilege access.",
  },
  yt_nosell: {
    el: "Στο δημόσιο προφίλ Influo εμφανίζονται μόνο δημόσια μετρήσιμα στοιχεία καναλιού, με τη συγκατάθεσή σου. Δεν πουλάμε ούτε μεταβιβάζουμε αυτά τα δεδομένα σε τρίτους. Δεν τα χρησιμοποιούμε για διαφημίσεις και δεν εκπαιδεύουμε μοντέλα τεχνητής νοημοσύνης με αυτά.",
    en: "Only public channel metrics are shown on your public Influo profile, with your consent. We never sell or transfer this data to third parties. We do not use it for advertising or train AI models on it.",
  },
  yt_retention: {
    el: "Μπορείς να αποσυνδέσεις οποιαδήποτε στιγμή από την επεξεργασία προφίλ ή να ανακαλέσεις την πρόσβαση από τις άδειες του Google Account. Με την αποσύνδεση, ανακαλούμε το token της Google (στο μέτρο του εφικτού) και διαγράφουμε αμέσως τα αποθηκευμένα tokens, ενώ αφαιρείται η ένδειξη «Επαληθευμένα στατιστικά». Αριθμοί που έχουν ήδη εμφανιστεί στο δημόσιο προφίλ μπορεί να παραμείνουν ως μη επαληθευμένοι μέχρι να τους επεξεργαστείς ή να τους αφαιρέσεις, ή να διαγράψεις τον λογαριασμό σου. Αν διαγράψεις τον λογαριασμό Influo, διαγράφονται τα αποθηκευμένα tokens και τα δεδομένα προφίλ που προέρχονται από το YouTube. Τα αυτοματοποιημένα αντίγραφα ασφαλείας της βάσης δεδομένων εναλλάσσονται και διαγράφονται μετά από 14 ημέρες.",
    en: "You can disconnect anytime from profile edit or revoke access via Google Account permissions. On disconnect, we revoke the Google token (best effort) and immediately clear the stored tokens, and the “Verified stats” mark is removed. Public profile figures that were already shown may remain as unverified until you edit or remove them, or delete your account. If you delete your Influo account, we delete the stored tokens and the YouTube-derived profile data. Automated database backups are rotated and deleted after 14 days.",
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
          {withLegalText(COPY[key][lang])}
        </p>
      ))}
    </section>
  );
}

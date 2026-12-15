"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackSignUp } from "@/lib/ga";
import { supabase } from "@/lib/supabaseClient";
import { sessionFetch } from "@/lib/sessionFetch";
import Image from "next/image";
import { getStoredLanguage, type Language } from '@/lib/language';
import { resolveSignupFormLang } from '@/lib/signupFormLang';
import { isGoTrueUserAlreadyExists } from '@/lib/gotrueAuthError';
import { creatorSignupPriceError } from '@/lib/signupClientValidation';
import {
  FACEBOOK_VIDEO_LINK_ERROR,
  UNSUPPORTED_VIDEO_LINK_ERROR,
  portfolioLinkValidationError,
  prepareVideosForSave, MAX_PORTFOLIO_POSTS, portfolioLimitMessage,
} from "@/lib/videoLinks";
import { isDefinitelyImage, isEmbeddableVideoUrl } from "@/lib/videoThumbnail";
import {
  newVideoRowId,
  toVideoRows,
  useVideoPlayableChecks,
  videoRowsToUrls,
  type VideoRow,
} from "@/lib/useVideoPlayableChecks";
import { prepareImageForStorage } from "@/lib/prepareImageForStorage";
import { normalizeGender } from "@/lib/gender";
import { validateAudienceInput } from "@/lib/audience";
import AudienceDemographicsHelp from "@/components/AudienceDemographicsHelp";
import { languagesCodesToStored } from "@/lib/languages";
import { formatStoredCategories } from "@/lib/categories";
import CategoryCheckboxList from "./CategoryCheckboxList";
import SkillsPicker from "@/components/SkillsPicker";
import { sanitizeSkills, type SkillKey } from "@/lib/skills";
import PortfolioVideoLinkRow from "./PortfolioVideoLinkRow";
import { usePortfolioLinkStatus } from "@/lib/usePortfolioLinkStatus";
import PortfolioMediaUploader from "@/components/PortfolioMediaUploader";
import { phaseLabel, usePortfolioMediaUpload } from "@/lib/usePortfolioMediaUpload";
import { clearLoggedOutMark } from "@/lib/authSession";
import {
  BIRTH_DATE_MIN,
  athensTodayYmd,
  validateBirthDate,
} from "@/lib/validateBirthDate";
import { normalizeAccountUsername } from "@/lib/normalizeAccountUsername";
import LocationTypeahead from "@/components/LocationTypeahead";
import DmyDateField from "@/components/DmyDateField";
import CreatorPlatformPrices from "@/components/CreatorPlatformPrices";
import {
  emptyCreatorServicePrices,
  extrasFromCreatorPrices,
  FIXED_PRICE_MESSAGE,
  mergeRateCard,
  packagesForSave,
  packagesFromCreatorPrices,
  rateCardFromPackages,
  type CreatorServicePrices,
} from "@/lib/servicePackages";
import {
  creatorSocialErrorMessage,
  parseCreatorSocialReturn,
} from "@/lib/social/creatorConnectUi";
import type { CreatorSocialPlatform } from "@/lib/social/creatorOAuth";
import type { CreatorSocialPrefill } from "@/lib/social/creatorPending";
import {
  applyAllCreatorSignupPrefills,
  buildCreatorSignupReturnTo,
  connectedPlatformsFromPending,
  CREATOR_SIGNUP_DRAFT_STORAGE_KEY,
  otherConnectablePlatforms,
  parseCreatorSignupDraft,
  primaryConnectedUsername,
  removeCreatorSignupPrefills,
  serializeCreatorSignupDraft,
  signupInsightsAudienceMode,
  stripCreatorSignupSocialQueryParams,
  type SignupAccountDraft,
} from "@/lib/social/creatorSignupPrefill";
import { isInstagramConnectEnabled } from "@/lib/social/instagramConnectEnabled";
import { fetchYouTubeConnectEligibility } from "@/components/social/youtubeConnectEligibility";
import {
  YouTubeConnectButton,
  YouTubeConnectConsent,
} from "@/components/social/YouTubeConnectButton";
import { FaInstagram, FaTiktok } from "react-icons/fa";

type Account = SignupAccountDraft;
type Lang = "el" | "en";

// --- LANGUAGES LIST ---
const LANGUAGES = [
  { code: "el", el: "Ελληνικά", en: "Greek" },
  { code: "en", el: "Αγγλικά", en: "English" },
  { code: "de", el: "Γερμανικά", en: "German" },
  { code: "fr", el: "Γαλλικά", en: "French" },
  { code: "es", el: "Ισπανικά", en: "Spanish" },
  { code: "it", el: "Ιταλικά", en: "Italian" },
  { code: "pt", el: "Πορτογαλικά", en: "Portuguese" },
  { code: "ru", el: "Ρωσικά", en: "Russian" },
  { code: "zh", el: "Κινεζικά", en: "Chinese" },
  { code: "ja", el: "Ιαπωνικά", en: "Japanese" },
  { code: "sq", el: "Αλβανικά", en: "Albanian" },
  { code: "bg", el: "Βουλγαρικά", en: "Bulgarian" },
  { code: "tr", el: "Τουρκικά", en: "Turkish" }
];

const SIGNUP_COPY = {
  headerTitle: { el: "Γίνε μέλος του Influo", en: "Join Influo" },
  headerDesc: { el: "Συμπλήρωσε το προφίλ σου για να συνδεθείς με κορυφαία Brands.", en: "Complete your profile to get matched with brands." },
  step1: { el: "Βασικά Στοιχεία", en: "Basic Info" },
  step2: { el: "Κανάλια & Κοινό", en: "Channels & Audience" },
  step3: { el: "Portfolio & Insights", en: "Portfolio & Insights" },
  nameLabel: { el: "Ονοματεπώνυμο", en: "Full Name" },
  namePlace: { el: "π.χ. Μαρία Παππά", en: "e.g. Maria Pappa" },
  genderLabel: { el: "Φύλο", en: "Gender" },
  catLabel: { el: "Κατηγορίες *", en: "Categories *" },
  catDesc: { el: "Επιλέξτε μία ή περισσότερες κατηγορίες", en: "Select one or more categories" },
  catGeneral: { el: "Γενικά (όλες οι κατηγορίες)", en: "General (all categories)" },
  male: { el: "Άνδρας", en: "Male" },
  female: { el: "Γυναίκα", en: "Female" },
  ai: { el: "AI (Artificial Intelligence)", en: "AI (Artificial Intelligence)" },
  locationLabel: { el: "Τοποθεσία", en: "Location" },
  locationPlace: { el: "π.χ. Αθήνα, Ελλάδα", en: "e.g. Athens, Greece" },
  birthDateLabel: { el: "Ημερομηνία Γέννησης *", en: "Date of Birth *" },
  birthDatePlace: { el: "π.χ. 15/01/1995", en: "e.g. 15/01/1995" },
  birthDateRequired: { el: "Παρακαλώ συμπληρώστε την ημερομηνία γέννησής σας.", en: "Please enter your date of birth." },
  birthDateInvalid: { el: "Η ημερομηνία γέννησης δεν είναι έγκυρη.", en: "The date of birth is not valid." },
  birthDateOutOfRange: { el: "Η ημερομηνία γέννησης πρέπει να είναι μεταξύ 1930 και σήμερα.", en: "Date of birth must be between 1930 and today." },
  birthDateTooYoung: { el: "Πρέπει να είσαι τουλάχιστον 15 ετών για να εγγραφείς στο Influo.", en: "You must be at least 15 years old to sign up to Influo." },
  emailLabel: { el: "Email Επικοινωνίας", en: "Contact Email" },
  passLabel: { el: "Κωδικός (τουλάχιστον 6 χαρακτήρες)", en: "Password (min 6 characters)" },
  passShow: { el: "Εμφάνιση", en: "Show" },
  passHide: { el: "Απόκρυψη", en: "Hide" },
  bioLabel: { el: "Σύντομο Βιογραφικό *", en: "Short Bio *" },
  bioPlace: { el: "Πες μας λίγα λόγια για το στυλ σου...", en: "Tell brands about your style..." },
  bioRequired: { el: "Παρακαλώ συμπληρώστε το βιογραφικό σας.", en: "Please fill in your biography." },
  socialsTitle: { el: "Τα Κανάλια σου", en: "Your Channels" },
  socialsDesc: { el: "Πρόσθεσε τα δίκτυα που είσαι ενεργός/ή και τους followers.", en: "Add your active networks and follower counts." },
  platLabel: { el: "Πλατφόρμα", en: "Platform" },
  userLabel: { el: "Username (χωρίς @) *", en: "Username (no @) *" },
  userRequired: { el: "Το username είναι υποχρεωτικό.", en: "Username is required." },
  socialsRequired: { el: "Πρόσθεσε τουλάχιστον μία πλατφόρμα και συμπλήρωσε το username.", en: "Add at least one platform and fill in the username." },
  follLabel: { el: "Followers (π.χ. 15k)", en: "Followers (e.g. 15k)" },
  addAccount: { el: "+ Προσθήκη Πλατφόρμας", en: "+ Add Platform" },
  langsLabel: { el: "Γλώσσες Επικοινωνίας", en: "Γλώσσες Επικοινωνίας" },
  langsDesc: { el: "Επιλέξτε τις γλώσσες που μιλάτε", en: "Επιλέξτε τις γλώσσες που μιλάτε" },
  photoLabel: { el: "Φωτογραφία Προφίλ *", en: "Profile Photo *" },
  photoRequired: { el: "Η φωτογραφία προφίλ είναι υποχρεωτική.", en: "Profile photo is required." },
  uploadBtn: { el: "Ανέβασμα Φωτογραφίας", en: "Upload Photo" },
  insightsLabel: { el: "Αποδεικτικά Insights (Screenshots)", en: "Insights Proof (Screenshots)" },
  insightsDesc: { el: "Ανέβασε screenshots από τα στατιστικά σου για επαλήθευση.", en: "Upload screenshots of your stats for verification." },
  insightsTip: { el: "Συμπεριλάβετε οθόνες που δείχνουν το Κοινό (Φύλο/Ηλικία) και τα Views των τελευταίων 30 ημερών. Απαραίτητο για έγκριση.", en: "Please include screenshots showing Audience Demographics (Age/Gender) and Views for the last 30 days. Required for approval." },
  uploadInsightsBtn: { el: "Ανέβασμα Screenshots", en: "Upload Screenshots" },
  videoLabel: { el: "Video Highlights (Links)", en: "Best Video Highlights (Links)" },
  videoDesc: { el: "Επικόλλησε links από TikTok, Reels ή YouTube. Μπορείτε επίσης να προσθέσετε links φωτογραφιών από δουλειές σας.", en: "Paste links from TikTok, Reels, or YouTube. You can also add photo links from your work." },
  videoProfileWarn: { el: "Αυτό είναι link προφίλ, όχι video. Βάλε link από συγκεκριμένο reel/video/post.", en: "This is a profile link, not a video. Paste a link to a specific reel/video/post." },
  addVideo: { el: "+ Προσθήκη Video Link / Φωτογραφίας", en: "+ Add Video Link / Photo" },
  pricingLabel: { el: "Τιμές Ανά Υπηρεσία", en: "Pricing Per Service" },
  pricingDesc: { el: "Αφήστε κενό για 'Ρώτησε'", en: "Leave empty for 'Ask'" },
  pricingStory: { el: "Instagram Story (€)", en: "Instagram Story (€)" },
  pricingPost: { el: "Instagram Post (€)", en: "Instagram Post (€)" },
  pricingReel: { el: "Reel / TikTok (€)", en: "Reel / TikTok (€)" },
  pricingFacebook: { el: "Facebook Post (€)", en: "Facebook Post (€)" },
  pricingYouTube: { el: "YouTube Video (€)", en: "YouTube Video (€)" },
  engageRateLabel: { el: "Engagement Rate (%)", en: "Engagement Rate (%)" },
  avgLikesLabel: { el: "Μέσος Όρος Likes", en: "Avg Likes/Views" },
  aud_title: { el: "Δηλώστε τα στοιχεία Κοινού", en: "Declare Audience Demographics" },
  aud_male: { el: "Άνδρες (%)", en: "Male (%)" },
  aud_female: { el: "Γυναίκες (%)", en: "Female (%)" },
  aud_age_group: { el: "Κορυφαία Ηλικιακή Ομάδα", en: "Top Age Group" },
  aud_age_place: { el: "Π.χ. 18-24", en: "E.g. 18-24" },
  aud_required: { el: "Συμπλήρωσε την ηλικιακή ομάδα και το ποσοστό ανδρών/γυναικών, ή επίλεξε «Δεν έχω πρόσβαση».", en: "Fill in the top age group and the male/female split, or choose “I don’t have access”." },
  aud_find_title: { el: "Πού τα βρίσκω;", en: "Where do I find this?" },
  aud_no_access: { el: "Δεν έχω πρόσβαση (προσωπικός λογαριασμός)", en: "I don’t have access (personal account)" },
  aud_no_access_hint: { el: "Στο δημόσιο προφίλ τα στοιχεία κοινού θα φαίνονται ως «;».", en: "Public profiles will show “?” for audience stats." },
  next: { el: "Επόμενο →", en: "Next →" },
  back: { el: "← Πίσω", en: "← Back" },
  submit: { el: "Ολοκλήρωση Εγγραφής", en: "Complete Signup" },
  loading: { el: "Ανέβασμα Δεδομένων...", en: "Uploading Data..." },
  successTitle: { el: "Καλωσήρθες!", en: "Welcome aboard!" },
  successDesc: { el: "Ο λογαριασμός σου δημιουργήθηκε. Μην φύγεις όσο ανεβαίνουν τα αρχεία· μετά μπες στο dashboard. Το προφίλ σου θα ελεγχθεί.", en: "Your account has been created. Stay on this page while your files upload, then go to your dashboard. Your profile will be reviewed." },
  successUploading: { el: "Ανέβασμα αρχείων σε εξέλιξη… Μην κλείσεις αυτή τη σελίδα.", en: "Uploading files… Please stay on this page." },
  close: { el: "Μετάβαση στο dashboard", en: "Go to dashboard" },
  closeUploading: { el: "Περίμενε να ολοκληρωθεί το ανέβασμα…", en: "Wait for the upload to finish…" },
  socialSignupIg: { el: "Εγγραφή με Instagram", en: "Sign up with Instagram" },
  socialSignupTt: { el: "Εγγραφή με TikTok", en: "Sign up with TikTok" },
  socialSignupYt: { el: "Εγγραφή με YouTube", en: "Sign up with YouTube" },
  socialSignupNote: { el: "Συμπληρώνουμε αυτόματα όνομα, φωτογραφία, bio και followers — και τα στατιστικά σου εμφανίζονται ως επαληθευμένα. Μετά τη σύνδεση με το TikTok, μπορείς να προσθέσεις από το προφίλ σου και τα υπόλοιπα δίκτυά σου, όπως Instagram και YouTube.", en: "We autofill your name, photo, bio and followers — and your stats show as verified. After connecting TikTok, you can add your other networks, like Instagram and YouTube, from your profile." },
  socialSignupDivider: { el: "ή συμπλήρωσε χειροκίνητα", en: "or fill in manually" },
  socialConnectedBanner: { el: "Συνδέθηκες ως @{username} — συμπλήρωσε μόνο τα υπόλοιπα.", en: "Connected as @{username} — just complete the rest." },
  socialDisconnect: { el: "Αποσύνδεση", en: "Disconnect" },
  socialConnectAlsoIg: { el: "Σύνδεσε και Instagram", en: "Also connect Instagram" },
  socialConnectAlsoTt: { el: "Σύνδεσε και TikTok", en: "Also connect TikTok" },
  socialConnectAlsoYt: { el: "Σύνδεσε και YouTube", en: "Also connect YouTube" },
  socialOauthConnected: { el: "✓ Συνδεδεμένο", en: "✓ Connected" },
  socialRetry: { el: "Δοκίμασε ξανά", en: "Try again" },
  socialContinueManual: { el: "Συνέχισε χωρίς σύνδεση", en: "Continue without connecting" },
  socialStarting: { el: "Σύνδεση…", en: "Connecting…" },
  insightsOptional: { el: "προαιρετικό", en: "optional" },
  insightsOptionalTip: { el: "Μπορείς να ανεβάσεις screenshots στατιστικών (προαιρετικό). Τα δημογραφικά τα συμπληρώνεις παρακάτω.", en: "You can upload stats screenshots (optional). Fill in audience demographics below." },
  audienceFromInstagram: { el: "Τα δημογραφικά του κοινού σου έρχονται απευθείας από το Instagram.", en: "Your audience demographics come directly from Instagram." },
} as const;

type SignupCopyKey = keyof typeof SIGNUP_COPY;
type SignupTxt = { [K in SignupCopyKey]: string };

function buildSignupTxt(lang: Lang): SignupTxt {
  const out = {} as SignupTxt;
  for (const key of Object.keys(SIGNUP_COPY) as SignupCopyKey[]) {
    out[key] = SIGNUP_COPY[key][lang];
  }
  return out;
}

function alsoConnectLabel(
  platform: CreatorSocialPlatform,
  txt: SignupTxt
): string {
  if (platform === "instagram") return txt.socialConnectAlsoIg;
  if (platform === "youtube") return txt.socialConnectAlsoYt;
  return txt.socialConnectAlsoTt;
}

export default function InfluencerSignupForm({
  lang: langProp,
  onByteTransferChange,
}: {
  /** Page language. /en passes "en"; a header toggle updates this. */
  lang?: Lang;
  /** Fired while signup portfolio files are queued/checking/sending (modal should not close). */
  onByteTransferChange?: (busy: boolean) => void;
} = {}) {
  const pathname = usePathname();
  const [storedLang, setStoredLang] = useState<Language>("el");
  useEffect(() => {
    setStoredLang(getStoredLanguage());
  }, []);
  const lang = resolveSignupFormLang(langProp, pathname, storedLang);

  const [step, setStep] = useState(1);
  const signUpTracked = useRef(false);

  useEffect(() => {
    if (step !== 4 || signUpTracked.current) return;
    signUpTracked.current = true;
    trackSignUp("creator", "email");
  }, [step]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(""); 
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [showSocialErrors, setShowSocialErrors] = useState(false);
  const [showAvatarError, setShowAvatarError] = useState(false);

  // Data States
  const [displayName, setDisplayName] = useState("");
  const [gender, setGender] = useState("Female");
  const [categories, setCategories] = useState<string[]>([]);
  const [skills, setSkills] = useState<SkillKey[]>([]);
  const [location, setLocation] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [bio, setBio] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); 
  
  const [accounts, setAccounts] = useState<Account[]>([{ platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" }]);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [insightFiles, setInsightFiles] = useState<File[]>([]); 
  const [videoRows, setVideoRows] = useState<VideoRow[]>(() => toVideoRows([""]));
  const [signupInfluencerId, setSignupInfluencerId] = useState<string | null>(null);
  const signupPortfolioUrls = useMemo(
    () => videoRows.map((r) => r.url).filter((u) => u.trim()),
    [videoRows]
  );
  const { phaseForUrl: signupLinkPhase, jobs: signupLinkJobs } = usePortfolioLinkStatus(
    signupInfluencerId,
    signupPortfolioUrls
  );
  const signupPortfolioUpload = usePortfolioMediaUpload({
    influencerId: signupInfluencerId,
    lang,
    deferUntilInfluencerId: true,
  });
  const byteTransferActive = signupPortfolioUpload.items.some((i) =>
    ["queued", "checking", "sending", "paused"].includes(i.phase)
  );
  useEffect(() => {
    onByteTransferChange?.(byteTransferActive);
    return () => onByteTransferChange?.(false);
  }, [byteTransferActive, onByteTransferChange]);
  const [engagementRate, setEngagementRate] = useState("");
  const [avgLikes, setAvgLikes] = useState("");
  const [servicePrices, setServicePrices] = useState<CreatorServicePrices>(() => emptyCreatorServicePrices());

  // NEW AUDIENCE STATES
  const [malePercent, setMalePercent] = useState("");
  const [femalePercent, setFemalePercent] = useState("");
  const [topAge, setTopAge] = useState("");
  const [audienceNoAccess, setAudienceNoAccess] = useState(false);
  const [audienceError, setAudienceError] = useState("");
  const [audienceMissing, setAudienceMissing] = useState<Array<"male" | "female" | "age">>([]);

  const [pendingPrefill, setPendingPrefill] = useState<{
    instagram?: CreatorSocialPrefill | null;
    tiktok?: CreatorSocialPrefill | null;
    youtube?: CreatorSocialPrefill | null;
  }>({});
  const [socialConnectError, setSocialConnectError] = useState<{
    platform: CreatorSocialPlatform;
    reason: string;
  } | null>(null);
  const [socialActionPlatform, setSocialActionPlatform] = useState<CreatorSocialPlatform | null>(null);
  const socialBootstrapDone = useRef(false);
  const [ytConnectEnabled, setYtConnectEnabled] = useState(false);

  const igConnectEnabled = isInstagramConnectEnabled();
  const connectedSocialPlatforms = connectedPlatformsFromPending(pendingPrefill);
  const insightsAudienceMode = signupInsightsAudienceMode(pendingPrefill, {
    accounts,
  });
  const otherPlatformsToConnect = otherConnectablePlatforms(connectedSocialPlatforms, {
    instagramConnectEnabled: igConnectEnabled,
    youtubeConnectEnabled: ytConnectEnabled,
  });
  const primarySocial = primaryConnectedUsername(pendingPrefill);
  const showSocialSignupButtons =
    connectedSocialPlatforms.length === 0 && !socialConnectError;

  const saveSignupDraft = () => {
    try {
      const draft = serializeCreatorSignupDraft({
        v: 1,
        step,
        displayName,
        gender,
        categories,
        skills,
        location,
        birthDate,
        bio,
        email,
        accounts,
        selectedLanguages,
        malePercent,
        femalePercent,
        topAge,
        audienceNoAccess,
        engagementRate,
        avgLikes,
        videoUrls: videoRows.map((r) => r.url).filter((u) => u.trim()),
      });
      sessionStorage.setItem(CREATOR_SIGNUP_DRAFT_STORAGE_KEY, draft);
    } catch {
      // sessionStorage may be unavailable
    }
  };

  const clearSignupDraft = () => {
    try {
      sessionStorage.removeItem(CREATOR_SIGNUP_DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const fetchPendingAvatarAsFile = async (platform: CreatorSocialPlatform) => {
    try {
      const res = await fetch(`/api/social/pending/avatar?platform=${platform}`, {
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const blob = await res.blob();
      if (!blob.size || !blob.type.startsWith("image/")) return;
      const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
      const file = new File([blob], `social-avatar-${platform}.${ext}`, {
        type: blob.type || "image/jpeg",
      });
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
      setShowAvatarError(false);
    } catch (err) {
      console.error("[Signup] pending avatar fetch failed", err);
    }
  };

  const startCreatorSignupOauth = async (platform: CreatorSocialPlatform) => {
    if (platform === "instagram" && !isInstagramConnectEnabled()) return;
    if (platform === "youtube" && !ytConnectEnabled) return;
    setSocialActionPlatform(platform);
    setMessage("");
    try {
      saveSignupDraft();
      const returnTo = buildCreatorSignupReturnTo({
        pathname: typeof window !== "undefined" ? window.location.pathname : "/",
        search: typeof window !== "undefined" ? window.location.search : "",
      });
      const res = await fetch(`/api/social/${platform}/creator/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ mode: "signup", returnTo }),
      });
      const data = await res.json().catch(() => ({}));
      const authorizeUrl = typeof data?.authorizeUrl === "string" ? data.authorizeUrl : "";
      if (!res.ok || !authorizeUrl) {
        setSocialConnectError({ platform, reason: "failed" });
        return;
      }
      window.location.href = authorizeUrl;
    } catch {
      setSocialConnectError({ platform, reason: "failed" });
    } finally {
      setSocialActionPlatform(null);
    }
  };

  const disconnectPendingSocial = async () => {
    try {
      await fetch("/api/social/pending", { method: "DELETE", credentials: "same-origin" });
    } catch (err) {
      console.error("[Signup] clear pending failed", err);
    }
    // Remove everything the OAuth prefill wrote (unless the user edited it),
    // so a later connect (e.g. YouTube) does not restore stale data from the draft.
    const cleaned = removeCreatorSignupPrefills(
      {
        displayName,
        bio,
        malePercent,
        femalePercent,
        topAge,
        audienceNoAccess,
        accounts,
      },
      pendingPrefill
    );
    setPendingPrefill({});
    setSocialConnectError(null);
    setAccounts(cleaned.accounts);
    setDisplayName(cleaned.displayName);
    setBio(cleaned.bio);
    setMalePercent(cleaned.malePercent);
    setFemalePercent(cleaned.femalePercent);
    setTopAge(cleaned.topAge);
    if (avatarFile && /^social-avatar-(instagram|tiktok|youtube)\./.test(avatarFile.name)) {
      if (avatarPreview?.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
      setAvatarFile(null);
      setAvatarPreview(null);
    }
    try {
      const draft = parseCreatorSignupDraft(
        sessionStorage.getItem(CREATOR_SIGNUP_DRAFT_STORAGE_KEY)
      );
      if (draft) {
        sessionStorage.setItem(
          CREATOR_SIGNUP_DRAFT_STORAGE_KEY,
          serializeCreatorSignupDraft({
            ...draft,
            displayName: cleaned.displayName,
            bio: cleaned.bio,
            malePercent: cleaned.malePercent,
            femalePercent: cleaned.femalePercent,
            topAge: cleaned.topAge,
            accounts: cleaned.accounts,
          })
        );
      }
    } catch {
      // sessionStorage may be unavailable
    }
  };

  // After OAuth return (or remount): restore draft, load pending prefills, strip social query.
  useEffect(() => {
    if (socialBootstrapDone.current) return;
    socialBootstrapDone.current = true;
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const socialReturn = parseCreatorSocialReturn(params);
      if (socialReturn?.social === "error") {
        setSocialConnectError({
          platform: socialReturn.platform,
          reason: socialReturn.reason,
        });
      }

      let nextDisplayName = "";
      let nextBio = "";
      let nextMale = "";
      let nextFemale = "";
      let nextTopAge = "";
      let nextAudienceNoAccess = false;
      let nextAccounts: Account[] = [
        { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" },
      ];

      try {
        const parsed = parseCreatorSignupDraft(
          sessionStorage.getItem(CREATOR_SIGNUP_DRAFT_STORAGE_KEY)
        );
        if (parsed) {
          if (typeof parsed.step === "number" && parsed.step >= 1 && parsed.step <= 3) {
            setStep(parsed.step);
          }
          if (parsed.displayName) {
            nextDisplayName = parsed.displayName;
            setDisplayName(parsed.displayName);
          }
          if (parsed.gender) setGender(parsed.gender);
          if (Array.isArray(parsed.categories)) setCategories(parsed.categories);
          if (Array.isArray(parsed.skills)) setSkills(parsed.skills as SkillKey[]);
          if (parsed.location) setLocation(parsed.location);
          if (parsed.birthDate) setBirthDate(parsed.birthDate);
          if (parsed.bio) {
            nextBio = parsed.bio;
            setBio(parsed.bio);
          }
          if (parsed.email) setEmail(parsed.email);
          if (Array.isArray(parsed.accounts) && parsed.accounts.length) {
            nextAccounts = parsed.accounts;
            setAccounts(parsed.accounts);
          }
          if (Array.isArray(parsed.selectedLanguages)) setSelectedLanguages(parsed.selectedLanguages);
          if (parsed.malePercent != null) {
            nextMale = parsed.malePercent;
            setMalePercent(parsed.malePercent);
          }
          if (parsed.femalePercent != null) {
            nextFemale = parsed.femalePercent;
            setFemalePercent(parsed.femalePercent);
          }
          if (parsed.topAge != null) {
            nextTopAge = parsed.topAge;
            setTopAge(parsed.topAge);
          }
          if (typeof parsed.audienceNoAccess === "boolean") {
            nextAudienceNoAccess = parsed.audienceNoAccess;
            setAudienceNoAccess(parsed.audienceNoAccess);
          }
          if (parsed.engagementRate != null) setEngagementRate(parsed.engagementRate);
          if (parsed.avgLikes != null) setAvgLikes(parsed.avgLikes);
          if (Array.isArray(parsed.videoUrls) && parsed.videoUrls.length) {
            setVideoRows(toVideoRows(parsed.videoUrls));
          }
        }
      } catch {
        // ignore corrupt draft
      }

      const ytAllowed = await fetchYouTubeConnectEligibility();
      setYtConnectEnabled(ytAllowed);

      let pending: {
        instagram?: CreatorSocialPrefill | null;
        tiktok?: CreatorSocialPrefill | null;
        youtube?: CreatorSocialPrefill | null;
      } = {};
      try {
        const res = await fetch("/api/social/pending", { credentials: "same-origin" });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          pending = (data?.pending && typeof data.pending === "object" ? data.pending : {}) as {
            instagram?: CreatorSocialPrefill | null;
            tiktok?: CreatorSocialPrefill | null;
            youtube?: CreatorSocialPrefill | null;
          };
        }
      } catch (err) {
        console.error("[Signup] pending prefill load failed", err);
      }

      if (pending.instagram?.username || pending.tiktok?.username || pending.youtube?.username) {
        const applied = applyAllCreatorSignupPrefills(
          {
            displayName: nextDisplayName,
            bio: nextBio,
            malePercent: nextMale,
            femalePercent: nextFemale,
            topAge: nextTopAge,
            audienceNoAccess: nextAudienceNoAccess,
            accounts: nextAccounts,
          },
          pending,
          {
            instagramConnectEnabled: isInstagramConnectEnabled(),
            youtubeConnectEnabled: ytAllowed,
          }
        );
        setPendingPrefill(pending);
        setDisplayName(applied.displayName);
        setBio(applied.bio);
        setMalePercent(applied.malePercent);
        setFemalePercent(applied.femalePercent);
        setTopAge(applied.topAge);
        setAudienceNoAccess(applied.audienceNoAccess);
        setAccounts(applied.accounts);
        // Keep URL error panel when a second-platform connect failed but the first cookie remains.
        if (socialReturn?.social !== "error") {
          setSocialConnectError(null);
        }

        let avatarPlatform: CreatorSocialPlatform | null = null;
        if (pending.instagram?.avatarUrl) avatarPlatform = "instagram";
        else if (pending.tiktok?.avatarUrl) avatarPlatform = "tiktok";
        else if (pending.youtube?.avatarUrl) avatarPlatform = "youtube";
        if (avatarPlatform) {
          await fetchPendingAvatarAsFile(avatarPlatform);
        }
      }

      if (socialReturn || params.get("social")) {
        const cleaned = stripCreatorSignupSocialQueryParams(window.location.search);
        const nextUrl = `${window.location.pathname}${cleaned}${window.location.hash || ""}`;
        window.history.replaceState({}, "", nextUrl);
      }
    })();
  }, []);

  // Handlers
  const normalizeUsername = (platform: string, value: string) =>
    normalizeAccountUsername(platform, value);

  const accountMissingUsername = (acc: Account) =>
    !normalizeUsername(acc.platform, acc.username);

  const validateSocialAccounts = (): string | null => {
    if (accounts.length === 0) return txt.socialsRequired;
    if (accounts.some(accountMissingUsername)) return txt.userRequired;
    return null;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
      setShowAvatarError(false);
    }
  };

  const handleInsightsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
        const files = Array.from(e.target.files);
        setInsightFiles(prev => [...prev, ...files]);
    }
  };

  // Helper function to replace commas with dots in numeric inputs
  const replaceCommaWithDot = (value: string): string => {
    return value.replace(/,/g, '.');
  };

  const handleAccountChange = (
    i: number,
    field: "platform" | "username" | "followers" | "engagement_rate" | "avg_likes",
    value: string
  ) => {
    const copy = [...accounts];
    const row = copy[i];
    if (!row) return;
    if (row.oauth_connected && (field === "username" || field === "followers" || field === "platform")) {
      return;
    }
    // Replace comma with dot for followers, engagement_rate and avg_likes fields
    if (field === "followers" || field === "engagement_rate" || field === "avg_likes") {
      copy[i] = { ...row, [field]: replaceCommaWithDot(value) };
    } else if (field === "username") {
      copy[i] = { ...row, username: value.replace(/^@+/, "") };
    } else {
      copy[i] = { ...row, platform: value };
    }
    setAccounts(copy);
    if (field === "username" && !copy.some(accountMissingUsername)) setShowSocialErrors(false);
  };
  const addAccount = () => setAccounts([...accounts, { platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" }]);
  const removeAccount = (i: number) => {
    if (accounts.length <= 1) return;
    if (accounts[i]?.oauth_connected) return;
    const copy = [...accounts];
    copy.splice(i, 1);
    setAccounts(copy);
  };

  const handleStep2Next = () => {
    const socialError = validateSocialAccounts();
    if (socialError) {
      setShowSocialErrors(true);
      setMessage(socialError);
      return;
    }
    setShowSocialErrors(false);
    setMessage("");
    setStep(3);
  };

  const [videoLinkError, setVideoLinkError] = useState<string | null>(null);
  const {
    checkingById,
    errorById,
    isChecking: videosChecking,
    hasBlockingError: videosNotPlayable,
    checkingLabel,
    notPlayableMessage,
    runCheck,
    scheduleCheck,
    clearId,
    assertAllNewPlayable,
  } = useVideoPlayableChecks(lang, []);

  // Clear banner once every rejected/checking link is gone.
  useEffect(() => {
    if (!videosNotPlayable && !videosChecking && videoLinkError === notPlayableMessage) {
      setVideoLinkError(null);
      setMessage((prev) => (prev === notPlayableMessage ? "" : prev));
    }
  }, [videosNotPlayable, videosChecking, videoLinkError, notPlayableMessage]);

  const handleVideoChange = (id: string, val: string) => {
    setVideoLinkError(null);
    if (
      message === notPlayableMessage ||
      message === FACEBOOK_VIDEO_LINK_ERROR[lang] ||
      message === UNSUPPORTED_VIDEO_LINK_ERROR[lang]
    ) {
      setMessage("");
    }
    setVideoRows((rows) => rows.map((r) => (r.id === id ? { ...r, url: val } : r)));
    // Debounce check only for complete-looking URLs; incomplete typing just clears prior status.
    if (!val.trim()) {
      clearId(id);
      return;
    }
    if (isEmbeddableVideoUrl(val) || isDefinitelyImage(val)) {
      scheduleCheck(id, val);
    } else {
      clearId(id);
    }
  };
  const applyVideoCleanResult = (id: string, raw: string, cleaned: Awaited<ReturnType<typeof runCheck>>) => {
    if (!cleaned.ok) {
      if (cleaned.reason === "facebook" || cleaned.reason === "unsupported") {
        setVideoLinkError(portfolioLinkValidationError(cleaned.reason, lang));
        setVideoRows((rows) => rows.map((r) => (r.id === id ? { ...r, url: "" } : r)));
        clearId(id);
      }
      return;
    }
    setVideoLinkError(null);
    if (cleaned.url !== raw) {
      setVideoRows((rows) =>
        rows.map((r) => (r.id === id ? { ...r, url: cleaned.url } : r))
      );
    }
  };
  const handleVideoBlur = (id: string) => {
    void (async () => {
      const raw = videoRows.find((r) => r.id === id)?.url || "";
      if (!raw.trim()) {
        clearId(id);
        return;
      }
      const cleaned = await runCheck(id, raw);
      applyVideoCleanResult(id, raw, cleaned);
    })();
  };
  const addVideo = () =>
    setVideoRows((rows) => (rows.length >= MAX_PORTFOLIO_POSTS ? rows : [...rows, { id: newVideoRowId(), url: "" }]));
  const removeVideo = (id: string) => {
    setVideoRows((rows) => {
      if (rows.length <= 1) return rows;
      return rows.filter((r) => r.id !== id);
    });
    clearId(id);
    setVideoLinkError(null);
    if (message === notPlayableMessage) setMessage("");
  };

  // --- NEW: AUDIENCE HANDLERS ---
  const handleMaleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = parseInt(e.target.value) || 0;
      setMalePercent(val.toString());
      if (val >= 0 && val <= 100) setFemalePercent((100 - val).toString());
  };

  const handleFemaleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = parseInt(e.target.value) || 0;
      setFemalePercent(val.toString());
      if (val >= 0 && val <= 100) setMalePercent((100 - val).toString());
  };

  // Email check on change (debounced)
  useEffect(() => {
    if (!email || step !== 1) {
      setEmailError("");
      return;
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setEmailError("");
      return;
    }

    // Debounce check
    const timeoutId = setTimeout(async () => {
      setCheckingEmail(true);
      setEmailError("");
      
      try {
        // Check if email exists using API (checks influencers, brands, and auth.users)
        const response = await fetch('/api/check-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });

        const data = await response.json();

        if (data.exists) {
          setEmailError(lang === "el" 
            ? "Αυτό το Email είναι ήδη καταχωρημένο. Παρακαλώ χρησιμοποιήστε άλλο." 
            : "This email is already registered. Please use a different one.");
        } else {
          setEmailError("");
        }
      } catch (err: any) {
        console.error('Email check error:', err);
        // Don't show error on network issues, only on duplicates
      } finally {
        setCheckingEmail(false);
      }
    }, 500); // 500ms debounce

    return () => clearTimeout(timeoutId);
  }, [email, step, lang]);

  // --- EMAIL CHECK AND NEXT STEP (STEP 1) ---
  const handleCheckEmailAndNext = async () => {
      setMessage(""); 
      setLoading(true);

      try {
          // Check if at least one category is selected
          if (categories.length === 0) {
              throw new Error(lang === "el" ? "Παρακαλώ επιλέξτε τουλάχιστον μία κατηγορία." : "Please select at least one category.");
          }

          // Check if biography is filled
          if (!bio.trim()) {
              throw new Error(txt.bioRequired);
          }

          if (!birthDate.trim()) {
              throw new Error(txt.birthDateRequired);
          }
          {
              const birthCheck = validateBirthDate(birthDate);
              if (!birthCheck.ok) {
                  if (birthCheck.code === "out_of_range") throw new Error(txt.birthDateOutOfRange);
                  if (birthCheck.code === "too_young") throw new Error(txt.birthDateTooYoung);
                  throw new Error(txt.birthDateInvalid);
              }
          }

          if (password.length < 6) {
              throw new Error(lang === "el" ? "Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες." : "Password must be at least 6 characters long.");
          }

          // Check if email error exists (from real-time check)
          if (emailError) {
              throw new Error(emailError);
          }

          // Double-check email using API (in case debounce didn't complete)
          const response = await fetch('/api/check-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email }),
          });

          const data = await response.json();

          if (data.exists) {
              const errorMsg = lang === "el" 
                  ? "Αυτό το Email είναι ήδη καταχωρημένο. Παρακαλώ χρησιμοποιήστε άλλο." 
                  : "This email is already registered. Please use a different one.";
              setEmailError(errorMsg);
              throw new Error(errorMsg);
          }

          // Προ-έλεγχος: Προσπαθούμε να καθαρίσουμε orphaned auth users (αν υπάρχουν)
          // Αυτό βοηθάει αν κάποιος διαγράφηκε από influencers αλλά όχι από auth
          try {
              await fetch('/api/auth/cleanup-orphaned', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ email }),
              });
              // Αγνοούμε το response - είναι προληπτικός έλεγχος
          } catch (e) {
              // Αγνοούμε errors - προχωράμε
          }

          // Όλα ΟΚ: Προχωράμε στο επόμενο βήμα
          setStep(2);
      } catch (err: any) {
          console.error(err);
          
          // Αν το error είναι "Invalid login credentials", σημαίνει ότι το email υπάρχει στο auth
          // Προσφέρουμε cleanup option
          if (err.message?.includes("Invalid login") || err.message?.includes("invalid")) {
              const shouldCleanup = confirm(
                  lang === "el" 
                      ? "Το email υπάρχει στο σύστημα. Θέλετε να διαγραφεί ώστε να μπορέσετε να ξαναγραφτείτε?"
                      : "Email exists in system. Delete it to allow new registration?"
              );
              
              if (shouldCleanup) {
                  try {
                      const cleanupResponse = await fetch('/api/auth/cleanup-orphaned', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email }),
                      });
                      
                      if (cleanupResponse.ok) {
                          setMessage(lang === "el" ? "Το email διαγράφηκε. Παρακαλώ δοκιμάστε ξανά." : "Email cleaned up. Please try again.");
                          return;
                      }
                  } catch (cleanupErr) {
                      console.error('Cleanup error:', cleanupErr);
                  }
              }
          }
          
          const errorMessage = err.message.includes("ήδη καταχωρημένο") || err.message.includes("already registered") || err.message.includes("6 χαρακτήρες") || err.message.includes("βιογραφικό") || err.message.includes("biography") || err.message.includes("ημερομηνία γέννησης") || err.message.includes("date of birth") || err.message.includes("Date of birth") || err.message.includes("τουλάχιστον 15") || err.message.includes("at least 15") || err.message.includes("μεταξύ 1930") || err.message.includes("between 1930") ? err.message : (lang === "el" ? "Σφάλμα: " : "Error: ") + err.message;
          setMessage(errorMessage); 
      } finally {
          setLoading(false);
      }
  };


  // Submit Logic (Final Step)
  const handleSubmit = async () => {
    if (!avatarFile) {
      setShowAvatarError(true);
      setMessage(txt.photoRequired);
      return;
    }
    const socialError = validateSocialAccounts();
    if (socialError) {
      setShowSocialErrors(true);
      setStep(2);
      setMessage(socialError);
      return;
    }

    const audienceCheck =
      insightsAudienceMode === "instagram_audience_verified"
        ? validateAudienceInput(
            { noAccess: false, male: malePercent, female: femalePercent, topAge },
            lang
          )
        : validateAudienceInput(
            { noAccess: audienceNoAccess, male: malePercent, female: femalePercent, topAge },
            lang
          );
    if (!audienceCheck.ok) {
      setAudienceError(audienceCheck.error);
      setAudienceMissing(audienceCheck.fields);
      setStep(3);
      setMessage(audienceCheck.error);
      document.getElementById("signup-audience")?.scrollIntoView({ block: "center" });
      return;
    }
    setAudienceError("");
    setAudienceMissing([]);

    setLoading(true);
    let createdAuthUser = false;
    try {
      // Validate categories before submitting
      if (categories.length === 0) {
          throw new Error(lang === "el" ? "Παρακαλώ επιλέξτε τουλάχιστον μία κατηγορία." : "Please select at least one category.");
      }

      // Validate biography
      if (!bio.trim()) {
          throw new Error(txt.bioRequired);
      }

      if (!birthDate.trim()) {
          setStep(1);
          throw new Error(txt.birthDateRequired);
      }
      const birthCheck = validateBirthDate(birthDate);
      if (!birthCheck.ok) {
          setStep(1);
          if (birthCheck.code === "out_of_range") throw new Error(txt.birthDateOutOfRange);
          if (birthCheck.code === "too_young") throw new Error(txt.birthDateTooYoung);
          throw new Error(txt.birthDateInvalid);
      }
      const normalizedBirthDate = birthCheck.normalized;

      // Portfolio links — validate BEFORE creating an auth account.
      const preparedVideos = prepareVideosForSave(videoRowsToUrls(videoRows));
      if (!preparedVideos.ok) {
        const linkErr = portfolioLinkValidationError(preparedVideos.reason, lang);
        setVideoLinkError(linkErr);
        setMessage(linkErr);
        setLoading(false);
        return;
      }
      const pendingUploads = signupPortfolioUpload.items.filter((i) =>
        ["queued", "checking", "sending", "paused", "processing"].includes(i.phase)
      ).length;
      if (preparedVideos.videos.length + pendingUploads > MAX_PORTFOLIO_POSTS) {
        setVideoLinkError(portfolioLimitMessage(lang));
        setMessage(portfolioLimitMessage(lang));
        setLoading(false);
        return;
      }
      if (videosChecking || videosNotPlayable) {
        setVideoLinkError(notPlayableMessage);
        setMessage(notPlayableMessage);
        setLoading(false);
        return;
      }
      const playableOk = await assertAllNewPlayable(videoRows);
      if (!playableOk) {
        setVideoLinkError(notPlayableMessage);
        setMessage(notPlayableMessage);
        setLoading(false);
        return;
      }

      const priceError = creatorSignupPriceError(servicePrices, accounts, lang);
      if (priceError) {
        setMessage(priceError);
        setLoading(false);
        return;
      }

      // Block duplicate Instagram/TikTok usernames before creating an auth user.
      const accountsForDupCheck = accounts.map((acc) => ({
        platform: acc.platform,
        username: normalizeUsername(acc.platform, acc.username),
      }));
      try {
        const dupRes = await fetch("/api/check-social-accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accounts: accountsForDupCheck }),
        });
        const dupBody = await dupRes.json().catch(() => ({}));
        if (dupRes.ok && dupBody.exists) {
          throw new Error(
            lang === "el"
              ? "Υπάρχει ήδη προφίλ με αυτό το λογαριασμό. Συνδεθείτε ή επικοινωνήστε με support@influo.gr"
              : "A profile with this account already exists. Log in or contact support@influo.gr"
          );
        }
      } catch (dupErr: unknown) {
        if (dupErr instanceof Error && /προφίλ|profile with this account/i.test(dupErr.message)) {
          throw dupErr;
        }
        console.warn("[Signup] social duplicate check failed:", dupErr);
      }
      
      // 1. Auth: Δημιουργία Χρήστη (Sign Up)
      let authData: any;
      let authUser: any;

      const { data: initialAuthData, error: authError } = await supabase.auth.signUp({
          email: email,
          password: password,
      });

      if (authError) {
          if (isGoTrueUserAlreadyExists(authError)) {
              // Προσπαθούμε να καθαρίσουμε orphaned auth user
              try {
                  const cleanupResponse = await fetch('/api/auth/cleanup-orphaned', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ email }),
                  });

                  const cleanupResult = await cleanupResponse.json();

                  if (cleanupResponse.ok && cleanupResult.deleted) {
                      // Retry signup after cleanup
                      const { data: retryAuthData, error: retryError } = await supabase.auth.signUp({
                          email: email,
                          password: password,
                      });

                      if (retryError || !retryAuthData?.user) {
                          setStep(1);
                          setMessage(lang === "el"
                              ? "Αυτό το email χρησιμοποιείται ήδη. Δοκιμάστε άλλο ή κάντε σύνδεση."
                              : "This email is already registered. Try another or log in.");
                          return;
                      }

                      // Success - use retryAuthData
                      authData = retryAuthData;
                      authUser = retryAuthData.user;
                  } else {
                      // Cleanup didn't work - show error
                      setStep(1);
                      setMessage(lang === "el"
                          ? "Αυτό το email χρησιμοποιείται ήδη. Δοκιμάστε άλλο ή κάντε σύνδεση."
                          : "This email is already registered. Try another or log in.");
                      return;
                  }
              } catch (cleanupErr) {
                  console.error('Cleanup attempt failed:', cleanupErr);
                  setStep(1);
                  setMessage(lang === "el"
                      ? "Αυτό το email χρησιμοποιείται ήδη. Δοκιμάστε άλλο ή κάντε σύνδεση."
                      : "This email is already registered. Try another or log in.");
                  return;
              }
          } else {
              throw new Error(authError.message);
          }
      } else {
          // Initial signup succeeded
          authData = initialAuthData;
          if (!authData?.user) {
              throw new Error("Δεν μπόρεσε να δημιουργηθεί ο χρήστης.");
          }
          authUser = authData.user;
      }

      createdAuthUser = Boolean(authUser?.id);

      clearLoggedOutMark();

      // 2. Uploads (WebP/JPEG resize client-side → less Storage egress)
      const preparedAvatar = await prepareImageForStorage(avatarFile, {
        maxSide: 640,
        webpQuality: 0.72,
        jpegQuality: 0.78,
      });
      const fileName = `avatar-${Date.now()}-${preparedAvatar.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(fileName, preparedAvatar, { cacheControl: '31536000', upsert: false });
      if (uploadError) {
        throw new Error(lang === "el" ? "Αποτυχία ανεβάσματος φωτογραφίας. Δοκίμασε ξανά." : "Photo upload failed. Please try again.");
      }
      const { data: avatarData } = supabase.storage.from("avatars").getPublicUrl(fileName);
      const avatarUrl = avatarData.publicUrl;
      if (!avatarUrl) {
        throw new Error(lang === "el" ? "Αποτυχία ανεβάσματος φωτογραφίας. Δοκίμασε ξανά." : "Photo upload failed. Please try again.");
      }

      const insightUrls: string[] = [];
      if (insightFiles.length > 0) {
          await Promise.all(insightFiles.map(async (file, idx) => {
              const prepared = await prepareImageForStorage(file, { maxSide: 1600 });
              const fileName = `proof-${Date.now()}-${idx}-${prepared.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
              const { error } = await supabase.storage.from("avatars").upload(fileName, prepared);
              if (!error) {
                  const { data } = supabase.storage.from("avatars").getPublicUrl(fileName);
                  insightUrls.push(data.publicUrl);
              }
          }));
      }

      // 3. Database Insert (Σύνδεση με το UUID)
      const validGender = normalizeGender(gender);
      
      const socialAccounts = accounts
        .filter(acc => acc.platform !== 'Facebook')
        .map(acc => {
          const row: Record<string, unknown> = {
            platform: acc.platform,
            username: normalizeUsername(acc.platform, acc.username),
            followers: acc.followers,
            engagement_rate: acc.engagement_rate || "",
            avg_likes: acc.avg_likes || "",
          };
          if (acc.oauth_connected) row.oauth_connected = true;
          return row;
        });

      const packagesPayload = packagesForSave(packagesFromCreatorPrices(servicePrices, accounts));
      const rateCardPayload = mergeRateCard(
        rateCardFromPackages(packagesPayload),
        extrasFromCreatorPrices(servicePrices)
      );

      const baseRow: Record<string, unknown> = {
          id: authUser.id,
          auth_user_id: authUser.id,
          display_name: displayName, 
          gender: validGender, 
          category: formatStoredCategories(categories) || null,
          location,
          birth_date: normalizedBirthDate,
          languages: languagesCodesToStored(selectedLanguages),
          skills: sanitizeSkills(skills),
          contact_email: email,
          bio, 
          accounts: socialAccounts, 
          videos: preparedVideos.videos,
          avatar_url: avatarUrl,
          insights_urls: insightUrls,
          audience_male_percent: audienceCheck.payload.audience_male_percent,
          audience_female_percent: audienceCheck.payload.audience_female_percent,
          audience_top_age: audienceCheck.payload.audience_top_age,
      };

      let insertError = (await supabase.from("influencers").insert([baseRow])).error;

      // DB may not have rate_card / service_packages yet — retry without them
      if (
        insertError &&
        (/(rate_card|service_packages)/i.test(insertError.message || '') || insertError.code === '42703' || insertError.code === 'PGRST204')
      ) {
        console.warn('[Signup] pricing columns missing; inserting without them:', insertError.message);
        insertError = (await supabase.from("influencers").insert([baseRow])).error;
      }

      if (!insertError) {
        void sessionFetch("/api/portfolio-media/kick", { method: "POST" }).catch(() => undefined);
        const token = authData?.session?.access_token as string | undefined;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        const priceRes = token
          ? await fetch("/api/influencer/prices", {
              method: "POST",
              headers,
              body: JSON.stringify({
                influencerId: authUser.id,
                service_packages: packagesPayload,
                rate_card: rateCardPayload,
              }),
            })
          : await sessionFetch("/api/influencer/prices", {
              method: "POST",
              headers,
              body: JSON.stringify({
                influencerId: authUser.id,
                service_packages: packagesPayload,
                rate_card: rateCardPayload,
              }),
            });
        if (!priceRes.ok) {
          const priceBody = await priceRes.json().catch(() => ({}));
          const message = priceBody?.message;
          throw new Error(
            message && typeof message === "object"
              ? (lang === "en" ? message.en : message.el) || FIXED_PRICE_MESSAGE[lang]
              : priceBody?.error || FIXED_PRICE_MESSAGE[lang]
          );
        }

        // Claim pending Instagram/TikTok cookies into social_connections (non-fatal).
        try {
          const claimRes = token
            ? await fetch("/api/social/pending/claim", {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                credentials: "same-origin",
              })
            : await sessionFetch("/api/social/pending/claim", { method: "POST" });
          if (!claimRes.ok) {
            console.error("[Signup] social pending claim failed", claimRes.status);
          }
        } catch (claimErr) {
          console.error("[Signup] social pending claim failed", claimErr);
        }
      }

      if (insertError) {
          // Auth user exists but profile insert failed — remove orphan so they can retry
          try {
            await fetch('/api/auth/cleanup-orphaned', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email }),
            });
          } catch (cleanupErr) {
            console.error('[Signup] orphan cleanup after insert failure:', cleanupErr);
          }
          if (insertError.code === '23505') {
             const errorMsg = lang === "el" ? "Αυτό το Email είναι ήδη καταχωρημένο. Παρακαλώ χρησιμοποιήστε άλλο." : "This email is already registered. Please use a different one.";
             throw new Error(errorMsg);
          }
          throw insertError;
      }

      clearSignupDraft();
      setSignupInfluencerId(authUser.id);
      signupPortfolioUpload.setOnReady((url) => {
        setVideoRows((rows) => {
          if (rows.some((r) => r.url.trim() === url)) return rows;
          const empty = rows.findIndex((r) => !r.url.trim());
          if (empty >= 0) return rows.map((r, i) => (i === empty ? { ...r, url } : r));
          return rows.length >= MAX_PORTFOLIO_POSTS ? rows : [...rows, { id: newVideoRowId(), url }];
        });
      });
      signupPortfolioUpload.flushQueued(authUser.id);

      // Insert follower snapshot
      try {
        await fetch('/api/influencer/snapshot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            influencerId: authUser.id,
            accounts: socialAccounts,
          }),
        });
      } catch (snapshotErr) {
        console.error('Error inserting follower snapshot:', snapshotErr);
        // Don't fail the whole signup if snapshot fails
      }

      // 5. Send Emails
      try {
        // Mail 1: Στον Influencer (Confirmation)
        await fetch('/api/emails', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'signup_influencer', email: email, name: displayName })
        });
        
        // Mail 2: Στον Admin (Notification)
        await fetch('/api/emails', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'signup_admin', email: email, name: displayName, location: location }) 
        });

        fetch('/api/push/trigger-admin-new-signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: displayName, email }),
        }).catch(() => {});
      } catch (mailError) {
          console.error("Email sending failed:", mailError);
      }

      setStep(4);
    } catch (err: any) {
      console.error(err);
      if (createdAuthUser) {
        try {
          await fetch("/api/auth/cleanup-orphaned", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          });
        } catch (cleanupErr) {
          console.error("[Signup] orphan cleanup after failure:", cleanupErr);
        }
      }
      const errorMessage = err.message.includes("already registered") || err.message.includes("23505") || err.message.includes("κωδικός") || err.message.includes("βιογραφικό") || err.message.includes("biography") || err.message.includes("ημερομηνία γέννησης") || err.message.includes("date of birth") || err.message.includes("Date of birth") || err.message.includes("username") || err.message.includes("φωτογραφία") || err.message.includes("photo") || err.message.includes("πλατφόρμα") || err.message.includes("platform")
          ? err.message 
          : (lang === "el" ? "Σφάλμα: " : "Error: ") + err.message;
      setMessage(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // UI Helpers
  const txt = buildSignupTxt(lang); 
  const inputClass = "w-full px-3.5 py-3 !bg-white !text-slate-900 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 outline-none transition-colors placeholder:text-slate-400";
  const labelClass = "mb-1.5 block text-sm font-medium text-slate-800";

  const ProgressSteps = () => (
    <ol className="mb-5 flex items-center gap-3 sm:mb-8" aria-label={txt.headerTitle}>
        {[1, 2, 3].map((s) => (
            <li key={s} className="flex flex-1 items-center gap-3">
                <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${step >= s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>
                    {step > s ? "✓" : s}
                </span>
                {s < 3 ? <span className={`h-px flex-1 ${step > s ? "bg-slate-900" : "bg-slate-200"}`} /> : null}
            </li>
        ))}
    </ol>
  );

  return (
    <div className="mx-auto flex max-h-[85vh] max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white max-sm:h-full max-sm:max-h-none max-sm:rounded-none max-sm:border-0">
      <div className="shrink-0 border-b border-slate-200 px-5 py-3 sm:px-8 sm:py-5">
          <h3 className="text-base font-semibold text-slate-900 sm:text-xl max-sm:!text-base max-sm:!leading-snug">{txt.headerTitle}</h3>
          <p className="mt-1 text-xs leading-snug text-slate-600 sm:text-sm max-sm:!text-xs sm:leading-relaxed">{txt.headerDesc}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-white px-5 py-6 sm:px-8 max-sm:py-4">
        {step < 4 && <ProgressSteps />}

        {/* --- STEP 1 --- (Basic Info & Password) */}
        {step === 1 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <h2 className="text-sm font-semibold text-slate-900 sm:text-lg max-sm:!text-base max-sm:!leading-snug">{txt.step1}</h2>

                {socialConnectError ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
                    <p className="leading-relaxed">
                      {creatorSocialErrorMessage(
                        socialConnectError.reason,
                        socialConnectError.platform,
                        lang
                      )}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={socialActionPlatform != null}
                        onClick={() => void startCreatorSignupOauth(socialConnectError.platform)}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {txt.socialRetry}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSocialConnectError(null)}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {txt.socialContinueManual}
                      </button>
                    </div>
                  </div>
                ) : null}

                {showSocialSignupButtons ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      {igConnectEnabled ? (
                      <button
                        type="button"
                        disabled={socialActionPlatform != null}
                        onClick={() => void startCreatorSignupOauth("instagram")}
                        className="inline-flex min-h-10 w-full min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-orange-500 px-2.5 py-2 text-xs font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60 sm:min-h-11 sm:gap-2 sm:px-3 sm:text-sm"
                      >
                        <FaInstagram aria-hidden className="h-4 w-4 shrink-0" />
                        <span className="text-center leading-tight">
                          {socialActionPlatform === "instagram" ? txt.socialStarting : txt.socialSignupIg}
                        </span>
                      </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={socialActionPlatform != null}
                        onClick={() => void startCreatorSignupOauth("tiktok")}
                        className="inline-flex min-h-10 w-full min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-2 text-xs font-bold text-white shadow-md hover:bg-slate-800 disabled:opacity-60 sm:min-h-11 sm:gap-2 sm:px-3 sm:text-sm"
                      >
                        <FaTiktok aria-hidden className="h-4 w-4 shrink-0" />
                        <span className="text-center leading-tight">
                          {socialActionPlatform === "tiktok" ? txt.socialStarting : txt.socialSignupTt}
                        </span>
                      </button>
                      <YouTubeConnectButton
                        enabled={ytConnectEnabled}
                        disabled={socialActionPlatform != null}
                        onClick={() => void startCreatorSignupOauth("youtube")}
                        label={
                          socialActionPlatform === "youtube"
                            ? txt.socialStarting
                            : txt.socialSignupYt
                        }
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">{txt.socialSignupNote}</p>
                    <YouTubeConnectConsent
                      enabled={ytConnectEnabled}
                      lang={lang}
                      className="text-xs leading-relaxed text-slate-500"
                    />
                    <div className="flex items-center gap-3 pt-0.5">
                      <span className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                        {txt.socialSignupDivider}
                      </span>
                      <span className="h-px flex-1 bg-slate-200" />
                    </div>
                  </div>
                ) : null}

                {primarySocial ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-950">
                    <p className="leading-relaxed">
                      {txt.socialConnectedBanner.replace("@{username}", `@${primarySocial.username}`)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {otherPlatformsToConnect.map((platform) => (
                        <button
                          key={platform}
                          type="button"
                          disabled={socialActionPlatform != null}
                          onClick={() => void startCreatorSignupOauth(platform)}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {alsoConnectLabel(platform, txt)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => void disconnectPendingSocial()}
                        className="text-xs font-semibold text-emerald-900 underline-offset-2 hover:underline"
                      >
                        {txt.socialDisconnect}
                      </button>
                    </div>
                    {otherPlatformsToConnect.includes("youtube") ? (
                      <YouTubeConnectConsent
                        enabled={ytConnectEnabled}
                        lang={lang}
                        className="mt-2 text-xs leading-relaxed text-emerald-900/80"
                      />
                    ) : null}
                  </div>
                ) : null}
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className={labelClass}>{txt.nameLabel}</label>
                        <input type="text" className={inputClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={txt.namePlace} />
                    </div>
                    <div>
                        <label className={labelClass}>{txt.genderLabel}</label>
                        <select className={inputClass} value={gender} onChange={(e) => setGender(e.target.value)}>
                            <option value="Female">{txt.female}</option>
                            <option value="Male">{txt.male}</option>
                            <option value="AI">{txt.ai}</option>
                        </select>
                    </div>
                </div>

                <CategoryCheckboxList
                    lang={lang}
                    selected={categories}
                    onChange={setCategories}
                    label={txt.catLabel}
                    description={txt.catDesc}
                />
                <SkillsPicker lang={lang} selected={skills} onChange={setSkills} />

                <div>
                    <label className={labelClass} htmlFor="signup-location">{txt.locationLabel}</label>
                    <LocationTypeahead
                      id="signup-location"
                      lang={lang}
                      value={location}
                      onChange={setLocation}
                      placeholder={txt.locationPlace}
                      className={inputClass}
                    />
                </div>

                <div>
                    <label className={labelClass}>{txt.birthDateLabel}</label>
                    <DmyDateField
                      required
                      lang={lang}
                      ariaLabel={txt.birthDateLabel}
                      className={inputClass}
                      value={birthDate}
                      onChange={setBirthDate}
                      min={BIRTH_DATE_MIN}
                      max={athensTodayYmd()}
                    />
                </div>

                {/* EMAIL & PASSWORD FIELDS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className={labelClass}>{txt.emailLabel}</label>
                        <div className="relative">
                          <input 
                            type="email" 
                            className={`${inputClass} ${emailError ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`} 
                            value={email} 
                            onChange={(e) => setEmail(e.target.value)} 
                            placeholder="brands@example.com" 
                          />
                          {checkingEmail && (
                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                              <svg className="animate-spin h-4 w-4 text-blue-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                            </div>
                          )}
                        </div>
                        {emailError && (
                          <p className="text-red-600 text-xs mt-1 font-medium">{emailError}</p>
                        )}
                    </div>
                    {/* PASSWORD FIELD WITH TOGGLE */}
                    <div className="relative">
                        <label className={labelClass}>{txt.passLabel}</label>
                        <input type={showPassword ? "text" : "password"} className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
                        <button 
                            type="button" 
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 bottom-2 text-sm text-blue-600 hover:text-blue-800 font-medium"
                        >
                            {showPassword ? txt.passHide : txt.passShow}
                        </button>
                    </div>
                </div>
                
                {/* BIO */}
                <div>
                    <label className={labelClass}>{txt.bioLabel}</label>
                    <textarea className={inputClass} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder={txt.bioPlace} />
                </div>

                {message && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p>}
                
                {/* Button at the end of Step 1 */}
                <div className="mt-8 pt-6 border-t border-slate-200 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:-mb-4 max-sm:mt-6 max-sm:bg-white max-sm:px-5 max-sm:pb-3 max-sm:pt-3">
                  <button 
                    onClick={handleCheckEmailAndNext} 
                    disabled={!displayName || !email || !password || !bio.trim() || !birthDate || loading || !!emailError || checkingEmail} 
                    className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-blue-500/30 hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? (lang === "el" ? "Έλεγχος..." : "Checking...") : txt.next}
                  </button>
                </div>
            </div>
        )}

        {/* --- STEP 2 --- (Socials) */}
        {step === 2 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <h2 className="text-sm font-semibold text-slate-900 sm:text-lg max-sm:!text-base max-sm:!leading-snug">{txt.step2}</h2>
                
                <div className="space-y-4">
                    <div>
                        <label className={labelClass}>{txt.socialsTitle}</label>
                        <p className="text-xs text-gray-500 mb-3">{txt.socialsDesc}</p>
                    </div>

                    {otherPlatformsToConnect.length ? (
                      <div className="flex flex-wrap gap-2">
                        {otherPlatformsToConnect.map((platform) => (
                          <button
                            key={platform}
                            type="button"
                            disabled={socialActionPlatform != null}
                            onClick={() => void startCreatorSignupOauth(platform)}
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 sm:w-auto"
                          >
                            {alsoConnectLabel(platform, txt)}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    
                    {accounts.map((acc, i) => {
                        const usernameInvalid = showSocialErrors && accountMissingUsername(acc);
                        const oauthLocked = acc.oauth_connected === true;
                        return (
                        <div key={i} className={`flex flex-col md:flex-row gap-3 p-3 bg-gray-50 rounded-lg border relative group ${usernameInvalid ? "border-red-400" : oauthLocked ? "border-emerald-200" : "border-gray-200"}`}>
                            {/* Platform */}
                            <div className="w-full md:w-1/4">
                                <label className="text-[10px] uppercase font-bold text-gray-400 mb-1 block">{txt.platLabel}</label>
                                <select
                                  className={`${inputClass} !py-2 !text-sm`}
                                  value={acc.platform}
                                  disabled={oauthLocked}
                                  onChange={(e) => handleAccountChange(i, "platform", e.target.value)}
                                >
                                    <option>Instagram</option>
                                    <option>TikTok</option>
                                    <option>YouTube</option>
                                </select>
                            </div>
                            
                            {/* Username */}
                            <div className="w-full md:w-1/3">
                                <label className="text-[10px] uppercase font-bold text-gray-400 mb-1 block">{txt.userLabel}</label>
                                <div className="relative">
                                    <span className="absolute left-3 top-2.5 text-gray-500 text-sm">@</span>
                                    <input
                                      type="text"
                                      readOnly={oauthLocked}
                                      className={`${inputClass} !py-2 !pl-7 !text-sm ${usernameInvalid ? "!border-red-500" : ""} ${oauthLocked ? "!bg-emerald-50" : ""}`}
                                      value={acc.username}
                                      onChange={(e) => handleAccountChange(i, "username", e.target.value)}
                                      placeholder="username"
                                      required
                                    />
                                </div>
                                {oauthLocked ? (
                                  <p className="mt-1 text-xs font-medium text-emerald-700">{txt.socialOauthConnected}</p>
                                ) : null}
                                {usernameInvalid && <p className="text-red-600 text-xs mt-1 font-medium">{txt.userRequired}</p>}
                            </div>

                            {/* Followers */}
                            <div className="w-full md:w-1/4">
                                <label className="text-[10px] uppercase font-bold text-gray-400 mb-1 block">{txt.follLabel}</label>
                                <input
                                  type="text"
                                  readOnly={oauthLocked}
                                  className={`${inputClass} !py-2 !text-sm ${oauthLocked ? "!bg-emerald-50" : ""}`}
                                  value={acc.followers}
                                  onChange={(e) => handleAccountChange(i, "followers", e.target.value)}
                                  placeholder="15k"
                                />
                            </div>

                            {accounts.length > 1 && !oauthLocked && (
                              <button type="button" onClick={() => removeAccount(i)} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center font-bold shadow-md hover:bg-red-600 transition-colors">✕</button>
                            )}
                        </div>
                        );
                    })}
                    
                    <button onClick={addAccount} className="text-blue-600 text-sm font-bold hover:underline flex items-center gap-1">
                        {txt.addAccount}
                    </button>
                </div>

                {/* LANGUAGES MULTI-SELECT */}
                <div>
                    <label className={labelClass}>{txt.langsLabel}</label>
                    <p className="text-xs text-slate-500 mb-3">{txt.langsDesc}</p>
                    <div className="border-2 border-slate-200 rounded-xl p-4 bg-slate-50">
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                            {LANGUAGES.map(langItem => {
                                const isSelected = selectedLanguages.includes(langItem.code);
                                const displayName = lang === 'el' ? langItem.el : langItem.en;
                                
                                return (
                                    <label 
                                        key={langItem.code} 
                                        className={`flex items-center gap-2 p-2.5 rounded-lg cursor-pointer transition-all ${
                                            isSelected 
                                                ? 'bg-blue-100 border-2 border-blue-500' 
                                                : 'bg-white border-2 border-slate-200 hover:border-blue-300'
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    setSelectedLanguages([...selectedLanguages, langItem.code]);
                                                } else {
                                                    setSelectedLanguages(selectedLanguages.filter(l => l !== langItem.code));
                                                }
                                            }}
                                            className="w-4 h-4 text-blue-600 border-2 border-slate-300 rounded focus:ring-2 focus:ring-slate-900/10 cursor-pointer"
                                        />
                                        <span className={`text-sm font-medium ${isSelected ? 'text-blue-900' : 'text-slate-700'}`}>
                                            {displayName}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                    {selectedLanguages.length > 0 && (
                        <p className="text-xs text-slate-600 mt-2">
                            {lang === 'el' 
                                ? `Επιλέχθηκαν: ${selectedLanguages.map(l => LANGUAGES.find(lang => lang.code === l)?.el || l).join(', ')}` 
                                : `Selected: ${selectedLanguages.map(l => LANGUAGES.find(lang => lang.code === l)?.en || l).join(', ')}`}
                        </p>
                    )}
                </div>
                
                {message && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p>}

                {/* Buttons at the end of Step 2 */}
                <div className="mt-8 pt-6 border-t border-slate-200 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:-mb-4 max-sm:mt-6 max-sm:bg-white max-sm:px-5 max-sm:pb-3 max-sm:pt-3 flex flex-col-reverse sm:flex-row gap-3 sm:gap-4">
                  <button onClick={() => { setStep(1); setMessage(""); }} className="px-6 py-3 bg-white border-2 border-slate-200 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition-all">{txt.back}</button>
                  <button onClick={handleStep2Next} className="flex-1 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-500/30 transition-all">{txt.next}</button>
                </div>
            </div>
        )}

        {/* --- STEP 3 --- (Portfolio & Insights) */}
        {step === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                <h2 className="text-sm font-semibold text-slate-900 sm:text-lg max-sm:!text-base max-sm:!leading-snug">{txt.step3}</h2>
                
                {/* Photo */}
                <div className={`flex items-center gap-6 p-4 bg-gray-50 rounded-xl border border-dashed ${showAvatarError && !avatarFile ? "border-red-500 bg-red-50" : "border-gray-300"}`}>
                    <div className="relative w-20 h-20 rounded-full bg-white shadow-sm border border-gray-200 overflow-hidden flex items-center justify-center">
                        {avatarPreview ? <Image src={avatarPreview} alt="Avatar preview" fill className="object-cover" /> : <span className="text-3xl">📸</span>}
                    </div>
                    <div>
                        <p className={`${labelClass} mb-1`}>{txt.photoLabel}</p>
                        <label className="bg-white border border-gray-300 text-gray-700 font-bold rounded-lg px-4 py-2 text-sm cursor-pointer hover:bg-gray-50 inline-block">
                            {txt.uploadBtn}
                            <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                        </label>
                        {showAvatarError && !avatarFile && (
                          <p className="text-red-600 text-xs mt-2 font-medium">{txt.photoRequired}</p>
                        )}
                    </div>
                </div>

                {/* INSIGHTS + audience: mode depends on Instagram/TikTok OAuth pending */}
                {insightsAudienceMode === "instagram_audience_verified" ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
                    {txt.audienceFromInstagram}
                  </div>
                ) : (
                  <>
                {insightsAudienceMode === "oauth_optional_screenshots" ? (
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <label className={labelClass}>
                      {txt.insightsLabel}{" "}
                      <span className="font-normal text-slate-500">({txt.insightsOptional})</span>
                    </label>
                    <p className="text-xs text-slate-500 mb-3">{txt.insightsDesc}</p>
                    <div className="text-xs text-blue-800 bg-blue-100 p-3 rounded-lg mb-3 border border-blue-200">
                        {txt.insightsOptionalTip}
                    </div>
                    <label className="bg-white border border-blue-300 text-blue-700 font-bold rounded-lg px-4 py-2 text-sm cursor-pointer hover:bg-blue-50 inline-block shadow-sm">
                        {txt.uploadInsightsBtn}
                        <input type="file" multiple accept="image/*" onChange={handleInsightsChange} className="hidden" />
                    </label>
                    {insightFiles.length > 0 && (
                        <div className="mt-3 flex gap-2 flex-wrap">
                            {insightFiles.map((f, i) => (
                                <span key={i} className="text-xs bg-white px-2 py-1 rounded border border-gray-300 text-gray-700">📄 {f.name}</span>
                            ))}
                        </div>
                    )}
                </div>
                ) : (
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <label className={labelClass}>{txt.insightsLabel}</label>
                    <p className="text-xs text-slate-500 mb-3">{txt.insightsDesc}</p>
                    <div className="text-xs text-blue-800 bg-blue-100 p-3 rounded-lg mb-3 border border-blue-200">
                        {txt.insightsTip}
                    </div>
                    <label className="bg-white border border-blue-300 text-blue-700 font-bold rounded-lg px-4 py-2 text-sm cursor-pointer hover:bg-blue-50 inline-block shadow-sm">
                        {txt.uploadInsightsBtn}
                        <input type="file" multiple accept="image/*" onChange={handleInsightsChange} className="hidden" />
                    </label>
                    {insightFiles.length > 0 && (
                        <div className="mt-3 flex gap-2 flex-wrap">
                            {insightFiles.map((f, i) => (
                                <span key={i} className="text-xs bg-white px-2 py-1 rounded border border-gray-300 text-gray-700">📄 {f.name}</span>
                            ))}
                        </div>
                    )}
                </div>
                )}

                {/* Audience Data (Self Declared) */}
                <div id="signup-audience" className="space-y-3">
                <h3 className="text-sm font-bold uppercase text-gray-600 border-b border-gray-200 pb-2">{txt.aud_title} *</h3>
                <div className="grid grid-cols-3 gap-4">
                    <div>
                        <label className={labelClass}>{txt.aud_male}</label>
                        <input type="number" min={0} max={100} disabled={audienceNoAccess} className={`${inputClass} ${!audienceNoAccess && audienceMissing.includes("male") ? "!border-red-500" : ""}`} value={malePercent} onChange={(e) => { setAudienceError(""); handleMaleChange(e); }} placeholder="35" />
                    </div>
                    <div>
                        <label className={labelClass}>{txt.aud_female}</label>
                        <input type="number" min={0} max={100} disabled={audienceNoAccess} className={`${inputClass} ${!audienceNoAccess && audienceMissing.includes("female") ? "!border-red-500" : ""}`} value={femalePercent} onChange={(e) => { setAudienceError(""); handleFemaleChange(e); }} placeholder="65" />
                    </div>
                    <div>
                        <label className={labelClass}>{txt.aud_age_group}</label>
                        <input type="text" disabled={audienceNoAccess} className={`${inputClass} ${!audienceNoAccess && audienceMissing.includes("age") ? "!border-red-500" : ""}`} value={topAge} onChange={(e) => { setAudienceError(""); setTopAge(e.target.value); }} placeholder={txt.aud_age_place} />
                    </div>
                </div>
                {audienceError ? (
                  <p className="text-red-600 text-xs font-medium">{audienceError}</p>
                ) : null}
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={audienceNoAccess}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAudienceNoAccess(checked);
                      setAudienceError("");
                      setAudienceMissing([]);
                      if (checked) setMessage((prev) => (prev === txt.aud_required || prev === audienceError ? "" : prev));
                    }}
                  />
                  <span>
                    <span className="font-medium">{txt.aud_no_access}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{txt.aud_no_access_hint}</span>
                  </span>
                </label>
                <details className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-blue-800">{txt.aud_find_title}</summary>
                  <AudienceDemographicsHelp lang={lang} className="mt-2" />
                </details>
                </div>
                  </>
                )}

                {/* Videos */}
                <div className="space-y-3">
                    <label className={labelClass}>{txt.videoLabel}</label>
                    <p className="text-xs text-gray-500 mb-2">{txt.videoDesc}</p>
                    <p className="text-xs font-semibold text-gray-600">{lang === "en" ? `Up to ${MAX_PORTFOLIO_POSTS} items (videos and photos)` : `Έως ${MAX_PORTFOLIO_POSTS} στοιχεία (βίντεο και φωτογραφίες)`} · {videoRows.filter((r) => r.url.trim()).length}/{MAX_PORTFOLIO_POSTS}</p>
                    {videoRows.map((row) => (
                      <PortfolioVideoLinkRow
                        key={row.id}
                        rowId={row.id}
                        value={row.url}
                        lang={lang}
                        inputClassName={inputClass}
                        canRemove={videoRows.length > 1}
                        checking={!!checkingById[row.id]}
                        checkingLabel={checkingLabel}
                        error={errorById[row.id] || null}
                        onChange={(val) => handleVideoChange(row.id, val)}
                        onBlur={() => handleVideoBlur(row.id)}
                        onRemove={() => removeVideo(row.id)}
                        linkHostingPhase={signupLinkPhase(row.url)}
                        linkJobs={signupLinkJobs}
                      />
                    ))}
                    {videoLinkError ? (
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        {videoLinkError}
                      </p>
                    ) : null}
                    {videoRows.length < MAX_PORTFOLIO_POSTS ? (
                    <button type="button" onClick={addVideo} className="text-blue-600 text-sm font-bold hover:underline">{txt.addVideo}</button>
                    ) : null}
                    <PortfolioMediaUploader
                      influencerId={signupInfluencerId}
                      lang={lang}
                      localUpload={signupPortfolioUpload}
                      slotsLeft={Math.max(
                        0,
                        MAX_PORTFOLIO_POSTS -
                          videoRows.filter((r) => r.url.trim()).length -
                          signupPortfolioUpload.items.filter((i) =>
                            ["queued", "checking", "sending", "paused", "processing"].includes(i.phase)
                          ).length
                      )}
                    />
                </div>

                <CreatorPlatformPrices
                  lang={lang}
                  accounts={accounts}
                  prices={servicePrices}
                  onChange={setServicePrices}
                />

                {message && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p>}
                
                {/* Buttons at the end of Step 3 */}
                <div className="mt-8 pt-6 border-t border-slate-200 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:-mb-4 max-sm:mt-6 max-sm:bg-white max-sm:px-5 max-sm:pb-3 max-sm:pt-3 flex flex-col-reverse sm:flex-row gap-3 sm:gap-4">
                  <button onClick={() => { setStep(2); setMessage(""); }} className="px-6 py-3 bg-white border-2 border-slate-200 text-slate-700 font-semibold rounded-xl hover:bg-slate-50 transition-all">{txt.back}</button>
                  <button
                    onClick={handleSubmit}
                    disabled={loading || videosChecking || videosNotPlayable}
                    className="flex-1 bg-gradient-to-r from-slate-900 to-slate-800 hover:from-slate-800 hover:to-slate-900 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-slate-900/30 hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading
                      ? signupPortfolioUpload.topSending
                        ? `${lang === "en" ? "Upload" : "Ανέβασμα"} ${signupPortfolioUpload.topSending.percent}%`
                        : signupPortfolioUpload.hasByteTransfer
                          ? lang === "en"
                            ? "Uploading…"
                            : "Ανέβασμα…"
                          : txt.loading
                      : videosChecking
                        ? checkingLabel
                        : txt.submit}
                  </button>
                </div>
            </div>
        )}

        {/* --- STEP 4 --- (Success; wait for portfolio byte transfer before leaving) */}
        {step === 4 && (
            <div className="text-center py-20 animate-in zoom-in duration-300">
                <div className="w-24 h-24 bg-gradient-to-br from-green-100 to-emerald-100 text-green-600 rounded-full flex items-center justify-center text-5xl mx-auto mb-6 shadow-lg shadow-green-500/20 animate-bounce">🎉</div>
                <h2 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-4">{txt.successTitle}</h2>
                <p className="text-slate-600 max-w-md mx-auto mb-6 text-lg leading-relaxed">
                    {byteTransferActive ? txt.successUploading : txt.successDesc}
                </p>
                {signupPortfolioUpload.items.some((i) =>
                  ["queued", "checking", "sending", "paused", "failed"].includes(i.phase)
                ) ? (
                  <div className="mx-auto mb-8 max-w-md space-y-3 text-left">
                    {signupPortfolioUpload.items
                      .filter((i) => ["queued", "checking", "sending", "paused", "failed"].includes(i.phase))
                      .map((it) => (
                        <div key={it.key} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="min-w-0 truncate font-medium text-slate-800">{it.name}</span>
                            <span
                              className={`shrink-0 text-xs ${it.phase === "failed" ? "text-red-600" : "text-slate-500"}`}
                            >
                              {phaseLabel(it, lang)}
                            </span>
                          </div>
                          {(it.phase === "checking" || it.phase === "sending" || it.phase === "paused") && (
                            <div
                              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                              role="progressbar"
                              aria-valuenow={it.percent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <div className="h-full bg-blue-600 transition-all" style={{ width: `${it.percent}%` }} />
                            </div>
                          )}
                          {it.message ? <p className="mt-1 text-xs text-slate-600">{it.message}</p> : null}
                          {it.phase === "failed" &&
                          !signupPortfolioUpload.isTransferBusy &&
                          (it.file || (it.upload && it.upload.receivedBytes >= it.upload.totalBytes)) ? (
                            <button
                              type="button"
                              onClick={() => void signupPortfolioUpload.retry(it)}
                              className="mt-1 text-xs font-semibold text-blue-600"
                            >
                              {lang === "en" ? "Retry" : "Ξανά"}
                            </button>
                          ) : null}
                        </div>
                      ))}
                  </div>
                ) : null}
                {byteTransferActive ? (
                  <button
                    type="button"
                    disabled
                    className="px-8 py-4 bg-slate-300 text-slate-600 font-bold rounded-xl inline-block max-w-xs mx-auto cursor-not-allowed"
                  >
                    {txt.closeUploading}
                  </button>
                ) : (
                  <a
                    href="/dashboard"
                    className="px-8 py-4 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold rounded-xl hover:shadow-xl shadow-lg shadow-blue-500/30 transition-all inline-block max-w-xs mx-auto"
                  >
                    {txt.close}
                  </a>
                )}
            </div>
        )}

      </div>
    </div>
  );
}
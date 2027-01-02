// components/DashboardContent.tsx
"use client";

import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabaseClient';
import { sessionFetch } from '@/lib/sessionFetch';
import PortfolioMediaUploader from '@/components/PortfolioMediaUploader';
import { usePortfolioUploadContext } from '@/components/PortfolioUploadProvider';
import { isUploadedPortfolioUrl } from '@/lib/portfolioUpload';
import { usePortfolioLinkStatus } from '@/lib/usePortfolioLinkStatus';
import { isSelfHostedPortfolioUrl, PORTFOLIO_LINK_STATUS_COPY } from '@/lib/portfolioHosted';
import { formatEuro, formatEuroAmount } from '@/lib/formatEuro';
import { formatFollowerCompact, parseFollowerString } from '@/lib/parseFollowers';
import Image from 'next/image';
import InfluoLogo from '@/components/InfluoLogo';
import { getVideoThumbnail, isVideoUrl, isDefinitelyVideo, isDefinitelyImage, detectProvider, isEmbeddableVideoUrl } from '@/lib/videoThumbnail';
import {
    portfolioLinkValidationError,
    prepareVideosForSave, MAX_PORTFOLIO_POSTS, portfolioPostLimit, portfolioLimitMessage,
    filterPublicPortfolioVideos,
} from '@/lib/videoLinks';
import { normalizeVideoUrlKey } from '@/lib/checkVideoPlayable';
import {
    parseHiddenVideos,
    syncHiddenVideosWithVideos,
} from '@/lib/hiddenVideos';
import {
    newVideoRowId,
    toVideoRows,
    useVideoPlayableChecks,
    videoRowsToUrls,
    type VideoRow,
} from '@/lib/useVideoPlayableChecks';
import VideoThumbnail from './VideoThumbnail';
import Messaging from './Messaging';
import Analytics from './Analytics';
import PushNotificationPrompt from './PushNotificationPrompt';
import { prepareImageForStorage } from '@/lib/prepareImageForStorage';
import { normalizeGender } from '@/lib/gender';
import InfluencerCampaignsPanel from './InfluencerCampaignsPanel';
import InfluencerToolsPanel from './InfluencerToolsPanel';
import { INFLUENCER_BROWSER_COLUMNS, loadOwnInfluencer } from '@/lib/ownProfile';
import { useOwnPresenceHeartbeat } from '@/lib/useOwnPresenceHeartbeat';
import { logoutEverywhere } from '@/lib/authSession';
import { formatStoredCategories, parseStoredCategories } from '@/lib/categories';
import CategoryCheckboxList from '@/components/CategoryCheckboxList';
import SkillsPicker from '@/components/SkillsPicker';
import { sanitizeSkills, type SkillKey } from '@/lib/skills';
import {
    hasAudienceRequirement,
    isAudienceNoAccess,
    validateAudienceInput,
} from '@/lib/audience';
import AudienceDemographicsHelp from '@/components/AudienceDemographicsHelp';
import NextStepsChecklist, { type NextStepItem } from '@/components/NextStepsChecklist';
import {
    badgeAfterOpen,
    influencerCampaignSeenKey,
    influencerProposalAlertIds,
    influencerProposalSeenKey,
    readIdList,
    writeIdList,
} from '@/lib/dashboardBadges';
import { displayNameForLang } from '@/lib/greeklish';
import { displayServiceType } from '@/lib/campaignServiceLabel';
import { displayProposalMessage } from '@/lib/proposalThreadCopy';
import { formatProposalExtrasLine } from '@/lib/proposalFloor';
import AgreementTerms from '@/components/AgreementTerms';
import DealCancelDialog from '@/components/DealCancelDialog';
import { canCancelDeal } from '@/lib/dealCancelEligibility';
import {
  deriveProposalDisplayStatus,
  deriveProposalDisplayStatusKey,
  isActiveCampaignDealRow,
  isActiveCollaborationDisplayKey,
} from '@/lib/proposalDisplayStatus';
import ProposalDeliverableField from '@/components/ProposalDeliverableField';
import CollabDeliverableDraftPanel from '@/components/CollabDeliverableDraftPanel';
import CollabTrackingFields from '@/components/CollabTrackingFields';
import { proposalRequiresUgcDraft } from '@/lib/collaborationUgc';
import MissingPostLinkNotice from '@/components/MissingPostLinkNotice';
import CompleteNeedsDeliverableModal from '@/components/CompleteNeedsDeliverableModal';
import CollabReviewPromptPanel, { type PendingCollabReview } from '@/components/CollabReviewPromptPanel';
import { normalizeAccountUsername } from '@/lib/normalizeAccountUsername';
import {
    creatorPlatformLabel,
    type CreatorSocialPlatform,
} from '@/lib/social/creatorOAuth';
import {
    accountIsOauthConnected,
    buildCreatorConnectReturnTo,
    creatorConnectPathAfterSocialReturn,
    creatorSocialErrorMessage,
    creatorSocialSuccessMessage,
    parseCreatorSocialReturn,
    platformKeyFromAccountLabel,
    shouldOpenCreatorPlatformsEdit,
    type CreatorSocialReturn,
} from '@/lib/social/creatorConnectUi';
import {
    connectReminderCta,
    connectReminderDismissLabel,
    connectReminderMessage,
    connectReminderStorageKey,
    isConnectReminderDismissed,
    resolveConnectReminder,
} from '@/lib/social/dashboardConnectReminder';
import { isInstagramConnectEnabled } from '@/lib/social/instagramConnectEnabled';
import { fetchYouTubeConnectEligibility } from '@/components/social/youtubeConnectEligibility';
import { YouTubeConnectConsent } from '@/components/social/YouTubeConnectButton';
import CreatorPlatformPrices from '@/components/CreatorPlatformPrices';
import LocationTypeahead from '@/components/LocationTypeahead';
import {
    creatorPricesHaveInvalid,
    creatorServicePricesFromStored,
    extrasFromCreatorPrices,
    FIXED_PRICE_MESSAGE,
    managedCreatorPriceKeys,
    mergeRateCard,
    minRateFromPackages,
    packagesForSave,
    packagesForViewer,
    packagesFromCreatorPrices,
    rateCardFromPackages,
    rateCardKeepingUnmanaged,
    type CreatorServicePrices,
    type ServicePackage,
} from '@/lib/servicePackages';
import {
    BIRTH_DATE_MIN,
    athensTodayYmd,
    birthDateErrorText,
    validateBirthDate,
} from '@/lib/validateBirthDate';
import { getStoredLanguage, setStoredLanguage } from '@/lib/language';
import { formatDate, formatTime } from '@/lib/formatDateTime';
import AnnouncementReadModal, { type AnnouncementReadItem } from '@/components/AnnouncementReadModal';
import DmyDateField from '@/components/DmyDateField';
import { isTimeoutError, withTimeout } from '@/lib/withTimeout';
import ToastViewport, { useToasts } from '@/components/ui/Toast';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
    BarChart3,
    Bell,
    FileText,
    Home,
    LayoutDashboard,
    LifeBuoy,
    LogOut,
    Megaphone,
    Menu,
    MessageSquare,
    Settings,
    User,
    Wrench,
    X,
} from 'lucide-react';
import NotificationPreferencesPanel from '@/components/NotificationPreferencesPanel';
import OfficialYouTubeStatsCard from '@/components/OfficialYouTubeStatsCard';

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

interface Account {
  platform: string;
  username: string;
  followers: string;
  engagement_rate?: string;
  avg_likes?: string;
  oauth_connected?: boolean;
  is_private?: boolean;
  posts_count?: number;
  top_posts?: unknown[];
}

interface InfluencerData {
    id: string;
    display_name: string;
    location: string;
    contact_email: string;
    verified: boolean;
    approved?: boolean;
    min_rate: string;
    bio: string;
    engagement_rate: string | null;
    avg_likes: string | null;
    accounts: Account[] | null;
    category: string | null;
    languages: string | null;
    skills?: string[] | null;
    avatar_url: string | null;
    gender: string | null;
    birth_date?: string | null;
    audience_male_percent: number | null;
    audience_female_percent: number | null;
    audience_top_age: string | null;
    analytics_verified?: boolean | null;
    videos: string[] | null;
    hidden_videos?: Array<{ url: string; reason?: string; hidden_at?: string }> | null;
    insights_urls: string[] | null;
    availability_status?: string | null;
    rate_card?: Record<string, string> | null;
    service_packages?: ServicePackage[] | null;
    avg_rating?: number | null;
    total_reviews?: number | null;
}

type EditSection = 'basics' | 'platforms' | 'packages' | 'portfolio';
type CreatorTab = 'overview' | 'profile' | 'tools' | 'messages' | 'proposals' | 'campaigns' | 'analytics' | 'announcements' | 'notifications';

const HIDDEN_VIDEO_NOTICE = {
  title: {
    el: "Κρυφό βίντεο portfolio",
    en: "Hidden portfolio video",
  },
  body: {
    el: "Το βίντεο δεν μπορεί πλέον να παίξει στο Influo (π.χ. μουσική με δικαιώματα ή διαγραφή). Αντικατάστησέ το με άλλο.",
    en: "This video can no longer play on Influo (e.g. licensed music or deletion). Replace it with another.",
  },
  replace: { el: "Αντικατάσταση", en: "Replace" },
  remove: { el: "Αφαίρεση", en: "Remove" },
} as const;

// --- COMPREHENSIVE EDIT MODAL WITH SOCIAL ACCOUNTS ---
function accountEditableSig(list: Account[] | null | undefined): string {
    return JSON.stringify(
        (Array.isArray(list) ? list : [])
            .filter((acc) => acc.username && acc.platform && acc.platform !== 'Facebook')
            .map((acc) => [
                String(acc.platform || '').trim().toLowerCase(),
                String(acc.username || '').replace(/^@+/, '').trim().toLowerCase(),
                String(acc.followers ?? '').trim(),
            ])
    );
}

type CreatorPlatformStatus = {
    connected: boolean;
    username: string | null;
    tokenExpiresAt: string | null;
    needsReauth: boolean;
    lastSyncedAt: string | null;
};

type CreatorSocialStatusMap = Record<CreatorSocialPlatform, CreatorPlatformStatus>;

function emptyCreatorPlatformStatus(): CreatorPlatformStatus {
    return {
        connected: false,
        username: null,
        tokenExpiresAt: null,
        needsReauth: false,
        lastSyncedAt: null,
    };
}

function emptyCreatorSocialStatusMap(): CreatorSocialStatusMap {
    return {
        instagram: emptyCreatorPlatformStatus(),
        tiktok: emptyCreatorPlatformStatus(),
        youtube: emptyCreatorPlatformStatus(),
    };
}

function mergeCreatorSocialStatusMap(
    platforms: Partial<Record<CreatorSocialPlatform, Partial<CreatorPlatformStatus>>> | null | undefined
): CreatorSocialStatusMap {
    const base = emptyCreatorSocialStatusMap();
    if (!platforms) return base;
    for (const key of ['instagram', 'tiktok', 'youtube'] as const) {
        const patch = platforms[key];
        if (patch) base[key] = { ...base[key], ...patch };
    }
    return base;
}

function disconnectedPlatformMessage(
    platform: CreatorSocialPlatform,
    L: (el: string, en: string) => string
): string {
    if (platform === 'instagram') return L('Αποσυνδέθηκε το Instagram.', 'Instagram disconnected.');
    if (platform === 'youtube') return L('Αποσυνδέθηκε το YouTube.', 'YouTube disconnected.');
    return L('Αποσυνδέθηκε το TikTok.', 'TikTok disconnected.');
}

function connectPlatformButtonLabel(
    platform: CreatorSocialPlatform,
    L: (el: string, en: string) => string
): string {
    if (platform === 'instagram') return L('Σύνδεση με Instagram', 'Connect Instagram');
    if (platform === 'youtube') return L('Σύνδεση με YouTube', 'Connect YouTube');
    return L('Σύνδεση με TikTok', 'Connect TikTok');
}

function disconnectConfirmTitle(
    platform: CreatorSocialPlatform | null,
    L: (el: string, en: string) => string
): string {
    if (platform === 'tiktok') return L('Αποσύνδεση TikTok;', 'Disconnect TikTok?');
    if (platform === 'youtube') return L('Αποσύνδεση YouTube;', 'Disconnect YouTube?');
    return L('Αποσύνδεση Instagram;', 'Disconnect Instagram?');
}

const CREATOR_DASHBOARD_UI = {
    welcome: { el: 'Καλώς ήρθες,', en: 'Welcome,' },
    subtitle: { el: 'Διαχείριση προφίλ και ρυθμίσεων', en: 'Manage your profile and settings' },
    backHome: { el: 'Επιστροφή στην Αρχική', en: 'Back to Home' },
    status: { el: 'Κατάσταση', en: 'Status' },
    minRate: { el: 'Ελάχ. τιμή', en: 'Min Rate' },
    engagement: { el: 'Απήχηση', en: 'Engagement' },
    approved: { el: 'Εγκεκριμένο', en: 'Approved' },
    pending: { el: 'Σε Εκκρεμότητα', en: 'Pending' },
    pendingHint: {
        el: 'Η εκκρεμότητα σημαίνει ότι δεν μπορείς ακόμη να δεις ή να κάνεις αίτηση σε καμπάνιες. Οι υπόλοιπες ενότητες μένουν διαθέσιμες. Η ομάδα ελέγχει το προφίλ, συνήθως εντός 1–2 εργάσιμων ημερών.',
        en: 'Pending means you cannot yet view or apply to campaigns. The other sections stay available. The team usually reviews within 1–2 business days.',
    },
    logout: { el: 'Αποσύνδεση', en: 'Log out' },
    deleteAccount: { el: 'Διαγραφή Λογαριασμού', en: 'Delete Account' },
    deleteAccountTitle: { el: 'Διαγραφή λογαριασμού', en: 'Delete account' },
    deleteAccountBody1: {
        el: 'Είστε σίγουροι/η ότι θέλετε να διαγράψετε οριστικά τον λογαριασμό σας;',
        en: 'Are you sure you want to permanently delete your account?',
    },
    deleteAccountBody2: {
        el: 'Θα διαγραφούν όλα τα στοιχεία του προφίλ σας, οι συνομιλίες, οι προτάσεις συνεργασίας, οι αιτήσεις σε καμπάνιες και η πρόσβασή σας στην Influo. Η ενέργεια δεν μπορεί να αναιρεθεί.',
        en: 'Your profile, conversations, collaboration proposals, campaign applications, and Influo access will be removed. This action cannot be undone.',
    },
    deleteCancel: { el: 'Όχι, ακύρωση', en: 'No, cancel' },
    deleteConfirm: { el: 'Ναι, διαγραφή', en: 'Yes, delete' },
    deleting: { el: 'Διαγραφή…', en: 'Deleting…' },
    dangerHint: {
        el: 'Η διαγραφή λογαριασμού είναι οριστική και αφαιρεί το προφίλ σας, τις συνομιλίες και όλα τα σχετικά δεδομένα από την πλατφόρμα.',
        en: 'Account deletion is permanent and removes your profile, conversations, and related data from the platform.',
    },
    channelAnalytics: { el: 'Αναλυτικά Καναλιού', en: 'Channel Analytics' },
    dangerZone: { el: 'Επικίνδυνη ζώνη', en: 'Danger zone' },
    tabProfile: { el: 'Προφίλ', en: 'Profile' },
    tabTools: { el: 'Εργαλεία', en: 'Tools' },
    tabCampaigns: { el: 'Καμπάνιες', en: 'Campaigns' },
    tabOffers: { el: 'Προσφορές', en: 'Offers' },
    tabMessages: { el: 'Μηνύματα', en: 'Messages' },
    tabStats: { el: 'Στατιστικά', en: 'Analytics' },
    tabAnnouncements: { el: 'Ανακοινώσεις', en: 'Announcements' },
    campaignsTitle: { el: 'Καμπάνιες · αιτήσεις ενδιαφέροντος', en: 'Campaigns · expressions of interest' },
    offersTitle: { el: 'Προσφορές από επιχειρήσεις', en: 'Offers from brands' },
    offersEmpty: { el: 'Δεν υπάρχουν προσφορές ακόμα.', en: 'No offers yet.' },
    announcementsTitle: { el: 'Ανακοινώσεις', en: 'Announcements' },
    announcementsLoading: { el: 'Φόρτωση...', en: 'Loading...' },
    announcementsError: { el: 'Οι ανακοινώσεις δεν φορτώθηκαν.', en: 'Announcements could not be loaded.' },
    announcementsTimeout: { el: 'Η φόρτωση άργησε. Δοκίμασε ξανά.', en: 'This took too long. Try again.' },
    retry: { el: 'Δοκίμασε ξανά', en: 'Try again' },
    announcementsEmpty: { el: 'Δεν υπάρχουν ανακοινώσεις.', en: 'No announcements.' },
    unreadTitle: { el: 'Μη διαβασμένο', en: 'Unread' },
    markRead: { el: 'Σήμανση ως διαβασμένο', en: 'Mark as read' },
    readAt: { el: 'Διαβάστηκε', en: 'Read' },
    hideFromList: { el: 'Απόκρυψη από τη λίστα', en: 'Hide from list' },
    deleteLabel: { el: 'Διαγραφή', en: 'Delete' },
    profileOverview: { el: 'Επισκόπηση Προφίλ', en: 'Profile Overview' },
    editProfile: { el: 'Επεξεργασία Προφίλ', en: 'Edit Profile' },
    availabilityTitle: { el: 'Κατάσταση διαθεσιμότητας', en: 'Availability status' },
    availabilityHint: {
        el: 'Εμφανίζεται στην κάρτα «Κατάσταση» του δημόσιου προφίλ σου.',
        en: 'Shown on the "Status" card of your public profile.',
    },
    available: { el: 'Διαθέσιμος', en: 'Available' },
    unavailable: { el: 'Μη διαθέσιμος προσωρινά', en: 'Temporarily unavailable' },
    availableHint: { el: 'Ανοιχτός σε νέες συνεργασίες', en: 'Open to new collaborations' },
    unavailableHint: { el: 'Παύση νέων συνεργασιών προς το παρόν', en: 'Pausing new collaborations for now' },
    saving: { el: 'Αποθήκευση…', en: 'Saving…' },
    socialChannels: { el: 'Κοινωνικά δίκτυα', en: 'Social accounts' },
    docTitle: { el: 'Πίνακας δημιουργού | Influo', en: 'Creator Dashboard | Influo' },
} as const;

type CreatorDashboardUi = { [K in keyof typeof CREATOR_DASHBOARD_UI]: string };

function creatorDashboardUi(lang: 'el' | 'en'): CreatorDashboardUi {
    const out: Partial<Record<keyof typeof CREATOR_DASHBOARD_UI, string>> = {};
    for (const key of Object.keys(CREATOR_DASHBOARD_UI) as Array<keyof typeof CREATOR_DASHBOARD_UI>) {
        out[key] = CREATOR_DASHBOARD_UI[key][lang];
    }
    return out as CreatorDashboardUi;
}

const EditModal = ({
    user,
    onClose,
    onSave,
    lang = 'el',
    notify,
    initialSection = 'basics',
    focusSkills = false,
    focusPhoto = false,
    focusBio = false,
    focusAudience = false,
    socialConnectError = null,
    onDismissSocialConnectError,
    onProfileReload,
}: {
    user: InfluencerData;
    onClose: () => void;
    onSave: (updatedUser: InfluencerData) => void;
    lang?: 'el' | 'en';
    notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
    initialSection?: EditSection;
    focusSkills?: boolean;
    focusPhoto?: boolean;
    focusBio?: boolean;
    focusAudience?: boolean;
    socialConnectError?: Extract<CreatorSocialReturn, { social: 'error' }> | null;
    onDismissSocialConnectError?: () => void;
    onProfileReload?: () => Promise<void>;
}) => {
    const L = (el: string, en: string) => (lang === 'en' ? en : el);
    const portfolioUpload = usePortfolioUploadContext();
    const [name, setName] = useState(user.display_name);
    const [bio, setBio] = useState(user.bio || "");
    const [location, setLocation] = useState(user.location || "");
    const [birthDate, setBirthDate] = useState(user.birth_date || "");
    // Support multiple categories - parse comma-separated string or use single category
    const initialCategories = parseStoredCategories(user.category).length
        ? parseStoredCategories(user.category)
        : ["Lifestyle"];
    const [categories, setCategories] = useState<string[]>(initialCategories);
    // Parse languages from comma-separated string to array of language codes
    const parseLanguages = (langString: string | null): string[] => {
        if (!langString) return [];
        // Try to match language codes or names
        const langArray = langString.split(',').map(l => l.trim().toLowerCase());
        const codes: string[] = [];
        langArray.forEach(lang => {
            // Check if it's already a code
            const foundLang = LANGUAGES.find(l => l.code === lang || l.el.toLowerCase() === lang || l.en.toLowerCase() === lang);
            if (foundLang) {
                codes.push(foundLang.code);
            } else {
                // Try to match partial names
                const partialMatch = LANGUAGES.find(l => 
                    l.el.toLowerCase().includes(lang) || 
                    l.en.toLowerCase().includes(lang) ||
                    lang.includes(l.el.toLowerCase()) ||
                    lang.includes(l.en.toLowerCase())
                );
                if (partialMatch) {
                    codes.push(partialMatch.code);
                }
            }
        });
        return codes;
    };
    const initialLanguages = parseLanguages(user.languages);
    const [selectedLanguages, setSelectedLanguages] = useState<string[]>(initialLanguages);
    const [selectedSkills, setSelectedSkills] = useState<SkillKey[]>(() => sanitizeSkills(user.skills));
    const initialGender = normalizeGender(user.gender);
    const [gender, setGender] = useState(initialGender);
    const [accounts, setAccounts] = useState<Account[]>(
        user.accounts && Array.isArray(user.accounts) && user.accounts.length > 0
            ? user.accounts.map((acc: any) => ({ ...acc, engagement_rate: acc.engagement_rate || "", avg_likes: acc.avg_likes || "" }))
            : [{ platform: "Instagram", username: "", followers: "", engagement_rate: "", avg_likes: "" }]
    );
    const initialNoAccess = isAudienceNoAccess(user.audience_top_age);
    const [malePercent, setMalePercent] = useState(initialNoAccess ? "" : (user.audience_male_percent?.toString() || ""));
    const [femalePercent, setFemalePercent] = useState(initialNoAccess ? "" : (user.audience_female_percent?.toString() || ""));
    const [topAge, setTopAge] = useState(initialNoAccess ? "" : (user.audience_top_age || ""));
    const [audienceNoAccess, setAudienceNoAccess] = useState(initialNoAccess);
    const [audienceError, setAudienceError] = useState("");

    const [videoRows, setVideoRows] = useState<VideoRow[]>(() =>
        toVideoRows(Array.isArray(user.videos) && user.videos.length ? user.videos : [""])
    );
    const initialVideosRef = useRef<string[]>(
        (Array.isArray(user.videos) ? user.videos : []).map((u) => String(u || "").trim()).filter(Boolean)
    );
    const portfolioUrlsForLinkStatus = useMemo(
        () => videoRows.map((r) => r.url).filter((u) => u.trim()),
        [videoRows]
    );
    const { phaseForUrl: portfolioLinkPhase } = usePortfolioLinkStatus(String(user.id), portfolioUrlsForLinkStatus);
    const [loading, setLoading] = useState(false);
    const [avatarFile, setAvatarFile] = useState<File | null>(null);
    const [avatarLowRes, setAvatarLowRes] = useState(false);
    const [avatarPreview, setAvatarPreview] = useState<string | null>(user.avatar_url || null);
    
    const [servicePrices, setServicePrices] = useState<CreatorServicePrices>(() =>
        creatorServicePricesFromStored(user.service_packages, user.rate_card, user.accounts)
    );
    const [section, setSection] = useState<EditSection>(initialSection);
    useEffect(() => {
        const target =
            focusAudience && section === 'platforms' ? 'creator-audience' :
            focusSkills && section === 'basics' ? 'creator-skills' :
            focusPhoto && section === 'basics' ? 'creator-photo' :
            focusBio && section === 'basics' ? 'creator-bio' :
            null;
        if (!target) return;
        const el = document.getElementById(target);
        el?.scrollIntoView({ block: 'nearest' });
        if (target === 'creator-bio' && el instanceof HTMLTextAreaElement) el.focus();
    }, [focusSkills, focusPhoto, focusBio, focusAudience, section]);
    const [confirmSave, setConfirmSave] = useState(false);
    const [confirmDiscard, setConfirmDiscard] = useState(false);

    // Helper function to replace commas with dots in numeric inputs
    const replaceCommaWithDot = (value: string): string => {
        return value.replace(/,/g, '.');
    };

    const handleAccountChange = (i: number, field: 'platform' | 'username' | 'followers', value: string) => {
        if (accountIsOauthConnected(accounts[i]) && (field === 'username' || field === 'platform')) return;
        const copy = [...accounts];
        if (field === 'followers') {
            copy[i].followers = replaceCommaWithDot(value);
        } else {
            copy[i][field] = value;
        }
        setAccounts(copy);
    };

    const addAccount = () => {
        setAccounts([...accounts, { platform: "Instagram", username: "", followers: "" }]);
    };

    /** Keep scraped ER / avg_likes (and related flags) from DB; ignore any client-sent values. */
    const mergeAccountsPreservingMetrics = (
        nextAccounts: Account[],
        previousAccounts: Account[] | null | undefined
    ): Account[] => {
        const prev = Array.isArray(previousAccounts) ? previousAccounts : [];
        return nextAccounts.map((acc) => {
            const platform = String(acc.platform || '').trim().toLowerCase();
            const username = String(acc.username || '').replace(/^@+/, '').trim().toLowerCase();
            const old = prev.find(
                (o) =>
                    String(o.platform || '').trim().toLowerCase() === platform &&
                    String(o.username || '').replace(/^@+/, '').trim().toLowerCase() === username
            );
            // Start from editable fields only; never trust client ER / avg_likes.
            const merged: Record<string, unknown> = {
                platform: acc.platform,
                username: acc.username,
                followers: acc.followers,
            };
            if (accountIsOauthConnected(acc)) merged.oauth_connected = true;
            if (!old) return merged as unknown as Account;
            const oldRec = old as unknown as Record<string, unknown>;
            for (const key of [
                'engagement_rate',
                'avg_likes',
                'avg_views',
                'is_private',
                'posts_count',
                'er_suspicious',
                'er_flag_reason',
                'engagement_hidden',
                'engagement_display_hidden',
                'suspected_fake_penalty',
                'engagement_rate_raw',
                'fake_follower_percent',
                'suspected_fake_percent',
                'fake_followers_percent',
                'quality_penalty_percent',
                'er_penalty_percent',
                'penalty_percent',
                'channel_id',
                'channel_handle',
                'top_posts',
                'oauth_connected',
            ]) {
                const val = oldRec[key];
                if (val !== undefined && val !== null && val !== '') merged[key] = val;
            }
            // oauth_connected is boolean — preserve true even though '' check would skip it.
            if (oldRec.oauth_connected === true) merged.oauth_connected = true;
            return merged as unknown as Account;
        });
    };

    const removeAccount = (i: number) => {
        if (accountIsOauthConnected(accounts[i])) return;
        if (accounts.length > 1) {
            const copy = [...accounts];
            copy.splice(i, 1);
            setAccounts(copy);
        }
    };

    const [socialStatus, setSocialStatus] = useState<CreatorSocialStatusMap>(emptyCreatorSocialStatusMap);
    const [socialStatusLoading, setSocialStatusLoading] = useState(true);
    const [socialActionPlatform, setSocialActionPlatform] = useState<CreatorSocialPlatform | null>(null);
    const [ytConnectEnabled, setYtConnectEnabled] = useState(false);
    const [confirmDisconnectPlatform, setConfirmDisconnectPlatform] = useState<CreatorSocialPlatform | null>(null);
    const [connectError, setConnectError] = useState<Extract<CreatorSocialReturn, { social: 'error' }> | null>(
        socialConnectError
    );

    useEffect(() => {
        setConnectError(socialConnectError);
    }, [socialConnectError]);

    const refreshSocialStatus = async () => {
        setSocialStatusLoading(true);
        try {
            const res = await sessionFetch('/api/social/creator/status', { cache: 'no-store' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.platforms) return;
            setSocialStatus(mergeCreatorSocialStatusMap(data.platforms));
        } catch {
            // Keep last known status; connect buttons still work.
        } finally {
            setSocialStatusLoading(false);
        }
    };

    useEffect(() => {
        void refreshSocialStatus();
        void fetchYouTubeConnectEligibility().then(setYtConnectEnabled);
    }, []);

    const startCreatorConnect = async (platform: CreatorSocialPlatform) => {
        if (platform === 'instagram' && !isInstagramConnectEnabled()) return;
        if (platform === 'youtube' && !ytConnectEnabled) return;
        setSocialActionPlatform(platform);
        try {
            const returnTo = buildCreatorConnectReturnTo({
                pathname: typeof window !== 'undefined' ? window.location.pathname : '/dashboard',
                search: typeof window !== 'undefined' ? window.location.search : '',
            });
            const res = await sessionFetch(`/api/social/${platform}/creator/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: 'connect', returnTo }),
            });
            const data = await res.json().catch(() => ({}));
            const authorizeUrl = typeof data?.authorizeUrl === 'string' ? data.authorizeUrl : '';
            if (!res.ok || !authorizeUrl) {
                notify(
                    L('Η σύνδεση δεν ξεκίνησε. Δοκίμασε ξανά σε λίγο.', 'Could not start connection. Try again shortly.'),
                    'error'
                );
                return;
            }
            window.location.href = authorizeUrl;
        } catch {
            notify(
                L('Η σύνδεση δεν ξεκίνησε. Δοκίμασε ξανά σε λίγο.', 'Could not start connection. Try again shortly.'),
                'error'
            );
        } finally {
            setSocialActionPlatform(null);
        }
    };

    const disconnectCreatorPlatform = async (platform: CreatorSocialPlatform) => {
        setConfirmDisconnectPlatform(null);
        setSocialActionPlatform(platform);
        try {
            const res = await sessionFetch('/api/social/creator/disconnect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ platform }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.ok) {
                notify(
                    L('Η αποσύνδεση απέτυχε. Δοκίμασε ξανά.', 'Disconnect failed. Try again.'),
                    'error'
                );
                return;
            }
            setAccounts((prev) =>
                prev.map((acc) => {
                    if (platformKeyFromAccountLabel(acc.platform) !== platform) return acc;
                    const next = { ...acc };
                    delete next.oauth_connected;
                    return next;
                })
            );
            await refreshSocialStatus();
            if (onProfileReload) await onProfileReload();
            notify(disconnectedPlatformMessage(platform, L), 'success');
        } catch {
            notify(
                L('Η αποσύνδεση απέτυχε. Δοκίμασε ξανά.', 'Disconnect failed. Try again.'),
                'error'
            );
        } finally {
            setSocialActionPlatform(null);
        }
    };

    const dismissConnectError = () => {
        setConnectError(null);
        onDismissSocialConnectError?.();
    };

    const [videoLinkError, setVideoLinkError] = useState<string | null>(null);
    const existingVideos = Array.isArray(user.videos) ? user.videos : [];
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
    } = useVideoPlayableChecks(lang, existingVideos);

    const formSignature = JSON.stringify({
        name,
        bio,
        location,
        birthDate,
        categories,
        selectedLanguages,
        selectedSkills,
        gender,
        accounts: accounts.map((acc) => ({ platform: acc.platform, username: acc.username, followers: acc.followers })),
        malePercent,
        femalePercent,
        topAge,
        audienceNoAccess,
        videos: videoRows.map((row) => row.url),
        avatarPreview,
        servicePrices,
    });
    const baselineRef = useRef<string | null>(null);
    if (baselineRef.current === null) baselineRef.current = formSignature;
    const unsaved = formSignature !== baselineRef.current;
    const canSave = unsaved || portfolioUpload.hasBackgroundWork;

    const socialAccountsWillChange = useMemo(
        () => accountEditableSig(accounts) !== accountEditableSig(user.accounts),
        [accounts, user.accounts]
    );
    const bioWillChange = bio !== (user.bio || "");
    const reapprovalWillChange = socialAccountsWillChange || bioWillChange;

    useEffect(() => {
        portfolioUpload.setOnReady((url) => {
            setVideoRows((rows) => {
                if (rows.some((r) => r.url.trim() === url)) return rows;
                const empty = rows.findIndex((r) => !r.url.trim());
                if (empty >= 0) return rows.map((r, i) => (i === empty ? { ...r, url } : r));
                return [...rows, { id: newVideoRowId(), url }];
            });
        });
        return () => portfolioUpload.setOnReady(null);
    }, [portfolioUpload]);

    const requestClose = () => {
        if (loading) return;
        if (unsaved) setConfirmDiscard(true);
        else onClose();
    };

    useEffect(() => {
        if (!videosNotPlayable && !videosChecking && videoLinkError === notPlayableMessage) {
            setVideoLinkError(null);
        }
    }, [videosNotPlayable, videosChecking, videoLinkError, notPlayableMessage]);

    const handleVideoChange = (id: string, value: string) => {
        setVideoLinkError(null);
        setVideoRows((rows) => rows.map((r) => (r.id === id ? { ...r, url: value } : r)));
        if (!value.trim()) {
            clearId(id);
            return;
        }
        if (isEmbeddableVideoUrl(value) || isDefinitelyImage(value)) {
            scheduleCheck(id, value);
        } else {
            clearId(id);
        }
    };
    const handleVideoBlur = (id: string) => {
        void (async () => {
            const raw = videoRows.find((r) => r.id === id)?.url || '';
            if (!raw.trim()) {
                clearId(id);
                return;
            }
            const cleaned = await runCheck(id, raw);
            if (!cleaned.ok) {
                if (cleaned.reason === 'facebook' || cleaned.reason === 'unsupported') {
                    setVideoLinkError(portfolioLinkValidationError(cleaned.reason, lang));
                    setVideoRows((rows) => rows.map((r) => (r.id === id ? { ...r, url: '' } : r)));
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
        })();
    };
    const portfolioMax = portfolioPostLimit(Array.isArray(user.videos) ? user.videos.filter(Boolean).length : 0);
    const addVideo = () =>
        setVideoRows((rows) => (rows.length >= portfolioMax ? rows : [...rows, { id: newVideoRowId(), url: '' }]));
    const removeVideo = (id: string) => {
        setVideoRows((rows) => {
            if (rows.length <= 1) return rows;
            return rows.filter((r) => r.id !== id);
        });
        clearId(id);
        setVideoLinkError(null);
    };

    const performSave = async () => {
        setConfirmSave(false);
        setLoading(true);

        try {
            // First, fetch current values from database to compare
            const current = await loadOwnInfluencer(supabase);
            if (!current.ok) {
                throw new Error(current.reason === "missing" ? "Failed to fetch current profile" : current.message);
            }
            const currentData = current.profile as unknown as InfluencerData;

            // Only validate when the user actually changes birth_date (legacy invalid values stay).
            const prevBirth = String(currentData.birth_date || '').slice(0, 10);
            const nextBirth = (birthDate || '').trim();
            if (nextBirth && nextBirth !== prevBirth) {
                const birthCheck = validateBirthDate(nextBirth);
                if (!birthCheck.ok) {
                    notify(birthDateErrorText(birthCheck, lang), 'error');
                    setSection('basics');
                    setLoading(false);
                    return;
                }
            }

            let avatarUrl = user.avatar_url || null;

            // Upload avatar if new file selected
            if (avatarFile) {
                const preparedAvatar = await prepareImageForStorage(avatarFile, {
                  maxSide: 640,
                  webpQuality: 0.72,
                  jpegQuality: 0.78,
                });
                const fileName = `avatar-${Date.now()}-${preparedAvatar.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
                const { error: uploadError } = await supabase.storage.from("avatars").upload(fileName, preparedAvatar, { cacheControl: '31536000', upsert: false });
                
                if (uploadError) {
                    throw uploadError;
                }
                
                const { data } = supabase.storage.from("avatars").getPublicUrl(fileName);
                avatarUrl = data.publicUrl;
            }

            // Store categories as comma-separated string for backward compatibility
            const categoryString = formatStoredCategories(categories) || "Lifestyle";
            const languagesString = selectedLanguages.map(code => {
                const lang = LANGUAGES.find(l => l.code === code);
                return lang ? lang.el : code;
            }).join(", ");
            
            const validGender = normalizeGender(gender);
            
            const filteredAccounts = accounts
                .filter(
                    (acc) => acc.username && acc.platform && acc.platform !== 'Facebook'
                )
                .map((acc) => ({
                    ...acc,
                    username: normalizeAccountUsername(acc.platform, acc.username),
                }));
            const accountsForSave = mergeAccountsPreservingMetrics(
                filteredAccounts,
                (currentData.accounts || []) as Account[]
            );

            const initialVideoSet = new Set(initialVideosRef.current);
            const draftUrls = videoRowsToUrls(videoRows);
            const preparedSet = new Set(draftUrls.map((u) => u.trim()).filter(Boolean));
            let mergedUrls = [...draftUrls];
            for (const raw of currentData.videos || []) {
                const url = String(raw || "").trim();
                if (!url || !isSelfHostedPortfolioUrl(url)) continue;
                if (initialVideoSet.has(url)) continue;
                if (preparedSet.has(url)) continue;
                if (mergedUrls.filter((u) => u.trim()).length >= portfolioMax) break;
                mergedUrls.push(url);
                preparedSet.add(url);
            }
            const preparedVideos = prepareVideosForSave(mergedUrls);
            if (!preparedVideos.ok) {
                const linkErr = portfolioLinkValidationError(preparedVideos.reason, lang);
                setVideoLinkError(linkErr);
                notify(linkErr, 'error');
                setSection('portfolio');
                setLoading(false);
                return;
            }
            if (preparedVideos.videos.length > portfolioMax) {
                setVideoLinkError(portfolioLimitMessage(lang));
                notify(portfolioLimitMessage(lang), 'error');
                setSection('portfolio');
                setLoading(false);
                return;
            }
            if (videosChecking || videosNotPlayable) {
                setVideoLinkError(notPlayableMessage);
                notify(notPlayableMessage, 'error');
                setSection('portfolio');
                setLoading(false);
                return;
            }
            const playableOk = await assertAllNewPlayable(videoRows);
            if (!playableOk) {
                setVideoLinkError(notPlayableMessage);
                notify(notPlayableMessage, 'error');
                setSection('portfolio');
                setLoading(false);
                return;
            }

            const nextHidden = syncHiddenVideosWithVideos(
                preparedVideos.videos,
                user.hidden_videos,
                user.accounts
            );

            if (creatorPricesHaveInvalid(servicePrices, accounts)) {
                notify(FIXED_PRICE_MESSAGE[lang], 'error');
                setSection('packages');
                setLoading(false);
                return;
            }
            const packagesPayload = packagesForSave(packagesFromCreatorPrices(servicePrices, accounts));
            if (packagesPayload.length < 1) {
                notify(L("Προσθέστε τουλάχιστον ένα πακέτο με τιμή.", "Add at least one package with a price."), 'error');
                setSection('packages');
                setLoading(false);
                return;
            }
            const rateCardPayload = mergeRateCard(
                rateCardKeepingUnmanaged(
                    rateCardFromPackages(packagesPayload),
                    user.rate_card,
                    managedCreatorPriceKeys(accounts)
                ),
                extrasFromCreatorPrices(servicePrices)
            );

            const audienceTouched = audienceNoAccess || malePercent.trim() || femalePercent.trim() || topAge.trim();
            const audienceCheck = validateAudienceInput(
                { noAccess: audienceNoAccess, male: malePercent, female: femalePercent, topAge },
                lang
            );
            if (audienceTouched && !audienceCheck.ok) {
                notify(audienceCheck.error, 'error');
                setAudienceError(audienceCheck.error);
                setSection('platforms');
                setLoading(false);
                return;
            }
            const audiencePayload = audienceCheck.ok
                ? audienceCheck.payload
                : { audience_male_percent: null, audience_female_percent: null, audience_top_age: null };

            const newValues: any = {
                display_name: name, 
                bio: bio, 
                location: location,
                birth_date: birthDate || null,
                category: categoryString,
                languages: languagesString,
                skills: sanitizeSkills(selectedSkills),
                gender: validGender,
                accounts: accountsForSave,
                videos: preparedVideos.videos,
                hidden_videos: nextHidden,
                audience_male_percent: audiencePayload.audience_male_percent,
                audience_female_percent: audiencePayload.audience_female_percent,
                audience_top_age: audiencePayload.audience_top_age,
            };

            const priceRes = await sessionFetch("/api/influencer/prices", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    influencerId: String(user.id),
                    service_packages: packagesPayload,
                    rate_card: rateCardPayload,
                }),
            });
            const priceBody = await priceRes.json().catch(() => ({}));
            if (!priceRes.ok) {
                const message = priceBody?.message;
                notify(
                    message && typeof message === "object"
                        ? (lang === "en" ? message.en : message.el) || FIXED_PRICE_MESSAGE[lang]
                        : priceBody?.error || FIXED_PRICE_MESSAGE[lang],
                    "error"
                );
                setSection("packages");
                setLoading(false);
                return;
            }

            // Only update avatar_url if we have a new URL
            if (avatarUrl) {
                newValues.avatar_url = avatarUrl;
            }

            // Compare old and new values to find changes
            // Ensure old gender is valid for comparison
            const oldGender = normalizeGender(currentData.gender);
            
            const oldValues: any = {
                display_name: currentData.display_name || '',
                bio: currentData.bio || '',
                min_rate: currentData.min_rate || '',
                location: currentData.location || '',
                birth_date: currentData.birth_date || null,
                category: currentData.category || '',
                languages: currentData.languages || '',
                skills: sanitizeSkills(currentData.skills),
                gender: oldGender,
                accounts: currentData.accounts || [],
                videos: currentData.videos || [],
                audience_male_percent: currentData.audience_male_percent || null,
                audience_female_percent: currentData.audience_female_percent || null,
                audience_top_age: currentData.audience_top_age || null,
                avatar_url: currentData.avatar_url || null,
            };

            // Find changed fields
            const changedFields: string[] = [];
            const fieldsToCheck = [
                'display_name', 'bio', 'location', 'birth_date',
                'category', 'languages', 'skills', 'gender', 'avatar_url',
                'audience_male_percent', 'audience_female_percent', 'audience_top_age'
            ];

            fieldsToCheck.forEach(field => {
                const oldVal = oldValues[field];
                const newVal = newValues[field];
                
                // Handle arrays/objects comparison
                if (field === 'accounts' || field === 'videos' || field === 'skills') {
                    const oldArr = JSON.stringify(oldValues[field] || []);
                    const newArr = JSON.stringify(newValues[field] || []);
                    if (oldArr !== newArr) {
                        changedFields.push(field);
                    }
                } else if (oldVal !== newVal) {
                    changedFields.push(field);
                }
            });

            // Add accounts and videos to check
            // Only creator-editable account fields count as a change (technical fields are preserved/recomputed).
            const editableAccounts = (list: unknown) =>
                JSON.stringify(
                    (Array.isArray(list) ? list : []).map((a: Record<string, unknown>) => [
                        String(a?.platform || '').trim().toLowerCase(),
                        String(a?.username || '').replace(/^@+/, '').trim().toLowerCase(),
                        String(a?.followers ?? '').trim(),
                    ])
                );
            const oldAccountsStr = editableAccounts(oldValues.accounts);
            const newAccountsStr = editableAccounts(newValues.accounts);
            if (oldAccountsStr !== newAccountsStr) {
                if (!changedFields.includes('accounts')) {
                    changedFields.push('accounts');
                }
            }

            const oldVideosStr = JSON.stringify(oldValues.videos || []);
            const newVideosStr = JSON.stringify(newValues.videos || []);
            if (oldVideosStr !== newVideosStr) {
                if (!changedFields.includes('videos')) {
                    changedFields.push('videos');
                }
            }

            const accountsChanged = changedFields.includes("accounts");
            const needsReapproval = accountsChanged || changedFields.includes("bio");

            // Update the profile
            const updateData = {
                ...newValues,
                ...(needsReapproval ? { approved: false } : {}),
                ...(accountsChanged ? { analytics_verified: false } : {}),
            };

            let data: InfluencerData | null = null;
            let error: { message?: string; code?: string } | null = null;
            // RETURNING only the column-level SELECT grant. hidden_videos and the
            // price columns are not in it; selecting them is "permission denied for table influencers".
            const publicReturn = INFLUENCER_BROWSER_COLUMNS.join(",");
            const saved = await supabase
                .from('influencers')
                .update(updateData)
                .eq('id', user.id)
                .select(publicReturn)
                .single();
            data = saved.data as unknown as InfluencerData | null;
            error = saved.error;

            if (
                error &&
                (/(rate_card|service_packages)/i.test(error.message || '') || error.code === '42703' || error.code === 'PGRST204')
            ) {
                const {
                    rate_card: _omitRc,
                    service_packages: _omitPkgs,
                    ...withoutPricing
                } = updateData as typeof updateData & {
                    rate_card?: unknown;
                    service_packages?: unknown;
                };
                const retry = await supabase
                    .from('influencers')
                    .update(withoutPricing)
                    .eq('id', user.id)
                    .select(publicReturn)
                    .single();
                data = retry.data as unknown as InfluencerData | null;
                error = retry.error;
            }

            if (error || !data) {
                setLoading(false);
                notify(L("Σφάλμα: ", "Error: ") + (error?.message || L("Δεν επιστράφηκε το προφίλ", "The profile was not returned")), 'error');
                return;
            }

            let syncedMinRate = currentData.min_rate || "";
            try {
                const syncRes = await sessionFetch("/api/influencer/sync-min-rate", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ influencerId: String(user.id) }),
                });
                const syncBody = await syncRes.json().catch(() => ({}));
                if (syncRes.ok && typeof syncBody.min_rate === "string") {
                    syncedMinRate = syncBody.min_rate;
                    if ((currentData.min_rate || "") !== syncBody.min_rate) {
                        if (!changedFields.includes("min_rate")) changedFields.push("min_rate");
                        oldValues.min_rate = currentData.min_rate || "";
                        newValues.min_rate = syncBody.min_rate;
                    }
                }
            } catch (syncErr) {
                console.error("[Profile] min_rate sync failed:", syncErr);
            }

            // Save profile changes if there are any
            if (changedFields.length > 0 && data) {
                try {
                    console.log('[Profile Changes] Saving changes for influencer:', user.id);
                    console.log('[Profile Changes] Changed fields:', changedFields);
                    
                    const response = await fetch('/api/profile-changes', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            influencerId: String(user.id), // Ensure it's a string
                            oldValues: oldValues,
                            newValues: newValues,
                            changedFields: changedFields
                        })
                    });
                    
                    const result = await response.json();
                    if (result.success) {
                        console.log('[Profile Changes] Successfully saved changes');
                    } else {
                        console.error('[Profile Changes] Failed to save:', result.error);
                    }
                } catch (changeError) {
                    console.error("[Profile Changes] Failed to save profile changes:", changeError);
                    // Don't fail the whole operation if change tracking fails
                }
            }

            // Insert follower snapshot if accounts changed
            if (changedFields.includes('accounts') && data.accounts) {
                try {
                    await fetch('/api/influencer/snapshot', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            influencerId: String(user.id),
                            accounts: data.accounts,
                        }),
                    });
                } catch (snapshotErr) {
                    console.error('Error inserting follower snapshot:', snapshotErr);
                    // Don't fail the whole edit if snapshot fails
                }
            }

            setLoading(false);

            // Send email notification to admin
            try {
                await sessionFetch('/api/emails', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        type: 'profile_edit_admin',
                        email: user.contact_email,
                        name: data.display_name,
                        location: data.location || 'N/A'
                    })
                });
            } catch (mailError) {
                console.error("Email notification failed:", mailError);
            }

            onSave({
                ...user,
                ...(data as InfluencerData),
                ...newValues,
                ...(needsReapproval
                    ? {
                        approved: false,
                        analytics_verified: accountsChanged
                            ? false
                            : (user as InfluencerData & { analytics_verified?: boolean }).analytics_verified,
                    }
                    : {
                        approved: user.approved,
                        analytics_verified: (user as InfluencerData & { analytics_verified?: boolean }).analytics_verified,
                    }),
                contact_email: user.contact_email,
                min_rate: syncedMinRate || user.min_rate,
                birth_date: newValues.birth_date,
                hidden_videos: newValues.hidden_videos,
                rate_card: priceBody?.rate_card ?? rateCardPayload,
                service_packages: priceBody?.service_packages ?? packagesPayload,
                insights_urls: user.insights_urls,
            });
            notify(
                needsReapproval
                    ? L("Το προφίλ σου ενημερώθηκε. Θα ελέγξουμε τις αλλαγές και θα σε ενημερώσουμε όταν εγκριθεί ξανά.", "Your profile was updated. We will review the changes and let you know when it is approved again.")
                    : L("Το προφίλ σου ενημερώθηκε.", "Your profile was updated."),
                'success'
            );
            onClose();
        } catch (err: any) {
            setLoading(false);
            notify(L("Σφάλμα: ", "Error: ") + err.message, 'error');
        }
    };

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        if (!unsaved && portfolioUpload.hasBackgroundWork) {
            notify(
                L("Το βίντεο θα εμφανιστεί μόλις ολοκληρωθεί η επεξεργασία", "The video will appear once processing finishes"),
                'info'
            );
            onClose();
            return;
        }
        if (!unsaved) {
            notify(L("Δεν υπάρχουν αλλαγές για αποθήκευση.", "There are no changes to save."), 'info');
            return;
        }
        if (reapprovalWillChange) {
            setConfirmSave(true);
        } else {
            void performSave();
        }
    };

    const platforms = ["Instagram", "TikTok", "YouTube", "Twitter"];

    const editSections: { id: EditSection; label: string }[] = [
        { id: 'basics', label: L('Βασικά', 'Basics') },
        { id: 'platforms', label: L('Πλατφόρμες και στατιστικά', 'Platforms and stats') },
        { id: 'packages', label: L('Πακέτα και τιμές', 'Packages and prices') },
        { id: 'portfolio', label: L('Portfolio', 'Portfolio') },
    ];

    return (
        <>
        <ConfirmDialog
            open={confirmSave}
            title={L('Αποθήκευση και νέος έλεγχος;', 'Save and send for review?')}
            body={L('Οι αλλαγές θα βάλουν το προφίλ σε εκκρεμότητα μέχρι να εγκριθεί ξανά.', 'Saving puts your profile back to pending until it is approved again.')}
            confirmLabel={L('Αποθήκευση', 'Save')}
            cancelLabel={L('Ακύρωση', 'Cancel')}
            onConfirm={() => { void performSave(); }}
            onCancel={() => setConfirmSave(false)}
        />
        <ConfirmDialog
            open={confirmDiscard}
            title={L('Απόρριψη αλλαγών;', 'Discard changes?')}
            body={L('Υπάρχουν αλλαγές που δεν έχουν αποθηκευτεί.', 'There are unsaved changes.')}
            confirmLabel={L('Απόρριψη', 'Discard')}
            cancelLabel={L('Συνέχεια επεξεργασίας', 'Keep editing')}
            onConfirm={() => { setConfirmDiscard(false); onClose(); }}
            onCancel={() => setConfirmDiscard(false)}
        />
        <ConfirmDialog
            open={confirmDisconnectPlatform != null}
            title={disconnectConfirmTitle(confirmDisconnectPlatform, L)}
            body={L(
                'Θα σταματήσει η αυτόματη ενημέρωση στατιστικών από την πλατφόρμα. Μπορείς να συνδέσεις ξανά αργότερα.',
                'Automatic stats updates from the platform will stop. You can connect again later.'
            )}
            confirmLabel={L('Αποσύνδεση', 'Disconnect')}
            cancelLabel={L('Ακύρωση', 'Cancel')}
            onConfirm={() => {
                if (confirmDisconnectPlatform) void disconnectCreatorPlatform(confirmDisconnectPlatform);
            }}
            onCancel={() => setConfirmDisconnectPlatform(null)}
        />
        <div className="fixed inset-0 z-50 flex bg-black/50 sm:items-center sm:justify-center sm:p-4">
            <div className="flex h-full w-full flex-col bg-white shadow-xl sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-2xl">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
                    <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{L("Επεξεργασία προφίλ", "Edit profile")}</h2>
                        {unsaved ? <p className="mt-0.5 text-xs text-amber-700">{L('Μη αποθηκευμένες αλλαγές', 'Unsaved changes')}</p> : null}
                    </div>
                    <button type="button" onClick={requestClose} aria-label={L('Κλείσιμο', 'Close')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">✕</button>
                </div>
                <div className="relative border-b border-slate-200">
                    <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory px-3 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {editSections.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setSection(item.id)}
                                className={`inline-flex min-h-11 shrink-0 snap-start items-center rounded-full px-4 text-sm font-medium ${section === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent" aria-hidden="true" />
                </div>
                
                <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
                    <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
                    {section === 'basics' ? (
                    <div>
                        <h3 className="text-sm font-semibold text-slate-700 mb-3 uppercase">{L("Βασικές Πληροφορίες", "Basic Information")}</h3>
                        
                        {/* Avatar Upload */}
                        <div id="creator-photo" className="mb-4">
                            <label className="block text-sm font-semibold text-slate-900 mb-2">{L("Φωτογραφία Προφίλ", "Profile Photo")}</label>
                            <div className="flex items-center gap-4">
                                <div className="relative w-20 h-20 rounded-full border-2 border-slate-300 overflow-hidden bg-slate-100">
                                    {avatarPreview ? (
                                        <img src={avatarPreview} alt="Avatar preview" className="w-full h-full object-cover" />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center bg-gray-200">
                                            <span className="text-gray-500 text-xs font-medium">{L("ΧΩΡΙΣ ΦΩΤΟ", "NO PHOTO")}</span>
                                        </div>
                                    )}
                                </div>
                                <div className="flex-1">
                                    <label className="block">
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={(e) => {
                                                const file = e.target.files?.[0];
                                                if (file) {
                                                    setAvatarFile(file);
                                                    const url = URL.createObjectURL(file);
                                                    setAvatarPreview(url);
                                                    const img = new window.Image();
                                                    img.onload = () => setAvatarLowRes(Math.min(img.naturalWidth, img.naturalHeight) < 400);
                                                    img.onerror = () => setAvatarLowRes(false);
                                                    img.src = url;
                                                }
                                            }}
                                            className="hidden"
                                        />
                                        <span className="inline-flex min-h-11 items-center px-4 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors cursor-pointer">
                                            {L("Επιλογή αρχείου", "Choose file")}
                                        </span>
                                    </label>
                                    <p className="text-xs text-slate-500 mt-1">{L("PNG, JPG ή GIF έως 5MB", "PNG, JPG or GIF up to 5MB")}</p>
                                    {avatarLowRes ? (
                                        <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                                            {L("Η φωτογραφία έχει χαμηλή ανάλυση και μπορεί να φαίνεται θολή. Ανέβασε μια πιο καθαρή (τουλάχιστον 400×400) — τα προφίλ με καθαρή φωτογραφία έχουν περισσότερες πιθανότητες για προτάσεις από brands.", "This photo is low resolution and may look blurry. Upload a clearer one (at least 400x400) — profiles with a clear photo get more brand offers.")}
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        </div>

                        <div className="grid md:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-sm font-semibold text-slate-900 mb-1">{L("Ονοματεπώνυμο *", "Full name *")}</label>
                                <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 text-slate-900" required />
                            </div>
                            <div>
                                <label className="block text-sm font-semibold text-slate-900 mb-1" htmlFor="edit-location">{L("Τοποθεσία", "Location")}</label>
                                <LocationTypeahead
                                  id="edit-location"
                                  lang={lang}
                                  value={location}
                                  onChange={setLocation}
                                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 text-slate-900"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-semibold text-slate-900 mb-1">{L("Ημερομηνία Γέννησης", "Date of Birth")}</label>
                                <DmyDateField
                                    lang={lang}
                                    ariaLabel={L("Ημερομηνία Γέννησης", "Date of Birth")}
                                    value={birthDate}
                                    onChange={setBirthDate}
                                    min={BIRTH_DATE_MIN}
                                    max={athensTodayYmd()}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 text-slate-900"
                                />
                            </div>
                            <CategoryCheckboxList
                                lang={lang}
                                selected={categories}
                                onChange={setCategories}
                                label={L("Κατηγορίες *", "Categories *")}
                                description={L("Επίλεξε μία ή περισσότερες κατηγορίες", "Choose one or more categories")}
                                emptyFallback="Lifestyle"
                                compact
                            />
                            <div id="creator-skills" className="col-span-full w-full">
                                <SkillsPicker lang={lang} selected={selectedSkills} onChange={setSelectedSkills} />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-900 mb-1">{L("Φύλο", "Gender")}</label>
                                <select name="gender" autoComplete="off" value={gender} onChange={e => setGender(normalizeGender(e.target.value))} className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 text-slate-900">
                                    <option value="Female">{L("Γυναίκα", "Woman")}</option>
                                    <option value="Male">{L("Άνδρας", "Man")}</option>
                                    <option value="AI">{L("AI (τεχνητή νοημοσύνη)", "AI (artificial intelligence)")}</option>
                                </select>
                            </div>
                        </div>
                        <div className="mt-3">
                            <label className="block text-xs font-semibold text-slate-900 mb-1" htmlFor="creator-bio">{L("Βιογραφικό", "Biography")}</label>
                            <textarea id="creator-bio" value={bio} onChange={e => setBio(e.target.value)} rows={2} className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 resize-none text-slate-900" />
                        </div>
                    </div>
                    ) : null}

                    {section === 'packages' ? (
                    <CreatorPlatformPrices
                        lang={lang}
                        accounts={accounts}
                        prices={servicePrices}
                        onChange={setServicePrices}
                    />
                    ) : null}

                    {section === 'basics' ? (
                    <div>
                            <div className="mt-2">
                                <label className="block text-sm font-semibold text-slate-900 mb-1">{L("Γλώσσες", "Languages")}</label>
                                <div className="border-2 border-slate-200 rounded-lg p-3 bg-slate-50">
                                    <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                                        {LANGUAGES.map(langItem => {
                                            const isSelected = selectedLanguages.includes(langItem.code);
                                            return (
                                                <label 
                                                    key={langItem.code} 
                                                    className={`flex items-center gap-2 p-2 rounded cursor-pointer transition-all ${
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
                                                    <span className={`text-xs font-medium ${isSelected ? 'text-blue-900' : 'text-slate-700'}`}>
                                                        {lang === 'en' ? langItem.en : langItem.el}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : null}

                    {section === 'platforms' ? (
                    <>
                    <div>
                        <h3 className="text-sm font-bold text-slate-900 mb-3 uppercase">{L("Κοινωνικά δίκτυα", "Social accounts")}</h3>
                        {connectError ? (
                            <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-950">
                                <p className="leading-relaxed">
                                    {creatorSocialErrorMessage(connectError.reason, connectError.platform, lang)}
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        disabled={socialActionPlatform != null}
                                        onClick={() => void startCreatorConnect(connectError.platform)}
                                        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                                    >
                                        {L('Δοκίμασε ξανά', 'Try again')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={dismissConnectError}
                                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                                    >
                                        {L('Συνέχισε χωρίς σύνδεση', 'Continue without connecting')}
                                    </button>
                                </div>
                            </div>
                        ) : null}
                        <div className="mb-3 space-y-2">
                            {(['instagram', 'tiktok', 'youtube'] as const)
                              .filter((platform) => {
                                if (platform === 'tiktok') return true;
                                if (platform === 'instagram') {
                                  return isInstagramConnectEnabled() || socialStatus[platform].connected;
                                }
                                return ytConnectEnabled || socialStatus[platform].connected;
                              })
                              .map((platform) => {
                                const status = socialStatus[platform];
                                const oauthOff =
                                  (platform === 'instagram' && !isInstagramConnectEnabled()) ||
                                  (platform === 'youtube' && !ytConnectEnabled);
                                const label = creatorPlatformLabel(platform);
                                const busy = socialActionPlatform === platform;
                                const username = status.username
                                    ? `@${String(status.username).replace(/^@+/, '')}`
                                    : '';
                                const connectLabel = connectPlatformButtonLabel(platform, L);
                                const actionDisabled = busy || socialActionPlatform != null;

                                let statusLine: ReactNode;
                                if (socialStatusLoading) {
                                    statusLine = (
                                        <p className="text-xs text-slate-500">{L('Φόρτωση…', 'Loading…')}</p>
                                    );
                                } else if (status.connected && status.needsReauth) {
                                    statusLine = (
                                        <p className="text-xs font-medium text-amber-700">
                                            {L('Η σύνδεση έληξε', 'Connection expired')}
                                            {username ? ` · ${username}` : ''}
                                        </p>
                                    );
                                } else if (status.connected) {
                                    statusLine = (
                                        <p className="text-xs font-medium text-emerald-700">
                                            {L(`✓ Συνδεδεμένο ως ${username || '—'}`, `✓ Connected as ${username || '—'}`)}
                                        </p>
                                    );
                                } else {
                                    statusLine = (
                                        <p className="text-xs text-slate-500">
                                            {L('Δεν έχει συνδεθεί', 'Not connected')}
                                        </p>
                                    );
                                }

                                let actionButton: ReactNode = null;
                                if (!status.connected && !oauthOff) {
                                    actionButton = (
                                        <button
                                            type="button"
                                            disabled={actionDisabled}
                                            onClick={() => void startCreatorConnect(platform)}
                                            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                                        >
                                            {connectLabel}
                                        </button>
                                    );
                                } else if (status.needsReauth && !oauthOff) {
                                    actionButton = (
                                        <button
                                            type="button"
                                            disabled={actionDisabled}
                                            onClick={() => void startCreatorConnect(platform)}
                                            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                                        >
                                            {L('Σύνδεσε ξανά', 'Reconnect')}
                                        </button>
                                    );
                                } else if (status.connected) {
                                    actionButton = (
                                        <button
                                            type="button"
                                            disabled={actionDisabled}
                                            onClick={() => setConfirmDisconnectPlatform(platform)}
                                            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                                        >
                                            {L('Αποσύνδεση', 'Disconnect')}
                                        </button>
                                    );
                                }

                                return (
                                    <div
                                        key={platform}
                                        className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/80 p-3 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-slate-900">{label}</p>
                                            {statusLine}
                                        </div>
                                        <div className="flex flex-wrap gap-2">{actionButton}</div>
                                    </div>
                                );
                            })}
                            <YouTubeConnectConsent lang={lang} enabled={ytConnectEnabled} />
                            <p className="text-xs text-slate-500 leading-relaxed">
                                {L(
                                    'Με τη σύνδεση τα στατιστικά σου ενημερώνονται απευθείας από την πλατφόρμα και εμφανίζεται η ένδειξη «Επαληθευμένα στατιστικά».',
                                    'Connecting updates your stats directly from the platform and shows a “Verified stats” badge.'
                                )}
                            </p>
                        </div>
                        <div className="space-y-2">
                            {accounts.map((acc, i) => {
                                const oauthLocked = accountIsOauthConnected(acc);
                                return (
                                <div key={i} className="flex flex-wrap gap-3 items-start p-3 border border-slate-200 rounded-lg">
                                    <select
                                        value={acc.platform}
                                        disabled={oauthLocked}
                                        onChange={e => handleAccountChange(i, 'platform', e.target.value)}
                                        className="px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
                                    >
                                        {platforms.map(p => <option key={p}>{p}</option>)}
                                    </select>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="text"
                                                placeholder={L("Όνομα χρήστη", "Username")}
                                                value={acc.username}
                                                readOnly={oauthLocked}
                                                onChange={e => handleAccountChange(i, 'username', e.target.value)}
                                                className={`min-h-11 min-w-[10rem] flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 ${oauthLocked ? 'bg-slate-100 text-slate-700' : ''}`}
                                            />
                                            {oauthLocked ? (
                                                <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                                                    {L('Επαληθευμένο', 'Verified')}
                                                </span>
                                            ) : null}
                                        </div>
                                        {oauthLocked ? (
                                            <p className="mt-1 text-[11px] text-slate-500">
                                                {L(
                                                    'Για αλλαγή ονόματος χρήστη, αποσύνδεσε πρώτα την πλατφόρμα.',
                                                    'To change the username, disconnect the platform first.'
                                                )}
                                            </p>
                                        ) : null}
                                    </div>
                                    <input type="text" placeholder={L("Ακόλουθοι", "Followers")} value={acc.followers} onChange={e => handleAccountChange(i, 'followers', e.target.value)} className="min-h-11 w-32 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900" />
                                    {accounts.length > 1 && !oauthLocked && (
                                        <button type="button" onClick={() => removeAccount(i)} aria-label={L("Αφαίρεση", "Remove")} className="inline-flex min-h-11 min-w-11 items-center justify-center text-red-600 hover:bg-red-50 rounded-lg">✕</button>
                                    )}
                                </div>
                                );
                            })}
                            <button type="button" onClick={addAccount} className="text-sm text-blue-600 hover:text-blue-700 font-medium">{L("+ Προσθήκη Καναλιού", "+ Add Channel")}</button>
                        </div>
                    </div>

                    {/* Audience */}
                    <div id="creator-audience">
                        <h3 className="text-sm font-bold text-slate-900 mb-3 uppercase">{L("Κοινό", "Audience")}</h3>
                        <div className="grid md:grid-cols-3 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-900 mb-1">{L("Άνδρες (%)", "Men (%)")}</label>
                                <input type="number" value={malePercent} onChange={e => { setAudienceError(""); setMalePercent(e.target.value); }} min="0" max="100" disabled={audienceNoAccess} className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 disabled:bg-slate-100" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-900 mb-1">{L("Γυναίκες (%)", "Women (%)")}</label>
                                <input type="number" value={femalePercent} onChange={e => { setAudienceError(""); setFemalePercent(e.target.value); }} min="0" max="100" disabled={audienceNoAccess} className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 disabled:bg-slate-100" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-900 mb-1">{L("Κύρια Ηλικιακή Ομάδα", "Main Age Group")}</label>
                                <input 
                                    type="text" 
                                    value={topAge} 
                                    disabled={audienceNoAccess}
                                    onChange={(e) => {
                                        let value = e.target.value;
                                        // Allow only numbers, plus and dashes
                                        value = value.replace(/[^0-9+\-]/g, '');
                                        // Auto-add dash after 2 digits if not already present
                                        if (value.length === 2 && !value.includes('-') && !value.includes('+')) {
                                            value = value + '-';
                                        }
                                        setAudienceError("");
                                        setTopAge(value);
                                    }}
                                    className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 disabled:bg-slate-100" 
                                    placeholder="18-24" 
                                    maxLength={6}
                                />
                            </div>
                        </div>
                        {audienceError ? <p className="mt-2 text-xs font-medium text-red-600">{audienceError}</p> : null}
                        <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
                            <input
                                type="checkbox"
                                className="mt-1"
                                checked={audienceNoAccess}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    setAudienceNoAccess(checked);
                                    setAudienceError("");
                                }}
                            />
                            <span>
                                <span className="font-medium">{L("Δεν έχω πρόσβαση (προσωπικός λογαριασμός)", "I don’t have access (personal account)")}</span>
                                <span className="block text-xs text-slate-500 mt-0.5">{L("Στο δημόσιο προφίλ τα στοιχεία κοινού θα φαίνονται ως «;».", "Public profiles will show “?” for audience stats.")}</span>
                            </span>
                        </label>
                        <details className="mt-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
                            <summary className="cursor-pointer text-sm font-medium text-blue-800">{L("Πού τα βρίσκω;", "Where do I find this?")}</summary>
                            <AudienceDemographicsHelp lang={lang} className="mt-2" />
                        </details>
                    </div>
                    </>
                    ) : null}

                    {section === 'portfolio' ? (
                    <div>
                        <h3 className="text-sm font-bold text-slate-900 mb-3 uppercase">{L("Σύνδεσμοι βίντεο και φωτογραφίες", "Video links and photos")}</h3>
                        <p className="text-xs text-slate-600 mb-2">{L('Μπορείς να προσθέσεις συνδέσμους από TikTok, Reels ή YouTube, ή φωτογραφίες από δουλειές σου.', 'You can add TikTok, Reels or YouTube links, or photos of your work.')}</p>
                        {parseHiddenVideos(user.hidden_videos).map((hidden) => {
                          const short =
                            hidden.url.length > 64 ? `${hidden.url.slice(0, 61)}…` : hidden.url;
                          return (
                            <div
                              key={normalizeVideoUrlKey(hidden.url)}
                              className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900"
                            >
                              <p className="font-semibold">{HIDDEN_VIDEO_NOTICE.title[lang]}</p>
                              <p className="mt-1 break-all text-amber-800/90">{short}</p>
                              <p className="mt-1">{HIDDEN_VIDEO_NOTICE.body[lang]}</p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200"
                                  onClick={() => {
                                    const key = normalizeVideoUrlKey(hidden.url);
                                    const row = videoRows.find(
                                      (r) => normalizeVideoUrlKey(r.url) === key
                                    );
                                    if (row) {
                                      handleVideoChange(row.id, "");
                                    } else {
                                      addVideo();
                                    }
                                  }}
                                >
                                  {HIDDEN_VIDEO_NOTICE.replace[lang]}
                                </button>
                                <button
                                  type="button"
                                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50"
                                  onClick={() => {
                                    const key = normalizeVideoUrlKey(hidden.url);
                                    const row = videoRows.find(
                                      (r) => normalizeVideoUrlKey(r.url) === key
                                    );
                                    if (row) {
                                      if (videoRows.length > 1) removeVideo(row.id);
                                      else handleVideoChange(row.id, "");
                                    }
                                  }}
                                >
                                  {HIDDEN_VIDEO_NOTICE.remove[lang]}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        <div className="space-y-2">
                            {videoRows.map((row) => {
                                const video = row.url;
                                const rejected = !!errorById[row.id];
                                const isVideo = isDefinitelyVideo(video);
                                const isImage = isDefinitelyImage(video);
                                const isInstagramPost = video && /instagram\.com\/(?:[A-Za-z0-9._]+\/)?p\//i.test(video);
                                const isTikTokPhoto = video && /tiktok\.com\/[^?\s]*\/photo\/\d+/i.test(video);
                                const videoProfileWarn = {
                                  el: "Αυτό είναι link προφίλ, όχι video. Βάλε link από συγκεκριμένο reel/video/post.",
                                  en: "This is a profile link, not a video. Paste a link to a specific reel/video/post.",
                                };
                                const isProfileNotVideo =
                                  !!video?.trim() &&
                                  !!detectProvider(video) &&
                                  !isImage &&
                                  !isEmbeddableVideoUrl(video);
                                const linkHostingPhase = video?.trim() ? portfolioLinkPhase(video) : "none";
                                const hideEmbedForHosting =
                                  linkHostingPhase === "pending" || linkHostingPhase === "failed";
                                const isHiddenRow =
                                  !!video?.trim() &&
                                  parseHiddenVideos(user.hidden_videos).some(
                                    (h) =>
                                      normalizeVideoUrlKey(h.url) ===
                                      normalizeVideoUrlKey(video)
                                  );

                                return (
                                    <div key={row.id} className="flex gap-3 items-start">
                                        <div className="flex-1">
                                            <input 
                                                type="url" 
                                                value={video} 
                                                readOnly={isUploadedPortfolioUrl(video)}
                                                onChange={e => handleVideoChange(row.id, e.target.value)}
                                                onBlur={() => handleVideoBlur(row.id)}
                                                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-slate-900/10 text-slate-900 ${
                                                  isHiddenRow
                                                    ? "border-amber-400 bg-amber-50/40"
                                                    : "border-slate-300"
                                                }`}
                                                placeholder={L("https://youtube.com/... ή https://image.com/...", "https://youtube.com/... or https://image.com/...")} 
                                                autoComplete="off"
                                            />
                                            {isUploadedPortfolioUrl(video) ? (
                                              <p className="mt-1 text-xs text-slate-500">{L('Ανεβασμένο αρχείο, φιλοξενείται στο Influo.', 'Uploaded file, hosted on Influo.')}</p>
                                            ) : null}
                                            {linkHostingPhase !== "none" ? (
                                              <p
                                                className={
                                                  linkHostingPhase === "failed"
                                                    ? "mt-1 text-xs text-amber-800"
                                                    : linkHostingPhase === "ready"
                                                      ? "mt-1 text-xs text-emerald-700"
                                                      : "mt-1 text-xs text-slate-500"
                                                }
                                              >
                                                {PORTFOLIO_LINK_STATUS_COPY[linkHostingPhase === "ready" ? "ready" : linkHostingPhase === "failed" ? "failed" : "pending"][lang]}
                                              </p>
                                            ) : null}
                                            {checkingById[row.id] ? (
                                              <p className="mt-2 text-sm text-slate-500">{checkingLabel}</p>
                                            ) : null}
                                            {errorById[row.id] ? (
                                              <p className="mt-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                                                {errorById[row.id]}
                                              </p>
                                            ) : null}
                                            {isProfileNotVideo && !rejected && (
                                              <p className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                                {videoProfileWarn[lang]}
                                              </p>
                                            )}
                                            {!rejected && video && isEmbeddableVideoUrl(video) && !hideEmbedForHosting && (
                                                <div className="relative mt-2 flex max-h-64 min-h-[8rem] w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                                                    <VideoThumbnail 
                                                        url={video}
                                                        alt="Video/Photo thumbnail"
                                                        fill
                                                        className="object-contain"
                                                    />
                                                    {portfolioUpload.items.some(
                                                        (it) =>
                                                            it.phase === "processing" &&
                                                            it.upload?.portfolioUrl === video
                                                    ) ? (
                                                        <span className="absolute left-2 top-2 z-10 rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-medium text-white">
                                                            {L("Επεξεργάζεται…", "Processing…")}
                                                        </span>
                                                    ) : null}
                                                    {isVideo && !isInstagramPost && !isTikTokPhoto && (
                                                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                                                            <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center">
                                                                <span className="text-xl ml-1">▶</span>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            {!rejected && video && isImage && (
                                                <div className="relative mt-2 flex max-h-64 min-h-[8rem] w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                                                    <VideoThumbnail
                                                        url={video}
                                                        alt="Video/Photo thumbnail"
                                                        fill
                                                        className="object-contain"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                        {videoRows.length > 1 && (
                                            <button type="button" onClick={() => removeVideo(row.id)} className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg mt-8">✕</button>
                                        )}
                                    </div>
                                );
                            })}
                            {videoLinkError ? (
                              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                {videoLinkError}
                              </p>
                            ) : null}
                            <p className="text-xs text-gray-500">{L(`Έως ${MAX_PORTFOLIO_POSTS} στοιχεία (βίντεο και φωτογραφίες)`, `Up to ${MAX_PORTFOLIO_POSTS} items (videos and photos)`)} · {videoRows.filter((r) => r.url.trim()).length}/{portfolioMax}</p>
                            {videoRows.length < portfolioMax ? (
                            <button type="button" onClick={addVideo} className="text-sm text-blue-600 hover:text-blue-700 font-medium">{L("+ Προσθήκη Video Link / Φωτογραφίας", "+ Add Video Link / Photo")}</button>
                            ) : null}
                            <PortfolioMediaUploader
                                influencerId={String(user.id)}
                                lang={lang}
                                slotsLeft={Math.max(0, MAX_PORTFOLIO_POSTS - videoRows.filter((r) => r.url.trim()).length)}
                            />
                        </div>
                    </div>

                    ) : null}
                    </div>

                    <div className="sticky bottom-0 z-10 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
                        {reapprovalWillChange ? (
                            <p className="mb-2 text-xs text-amber-800">
                                {L('Μετά την αποθήκευση το προφίλ μπαίνει σε εκκρεμότητα μέχρι τον νέο έλεγχο.', 'After saving, the profile stays pending until it is reviewed again.')}
                            </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-xs font-medium text-slate-500">
                                {unsaved ? L('Μη αποθηκευμένες αλλαγές', 'Unsaved changes') : L('Όλα αποθηκευμένα', 'All changes saved')}
                            </p>
                            <div className="flex gap-2">
                                <button type="button" onClick={requestClose} className="inline-flex min-h-11 items-center px-4 text-slate-700 hover:bg-slate-100 rounded-lg font-medium transition-colors">{L("Ακύρωση", "Cancel")}</button>
                                <button type="submit" disabled={loading || !canSave || videosChecking || videosNotPlayable} className="inline-flex min-h-11 items-center px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-medium disabled:opacity-50 transition-colors">
                                    {loading ? L('Αποθήκευση...', 'Saving...') : L('Αποθήκευση', 'Save')}
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
            </div>
        </div>
        </>
    );
};

// --- MAIN DASHBOARD CONTENT ---
interface Proposal {
  id: number;
  brand_name: string;
  brand_email: string;
  budget: string;
  service_type: string;
  status: string;
  message: string;
  created_at: string;
  influencer_agreement_accepted: boolean | null;
  brand_agreement_accepted: boolean | null;
  brand_added_to_past_brands: boolean | null;
  counter_proposal_budget?: string | null;
  counter_proposal_status?: string | null;
  counter_proposal_message?: string | null;
  selected_extras?: unknown;
  publish_deadline?: string | null;
  influencer_showcase_consent?: boolean | null;
  published_post_url?: string | null;
  published_post_pending_approval?: boolean | null;
  delivery_mode?: string | null;
  delivery_note?: string | null;
  delivery_proof_url?: string | null;
  delivery_submitted_at?: string | null;
  delivery_confirmed_at?: string | null;
  auto_completed_at?: string | null;
  deliverable_status?: string | null;
  deliverable_review_note?: string | null;
  initiated_by?: string | null;
}

type CampaignDealCountRow = {
  status: string;
  delivery_confirmed_at?: string | null;
  auto_completed_at?: string | null;
  deliverable_status?: string | null;
};

function tabBadgeText(count: number): string {
  if (count > 99) return "99+";
  if (count > 9) return "9+";
  return String(count);
}

function mergePortfolioUrlIntoVideos(videos: string[] | null | undefined, url: string, max: number): string[] {
    const list = Array.isArray(videos) ? [...videos.map((v) => String(v || "").trim())] : [];
    if (list.includes(url)) return list;
    const emptyIdx = list.findIndex((u) => !u);
    if (emptyIdx >= 0) {
        list[emptyIdx] = url;
        return list;
    }
  const filled = list.filter(Boolean);
    if (filled.length >= max) return list;
    return [...filled, url];
}

export default function DashboardContent({ profile: initialProfile }: { profile: InfluencerData }) {
    const [profile, setProfile] = useState(initialProfile);
    const portfolioUpload = usePortfolioUploadContext();
    const [showEditModal, setShowEditModal] = useState(false);
    const [showCompleteNeedsDeliverable, setShowCompleteNeedsDeliverable] = useState(false);
    const [editSection, setEditSection] = useState<EditSection>('basics');
    const [editFocus, setEditFocus] = useState<'skills' | 'photo' | 'bio' | 'audience' | null>(null);
    const [socialConnectError, setSocialConnectError] = useState<Extract<CreatorSocialReturn, { social: 'error' }> | null>(null);
    const socialReturnHandled = useRef(false);
    const [dashSocialStatus, setDashSocialStatus] = useState<CreatorSocialStatusMap>(emptyCreatorSocialStatusMap);
    const [ytConnectEnabled, setYtConnectEnabled] = useState(false);
    const [connectReminderHidden, setConnectReminderHidden] = useState(true);
    const [availabilitySaving, setAvailabilitySaving] = useState(false);
    const [availabilityError, setAvailabilityError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<CreatorTab>('overview');
    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const searchParams = useSearchParams();
    const router = useRouter();
    const tabsNavRef = useRef<HTMLElement | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const { toasts, push: pushToast, dismiss: dismissToast } = useToasts();
    const notify = (message: string, tone: 'success' | 'error' | 'info' = 'info') => pushToast(message, tone);
    const [rejectProposalId, setRejectProposalId] = useState<number | null>(null);
    const [cancelDealProposal, setCancelDealProposal] = useState<Proposal | null>(null);
    const [cancelDealSaving, setCancelDealSaving] = useState(false);
    const cancelFocusDone = useRef(false);
    const [lang, setLang] = useState<'el' | 'en'>(() => getStoredLanguage());
    const ui = creatorDashboardUi(lang);

    const T = (el: string, en: string) => (lang === 'en' ? en : el);

    useEffect(() => {
        if (typeof document === 'undefined') return;
        const titles = lang === 'en'
            ? {
                overview: 'Overview | Influo',
                profile: 'Profile | Influo',
                tools: 'Tools | Influo',
                campaigns: 'Campaigns | Influo',
                proposals: 'Offers | Influo',
                messages: 'Messages | Influo',
                analytics: 'Analytics | Influo',
                announcements: 'Announcements | Influo',
                notifications: 'Notifications | Influo',
            }
            : {
                overview: 'Επισκόπηση | Influo',
                profile: 'Προφίλ | Influo',
                tools: 'Εργαλεία | Influo',
                campaigns: 'Καμπάνιες | Influo',
                proposals: 'Προσφορές | Influo',
                messages: 'Μηνύματα | Influo',
                analytics: 'Στατιστικά | Influo',
                announcements: 'Ανακοινώσεις | Influo',
                notifications: 'Ειδοποιήσεις | Influo',
            };
        document.title = titles[activeTab] || ui.docTitle;
    }, [lang, activeTab, ui.docTitle]);

    const switchLang = (next: 'el' | 'en') => {
      setLang(next);
      setStoredLanguage(next);
    };

    const isAvailable =
        !profile.availability_status ||
        profile.availability_status === 'available';

    const setAvailabilityStatus = async (next: 'available' | 'unavailable') => {
        if (availabilitySaving) return;
        const current = isAvailable ? 'available' : 'unavailable';
        if (current === next) return;

        setAvailabilitySaving(true);
        setAvailabilityError(null);
        const previous = profile.availability_status;
        setProfile((p) => ({ ...p, availability_status: next }));

        try {
            const { error } = await supabase
                .from('influencers')
                .update({ availability_status: next })
                .eq('id', profile.id);

            if (error) throw error;
        } catch (err: unknown) {
            setProfile((p) => ({ ...p, availability_status: previous ?? 'available' }));
            const msg = err instanceof Error ? err.message : T('Σφάλμα ενημέρωσης', 'Could not update');
            setAvailabilityError(msg);
        } finally {
            setAvailabilitySaving(false);
        }
    };

    useEffect(() => {
        return portfolioUpload.registerOnReady((url) => {
            setProfile((p) => ({
                ...p,
                videos: mergePortfolioUrlIntoVideos(
                    Array.isArray(p.videos) ? p.videos : [],
                    url,
                    MAX_PORTFOLIO_POSTS
                ),
            }));
        });
    }, [portfolioUpload]);

    useEffect(() => {
        const tab = searchParams?.get('tab');
        const allowed: CreatorTab[] = ['overview', 'profile', 'tools', 'messages', 'proposals', 'campaigns', 'analytics', 'announcements', 'notifications'];
        if (tab && allowed.includes(tab as CreatorTab)) {
            setActiveTab(tab as CreatorTab);
        } else if (!tab) {
            setActiveTab('overview');
        }
    }, [searchParams]);

    useEffect(() => {
        if (!profile?.id || typeof window === 'undefined') return;
        const key = connectReminderStorageKey(profile.id);
        setConnectReminderHidden(isConnectReminderDismissed(window.localStorage.getItem(key)));
    }, [profile?.id]);

    useEffect(() => {
        void fetchYouTubeConnectEligibility().then(setYtConnectEnabled);
    }, []);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                const res = await sessionFetch('/api/social/creator/status', { cache: 'no-store' });
                const data = await res.json().catch(() => ({}));
                if (cancelled || !res.ok || !data?.platforms) return;
                setDashSocialStatus(mergeCreatorSocialStatusMap(data.platforms));
            } catch {
                // Reminder stays hidden when status cannot load.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [profile?.id, showEditModal]);

    // OAuth return: ?social=ok|error&platform=...&reason=... (+ optional edit=platforms)
    useEffect(() => {
        if (!searchParams || socialReturnHandled.current) return;
        const socialReturn = parseCreatorSocialReturn(searchParams);
        const openPlatforms = shouldOpenCreatorPlatformsEdit(searchParams);
        if (!socialReturn && !openPlatforms) return;
        socialReturnHandled.current = true;

        const cleanPath = creatorConnectPathAfterSocialReturn({
            pathname: typeof window !== 'undefined' ? window.location.pathname : '/dashboard',
            search: typeof window !== 'undefined' ? window.location.search : searchParams.toString(),
        });
        router.replace(cleanPath, { scroll: false });

        const toastLang = lang;
        const run = async () => {
            if (socialReturn?.social === 'ok') {
                const loaded = await loadOwnInfluencer(supabase);
                if (loaded.ok) {
                    setProfile(loaded.profile as unknown as InfluencerData);
                }
                pushToast(creatorSocialSuccessMessage(socialReturn.platform, toastLang), 'success');
                setSocialConnectError(null);
            } else if (socialReturn?.social === 'error') {
                setSocialConnectError(socialReturn);
            }
            if (socialReturn || openPlatforms) {
                setEditSection('platforms');
                setEditFocus(null);
                setShowEditModal(true);
            }
        };
        void run();
        // One-shot via socialReturnHandled; avoid re-running when toast helpers change identity.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- OAuth return query handled once
    }, [searchParams, router, lang]);

    useEffect(() => {
        const nav = tabsNavRef.current;
        if (!nav || nav.scrollWidth <= nav.clientWidth + 1) return;
        const btn = nav.querySelector<HTMLElement>(`[data-creator-tab="${activeTab}"]`);
        btn?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }, [activeTab, lang]);

    const openCreatorTab = (tab: CreatorTab) => {
        setMenuOpen(false);
        setActiveTab(tab);
        const url = tab === 'overview' ? '/dashboard' : `/dashboard?tab=${tab}`;
        if (typeof window !== 'undefined') {
            window.history.replaceState({ ...(window.history.state || {}), as: url, url }, '', url);
        }
    };

    const openEdit = (section: EditSection, focus: 'skills' | 'photo' | 'bio' | 'audience' | null = null) => {
        setEditSection(section);
        setEditFocus(focus);
        setMenuOpen(false);
        setShowEditModal(true);
    };

    useOwnPresenceHeartbeat(profile?.id ? { kind: 'influencer', influencerId: profile.id } : null);

    const [loading, setLoading] = useState(false);
    const [proposals, setProposals] = useState<Proposal[]>([]);
    const [selectedProposal, setSelectedProposal] = useState<Proposal | null>(null);
    const [showAgreementModal, setShowAgreementModal] = useState(false);
    const [agreementAccepted, setAgreementAccepted] = useState(false);
    const [draftAgreementDeadline, setDraftAgreementDeadline] = useState("");
    const [savingAgreement, setSavingAgreement] = useState(false);
    const [showCounterProposalModal, setShowCounterProposalModal] = useState(false);
    const [counterBudget, setCounterBudget] = useState('');
    const [counterMessage, setCounterMessage] = useState('');
    const [savingCounterProposal, setSavingCounterProposal] = useState(false);
    const [showBrandReviewModal, setShowBrandReviewModal] = useState(false);
    const [brandReviewTarget, setBrandReviewTarget] = useState<{ brand_name: string; brand_email: string } | null>(null);
    const [brandReviewRating, setBrandReviewRating] = useState(5);
    const [brandReviewText, setBrandReviewText] = useState('');
    const [brandReviewSubmitting, setBrandReviewSubmitting] = useState(false);
    const [reviewedBrandEmails, setReviewedBrandEmails] = useState<Set<string>>(new Set());
    const [pendingCollabReviews, setPendingCollabReviews] = useState<PendingCollabReview[]>([]);

    const reloadPendingCollabReviews = async () => {
        try {
            const res = await sessionFetch('/api/reviews/pending?party=influencer', { cache: 'no-store' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !Array.isArray(data.pending)) {
                setPendingCollabReviews([]);
                return;
            }
            setPendingCollabReviews(data.pending as PendingCollabReview[]);
        } catch {
            setPendingCollabReviews([]);
        }
    };
    const [selectedProposalForMessaging, setSelectedProposalForMessaging] = useState<Proposal | null>(null);
    const [proposalsLoaded, setProposalsLoaded] = useState(false);
    const [proposalsLoading, setProposalsLoading] = useState(true);
    const [proposalsError, setProposalsError] = useState<null | 'timeout' | 'error'>(null);

    // Deep link from review-reminder / star emails (proposals or campaign applications).
    useEffect(() => {
        if (searchParams?.get('reviewBrand') !== '1') return;
        const ratingParam = Number(searchParams?.get('rating') || '');
        const rating =
            Number.isInteger(ratingParam) && ratingParam >= 1 && ratingParam <= 5 ? ratingParam : 5;
        const source = searchParams?.get('source');
        const applicationId =
            searchParams?.get('applicationId') ||
            (source === 'campaign' ? searchParams?.get('proposalId') : null);

        if (source === 'campaign' || applicationId) {
            const item = pendingCollabReviews.find(
                (row) =>
                    (row.source || 'proposal') === 'campaign' &&
                    (String(row.applicationId || row.proposalId) === String(applicationId))
            );
            if (!item?.brandEmail) return;
            setActiveTab('campaigns');
            setBrandReviewTarget({ brand_name: item.brandName, brand_email: item.brandEmail });
            setBrandReviewRating(rating);
            setBrandReviewText('');
            setShowBrandReviewModal(true);
            return;
        }

        if (!proposalsLoaded) return;
        const proposalId = searchParams?.get('proposalId');
        if (!proposalId) return;
        const prop = proposals.find((p) => String(p.id) === String(proposalId));
        if (!prop) return;
        if (!(prop.influencer_agreement_accepted && prop.brand_agreement_accepted)) return;
        setActiveTab('proposals');
        setBrandReviewTarget({ brand_name: prop.brand_name || '', brand_email: prop.brand_email || '' });
        setBrandReviewRating(rating);
        setBrandReviewText('');
        setShowBrandReviewModal(true);
    }, [proposalsLoaded, proposals, pendingCollabReviews, searchParams]);

    useEffect(() => {
        if (!proposalsLoaded || cancelFocusDone.current) return;
        if (searchParams?.get('focus') !== 'cancel') return;
        const proposalId = searchParams?.get('proposalId');
        const target = proposalId
            ? proposals.find((p) => String(p.id) === proposalId && canCancelDeal(p))
            : proposals.find((p) => canCancelDeal(p));
        if (!target) return;
        cancelFocusDone.current = true;
        setActiveTab('proposals');
        setCancelDealProposal(target);
    }, [proposalsLoaded, proposals, searchParams]);

    const [unseenProposalCount, setUnseenProposalCount] = useState(0);
    const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
    const [announcementsList, setAnnouncementsList] = useState<Array<{ id: string; title: string; body: string; created_at: string; read: boolean; read_at: string | null }>>([]);
    const [openAnnouncement, setOpenAnnouncement] = useState<AnnouncementReadItem | null>(null);
    const [unreadAnnouncementsCount, setUnreadAnnouncementsCount] = useState(0);
    const [announcementsLoading, setAnnouncementsLoading] = useState(false);
    const [announcementsError, setAnnouncementsError] = useState<null | 'timeout' | 'error'>(null);
    const [announcementsAttempt, setAnnouncementsAttempt] = useState(0);
    const [profileViews, setProfileViews] = useState<number | null>(null);
    const [avatarLowResExisting, setAvatarLowResExisting] = useState(false);
    useEffect(() => {
        if (!profile?.avatar_url) { setAvatarLowResExisting(false); return; }
        const img = new window.Image();
        img.onload = () => setAvatarLowResExisting(Math.min(img.naturalWidth, img.naturalHeight) < 400);
        img.onerror = () => setAvatarLowResExisting(false);
        img.src = profile.avatar_url;
    }, [profile?.avatar_url]);
    const [profileViewsState, setProfileViewsState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [profileViewsAttempt, setProfileViewsAttempt] = useState(0);
    const [openCampaignIds, setOpenCampaignIds] = useState<string[]>([]);
    const [campaignsLoaded, setCampaignsLoaded] = useState(false);
    const [campaignDealRows, setCampaignDealRows] = useState<CampaignDealCountRow[]>([]);
    const [changesRequestedCount, setChangesRequestedCount] = useState(0);
    const [missingDeliverables, setMissingDeliverables] = useState<{ brand: string; tab: 'proposals' | 'campaigns'; recent: boolean; key: string }[]>([]);
    const [notCompletedOpen, setNotCompletedOpen] = useState(false);
    const [deliverableBannerSnoozed, setDeliverableBannerSnoozed] = useState(true);
    const [unseenCampaignCount, setUnseenCampaignCount] = useState(0);
    const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
    const [deletingAccount, setDeletingAccount] = useState(false);
    const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

    const handleDeleteAccount = async () => {
        setDeletingAccount(true);
        setDeleteAccountError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) {
                throw new Error(T('Δεν βρέθηκε ενεργή σύνδεση. Συνδέσου ξανά.', 'No active session. Sign in again.'));
            }

            const res = await fetch('/api/account/delete', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session.access_token}`,
                },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || T('Η διαγραφή απέτυχε. Δοκίμασε ξανά.', 'Deletion failed. Try again.'));
            }

            await logoutEverywhere('/?account_deleted=1');
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : T('Η διαγραφή απέτυχε. Δοκίμασε ξανά.', 'Deletion failed. Try again.');
            setDeleteAccountError(message);
        } finally {
            setDeletingAccount(false);
        }
    };

    const reloadProposals = async (quiet = false) => {
        if (!quiet) setProposalsLoading(true);
        try {
            const response = await withTimeout(sessionFetch('/api/proposals?role=influencer', { cache: 'no-store' }), 20000);
            const result = await response.json().catch(() => ({}));
            if (!response.ok || !Array.isArray(result.proposals)) {
                throw new Error(typeof result.error === 'string' ? result.error : 'proposals');
            }
            const rows = result.proposals as Proposal[];
            setProposals(rows);
            setProposalsLoaded(true);
            setProposalsError(null);
            void reloadPendingCollabReviews();
            return rows;
        } catch (error) {
            console.error('Error loading proposals:', error);
            setProposalsError(isTimeoutError(error) ? 'timeout' : 'error');
            return null;
        } finally {
            if (!quiet) setProposalsLoading(false);
        }
    };

    // Load proposals and counts
    useEffect(() => {
        const loadProposals = async () => {
            await reloadProposals(false);
        };
        
        const loadUnreadMessages = async () => {
            const influencerId = profile?.id;
            if (!influencerId) return;
            const { data: conversations } = await supabase
                .from('conversations')
                .select('id')
                .eq('influencer_id', influencerId);

            if (!conversations || conversations.length === 0) {
                setUnreadMessagesCount(0);
                return;
            }

            const conversationIds = conversations.map(c => c.id);
            const { count, error } = await supabase
                .from('messages')
                .select('id', { count: 'exact', head: true })
                .in('conversation_id', conversationIds)
                .eq('sender_type', 'brand')
                .or('read.eq.false,read.is.null');

            if (!error && count !== null) {
                setUnreadMessagesCount(count);
            } else if (error) {
                console.error('Error counting unread messages:', error);
                setUnreadMessagesCount(0);
            }
        };
        
        const loadUnreadAnnouncementsCount = async () => {
            if (activeTabRef.current === 'announcements') return;
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) return;
            try {
                const res = await fetch('/api/announcements/unread-count', {
                    headers: { Authorization: `Bearer ${session.access_token}` },
                });
                const data = await res.json();
                if (res.ok && typeof data.count === 'number') setUnreadAnnouncementsCount(data.count);
            } catch (e) {
                console.error('Error loading unread announcements count:', e);
            }
        };

        const loadCampaignAttention = async () => {
            if (!profile?.approved) {
                setOpenCampaignIds([]);
                setChangesRequestedCount(0);
                setCampaignsLoaded(true);
                return;
            }
            const { data: openRows, error: openErr } = await supabase
                .from('brand_campaigns')
                .select('id')
                .eq('status', 'open');
            if (openErr) {
                console.error('Error loading open campaigns for badge', openErr);
                return;
            }
            const { count, error: changeErr } = await supabase
                .from('campaign_applications')
                .select('id', { count: 'exact', head: true })
                .eq('influencer_id', profile.id)
                .eq('deliverable_status', 'changes_requested');
            const { data: dealRows, error: dealsErr } = await supabase
                .from('campaign_applications')
                .select('id, created_at, reviewed_at, status, delivery_confirmed_at, auto_completed_at, deliverable_status, deliverable_url, brand_campaigns ( title, brands ( brand_name ) )')
                .eq('influencer_id', profile.id);
            const { data: propRows } = await supabase
                .from('proposals')
                .select('id, created_at, agreement_accepted_at, brand_name, status, published_post_url, deliverable_status')
                .eq('influencer_id', profile.id);
            const missing: { brand: string; tab: 'proposals' | 'campaigns'; recent: boolean; key: string }[] = [];
            const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
            let dismissed: string[] = [];
            try { dismissed = JSON.parse(localStorage.getItem('influo-deliverable-not-completed') || '[]'); } catch {}
            for (const r of (dealRows || []) as any[]) {
                const done = r.status === 'accepted' || r.delivery_confirmed_at || r.auto_completed_at;
                const key = `app:${r.id}`;
                if (done && !r.deliverable_url && r.deliverable_status !== 'approved' && !dismissed.includes(key)) {
                    const when = new Date(r.reviewed_at || r.created_at || 0).getTime();
                    missing.push({ brand: r.brand_campaigns?.brands?.brand_name || r.brand_campaigns?.title || 'Brand', tab: 'campaigns', recent: when >= cutoff, key });
                }
            }
            for (const r of (propRows || []) as any[]) {
                const key = `prop:${r.id}`;
                if (r.status === 'accepted' && !r.published_post_url && r.deliverable_status !== 'approved' && !dismissed.includes(key)) {
                    const when = new Date(r.agreement_accepted_at || r.created_at || 0).getTime();
                    missing.push({ brand: r.brand_name || 'Brand', tab: 'proposals', recent: when >= cutoff, key });
                }
            }
            setMissingDeliverables(missing);
            try {
                const snoozeUntil = Number(localStorage.getItem('influo-deliverable-banner-snooze') || 0);
                setDeliverableBannerSnoozed(Date.now() < snoozeUntil);
            } catch { setDeliverableBannerSnoozed(false); }
            if (changeErr) {
                console.error('Error loading deliverable changes for badge', changeErr);
            }
            if (dealsErr) {
                console.error('Error loading campaign deals for overview', dealsErr);
            } else {
                setCampaignDealRows((dealRows || []) as CampaignDealCountRow[]);
            }
            setOpenCampaignIds((openRows || []).map((row) => String(row.id)));
            setChangesRequestedCount(count ?? 0);
            setCampaignsLoaded(true);
        };

        loadProposals();
        loadUnreadMessages();
        loadUnreadAnnouncementsCount();
        void loadCampaignAttention();
        
        // Listen for messages read event to update count immediately
        const handleMessagesRead = () => {
            loadUnreadMessages();
        };
        window.addEventListener('messagesRead', handleMessagesRead);
        window.addEventListener('focus', handleMessagesRead);
        
        const refreshCounts = () => {
            loadProposals();
            loadUnreadMessages();
            loadUnreadAnnouncementsCount();
            void loadCampaignAttention();
        };
        const interval = setInterval(() => {
            if (document.hidden) return;
            refreshCounts();
        }, 120000);
        const onVisibility = () => {
            if (!document.hidden) refreshCounts();
        };
        document.addEventListener('visibilitychange', onVisibility);
        
        return () => {
            clearInterval(interval);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('messagesRead', handleMessagesRead);
            window.removeEventListener('focus', handleMessagesRead);
        };
    }, [profile?.id, profile?.approved]);

    useEffect(() => {
        if (!profile?.id || typeof window === 'undefined') return;
        const store = window.localStorage;
        setUnseenCampaignCount(
            badgeAfterOpen(
                activeTab === 'campaigns',
                campaignsLoaded,
                openCampaignIds,
                readIdList(store, influencerCampaignSeenKey(profile.id))
            )
        );
        if (activeTab === 'campaigns' && campaignsLoaded) {
            writeIdList(store, influencerCampaignSeenKey(profile.id), openCampaignIds);
        }
        const offerIds = influencerProposalAlertIds(proposals);
        setUnseenProposalCount(
            badgeAfterOpen(
                activeTab === 'proposals',
                proposalsLoaded,
                offerIds,
                readIdList(store, influencerProposalSeenKey(profile.id))
            )
        );
        if (activeTab === 'proposals' && proposalsLoaded) {
            writeIdList(store, influencerProposalSeenKey(profile.id), offerIds);
        }
    }, [profile?.id, activeTab, campaignsLoaded, openCampaignIds, proposals, proposalsLoaded]);

    useEffect(() => {
        if ((activeTab !== 'announcements' && activeTab !== 'overview') || !profile?.id) return;
        let cancelled = false;
        const markRead = activeTab === 'announcements';
        void (async () => {
            setAnnouncementsLoading(true);
            setAnnouncementsError(null);
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session?.access_token || cancelled) {
                    if (!cancelled) setAnnouncementsError('error');
                    return;
                }
                const res = await withTimeout(fetch('/api/announcements', {
                    headers: { Authorization: `Bearer ${session.access_token}` },
                }), 20000);
                const data = await res.json();
                if (cancelled) return;
                if (!res.ok || !Array.isArray(data.data)) {
                    setAnnouncementsError('error');
                    return;
                }
                const rows = data.data as typeof announcementsList;
                if (markRead) {
                    const unread = rows.filter((row) => !row.read);
                    const now = new Date().toISOString();
                    setAnnouncementsList(rows.map((row) => (row.read ? row : { ...row, read: true, read_at: row.read_at || now })));
                    setUnreadAnnouncementsCount(0);
                    await Promise.all(unread.map((row) => fetch(`/api/announcements/${row.id}/read`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${session.access_token}` },
                    })));
                } else {
                    setAnnouncementsList(rows);
                }
            } catch (e) {
                console.error('Error loading announcements:', e);
                if (!cancelled) setAnnouncementsError(isTimeoutError(e) ? 'timeout' : 'error');
            } finally {
                if (!cancelled) setAnnouncementsLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [activeTab, profile?.id, announcementsAttempt]);

    useEffect(() => {
        if (!profile?.id) return;
        let cancelled = false;
        void (async () => {
            setProfileViewsState('loading');
            try {
                const res = await withTimeout(
                    sessionFetch(`/api/analytics/stats?influencerId=${encodeURIComponent(String(profile.id))}&metric=profile_views`),
                    20000
                );
                const data = await res.json().catch(() => ({}));
                if (!res.ok || typeof data.profileViews !== 'number') throw new Error('views');
                if (!cancelled) {
                    setProfileViews(data.profileViews);
                    setProfileViewsState('ready');
                }
            } catch (error) {
                console.error('Error loading profile views:', error);
                if (!cancelled) setProfileViewsState('error');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [profile?.id, profileViewsAttempt]);

    useEffect(() => {
        // Refresh profile data periodically
        const refreshProfile = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const loaded = await loadOwnInfluencer(supabase);
                if (loaded.ok) {
                    setProfile(loaded.profile as unknown as InfluencerData);
                }
            }
        };

        refreshProfile();
    }, []);

    const handleProfileSave = (updatedUser: InfluencerData) => {
        setProfile(updatedUser);
        setShowEditModal(false);
    };

    const handleSubmitCounterProposal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProposal || !counterBudget) return;

        setSavingCounterProposal(true);
        try {
            const response = await sessionFetch('/api/proposals/counter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    proposalId: selectedProposal.id,
                    counterBudget: counterBudget,
                    counterMessage: counterMessage
                })
            });

            const result = await response.json();
            if (result.success) {
                await reloadProposals(true);

                setShowCounterProposalModal(false);
                setSelectedProposal(null);
                setCounterBudget('');
                setCounterMessage('');
                notify(T('Η αντιπρόταση στάλθηκε. Η επιχείρηση θα λάβει email με τις λεπτομέρειες.', 'The counter-offer was sent. The brand will get an email with the details.'), 'success');
            } else {
                throw new Error(result.error || T('Σφάλμα αποστολής αντιπρότασης', 'Could not send the counter-offer'));
            }
        } catch (err: any) {
            console.error('Error submitting counter-proposal:', err);
            notify(T('Σφάλμα: ', 'Error: ') + err.message, 'error');
        } finally {
            setSavingCounterProposal(false);
        }
    };

    const submitCancelDeal = async (reason: string) => {
        if (!cancelDealProposal) return;
        setCancelDealSaving(true);
        try {
            const response = await sessionFetch('/api/proposals/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    proposalId: cancelDealProposal.id,
                    reason,
                    userType: 'influencer',
                }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(result.error || T('Δεν ήταν δυνατή η ακύρωση', 'Could not cancel'));
            }
            const patch = (result.proposal || {}) as Partial<Proposal>;
            setProposals((prev) =>
                prev.map((row) =>
                    row.id === cancelDealProposal.id ? { ...row, ...patch, status: 'cancelled' } : row
                )
            );
            setCancelDealProposal(null);
            notify(T('Η συμφωνία ακυρώθηκε.', 'The agreement was cancelled.'), 'success');
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            notify(T('Σφάλμα: ', 'Error: ') + message, 'error');
        } finally {
            setCancelDealSaving(false);
        }
    };

    const handleAcceptAgreement = async () => {
        if (!selectedProposal || !agreementAccepted) {
            notify(T('Διάβασε και αποδέξου τους όρους της συμφωνίας.', 'Read and accept the agreement terms.'), 'error');
            return;
        }
        if (!selectedProposal.publish_deadline && !draftAgreementDeadline.trim()) {
            notify(T('Επιλέξτε προθεσμία δημοσίευσης.', 'Choose a publication deadline.'), 'error');
            return;
        }

        setSavingAgreement(true);
        try {
            const response = await sessionFetch('/api/proposals/agreement', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    proposalId: selectedProposal.id,
                    userType: 'influencer',
                    accepted: true,
                    ...(selectedProposal.publish_deadline
                        ? {}
                        : { publishDeadline: draftAgreementDeadline.trim() }),
                })
            });

            const result = await response.json();
            if (result.success) {
                const acceptedId = selectedProposal.id;
                const withAcceptance = (rows: Proposal[]) =>
                    rows.map((row) => row.id === acceptedId ? { ...row, influencer_agreement_accepted: true } : row);
                setProposals((prev) => withAcceptance(prev));
                const data = await reloadProposals(true);
                if (data) {
                    setProposals(withAcceptance(data));
                    // Refresh profile to get updated past_brands
                    const profileData = await loadOwnInfluencer(supabase);
                    if (profileData.ok) {
                        setProfile(profileData.profile as unknown as InfluencerData);
                    }
                }

                setShowAgreementModal(false);
                setSelectedProposal(null);
                setAgreementAccepted(false);
                setDraftAgreementDeadline("");
                notify(T('Η συμφωνία έγινε αποδεκτή. Η επιχείρηση θα προστεθεί στις συνεργασίες σου όταν αποδεχτεί και εκείνη.', 'Agreement accepted. The brand will be added to your collaborations once they accept too.'), 'success');
            } else {
                throw new Error(result.error || T('Σφάλμα αποδοχής συμφωνίας', 'Could not accept the agreement'));
            }
        } catch (err: any) {
            console.error('Error accepting agreement:', err);
            notify(T('Σφάλμα: ', 'Error: ') + err.message, 'error');
        } finally {
            setSavingAgreement(false);
        }
    };

    const confirmRejectProposal = async () => {
        const id = rejectProposalId;
        setRejectProposalId(null);
        if (id == null) return;
        try {
            const response = await sessionFetch('/api/proposals/reject', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ proposalId: id }),
            });
            const result = await response.json();
            if (result.success) {
                await reloadProposals(true);
                notify(T('Η προσφορά απορρίφθηκε. Η επιχείρηση θα ειδοποιηθεί.', 'The offer was rejected. The brand will be notified.'), 'success');
            } else {
                notify(T('Σφάλμα: ', 'Error: ') + (result.error || T('Αποτυχία απόρριψης', 'Failed to reject')), 'error');
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : T('Αποτυχία απόρριψης', 'Failed to reject');
            notify(T('Σφάλμα: ', 'Error: ') + message, 'error');
        }
    };

    const activeCollaborations =
        proposals.filter((item) =>
            isActiveCollaborationDisplayKey(deriveProposalDisplayStatusKey(item))
        ).length + campaignDealRows.filter(isActiveCampaignDealRow).length;
    const ratingValue = typeof profile.avg_rating === 'number' && profile.avg_rating > 0 ? profile.avg_rating : null;
    const waitingAgreements = proposals.filter((item) => (item.status === 'accepted' || item.status === 'completed') && !item.influencer_agreement_accepted).length;
    const creatorSetupSteps: NextStepItem[] = [
        {
            id: 'photo',
            title: T('Φωτογραφία προφίλ', 'Profile photo'),
            cta: T('Φωτογραφία', 'Photo'),
            done: Boolean(profile.avatar_url),
            onAction: () => openEdit('basics', 'photo'),
        },
        {
            id: 'bio',
            title: T('Βιογραφικό', 'Bio'),
            cta: T('Βιογραφικό', 'Bio'),
            done: Boolean((profile.bio || '').trim()),
            onAction: () => openEdit('basics', 'bio'),
        },
        {
            id: 'accounts',
            title: T('Κοινωνικά κανάλια', 'Social channels'),
            cta: T('Κανάλια', 'Channels'),
            done: (profile.accounts || []).some((account) => String(account.username || '').trim()),
            onAction: () => openEdit('platforms'),
        },
        {
            id: 'portfolio',
            title: T(
                'Ανέβασε βίντεο και φωτογραφίες στο portfolio (έως 6)',
                'Upload videos and photos to your portfolio (up to 6)',
            ),
            cta: T('Ανέβασε', 'Upload'),
            done: filterPublicPortfolioVideos(profile.videos || []).length >= 1,
            onAction: () => openEdit('portfolio'),
        },
        {
            id: 'demographics',
            title: T('Στοιχεία κοινού', 'Audience info'),
            cta: T('Κοινό', 'Audience'),
            done: hasAudienceRequirement(profile),
            onAction: () => openEdit('platforms', 'audience'),
        },
        {
            id: 'packages',
            title: T('Τιμές και πακέτα', 'Prices and packages'),
            cta: T('Πακέτα', 'Packages'),
            done: packagesForSave(profile.service_packages || []).length >= 1,
            onAction: () => openEdit('packages'),
        },
        {
            id: 'skills',
            title: T('Δεξιότητες', 'Skills'),
            cta: T('Δεξιότητες', 'Skills'),
            done: sanitizeSkills(profile.skills).length > 0,
            onAction: () => openEdit('basics', 'skills'),
        },
    ];
    const creatorStepAlerts: NextStepItem[] = [
        ...(!profile.approved
            ? [{
                id: 'approval',
                title: T('Ο λογαριασμός περιμένει έγκριση. Μπορείς να συμπληρώσεις το προφίλ στο μεταξύ.', 'Your account is waiting for approval. You can complete your profile in the meantime.'),
                cta: T('Προφίλ', 'Profile'),
                onAction: () => openCreatorTab('profile'),
            }]
            : []),
        ...(waitingAgreements > 0
            ? [{
                id: 'agreements',
                title: T('Υπάρχουν συμφωνίες που δεν έχεις αποδεχτεί ακόμη.', 'Some agreements are still waiting for you.'),
                cta: T('Συμφωνίες', 'Agreements'),
                onAction: () => openCreatorTab('proposals'),
            }]
            : []),
        ...(missingDeliverables.length > 0
            ? [{
                id: 'deliverables',
                title: T(`Ανέβασε τα παραδοτέα σου (${missingDeliverables.length}) — χωρίς αυτά η συνεργασία δεν φαίνεται στο προφίλ σου και δεν παίρνεις αξιολόγηση.`, `Upload your deliverables (${missingDeliverables.length}) — without them the collaboration does not show on your profile and you get no review.`),
                cta: T('Ανέβασμα', 'Upload'),
                onAction: () => openCreatorTab(missingDeliverables[0].tab),
            }]
            : []),
        ...((profile.accounts || []).some((a) => a.is_private === true || ((a.posts_count ?? 1) === 0 && !(a.top_posts || []).length && String(a.username || '').trim()))
            ? [{
                id: 'private-account',
                title: T('Ο λογαριασμός σου φαίνεται ιδιωτικός ή χωρίς δημόσια βίντεο. Κάνε τον δημόσιο (Instagram/TikTok) για να βλέπουν τα brands το περιεχόμενό σου.', 'Your account looks private or has no public videos. Make it public (Instagram/TikTok) so brands can see your content.'),
                cta: T('Κανάλια', 'Channels'),
                onAction: () => openEdit('platforms'),
            }]
            : filterPublicPortfolioVideos(profile.videos || []).length === 0
              ? [{
                id: 'no-videos',
                title: T('Δεν φαίνεται κανένα βίντεο στο προφίλ σου. Ανέβασε βίντεο στο portfolio, για να σε βλέπουν τα brands.', 'No video shows on your profile. Upload portfolio videos so brands can see you.'),
                cta: T('Βίντεο', 'Videos'),
                onAction: () => openEdit('portfolio'),
            }]
              : []),
        ...(avatarLowResExisting
            ? [{
                id: 'avatar-lowres',
                title: T('Η φωτογραφία προφίλ σου έχει χαμηλή ανάλυση και φαίνεται θολή. Ανέβασε μια πιο καθαρή (τουλάχιστον 400×400) — θα έχεις περισσότερες πιθανότητες για προτάσεις από brands.', 'Your profile photo is low resolution and looks blurry. Upload a clearer one (at least 400x400) — you will get more brand offers.'),
                cta: T('Φωτογραφία', 'Photo'),
                onAction: () => openEdit('basics'),
            }]
            : []),
        ...(unreadMessagesCount > 0
            ? [{
                id: 'messages',
                title: T(`Έχεις ${unreadMessagesCount} αδιάβαστα μηνύματα.`, `You have ${unreadMessagesCount} unread messages.`),
                cta: T('Άνοιγμα', 'Open'),
                onAction: () => openCreatorTab('messages'),
            }]
            : []),
    ];

    const connectReminder =
        connectReminderHidden
            ? null
            : resolveConnectReminder({
                  accounts: profile.accounts || [],
                  status: dashSocialStatus,
                  instagramConnectEnabled: isInstagramConnectEnabled(),
                  youtubeConnectEnabled: ytConnectEnabled,
              });

    const announcementsErrorText = announcementsError === 'timeout' ? ui.announcementsTimeout : ui.announcementsError;

    const openAnnouncementItem = async (item: (typeof announcementsList)[number]) => {
        setOpenAnnouncement({
            id: item.id,
            title: item.title,
            body: item.body,
            createdAt: item.created_at,
        });
        if (item.read) return;
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        try {
            const res = await fetch(`/api/announcements/${item.id}/read`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${session.access_token}` },
            });
            if (!res.ok) return;
            setAnnouncementsList((prev) =>
                prev.map((row) => (row.id === item.id ? { ...row, read: true, read_at: new Date().toISOString() } : row))
            );
            setUnreadAnnouncementsCount((prev) => Math.max(0, prev - 1));
        } catch (e) {
            console.error('Error marking announcement as read:', e);
        }
    };
    const proposalsErrorText = proposalsError === 'timeout'
        ? T('Η φόρτωση άργησε. Δοκίμασε ξανά.', 'This took too long. Try again.')
        : T('Οι προσφορές δεν φορτώθηκαν.', 'Offers could not be loaded.');

    return (
        <div className="min-h-screen bg-slate-50">
            {showCompleteNeedsDeliverable ? (<CompleteNeedsDeliverableModal lang={lang} onClose={() => setShowCompleteNeedsDeliverable(false)} />) : null}
            <ToastViewport toasts={toasts} onDismiss={dismissToast} dismissLabel={T('Κλείσιμο', 'Dismiss')} />
            <ConfirmDialog
                open={rejectProposalId != null}
                title={T('Απόρριψη προσφοράς;', 'Reject this offer?')}
                body={T('Η επιχείρηση θα ειδοποιηθεί.', 'The brand will be notified.')}
                confirmLabel={T('Απόρριψη', 'Reject')}
                cancelLabel={T('Ακύρωση', 'Cancel')}
                onConfirm={() => { void confirmRejectProposal(); }}
                onCancel={() => setRejectProposalId(null)}
            />
            <DealCancelDialog
                open={!!cancelDealProposal}
                lang={lang}
                saving={cancelDealSaving}
                onCancel={() => !cancelDealSaving && setCancelDealProposal(null)}
                onConfirm={(reason) => void submitCancelDeal(reason)}
            />
            <PushNotificationPrompt userType="influencer" userIdentifier={profile?.id || ''} lang={lang} />
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
                <CollabReviewPromptPanel
                    lang={lang === 'en' ? 'en' : 'el'}
                    party="influencer"
                    items={pendingCollabReviews}
                    onChanged={() => {
                        void reloadProposals(true);
                        void reloadPendingCollabReviews();
                    }}
                    onOpenReview={(item) => {
                        if (item.source === 'campaign') {
                            if (!item.brandEmail) return;
                            setBrandReviewTarget({ brand_name: item.brandName, brand_email: item.brandEmail });
                            setBrandReviewRating(5);
                            setBrandReviewText('');
                            setShowBrandReviewModal(true);
                            return;
                        }
                        const prop = proposals.find((p) => String(p.id) === String(item.proposalId));
                        if (!prop) return;
                        setBrandReviewTarget({ brand_name: prop.brand_name || '', brand_email: prop.brand_email || '' });
                        setBrandReviewRating(5);
                        setBrandReviewText('');
                        setShowBrandReviewModal(true);
                    }}
                />
            </div>
            <div className="bg-white border-b border-slate-200">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                            <Link href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity shrink-0">
                                <InfluoLogo className="h-6 sm:h-8 w-auto" title="Influo" />
                            </Link>
                            <div className="min-w-0">
                                <h1 className="text-sm leading-tight sm:text-2xl sm:leading-normal font-bold text-slate-900 sm:truncate">{T('Πίνακας δημιουργού', 'Creator dashboard')}</h1>
                                <p className="text-sm text-slate-500 truncate">{ui.welcome} {displayNameForLang(profile.display_name, lang)}</p>
                            </div>
                        </div>
                        <div className="hidden md:flex flex-wrap items-center gap-2">
                            <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                <Home className="w-4 h-4" aria-hidden="true" />
                                {T('Αρχική', 'Home')}
                            </Link>
                            <Link href="/help-desk" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-purple-200 px-3 text-sm font-medium text-purple-700 hover:bg-purple-50">
                                <LifeBuoy className="w-4 h-4" aria-hidden="true" />
                                {T('Βοήθεια', 'Help')}
                            </Link>
                            <button type="button" onClick={() => openEdit('basics')} className="inline-flex min-h-11 items-center rounded-lg border border-blue-200 px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                                {ui.editProfile}
                            </button>
                            <button type="button" onClick={() => switchLang(lang === 'el' ? 'en' : 'el')} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                                {lang === 'el' ? 'EN' : 'ΕΛ'}
                            </button>
                            <button type="button" onClick={() => logoutEverywhere('/login')} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                <LogOut className="w-4 h-4" aria-hidden="true" />
                                {ui.logout}
                            </button>
                        </div>
                        <button
                            type="button"
                            className="md:hidden inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
                            aria-label={T('Μενού', 'Menu')}
                            aria-expanded={menuOpen}
                            onClick={() => setMenuOpen((open) => !open)}
                        >
                            {menuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
                        </button>
                    </div>
                    {menuOpen ? (
                        <div className="md:hidden mt-3 flex flex-col gap-1 border-t border-slate-100 pt-3">
                            <Link href="/" className="min-h-11 inline-flex items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                <Home className="w-4 h-4" aria-hidden="true" />
                                {T('Αρχική', 'Home')}
                            </Link>
                            <Link href="/help-desk" className="min-h-11 inline-flex items-center gap-2 rounded-lg px-3 text-sm font-medium text-purple-700 hover:bg-purple-50">
                                <LifeBuoy className="w-4 h-4" aria-hidden="true" />
                                {T('Βοήθεια', 'Help')}
                            </Link>
                            <button type="button" onClick={() => openEdit('basics')} className="min-h-11 text-left rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                                {ui.editProfile}
                            </button>
                            <button type="button" onClick={() => switchLang(lang === 'el' ? 'en' : 'el')} className="min-h-11 text-left rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                                {lang === 'el' ? 'English' : 'Ελληνικά'}
                            </button>
                            <button type="button" onClick={() => logoutEverywhere('/login')} className="min-h-11 inline-flex items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                <LogOut className="w-4 h-4" aria-hidden="true" />
                                {ui.logout}
                            </button>
                        </div>
                    ) : null}
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-8">
                <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${profile.approved ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
                    <p className="font-semibold">{profile.approved ? T('Ο λογαριασμός είναι εγκεκριμένος', 'Your account is approved') : T('Έγκριση σε αναμονή', 'Approval pending')}</p>
                    <p className="mt-1 leading-relaxed">{profile.approved ? T('Το προφίλ σου είναι ορατό στις επιχειρήσεις και μπορείς να κάνεις αιτήσεις σε καμπάνιες.', 'Your profile is visible to brands and you can apply to campaigns.') : ui.pendingHint}</p>
                </div>

                {connectReminder ? (
                    <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <p className="leading-relaxed font-medium">{connectReminderMessage(connectReminder, lang)}</p>
                            <div className="flex shrink-0 items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => openEdit('platforms')}
                                    className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
                                >
                                    {connectReminderCta(lang)}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (profile?.id && typeof window !== 'undefined') {
                                            window.localStorage.setItem(
                                                connectReminderStorageKey(profile.id),
                                                new Date().toISOString()
                                            );
                                        }
                                        setConnectReminderHidden(true);
                                    }}
                                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-blue-200 text-blue-800 hover:bg-blue-100"
                                    aria-label={connectReminderDismissLabel(lang)}
                                >
                                    <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </div>
                ) : null}

                <div className="@container relative bg-white rounded-xl border border-slate-200 mb-6 overflow-hidden">
                    <nav
                        ref={tabsNavRef}
                        role="tablist"
                        aria-label={T('Ενότητες πίνακα', 'Dashboard sections')}
                        className="flex flex-nowrap gap-2 overflow-x-auto snap-x snap-mandatory px-3 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden @min-[940px]:gap-0 @min-[940px]:overflow-visible @min-[940px]:snap-none @min-[940px]:px-1 @min-[940px]:py-0"
                    >
                        {(
                            [
                                { id: 'overview' as const, label: T('Επισκόπηση', 'Overview'), icon: LayoutDashboard, count: 0 },
                                { id: 'profile' as const, label: ui.tabProfile, icon: User, count: 0 },
                                { id: 'campaigns' as const, label: ui.tabCampaigns, icon: Megaphone, count: unseenCampaignCount + changesRequestedCount },
                                { id: 'proposals' as const, label: ui.tabOffers, icon: FileText, count: unseenProposalCount },
                                { id: 'messages' as const, label: ui.tabMessages, icon: MessageSquare, count: unreadMessagesCount },
                                { id: 'analytics' as const, label: ui.tabStats, icon: BarChart3, count: 0 },
                                { id: 'tools' as const, label: ui.tabTools, icon: Wrench, count: 0 },
                                { id: 'announcements' as const, label: ui.tabAnnouncements, icon: Bell, count: unreadAnnouncementsCount },
                                { id: 'notifications' as const, label: T('Ειδοποιήσεις', 'Notifications'), icon: Settings, count: 0 },
                            ]
                        ).map((tab) => {
                            const selected = activeTab === tab.id;
                            const Icon = tab.icon;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    data-creator-tab={tab.id}
                                    aria-selected={selected}
                                    onClick={() => openCreatorTab(tab.id)}
                                    className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors @min-[940px]:min-h-0 @min-[940px]:min-w-max @min-[940px]:flex-1 @min-[940px]:justify-center @min-[940px]:gap-1 @min-[940px]:rounded-none @min-[940px]:px-2 @min-[940px]:py-3 @min-[940px]:text-[13px] @min-[940px]:border-b-2 ${
                                        selected
                                            ? 'bg-blue-600 text-white @min-[940px]:bg-transparent @min-[940px]:text-blue-600 @min-[940px]:border-blue-600'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 @min-[940px]:bg-transparent @min-[940px]:text-slate-500 @min-[940px]:hover:text-slate-700 @min-[940px]:border-transparent'
                                    }`}
                                >
                                    <Icon className="h-4 w-4 shrink-0 @min-[940px]:h-3.5 @min-[940px]:w-3.5" aria-hidden="true" />
                                    {tab.label}
                                    {tab.count > 0 ? (
                                        <span className={`text-xs font-bold rounded-full min-w-[18px] h-[18px] inline-flex items-center justify-center px-1 ${selected ? 'bg-white text-blue-700 @min-[940px]:bg-red-500 @min-[940px]:text-white' : 'bg-red-500 text-white'}`}>
                                            {tabBadgeText(tab.count)}
                                        </span>
                                    ) : null}
                                </button>
                            );
                        })}
                    </nav>
                    <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent @min-[940px]:hidden" aria-hidden="true" />
                </div>

                {activeTab === 'overview' ? (
                    <div className="space-y-6">
                        {missingDeliverables.some((m) => m.recent) && !deliverableBannerSnoozed ? (
                            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 p-4 sm:p-5">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-slate-900">
                                            {T(`Ανέβασε το παραδοτέο σου για ${(missingDeliverables.find((m) => m.recent) || missingDeliverables[0]).brand}`, `Upload your deliverable for ${(missingDeliverables.find((m) => m.recent) || missingDeliverables[0]).brand}`)}
                                            {missingDeliverables.length > 1 ? T(` (+${missingDeliverables.length - 1} ακόμη)`, ` (+${missingDeliverables.length - 1} more)`) : ''}
                                        </p>
                                        <p className="mt-1 text-sm text-slate-600">
                                            {T('Μόλις το ανεβάσεις, η συνεργασία θα φαίνεται στο προφίλ και στα στατιστικά σου με τις προβολές της, και το brand θα μπορεί να σε αξιολογήσει. Χωρίς παραδοτέο δεν φαίνεται πουθενά και δεν παίρνεις αξιολόγηση.', 'Once you upload it, the collaboration will appear on your profile and stats with its views, and the brand will be able to review you. Without a deliverable it shows nowhere and you get no review.')}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        <button type="button" onClick={() => openCreatorTab((missingDeliverables.find((m) => m.recent) || missingDeliverables[0]).tab)} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
                                            {T('Ανέβασέ το τώρα', 'Upload now')}
                                        </button>
                                        <button type="button" onClick={() => { try { localStorage.setItem('influo-deliverable-banner-snooze', String(Date.now() + 3 * 24 * 60 * 60 * 1000)); } catch {} setDeliverableBannerSnoozed(true); }} className="min-h-11 rounded-xl px-3 text-sm font-medium text-slate-500 hover:text-slate-700">
                                            {T('Αργότερα', 'Later')}
                                        </button>
                                        <button type="button" onClick={() => setNotCompletedOpen((v) => !v)} className="min-h-11 rounded-xl px-3 text-sm font-medium text-slate-500 underline hover:text-slate-700">
                                            {T('Η συνεργασία δεν ολοκληρώθηκε', 'The collaboration was not completed')}
                                        </button>
                                    </div>
                                </div>
                                {notCompletedOpen ? (
                                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-indigo-100 pt-3">
                                        <span className="text-sm text-slate-600">{T('Γιατί;', 'Why?')}</span>
                                        {[T('Δεν έγινε ποτέ', 'It never happened'), T('Ακυρώθηκε από το brand', 'Cancelled by the brand'), T('Άλλο', 'Other')].map((reason) => (
                                            <button key={reason} type="button" onClick={() => {
                                                const item = missingDeliverables.find((m) => m.recent) || missingDeliverables[0];
                                                try {
                                                    const prev = JSON.parse(localStorage.getItem('influo-deliverable-not-completed') || '[]');
                                                    localStorage.setItem('influo-deliverable-not-completed', JSON.stringify([...prev, item.key]));
                                                } catch {}
                                                setMissingDeliverables((prev) => prev.filter((m) => m.key !== item.key));
                                                setNotCompletedOpen(false);
                                                void fetch('/api/support/not-completed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: item.key, brand: item.brand, reason }) }).catch(() => {});
                                            }} className="min-h-11 rounded-xl border border-indigo-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-indigo-50">
                                                {reason}
                                            </button>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            <div className="min-h-[88px] rounded-xl border border-slate-200 bg-white p-4">
                                <p className="text-2xl font-semibold text-slate-900 tabular-nums">
                                    {profileViewsState === 'loading' ? <span className="inline-block h-7 w-12 rounded bg-slate-100 animate-pulse" /> : profileViewsState === 'ready' ? profileViews : '—'}
                                </p>
                                <p className="mt-1 text-sm text-slate-600">{T('Προβολές προφίλ', 'Profile views')}</p>
                                <p className="text-xs text-slate-400">{T('Σύνολο', 'All time')}</p>
                                {profileViewsState === 'error' ? (
                                    <button type="button" onClick={() => setProfileViewsAttempt((n) => n + 1)} className="mt-2 min-h-11 text-sm font-medium text-blue-700">
                                        {ui.retry}
                                    </button>
                                ) : null}
                            </div>
                            <button type="button" onClick={() => openCreatorTab('proposals')} className="min-h-[88px] rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-slate-300">
                                <p className="text-2xl font-semibold text-slate-900 tabular-nums">{(proposalsLoading || proposalsError) && proposals.length === 0 ? '—' : proposals.length}</p>
                                <p className="mt-1 text-sm text-slate-600">{T('Προσφορές', 'Offers')}</p>
                            </button>
                            <button type="button" onClick={() => openCreatorTab('proposals')} className="min-h-[88px] rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-slate-300">
                                <p className="text-2xl font-semibold text-slate-900 tabular-nums">{(proposalsLoading || proposalsError) && proposals.length === 0 ? '—' : activeCollaborations}</p>
                                <p className="mt-1 text-sm text-slate-600">{T('Ενεργές συνεργασίες', 'Active collaborations')}</p>
                            </button>
                            <div className="min-h-[88px] rounded-xl border border-slate-200 bg-white p-4">
                                <p className="text-2xl font-semibold text-slate-900 tabular-nums">{ratingValue == null ? '—' : ratingValue.toFixed(1)}</p>
                                <p className="mt-1 text-sm text-slate-600">{T('Μέση αξιολόγηση', 'Average rating')}</p>
                            </div>
                        </div>
                        <div className="grid gap-6 lg:grid-cols-2">
                            <NextStepsChecklist lang={lang} setupSteps={creatorSetupSteps} alerts={creatorStepAlerts} />
                            <section className="rounded-xl border border-slate-200 bg-white p-5">
                                <div className="flex items-center justify-between gap-3">
                                    <h2 className="text-lg font-semibold text-slate-900">{ui.announcementsTitle}</h2>
                                    <button type="button" onClick={() => openCreatorTab('announcements')} className="min-h-11 text-sm font-medium text-blue-700">
                                        {T('Όλες', 'All')}
                                    </button>
                                </div>
                                {announcementsLoading && announcementsList.length === 0 ? (
                                    <div className="mt-4 h-24 rounded-lg bg-slate-100 animate-pulse" />
                                ) : announcementsError && announcementsList.length === 0 ? (
                                    <div className="mt-4 text-sm text-slate-600">
                                        <p>{announcementsErrorText}</p>
                                        <button type="button" onClick={() => setAnnouncementsAttempt((n) => n + 1)} className="mt-3 min-h-11 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium">
                                            {ui.retry}
                                        </button>
                                    </div>
                                ) : announcementsList.length === 0 ? (
                                    <p className="mt-4 text-sm text-slate-600">{ui.announcementsEmpty}</p>
                                ) : (
                                    <ul className="mt-4 space-y-3">
                                        {announcementsList.slice(0, 3).map((item) => (
                                            <li key={item.id} className="border-b border-slate-100 pb-3 last:border-0">
                                                <button
                                                    type="button"
                                                    onClick={() => void openAnnouncementItem(item)}
                                                    className="w-full rounded-lg px-1 py-1 text-left hover:bg-slate-50"
                                                >
                                                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                                                    <p className="text-xs text-slate-500 mt-1">{formatDate(item.created_at, lang)} {formatTime(item.created_at, lang)}</p>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </div>
                    </div>
                ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6">
                        {activeTab === 'tools' ? (
                            <InfluencerToolsPanel
                                approved={!!profile.approved}
                                displayName={profile.display_name}
                                lang={lang}
                            />
                        ) : activeTab === 'campaigns' ? (
                            <div className="space-y-4">
                                <h2 className="text-lg sm:text-xl font-semibold text-slate-900">{ui.campaignsTitle}</h2>
                                <InfluencerCampaignsPanel
                                  influencerId={profile.id}
                                  approved={!!profile.approved}
                                  available={isAvailable}
                                  onMarkAvailable={() => setAvailabilityStatus("available")}
                                />
                            </div>
                        ) : activeTab === 'proposals' ? (
                            <div className="space-y-4">
                                <h2 className="text-lg sm:text-xl font-semibold text-slate-900">{ui.offersTitle}</h2>
                                
                                {proposalsLoading && proposals.length === 0 ? (
                                    <div className="space-y-3" aria-busy="true">
                                        <div className="h-28 rounded-xl bg-slate-100 animate-pulse" />
                                        <div className="h-28 rounded-xl bg-slate-100 animate-pulse" />
                                    </div>
                                ) : proposalsError && proposals.length === 0 ? (
                                    <div className="rounded-xl border border-slate-200 p-6 text-center">
                                        <p className="text-sm text-slate-600">{proposalsErrorText}</p>
                                        <button type="button" onClick={() => void reloadProposals(false)} className="mt-4 inline-flex min-h-11 items-center px-5 rounded-xl bg-slate-900 text-white text-sm font-medium">
                                            {ui.retry}
                                        </button>
                                    </div>
                                ) : proposals.length === 0 ? (
                                    <div className="text-center py-12 text-slate-500">
                                        <p>{ui.offersEmpty}</p>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {proposals.map((prop) => {
                                            const needsAgreement = (prop.status === 'accepted' || prop.status === 'completed') 
                                                && !prop.influencer_agreement_accepted;
                                            const hasAgreement = prop.influencer_agreement_accepted && prop.brand_agreement_accepted;
                                            const displayStatus = deriveProposalDisplayStatus(prop, lang, 'creator');
                                            
                                            return (
                                                <div key={prop.id} className={`border rounded-lg p-4 ${needsAgreement ? 'border-amber-400 bg-gradient-to-r from-amber-50 to-yellow-50 shadow-md' : hasAgreement ? 'border-green-200 bg-green-50' : 'border-slate-200 bg-white'}`}>
                                                    <div className="flex items-start justify-between">
                                                        <div className="flex-1">
                                                            <h3 className="font-bold text-slate-900 mb-2">{prop.brand_name}</h3>
                                                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                                                <span className={`rounded-full px-2 py-1 text-xs font-medium ${displayStatus.badgeClass}`}>
                                                                    {displayStatus.label}
                                                                </span>
                                                                {canCancelDeal(prop) && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setCancelDealProposal(prop)}
                                                                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-4 text-sm font-semibold whitespace-nowrap text-red-700 transition-all hover:bg-red-100"
                                                                    >
                                                                        {T("Ακύρωση συμφωνίας", "Cancel agreement")}
                                                                    </button>
                                                                )}
                                                            </div>
                                                            {hasAgreement ? (
                                                              <div className="mb-3 space-y-2">
                                                                {prop.status === 'completed' &&
                                                                !String(prop.published_post_url || '').trim() ? (
                                                                  <MissingPostLinkNotice
                                                                    lang={lang}
                                                                    party="influencer"
                                                                    source="proposal"
                                                                    id={String(prop.id)}
                                                                  />
                                                                ) : null}
                                                                <CollabDeliverableDraftPanel
                                                                  source="proposal"
                                                                  id={String(prop.id)}
                                                                  lang={lang}
                                                                  influencerId={String(profile?.id || '')}
                                                                  needsDraft={proposalRequiresUgcDraft(prop)}
                                                                  initialStatus={(prop as { deliverable_draft_status?: string }).deliverable_draft_status}
                                                                  initialReviewNote={(prop as { deliverable_draft_review_note?: string }).deliverable_draft_review_note}
                                                                  revisionCount={Number((prop as { deliverable_draft_revision_count?: number }).deliverable_draft_revision_count) || 0}
                                                                />
                                                                <CollabTrackingFields
                                                                  source="proposal"
                                                                  id={String(prop.id)}
                                                                  lang={lang}
                                                                  isBrand={false}
                                                                  brandName={prop.brand_name || ''}
                                                                />
                                                                {prop.status === 'completed' && !prop.delivery_confirmed_at && !prop.auto_completed_at ? (
                                                                  <button type="button" onClick={() => setShowCompleteNeedsDeliverable(true)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-700 hover:bg-blue-100">
                                                                    {lang === 'el' ? 'Ολοκλήρωση συνεργασίας' : 'Complete collaboration'}
                                                                  </button>
                                                                ) : null}
                                                                <ProposalDeliverableField
                                                                  proposalId={String(prop.id)}
                                                                  initialUrl={prop.published_post_url}
                                                                  initialShowcaseConsent={prop.influencer_showcase_consent}
                                                                  lang={lang}
                                                                  showStepLabel={
                                                                    prop.status === 'completed' &&
                                                                    !prop.delivery_confirmed_at &&
                                                                    !prop.auto_completed_at
                                                                  }
                                                                  pendingApproval={
                                                                    prop.deliverable_status === 'changes_requested'
                                                                      ? false
                                                                      : !!prop.published_post_pending_approval ||
                                                                        (!!prop.delivery_submitted_at &&
                                                                          !prop.delivery_confirmed_at &&
                                                                          !prop.auto_completed_at)
                                                                  }
                                                                  initialMode={prop.delivery_mode || 'link'}
                                                                  initialNote={prop.delivery_note}
                                                                  initialProofUrl={prop.delivery_proof_url}
                                                                  deliveryConfirmed={
                                                                    !!prop.delivery_confirmed_at ||
                                                                    !!prop.auto_completed_at
                                                                  }
                                                                  deliverableStatus={prop.deliverable_status}
                                                                  deliverableReviewNote={prop.deliverable_review_note}
                                                                  autoFocus={
                                                                    (searchParams?.get('focus') === 'deliverable' ||
                                                                      searchParams?.get('deliverable') === '1') &&
                                                                    searchParams?.get('proposalId') === String(prop.id)
                                                                  }
                                                                  prefill={
                                                                    searchParams?.get('focus') === 'deliverable' &&
                                                                    searchParams?.get('proposalId') === String(prop.id)
                                                                      ? searchParams?.get('prefill')
                                                                      : null
                                                                  }
                                                                />
                                                              </div>
                                                            ) : null}
                                                            <p className="text-sm text-slate-600 mb-2">
                                                                <strong>{T("Υπηρεσία:", "Service:")}</strong> {displayServiceType(prop.service_type, lang)} • <strong>{T("Προϋπολογισμός:", "Budget:")}</strong> {formatEuroAmount(prop.budget, lang)}
                                                            </p>
                                                            {formatProposalExtrasLine(prop.selected_extras, lang) ? (
                                                                <p className="text-sm text-slate-600 mb-2">{formatProposalExtrasLine(prop.selected_extras, lang)}</p>
                                                            ) : null}
                                                            {prop.message && (
                                                                <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-lg mt-2">{displayProposalMessage(prop.message, lang)}</p>
                                                            )}
                                                            {prop.counter_proposal_budget && prop.counter_proposal_status === 'pending' && (
                                                                <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                                                                    <p className="text-sm font-semibold text-blue-900 mb-1">💰 {T("Αντιπρόταση στάλθηκε", "Counter-offer sent")}</p>
                                                                    <p className="text-xs text-blue-700">{T("Νέα προτεινόμενη τιμή:", "New proposed price:")} <strong>{formatEuroAmount(prop.counter_proposal_budget, lang)}</strong></p>
                                                                    {prop.counter_proposal_message && (
                                                                        <p className="text-xs text-blue-600 mt-1 italic">"{prop.counter_proposal_message}"</p>
                                                                    )}
                                                                    <p className="text-xs text-blue-500 mt-2">⏳ {T("Αναμένεται απάντηση από το brand", "Awaiting reply from the brand")}</p>
                                                                </div>
                                                            )}
                                                            <p className="text-xs text-slate-500 mt-2">
                                                                {formatDate(prop.created_at, lang)} {formatTime(prop.created_at, lang)}
                                                            </p>
                                                        </div>
                                                        <div className="ml-4 flex flex-col gap-2">
                                                            {needsAgreement && (
                                                                <button
                                                                    onClick={() => {
                                                                        setSelectedProposal(prop);
                                                                        setShowAgreementModal(true);
                                                                    }}
                                                                    className="inline-flex min-h-11 items-center px-4 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                >
                                                                    ⚠️ {T("Συμφωνία", "Agreement")}
                                                                </button>
                                                            )}
                                                            {prop.status === 'pending' && !prop.counter_proposal_budget && (
                                                                <>
                                                                    {String(prop.initiated_by || '').toLowerCase() !== 'creator' ? (
                                                                      <>
                                                                    <button
                                                                        onClick={async () => {
                                                                            try {
                                                                                const response = await sessionFetch('/api/proposals/accept', {
                                                                                    method: 'POST',
                                                                                    headers: { 'Content-Type': 'application/json' },
                                                                                    body: JSON.stringify({ proposalId: prop.id })
                                                                                });

                                                                                const result = await response.json();
                                                                                if (result.success) {
                                                                                    const data = await reloadProposals(true);
                                                                                    const acceptedProp = data?.find((p: Proposal) => p.id === prop.id);
                                                                                    if (acceptedProp && acceptedProp.status === 'accepted') {
                                                                                        setSelectedProposal(acceptedProp);
                                                                                        setShowAgreementModal(true);
                                                                                    }
                                                                                } else {
                                                                                    notify(T("Σφάλμα: ", "Error: ") + (result.error || T("Αποτυχία αποδοχής προσφοράς", "Failed to accept offer")), 'error');
                                                                                }
                                                                            } catch (error: any) {
                                                                                console.error('Error accepting proposal:', error);
                                                                                notify(T("Σφάλμα: ", "Error: ") + error.message, 'error');
                                                                            }
                                                                        }}
                                                                        className="inline-flex min-h-11 items-center px-4 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                    >
                                                                        ✅ {T("Αποδοχή", "Accept")}
                                                                    </button>
                                                                    <button
                                                                        onClick={async () => {
                                                                            setRejectProposalId(prop.id);
                                                                        }}
                                                                        className="inline-flex min-h-11 items-center px-4 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                    >
                                                                        {T("Απόρριψη", "Reject")}
                                                                    </button>
                                                                    <button
                                                                        onClick={() => {
                                                                            setSelectedProposal(prop);
                                                                            setCounterBudget('');
                                                                            setCounterMessage('');
                                                                            setShowCounterProposalModal(true);
                                                                        }}
                                                                        className="inline-flex min-h-11 items-center px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                    >
                                                                        💰 {T("Αντιπρόταση", "Counter-offer")}
                                                                    </button>
                                                                      </>
                                                                    ) : (
                                                                      <div className="px-3 py-2 bg-amber-50 text-amber-900 font-medium rounded-lg text-xs whitespace-nowrap text-center">
                                                                        {T("Αναμονή απάντησης επιχείρησης", "Waiting for brand response")}
                                                                      </div>
                                                                    )}
                                                                    <button
                                                                        onClick={async () => {
                                                                            try {
                                                                                await sessionFetch('/api/proposals/thread', {
                                                                                    method: 'POST',
                                                                                    headers: { 'Content-Type': 'application/json' },
                                                                                    body: JSON.stringify({ proposalId: prop.id }),
                                                                                });
                                                                            } catch (error) {
                                                                                console.error('Error opening proposal chat:', error);
                                                                            }
                                                                            setSelectedProposalForMessaging(prop);
                                                                            openCreatorTab('messages');
                                                                        }}
                                                                        className="inline-flex min-h-11 items-center px-4 bg-slate-600 hover:bg-slate-700 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                    >
                                                                        💬 {T("Συζήτησε το", "Discuss")}
                                                                    </button>
                                                                </>
                                                            )}
                                                            {hasAgreement && (
                                                                <div className="flex flex-col gap-2">
                                                                    <div className="px-4 py-2 bg-green-100 text-green-700 font-medium rounded-lg text-xs whitespace-nowrap text-center">
                                                                        ✅ {T("Συμφωνία", "Agreement")}
                                                                    </div>
                                                                    {reviewedBrandEmails.has((prop.brand_email || '').trim().toLowerCase()) ? (
                                                                        <div className="px-3 py-2 bg-slate-100 text-slate-600 font-medium rounded-lg text-xs whitespace-nowrap text-center">
                                                                            {T("Αξιολογήθηκε", "Reviewed")}
                                                                        </div>
                                                                    ) : (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setBrandReviewTarget({ brand_name: prop.brand_name || '', brand_email: prop.brand_email || '' });
                                                                                setBrandReviewRating(5);
                                                                                setBrandReviewText('');
                                                                                setShowBrandReviewModal(true);
                                                                            }}
                                                                            className="inline-flex min-h-11 items-center justify-center px-4 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition-all text-sm whitespace-nowrap"
                                                                        >
                                                                            ★ {T("Αξιολόγηση", "Review brand")}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ) : activeTab === 'analytics' ? (
                            <Analytics influencerId={profile.id} lang={lang} />
                        ) : activeTab === 'announcements' ? (
                            <div className="space-y-4">
                                <h2 className="text-lg sm:text-xl font-semibold text-slate-900">{ui.announcementsTitle}</h2>
                                {announcementsLoading ? (
                                    <div className="space-y-3" aria-busy="true">
                                        <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
                                        <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
                                    </div>
                                ) : announcementsError ? (
                                    <div className="rounded-xl border border-slate-200 p-6 text-center">
                                        <p className="text-sm text-slate-600">{announcementsErrorText}</p>
                                        <button type="button" onClick={() => setAnnouncementsAttempt((n) => n + 1)} className="mt-4 inline-flex min-h-11 items-center px-5 rounded-xl bg-slate-900 text-white text-sm font-medium">
                                            {ui.retry}
                                        </button>
                                    </div>
                                ) : announcementsList.length === 0 ? (
                                    <div className="text-center py-12 text-slate-500">
                                        {ui.announcementsEmpty}
                                    </div>
                                ) : (
                                    <ul className="space-y-3">
                                        {announcementsList.map((a) => (
                                            <li
                                                key={a.id}
                                                className={`border rounded-lg p-4 transition-colors ${
                                                    a.read ? 'bg-slate-50 border-slate-200' : 'bg-white border-blue-200 ring-1 ring-blue-100'
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex-1 min-w-0">
                                                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                                                            {a.title}
                                                            {!a.read && (
                                                                <span className="shrink-0 inline-flex items-center justify-center w-2.5 h-2.5 rounded-full bg-red-500" title={ui.unreadTitle} />
                                                            )}
                                                        </div>
                                                        <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{a.body}</p>
                                                        <p className="text-xs text-slate-500 mt-2">
                                                            {formatDate(a.created_at, lang)} {formatTime(a.created_at, lang)}
                                                            {a.read && a.read_at && (
                                                                <span className="ml-2">· {ui.readAt} {formatDate(a.read_at, lang)} {formatTime(a.read_at, lang)}</span>
                                                            )}
                                                        </p>
                                                    </div>
                                                    <div className="shrink-0 flex flex-col sm:flex-row gap-2">
                                                        {!a.read && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    const { data: { session } } = await supabase.auth.getSession();
                                                                    if (!session?.access_token) return;
                                                                    try {
                                                                        const res = await fetch(`/api/announcements/${a.id}/read`, {
                                                                            method: 'POST',
                                                                            headers: { Authorization: `Bearer ${session.access_token}` },
                                                                        });
                                                                        if (res.ok) {
                                                                            setAnnouncementsList(prev =>
                                                                                prev.map(x => x.id === a.id ? { ...x, read: true, read_at: new Date().toISOString() } : x)
                                                                            );
                                                                            setUnreadAnnouncementsCount(prev => Math.max(0, prev - 1));
                                                                        }
                                                                    } catch (e) {
                                                                        console.error('Error marking announcement as read:', e);
                                                                    }
                                                                }}
                                                                className="px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                                            >
                                                                {ui.markRead}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                const { data: { session } } = await supabase.auth.getSession();
                                                                if (!session?.access_token) return;
                                                                try {
                                                                    const res = await fetch(`/api/announcements/${a.id}/dismiss`, {
                                                                        method: 'POST',
                                                                        headers: { Authorization: `Bearer ${session.access_token}` },
                                                                    });
                                                                    if (res.ok) {
                                                                        setAnnouncementsList(prev => prev.filter(x => x.id !== a.id));
                                                                        if (!a.read) setUnreadAnnouncementsCount(prev => Math.max(0, prev - 1));
                                                                    }
                                                                } catch (e) {
                                                                    console.error('Error dismissing announcement:', e);
                                                                }
                                                            }}
                                                            className="px-3 py-1.5 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                                                            title={ui.hideFromList}
                                                        >
                                                            {ui.deleteLabel}
                                                        </button>
                                                    </div>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        ) : activeTab === 'notifications' ? (
                            <NotificationPreferencesPanel
                              lang={lang}
                              party="influencer"
                              apiPath="/api/notification-preferences?party=influencer"
                            />
                        ) : activeTab === 'profile' ? (
                            <div className="space-y-6">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-lg sm:text-xl font-semibold text-slate-900">{ui.profileOverview}</h2>
                                    <button onClick={() => openEdit('basics')} className="inline-flex min-h-11 items-center px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-medium transition-colors">
                                        ✏️ {ui.editProfile}
                                    </button>
                                </div>

                                {parseHiddenVideos(profile.hidden_videos).length > 0 ? (
                                  <div className="space-y-2">
                                    {parseHiddenVideos(profile.hidden_videos).map((hidden) => {
                                      const short =
                                        hidden.url.length > 72
                                          ? `${hidden.url.slice(0, 69)}…`
                                          : hidden.url;
                                      return (
                                        <div
                                          key={normalizeVideoUrlKey(hidden.url)}
                                          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-sm"
                                        >
                                          <p className="font-semibold">{HIDDEN_VIDEO_NOTICE.title[lang]}</p>
                                          <p className="mt-1 break-all text-amber-900/80">{short}</p>
                                          <p className="mt-1">{HIDDEN_VIDEO_NOTICE.body[lang]}</p>
                                          <button
                                            type="button"
                                            onClick={() => openEdit('portfolio')}
                                            className="mt-2 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200"
                                          >
                                            {HIDDEN_VIDEO_NOTICE.replace[lang]}
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : null}

                                <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                            <h3 className="text-sm font-semibold text-slate-900">{ui.availabilityTitle}</h3>
                                            <p className="mt-1 text-sm text-slate-500">
                                                {ui.availabilityHint}
                                            </p>
                                        </div>
                                        <span
                                            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${
                                                isAvailable
                                                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                                    : 'bg-amber-50 text-amber-700 ring-amber-200'
                                            }`}
                                        >
                                            <span
                                                className={`h-1.5 w-1.5 rounded-full ${
                                                    isAvailable ? 'bg-emerald-500' : 'bg-amber-500'
                                                }`}
                                            />
                                            {isAvailable ? ui.available : ui.unavailable}
                                        </span>
                                    </div>

                                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        <button
                                            type="button"
                                            disabled={availabilitySaving}
                                            onClick={() => setAvailabilityStatus('available')}
                                            className={`rounded-xl border px-4 py-3 text-left transition-all ${
                                                isAvailable
                                                    ? 'border-emerald-300 bg-emerald-50/80 ring-2 ring-emerald-200'
                                                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white'
                                            } ${availabilitySaving ? 'opacity-60 cursor-wait' : ''}`}
                                        >
                                            <div className="text-sm font-semibold text-slate-900">{ui.available}</div>
                                            <div className="mt-0.5 text-xs text-slate-500">
                                                {ui.availableHint}
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={availabilitySaving}
                                            onClick={() => setAvailabilityStatus('unavailable')}
                                            className={`rounded-xl border px-4 py-3 text-left transition-all ${
                                                !isAvailable
                                                    ? 'border-amber-300 bg-amber-50/80 ring-2 ring-amber-200'
                                                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white'
                                            } ${availabilitySaving ? 'opacity-60 cursor-wait' : ''}`}
                                        >
                                            <div className="text-sm font-semibold text-slate-900">
                                                {ui.unavailable}
                                            </div>
                                            <div className="mt-0.5 text-xs text-slate-500">
                                                {ui.unavailableHint}
                                            </div>
                                        </button>
                                    </div>
                                    {availabilitySaving && (
                                        <p className="mt-2 text-xs text-slate-500">{ui.saving}</p>
                                    )}
                                    {availabilityError && (
                                        <p className="mt-2 text-xs text-red-600">{availabilityError}</p>
                                    )}
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="block text-xs text-slate-500 uppercase font-medium mb-2">{ui.status}</span>
                            <span className={`text-lg font-semibold ${profile.approved ? 'text-green-600' : 'text-yellow-600'}`}>
                                {profile.approved ? `✅ ${ui.approved}` : `⏳ ${ui.pending}`}
                            </span>
                            {!profile.approved && (
                                <p className="text-sm text-amber-800 mt-2 leading-relaxed">
                                    {ui.pendingHint}
                                </p>
                            )}
                        </div>
                        <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="block text-xs text-slate-500 uppercase font-medium mb-2">{ui.minRate}</span>
                            <span className="text-lg font-semibold text-slate-900">{(() => {
                                const derived = minRateFromPackages(
                                    packagesForViewer(profile.service_packages, profile.rate_card, profile.accounts)
                                );
                                if (derived) return formatEuro(Number(derived), lang === "en" ? "en" : "el");
                                return profile.min_rate ? formatEuroAmount(profile.min_rate, lang) : "—";
                            })()}</span>
                        </div>
                        <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                            <span className="block text-xs text-slate-500 uppercase font-medium mb-2">{ui.engagement}</span>
                            <span className="text-lg font-semibold text-slate-900">{profile.engagement_rate || '—'}</span>
                        </div>
                    </div>
                    
                                {profile.accounts && profile.accounts.length > 0 && (
                        <div>
                            <h3 className="text-sm font-semibold text-slate-700 mb-3">
                              {ui.socialChannels}
                            </h3>
                            <div className="grid md:grid-cols-2 gap-3">
                                {profile.accounts.map((acc, i) => (
                                    <div key={i} className="p-3 border border-slate-200 rounded-lg">
                                        <div className="font-medium text-slate-900">{acc.platform}</div>
                                        <div className="text-sm text-slate-600">@{acc.username}</div>
                                        {acc.followers ? (
                                            <div className="text-sm text-slate-500">{formatFollowerCompact(parseFollowerString(acc.followers))} {T("ακόλουθοι", "followers")}</div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </div>
                                )}

                                <OfficialYouTubeStatsCard
                                    lang={lang === "en" ? "en" : "el"}
                                    accounts={profile.accounts}
                                    profileAvatarUrl={profile.avatar_url}
                                    analyticsVerified={profile.analytics_verified === true}
                                    audienceMale={profile.audience_male_percent}
                                    audienceFemale={profile.audience_female_percent}
                                    audienceTopAge={profile.audience_top_age}
                                />
                                
                                <div className="pt-6 mt-2 border-t-2 border-red-100 space-y-3">
                                    <h3 className="text-sm font-semibold text-red-800 uppercase tracking-wide">{ui.dangerZone}</h3>
                                    <p className="text-xs text-slate-500 max-w-xl">
                                        {ui.dangerHint}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setDeleteAccountError(null);
                                            setShowDeleteAccountModal(true);
                                        }}
                                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors"
                                    >
                                        {ui.deleteAccount}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <Messaging
                                influencerId={profile.id}
                                influencerName={profile.display_name}
                                brandEmail={selectedProposalForMessaging?.brand_email}
                                brandName={selectedProposalForMessaging?.brand_name}
                                proposalId={selectedProposalForMessaging?.id}
                                initialConversationId={searchParams?.get('conversation')}
                                mode="influencer"
                                lang={lang}
                                onUnreadCountChange={setUnreadMessagesCount}
                            />
                        )}
                    </div>
                )}
            </div>
            
            <AnnouncementReadModal
                item={openAnnouncement}
                lang={lang}
                onClose={() => setOpenAnnouncement(null)}
            />
            {showEditModal && (
                <EditModal 
                    user={profile}
                    onClose={() => {
                        setShowEditModal(false);
                        setSocialConnectError(null);
                    }}
                    onSave={handleProfileSave}
                    lang={lang}
                    notify={notify}
                    initialSection={editSection}
                    focusSkills={editFocus === 'skills'}
                    focusPhoto={editFocus === 'photo'}
                    focusBio={editFocus === 'bio'}
                    focusAudience={editFocus === 'audience'}
                    socialConnectError={socialConnectError}
                    onDismissSocialConnectError={() => setSocialConnectError(null)}
                    onProfileReload={async () => {
                        const loaded = await loadOwnInfluencer(supabase);
                        if (loaded.ok) {
                            setProfile(loaded.profile as unknown as InfluencerData);
                        }
                    }}
                />
            )}

            {showDeleteAccountModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
                        <div className="px-6 py-5 border-b border-slate-200">
                            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{ui.deleteAccountTitle}</h2>
                        </div>
                        <div className="px-6 py-5 space-y-4">
                            <p className="text-sm text-slate-600 leading-relaxed">
                                {ui.deleteAccountBody1}
                            </p>
                            <p className="text-sm text-slate-600 leading-relaxed">
                                {ui.deleteAccountBody2}
                            </p>
                            {deleteAccountError && (
                                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                                    {deleteAccountError}
                                </p>
                            )}
                        </div>
                        <div className="px-6 py-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    if (deletingAccount) return;
                                    setShowDeleteAccountModal(false);
                                    setDeleteAccountError(null);
                                }}
                                disabled={deletingAccount}
                                className="px-4 py-2 rounded-lg font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-60"
                            >
                                {ui.deleteCancel}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteAccount}
                                disabled={deletingAccount}
                                className="px-4 py-2 rounded-lg font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-60"
                            >
                                {deletingAccount ? ui.deleting : ui.deleteConfirm}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Creator → brand review modal (deep-linked from review reminder emails) */}
            {showBrandReviewModal && brandReviewTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg relative overflow-hidden">
                        <button
                            type="button"
                            onClick={() => {
                                setShowBrandReviewModal(false);
                                setBrandReviewTarget(null);
                                setBrandReviewText('');
                                setBrandReviewRating(5);
                            }}
                            className="absolute top-3 right-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-400 hover:text-slate-600 font-bold text-xl z-10"
                            aria-label={T('Κλείσιμο', 'Close')}
                        >
                            ✕
                        </button>
                        <div className="p-5 sm:p-8">
                            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-2 pr-10">
                                {T('Αξιολόγηση επιχείρησης', 'Rate this brand')}
                            </h2>
                            <p className="text-slate-500 mb-2 text-sm">
                                {T(
                                    `Πώς πήγε η συνεργασία με την ${brandReviewTarget.brand_name};`,
                                    `How was working with ${brandReviewTarget.brand_name}?`
                                )}
                            </p>
                            <p className="text-slate-500 mb-6 text-xs leading-relaxed">
                                {T(
                                    'Οι αξιολογήσεις ανεβάζουν το προφίλ σου στις αναζητήσεις και χτίζουν εμπιστοσύνη με τα brands.',
                                    'Reviews raise your profile in search and build trust with brands.'
                                )}
                            </p>
                            <form
                                className="space-y-4"
                                onSubmit={async (e) => {
                                    e.preventDefault();
                                    if (!brandReviewRating || brandReviewRating < 1 || brandReviewRating > 5) {
                                        notify(T('Επίλεξε βαθμολογία (1-5)', 'Choose a rating (1-5)'), 'error');
                                        return;
                                    }
                                    if (!brandReviewText.trim()) {
                                        notify(T('Το κείμενο αξιολόγησης είναι υποχρεωτικό.', 'Review text is required.'), 'error');
                                        return;
                                    }
                                    setBrandReviewSubmitting(true);
                                    try {
                                        const response = await sessionFetch('/api/reviews/brand', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                                brandEmail: brandReviewTarget.brand_email,
                                                brandName: brandReviewTarget.brand_name,
                                                rating: brandReviewRating,
                                                reviewText: brandReviewText.trim(),
                                                lang,
                                            }),
                                        });
                                        const result = await response.json().catch(() => ({}));
                                        if (!response.ok || !result.success) {
                                            throw new Error(result.error || T('Αποτυχία υποβολής', 'Submit failed'));
                                        }
                                        const emailKey = (brandReviewTarget.brand_email || '').trim().toLowerCase();
                                        if (emailKey) {
                                            setReviewedBrandEmails((prev) => new Set([...prev, emailKey]));
                                        }
                                        notify(T('Η αξιολόγηση υποβλήθηκε!', 'Review submitted!'), 'success');
                                        setShowBrandReviewModal(false);
                                        setBrandReviewTarget(null);
                                        setBrandReviewText('');
                                        setBrandReviewRating(5);
                                    } catch (err: unknown) {
                                        const message = err instanceof Error ? err.message : 'Error';
                                        notify(T('Σφάλμα: ', 'Error: ') + message, 'error');
                                    } finally {
                                        setBrandReviewSubmitting(false);
                                    }
                                }}
                            >
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase mb-2">
                                        {T('Βαθμολογία', 'Rating')}
                                    </label>
                                    <div className="flex flex-wrap gap-1 sm:gap-2">
                                        {[1, 2, 3, 4, 5].map((star) => (
                                            <button
                                                key={star}
                                                type="button"
                                                onClick={() => setBrandReviewRating(star)}
                                                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-3xl transition-transform hover:scale-110 ${
                                                    star <= brandReviewRating ? 'text-amber-400' : 'text-slate-300'
                                                }`}
                                            >
                                                ★
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                                        {T('Λόγος αξιολόγησης', 'Review reason')}{' '}
                                        <span className="text-red-500 normal-case">*</span>
                                    </label>
                                    <textarea
                                        rows={4}
                                        maxLength={1000}
                                        required
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white text-slate-900 resize-none"
                                        placeholder={T('Γράψε τον λόγο της αξιολόγησης...', 'Write the reason for your review...')}
                                        value={brandReviewText}
                                        onChange={(e) => setBrandReviewText(e.target.value)}
                                    />
                                    <p className="mt-1 text-xs text-slate-400">{brandReviewText.trim().length}/1000</p>
                                </div>
                                <button
                                    type="submit"
                                    disabled={brandReviewSubmitting || !brandReviewText.trim()}
                                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-all shadow-lg disabled:opacity-50"
                                >
                                    {brandReviewSubmitting ? '…' : T('Υποβολή', 'Submit')}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Agreement Modal */}
            {showAgreementModal && selectedProposal && (
                <AgreementTerms
                    lang={lang}
                    proposalId={selectedProposal.id}
                    brandName={selectedProposal.brand_name}
                    creatorName={displayNameForLang(profile.display_name, lang)}
                    serviceType={selectedProposal.service_type}
                    budget={selectedProposal.budget}
                    counterProposalBudget={selectedProposal.counter_proposal_budget}
                    counterProposalStatus={selectedProposal.counter_proposal_status}
                    selectedExtras={selectedProposal.selected_extras}
                    publishDeadline={selectedProposal.publish_deadline}
                    accepted={agreementAccepted}
                    onAcceptedChange={setAgreementAccepted}
                    showcaseParty="influencer"
                    saving={savingAgreement}
                    draftPublishDeadline={draftAgreementDeadline}
                    onDraftPublishDeadlineChange={setDraftAgreementDeadline}
                    onCancel={() => {
                        setShowAgreementModal(false);
                        setSelectedProposal(null);
                        setAgreementAccepted(false);
                        setDraftAgreementDeadline("");
                    }}
                    onAccept={handleAcceptAgreement}
                />
            )}

            {/* Counter-Proposal Modal */}
            {showCounterProposalModal && selectedProposal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
                        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
                            <h2 className="text-lg sm:text-xl font-bold text-slate-900">{T('Υποβολή αντιπρότασης', 'Send a counter-offer')}</h2>
                            <button 
                                type="button"
                                onClick={() => {
                                    setShowCounterProposalModal(false);
                                    setSelectedProposal(null);
                                    setCounterBudget('');
                                    setCounterMessage('');
                                }}
                                aria-label={T('Κλείσιμο', 'Close')}
                                className="inline-flex min-h-11 min-w-11 items-center justify-center text-slate-400 hover:text-slate-600 text-2xl"
                            >
                                ×
                            </button>
                        </div>
                        
                        <form onSubmit={handleSubmitCounterProposal} className="p-6 space-y-6">
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                                <p className="text-sm text-blue-900 font-medium mb-2">
                                    {T('Αυτή τη στιγμή η επιχείρηση', 'Right now')} <strong>{selectedProposal.brand_name}</strong> {T('προτείνει', 'offers')}
                                </p>
                                <p className="text-sm text-blue-800">
                                    <strong>{displayServiceType(selectedProposal.service_type, lang)}</strong> • <strong>{formatEuroAmount(selectedProposal.budget, lang)}</strong>
                                </p>
                                {formatProposalExtrasLine(selectedProposal.selected_extras, lang) ? (
                                    <p className="mt-1 text-sm text-blue-800">{formatProposalExtrasLine(selectedProposal.selected_extras, lang)}</p>
                                ) : null}
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-slate-900 mb-2">
                                    {T('Προτεινόμενη τιμή (€) *', 'Proposed price (€) *')}
                                </label>
                                <input
                                    type="text"
                                    value={counterBudget}
                                    onChange={(e) => setCounterBudget(e.target.value)}
                                    placeholder={selectedProposal.budget}
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 text-slate-900"
                                    required
                                />
                                <p className="text-xs text-slate-500 mt-1">
                                    {T('Γράψε την τιμή που θεωρείς δίκαιη για αυτή τη συνεργασία.', 'Enter the price you think is fair for this collaboration.')}
                                </p>
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-slate-900 mb-2">
                                    {T('Μήνυμα (προαιρετικό)', 'Message (optional)')}
                                </label>
                                <textarea
                                    value={counterMessage}
                                    onChange={(e) => setCounterMessage(e.target.value)}
                                    placeholder={T('Εξήγησε γιατί η αντιπρόταση είναι δίκαιη...', 'Explain why the counter-offer is fair...')}
                                    rows={4}
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 resize-none text-slate-900"
                                />
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                                <p className="text-xs text-amber-800">
                                    💡 <strong>{T('Συμβουλή:', 'Tip:')}</strong> {T('Η αντιπρόταση στέλνεται με email στην επιχείρηση. Περισσότερες λεπτομέρειες μπορούν να συζητηθούν στα μηνύματα.', 'The counter-offer is emailed to the brand. You can discuss details in messages.')}
                                </p>
                            </div>

                            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowCounterProposalModal(false);
                                        setSelectedProposal(null);
                                        setCounterBudget('');
                                        setCounterMessage('');
                                    }}
                                    className="inline-flex min-h-11 items-center px-4 text-slate-700 hover:bg-slate-100 rounded-lg font-medium transition-colors"
                                >
                                    {T('Ακύρωση', 'Cancel')}
                                </button>
                                <button
                                    type="submit"
                                    disabled={!counterBudget || savingCounterProposal}
                                    className="inline-flex min-h-11 items-center px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                >
                                    {savingCounterProposal ? T('Αποστολή...', 'Sending...') : T('Αποστολή αντιπρότασης', 'Send counter-offer')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

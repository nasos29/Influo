"use client";

import { useImageCrop, COVER_CROP, COVER_HINT } from "@/components/ImageCropDialog";
import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { sessionFetch } from "@/lib/sessionFetch";
import { formatEuroAmount } from "@/lib/formatEuro";
import CreatorPhoto from "@/components/CreatorPhoto";
import ApplicantCard, { type ApplicantFull } from "@/components/ApplicantCard";
import PlatformFollowers from "@/components/PlatformFollowers";
import DmyDateField from "@/components/DmyDateField";
import { askConfirm, toastError, toastSuccess } from "@/components/Feedback";
import { CATEGORIES, categoryLabel, normalizeCategoryToken } from "@/lib/categories";
import { mergeApplicantProfile } from "@/lib/applicantProfile";
import { findContactInfo, filterWorkLinks } from "@/lib/contactFilter";
import CampaignCard from "@/components/CampaignCard";
import { clearSessionKeys, useBackGesture } from "@/lib/useFormPersistence";
import CampaignAiWizard, { type SiteBrandInfo } from "@/components/CampaignAiWizard";
import CampaignCover from "@/components/CampaignCover";
import CoverGalleryModal from "@/components/CoverGalleryModal";
import { formatFollowerCompact, parseFollowerString } from "@/lib/parseFollowers";
import { formatFollowerCount } from "@/lib/platformStats";
import { prepareCampaignCover } from "@/lib/prepareCampaignCover";
import { displayNameForLang } from "@/lib/greeklish";
import { SECTION_TITLE_CLASS } from "@/lib/sectionTitle";
import { formatDate } from "@/lib/formatDateTime";
import { isTimeoutError, withTimeout } from "@/lib/withTimeout";
import { campaignServiceType } from "@/lib/campaignServiceLabel";
import { campaignDateBounds, DATE_RANGE_MSG } from "@/lib/campaignDateRange";
import { pendingAppsSlaLabel } from "@/lib/campaignPendingApps";
import { responseText } from "@/lib/bilingualError";
import { campaignField } from "@/lib/campaignLocalized";
import {
  APPLICATION_WINDOW_DAYS,
  deadlineFromOpenedAt,
  inferApplicationWindowDays,
  type ApplicationWindowDays,
} from "@/lib/campaignLifecycle";
import DealCancelDialog from "@/components/DealCancelDialog";
import { canCancelCampaignDeal } from "@/lib/campaignDealCancelEligibility";
import { cancelledByDisplay } from "@/lib/dealCancelEligibility";
import {
  SLOT_PRESETS,
  applySlotsSelectChange,
  slotsCustomFromStored,
  slotsSelectValue,
} from "@/lib/campaignSlotsSelect";

const CONTACT_BLOCKED: { el: string; en: string } = {
  el: "Για την ασφάλειά σας δεν επιτρέπονται links, email ή τηλέφωνα. Η επικοινωνία γίνεται μέσα από το Influo.",
  en: "For your safety, links, emails and phone numbers aren't allowed. Communication happens inside Influo.",
};

const PLATFORMS = [
  { id: "instagram", el: "Instagram", en: "Instagram" },
  { id: "tiktok", el: "TikTok", en: "TikTok" },
  { id: "youtube", el: "YouTube", en: "YouTube" },
] as const;
// Legacy: Facebook is no longer offered for new campaigns; old campaigns that have it keep it.
const LEGACY_PLATFORMS = [{ id: "facebook", el: "Facebook", en: "Facebook" }] as const;

export type BrandCampaignRow = {
  id: string;
  brand_id: string;
  title: string;
  title_en?: string | null;
  description: string;
  description_en?: string | null;
  budget: number;
  category: string | null;
  deliverables: string | null;
  deliverables_en?: string | null;
  status: "draft" | "open" | "closed";
  deadline: string | null;
  created_at: string;
  opened_at?: string | null;
  updated_at: string;
  platforms?: string[] | null;
  min_followers?: number | null;
  required_gender?: string | null;
  min_engagement_rate?: number | null;
  max_engagement_rate?: number | null;
  location?: string | null;
  starts_on?: string | null;
  compensation_type?: "money" | "product" | "both" | null;
  cover_url?: string | null;
  slots?: number | null;
  requires_presence?: boolean | null;
};

type InfluencerBits = {
  display_name: string;
  avatar_url: string | null;
  profile_slug?: string | null;
  category?: string | null;
  accounts?: unknown;
  engagement_rate?: unknown;
  min_rate?: string | null;
} | null;

type ApplicationRow = {
  id: string;
  campaign_id: string;
  influencer_id: string;
  message: string | null;
  status: string;
  created_at: string;
  proposed_price?: number | null;
  work_links?: string | null;
  deliverable_url?: string | null;
  deliverable_note?: string | null;
  deliverable_status?: string | null;
  deliverable_review_note?: string | null;
  deliverable_seen_at?: string | null;
  brand_showcase_consent?: boolean | null;
  delivery_confirmed_at?: string | null;
  auto_completed_at?: string | null;
  cancelled_by?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  initiated_by?: string | null;
  influencers: InfluencerBits;
  profile?: ApplicantFull | null;
};

let inviteColumnSupported: boolean | null = null;

async function attachInitiatedBy(apps: ApplicationRow[]) {
  if (!apps.length || inviteColumnSupported === false) return;
  const { data, error } = await supabase
    .from("campaign_applications")
    .select("id, initiated_by")
    .in(
      "id",
      apps.map((app) => app.id)
    );
  if (error) {
    if (/initiated_by|schema cache|column/i.test(error.message)) inviteColumnSupported = false;
    return;
  }
  inviteColumnSupported = true;
  const byId = new Map((data || []).map((row) => [String(row.id), (row as { initiated_by?: string | null }).initiated_by]));
  for (const app of apps) app.initiated_by = byId.get(app.id) ?? null;
}

type InviteMatch = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  profile_slug: string | null;
  categories: string[];
  accounts: unknown;
  score: number;
  reasons: string[];
};

type LangPair = { el: string; en: string };

function publishFollowUp(campaignId: string, _token: string, onMatches: (matches: InviteMatch[]) => void): Promise<void> {
  // Publish notifications run server-side in /api/campaigns/save (durable DB dedupe).
  // Do not call /api/push/campaign-published from the client (Q3 — was a duplicate path).
  const matches = sessionFetch(`/api/campaigns/matches?campaignId=${encodeURIComponent(campaignId)}`, {
    signal: AbortSignal.timeout(12000),
  })
    .then(async (matchRes) => {
      if (!matchRes.ok) return;
      const body = await matchRes.json();
      onMatches(Array.isArray(body.matches) ? body.matches : []);
    })
    .catch((err) => {
      console.error("[campaign publish] matches", err);
    });
  return matches.then(() => undefined);
}

function langPack<K extends string>(rows: Record<K, LangPair>) {
  const pack = { el: {} as Record<K, string>, en: {} as Record<K, string> };
  for (const key of Object.keys(rows) as K[]) {
    pack.el[key] = rows[key].el;
    pack.en[key] = rows[key].en;
  }
  return pack;
}

function applicationWindowHelp(lang: "el" | "en"): string {
  return lang === "el"
    ? "Οι αιτήσεις κλείνουν αυτόματα μετά από τόσες ημέρες από τη στιγμή που η καμπάνια ανοίγει δημόσια (ή ξανανοίγει)."
    : "Applications close automatically this many days after the campaign is opened publicly (or reopened).";
}

const extra = langPack({
  required: { el: "υποχρεωτικό", en: "required" },
  form_platforms: { el: "Πλατφόρμες", en: "Platforms" },
  form_min_followers: { el: "Ελάχιστοι ακόλουθοι", en: "Minimum followers" },
  form_creator_gender: { el: "Φύλο creator (προαιρ.)", en: "Creator gender (optional)" },
  form_er_range: { el: "Engagement rate % (ελάχ. – μέγ.)", en: "Engagement rate % (min – max)" },
  form_location: { el: "Περιοχή", en: "Area" },
  form_start: { el: "Ημερομηνία έναρξης", en: "Start date" },
  form_compensation: { el: "Αμοιβή", en: "Compensation" },
  comp_money: { el: "Χρήματα", en: "Money" },
  comp_product: { el: "Προϊόν", en: "Product" },
  comp_both: { el: "Χρήματα και προϊόν", en: "Money and product" },
  date_order: { el: "Μορφή ηη/μμ/εεεε, π.χ. 15/11/2026.", en: "Format dd/mm/yyyy, e.g. 15/11/2026." },
  contact_hint: {
    el: "Για την ασφάλειά σας δεν επιτρέπονται links, email ή τηλέφωνα. Η επικοινωνία γίνεται μέσα από το Influo.",
    en: "For your safety, links, emails and phone numbers aren't allowed. Communication happens inside Influo.",
  },
  draft_saved: { el: "Αποθηκεύτηκε ως πρόχειρο. Το βλέπει μόνο η επιχείρησή σας. Μπορείτε να κάνετε αλλαγές και μετά την αποθήκευση.", en: "Saved as a draft. Only your company can see it. You can still make changes after saving." },
  saved: { el: "Η καμπάνια αποθηκεύτηκε. Μπορείτε να κάνετε αλλαγές και μετά την αποθήκευση.", en: "Campaign saved. You can still make changes after saving." },
  publish_title: { el: "Δημοσίευση", en: "Publish" },
  publish_body: {
    el: "Η καμπάνια θα είναι ορατή σε εγκεκριμένους influencers και στη δημόσια σελίδα καμπανιών. Συνέχεια;",
    en: "Approved influencers and anyone with the public link will be able to see this campaign. Continue?",
  },
  publish_ok: { el: "Δημοσίευση", en: "Publish" },
  published: { el: "Η καμπάνια είναι πλέον ανοιχτή.", en: "The campaign is now open." },
  delete_title: { el: "Διαγραφή καμπάνιας", en: "Delete campaign" },
  delete_plain: { el: "Να διαγραφεί αυτή η καμπάνια;", en: "Delete this campaign?" },
  delete_with_apps: {
    el: "Υπάρχουν αιτήσεις. Οι creators θα ενημερωθούν ότι η καμπάνια αφαιρέθηκε και οι αιτήσεις τους δεν θα είναι πλέον ενεργές.",
    en: "This campaign has applications. Creators will be told it was removed and their applications will no longer be active.",
  },
  deleted: { el: "Η καμπάνια διαγράφηκε.", en: "Campaign deleted." },
  status_updated: { el: "Η κατάσταση της αίτησης ενημερώθηκε.", en: "Application status updated." },
  accepted: { el: "Η αίτηση έγινε αποδεκτή. Άνοιξε η συνομιλία και δημιουργήθηκε συμφωνία.", en: "Application accepted. A message thread and an agreement were opened." },
  unverified_card_title: { el: "Επαλήθευση σε αναμονή", en: "Verification pending" },
  unverified_card_body: {
    el: "Μπορείτε να ετοιμάσετε καμπάνιες ως Πρόχειρο. Η δημοσίευση (Ανοιχτή) ξεκλειδώνει μετά την έγκριση, συνήθως εντός 1–2 εργάσιμων ημερών.",
    en: "You can prepare campaigns as drafts. Publishing (Open) unlocks after approval, usually within 1–2 business days.",
  },
  verified_card_title: { el: "Η επιχείρηση είναι επαληθευμένη", en: "Your company is verified" },
  verified_card_body: { el: "Μπορείτε να δημοσιεύετε καμπάνιες δημόσια.", en: "You can publish campaigns publicly." },
  open_locked: { el: "Η κατάσταση «Ανοιχτή» είναι διαθέσιμη μετά την επαλήθευση.", en: "Open status is available after verification." },
  migration: { el: "Χρειάζεται το docs/CAMPAIGN_WORKFLOW_2026.sql στο Supabase για τα νέα πεδία.", en: "Run docs/CAMPAIGN_WORKFLOW_2026.sql in Supabase for the new fields." },
  public_page: { el: "Δημόσια σελίδα ↗", en: "Public page ↗" },
  card_start: { el: "Έναρξη", en: "Starts" },
  accept: { el: "Αποδοχή", en: "Accept" },
  profile: { el: "Προφίλ", en: "Profile" },
  rate: { el: "Ελάχιστη τιμή", en: "Min rate" },
  proposed: { el: "Προτεινόμενη τιμή", en: "Proposed price" },
  work: { el: "Δείγματα", en: "Past work" },
  invites_title: { el: "Προτάσεις για πρόσκληση", en: "Creators to invite" },
  invites_body: { el: "Εγκεκριμένοι creators που ταιριάζουν με την καμπάνια. Η πρόσκληση στέλνει πρόταση συνεργασίας.", en: "Approved creators who fit this campaign. Invite sends a collaboration proposal." },
  invite: { el: "Πρόσκληση", en: "Invite" },
  invited: { el: "Η πρόσκληση στάλθηκε.", en: "Invite sent." },
  followers: { el: "Ακόλουθοι", en: "Followers" },
  engagement: { el: "Engagement", en: "Engagement" },
  cancel: { el: "Ακύρωση", en: "Cancel" },
});

const txt = langPack({
  title: { el: "Καμπάνιες", en: "Campaigns" },
  subtitle: { el: "Δημοσιεύστε καμπάνια με τίτλο, περιγραφή και budget — οι influencers κάνουν αίτηση ενδιαφέροντος.", en: "Publish a campaign with title, description and budget — influencers can apply." },
  new: { el: "Νέα καμπάνια", en: "New campaign" },
  edit: { el: "Επεξεργασία", en: "Edit" },
  save: { el: "Αποθήκευση", en: "Save" },
  cancel: { el: "Ακύρωση", en: "Cancel" },
  delete: { el: "Διαγραφή", en: "Delete" },
  list_title: { el: "Οι καμπάνιες σας", en: "Your campaigns" },
  empty: { el: "Δεν έχετε καμπάνια ακόμα. Δημιουργήστε μία για να λάβετε αιτήσεις από influencers.", en: "No campaigns yet. Create one to receive applications from influencers." },
  empty_cta: { el: "Δημιούργησε την πρώτη σου καμπάνια", en: "Create your first campaign" },
  form_title: { el: "Τίτλος", en: "Title" },
  form_desc: { el: "Περιγραφή", en: "Description" },
  form_budget: { el: "Budget ανά creator (€)", en: "Budget per creator (€)" },
  form_category: { el: "Κατηγορία", en: "Category" },
  form_deliverables: { el: "Παράδοση / deliverables (προαιρετικό)", en: "Deliverables (optional)" },
  form_app_window: { el: "Παράθυρο αιτήσεων", en: "Application window" },
  form_status: { el: "Κατάσταση", en: "Status" },
  status_draft: { el: "Πρόχειρο", en: "Draft" },
  status_open: { el: "Ανοιχτή (δημόσια)", en: "Open (public)" },
  status_closed: { el: "Κλειστή", en: "Closed" },
  applications: { el: "Αιτήσεις", en: "Applications" },
  no_apps: { el: "Καμία αίτηση ακόμα.", en: "No applications yet." },
  app_status: { el: "Κατάσταση αίτησης", en: "Application status" },
  app_pending: { el: "Εκκρεμεί", en: "Pending" },
  app_shortlisted: { el: "Σε λίστα", en: "Shortlisted" },
  app_rejected: { el: "Απόρριψη", en: "Rejected" },
  app_withdrawn: { el: "Αποσύρθηκε", en: "Withdrawn" },
  app_accepted: { el: "Αποδεκτή", en: "Accepted" },
  applications_heading: { el: "Αιτήσεις", en: "Applications" },
  influencer: { el: "Influencer", en: "Influencer" },
  message: { el: "Μήνυμα", en: "Message" },
  btn_chat: { el: "Μήνυμα", en: "Message" },
  deliverable: { el: "Παράδοση", en: "Deliverable" },
  deliverable_none: { el: "—", en: "—" },
  deliverable_submitted: { el: "Υποβλήθηκε", en: "Submitted" },
  deliverable_approved: { el: "Εγκρίθηκε", en: "Approved" },
  deliverable_changes: { el: "Αλλαγές", en: "Changes requested" },
  view_deliverable: { el: "Άνοιγμα παράδοσης", en: "Open deliverable" },
  hide_deliverable: { el: "Κλείσιμο παράδοσης", en: "Hide deliverable" },
  deliverable_note_label: { el: "Σημείωση", en: "Note" },
  approve_deliverable: { el: "Έγκριση", en: "Approve" },
  request_changes: { el: "Ζήτα αλλαγές", en: "Request changes" },
  review_note_ph: { el: "Σχόλιο για αλλαγές…", en: "Note for changes…" },
  table_missing: {
    el: "Η λειτουργία καμπανιών δεν είναι ενεργή στη βάση. Εκτελέστε το αρχείο docs/BRAND_CAMPAIGNS_SCHEMA.sql στο Supabase.",
    en: "Campaigns are not enabled in the database. Run docs/BRAND_CAMPAIGNS_SCHEMA.sql in Supabase.",
  },
});

const wiz = langPack({
  step_of: { el: "Βήμα", en: "Step" },
  step1: { el: "Βασικά", en: "Basics" },
  step2: { el: "Παραδοτέα", en: "Deliverables" },
  step3: { el: "Στόχευση", en: "Targeting" },
  step4: { el: "Αμοιβή & έλεγχος", en: "Budget & review" },
  next: { el: "Επόμενο", en: "Next" },
  back: { el: "Πίσω", en: "Back" },
  cover_label: { el: "Εικόνα καμπάνιας (προαιρετικό)", en: "Campaign image (optional)" },
  cover_hint: {
    el: "Οι καμπάνιες με εικόνα παίρνουν περισσότερες αιτήσεις",
    en: "Campaigns with an image get more applications",
  },
  cover_choose: { el: "Επιλογή εικόνας", en: "Choose image" },
  cover_change: { el: "Αλλαγή", en: "Change" },
  cover_remove: { el: "Αφαίρεση", en: "Remove" },
  cover_uploading: { el: "Ανέβασμα…", en: "Uploading…" },
  cover_error: { el: "Δεν ήταν δυνατό το ανέβασμα της εικόνας. Δοκιμάστε άλλη εικόνα.", en: "Could not upload the image. Try a different one." },
  cover_not_image: { el: "Επιλέξτε αρχείο εικόνας (JPG, PNG ή WebP).", en: "Choose an image file (JPG, PNG or WebP)." },
  chips_label: { el: "Τι πρέπει να παραδώσει ο creator", en: "What the creator should deliver" },
  chips_hint: { el: "Πατήστε σε ένα είδος και ορίστε πόσα χρειάζεστε.", en: "Tap a type and set how many you need." },
  other_deliverables: { el: "Άλλα παραδοτέα / σημειώσεις (προαιρετικό)", en: "Other deliverables / notes (optional)" },
  review: { el: "Έλεγχος πριν την αποθήκευση", en: "Review before saving" },
  review_none: { el: "—", en: "—" },
  deliverables_short: { el: "Παραδοτέα", en: "Deliverables" },
});

const DELIVERABLE_CHIPS = [
  { id: "reel", platform: "instagram", el: "Reel", en: "Reel", one: "Reel", many: "Reels" },
  { id: "story", platform: "instagram", el: "Story", en: "Story", one: "Story", many: "Stories" },
  { id: "post", platform: "instagram", el: "Post", en: "Post", one: "Post", many: "Posts" },
  { id: "tiktok", platform: "tiktok", el: "TikTok", en: "TikTok", one: "TikTok", many: "TikToks" },
  { id: "youtube", platform: "youtube", el: "YouTube", en: "YouTube", one: "YouTube", many: "YouTube" },
] as const;

const CHIP_PARSE = /^(\d{1,2})\s*[x×]?\s*(reels?|stor(?:y|ies)|posts?|tiktoks?|youtubes?)$/i;

function chipIdFromWord(word: string): string | null {
  const w = word.toLowerCase();
  if (w.startsWith("reel")) return "reel";
  if (w.startsWith("stor")) return "story";
  if (w.startsWith("post")) return "post";
  if (w.startsWith("tiktok")) return "tiktok";
  if (w.startsWith("youtube")) return "youtube";
  return null;
}

/** Split a stored deliverables string into chip counts + leftover free text (round-trips with buildDeliverables). */
function parseDeliverables(raw: string | null | undefined): { chips: Record<string, number>; rest: string } {
  const chips: Record<string, number> = {};
  const rest: string[] = [];
  const parts = (raw || "").split(/[\n,;+]+/).map((s) => s.trim()).filter(Boolean);
  let parsedAny = false;
  for (const part of parts) {
    const m = CHIP_PARSE.exec(part);
    const id = m ? chipIdFromWord(m[2]) : null;
    if (m && id) {
      chips[id] = (chips[id] || 0) + parseInt(m[1], 10);
      parsedAny = true;
    } else {
      rest.push(part);
    }
  }
  if (!parsedAny) return { chips: {}, rest: raw || "" };
  return { chips, rest: rest.join(", ") };
}

function buildDeliverables(chips: Record<string, number>, rest: string): string {
  const parts: string[] = [];
  for (const chip of DELIVERABLE_CHIPS) {
    const n = chips[chip.id] || 0;
    if (n > 0) parts.push(`${n} ${n === 1 ? chip.one : chip.many}`);
  }
  const free = rest.trim();
  if (free) parts.push(free);
  return parts.join(", ");
}

const emptyForm = () => ({
  title: "",
  description: "",
  budget: "",
  category: "",
  deliverables: "",
  application_window_days: 7 as ApplicationWindowDays,
  starts_on: "",
  location: "",
  min_followers: "",
  required_gender: "" as "" | "Female" | "Male" | "AI",
  min_engagement_rate: "",
  max_engagement_rate: "",
  platforms: [] as string[],
  cover_url: "",
  chips: {} as Record<string, number>,
  compensation_type: "" as "" | "money" | "product" | "both",
  status: "draft" as "draft" | "open" | "closed",
  /** "" = Χωρίς όριο (no limit). */
  slots: "",
  requires_presence: false,
});

type CampaignForm = ReturnType<typeof emptyForm>;
type FieldKey = "title" | "description" | "category" | "location" | "platforms" | "deliverables" | "compensation_type" | "budget" | "starts_on" | "application_window_days" | "slots" | "status";

const DRAFT_KEY = (brandId: string) => `influo:campaign-draft:${brandId}`;

/** Ready packages that prefill the form (no AI cost). */
const TEMPLATES: Array<{ id: string; el: string; en: string; hint: string; fill: Partial<CampaignForm> }> = [
  {
    id: "launch",
    el: "Launch προϊόντος",
    en: "Product launch",
    hint: "Reels + Stories για νέο προϊόν",
    fill: {
      title: "Launch νέου προϊόντος",
      description:
        "Λανσάρουμε νέο προϊόν και αναζητούμε creators για να το παρουσιάσουν αυθεντικά στο κοινό τους. Θα λάβετε το προϊόν, θα το δοκιμάσετε και θα μοιραστείτε την εμπειρία σας με ειλικρινή τρόπο.",
      chips: { reel: 1, story: 3 },
      platforms: ["instagram"],
      compensation_type: "both",
      slots: "5",
    },
  },
  {
    id: "local",
    el: "Reels, Stories & Post",
    en: "Reels, Stories & Post",
    hint: "Εξ αποστάσεως ή με παρουσία στον χώρο",
    fill: {
      title: "Reels, Stories & Post για το brand μας",
      description:
        "Αναζητούμε creators για Reels, Stories και Post που παρουσιάζουν τα προϊόντα ή τις υπηρεσίες μας στο κοινό τους. Η δημιουργία μπορεί να γίνει εξ αποστάσεως (αποστέλλουμε το προϊόν) ή με παρουσία στον χώρο μας.",
      chips: { story: 3, reel: 1, post: 1 },
      deliverables: "Tag & mention του brand σε όλα, link στα Stories, δικαίωμα επαναδημοσίευσης στα κανάλια του brand",
      platforms: ["instagram"],
      compensation_type: "both",
      slots: "3",
    },
  },
  {
    id: "ugc",
    el: "UGC βίντεο",
    en: "UGC video",
    hint: "Βίντεο για χρήση στα δικά σας κανάλια",
    fill: {
      title: "UGC βίντεο για το brand μας",
      description:
        "Ζητάμε σύντομα, αυθεντικά βίντεο (UGC) με το προϊόν μας, για χρήση στα κανάλια και στις διαφημίσεις του brand. Δεν απαιτείται δημοσίευση στο προφίλ σας.",
      chips: { tiktok: 2 },
      platforms: ["tiktok", "instagram"],
      deliverables: "Παράδοση αρχείων βίντεο κάθετου κάδρου (9:16)",
      compensation_type: "money",
      slots: "3",
    },
  },
  {
    id: "event",
    el: "Event",
    en: "Event",
    hint: "Κάλυψη εκδήλωσης με παρουσία",
    fill: {
      title: "Κάλυψη εκδήλωσης",
      description:
        "Διοργανώνουμε εκδήλωση και αναζητούμε creators να παρευρεθούν και να την καλύψουν ζωντανά με Stories και ένα Reel μετά την εκδήλωση.",
      chips: { story: 4, reel: 1 },
      platforms: ["instagram"],
      compensation_type: "both",
      slots: "4",
    },
  },
];

function inputCls(error?: string | null): string {
  return `w-full px-3 py-2 border rounded-lg text-slate-900 ${error ? "border-red-500 focus:outline-red-500" : "border-slate-300"}`;
}

function FieldError({ msg }: { msg?: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="text-xs text-red-600 mt-1">
      {msg}
    </p>
  );
}

function ymd(value: string | null | undefined): string {
  if (!value) return "";
  return value.slice(0, 10);
}

type ReachCreator = { id: string; display_name: string; avatar_url: string | null; profile_slug: string | null; accounts: Array<{ platform: string; followers: number; avg_views: number }> };

function compactNum(n: number): string {
  return formatFollowerCompact(n);
}

const PLATFORM_SHORT: Record<string, string> = { instagram: "IG", tiktok: "TikTok", youtube: "YouTube", facebook: "FB" };

function fmtPeople(n: number): string {
  return n.toLocaleString("el-GR");
}

/** Estimated reach from the creators we would recommend for this draft (server side, nothing saved). */
function ReachEstimate({ lang, form }: { lang: string; form: CampaignForm }) {
  const [state, setState] = useState<{ low: number; high: number; views_low?: number; views_high?: number; creators: number; requested?: number; defaulted?: boolean; followers_min?: number; followers_max?: number; followers_avg?: number; platforms?: Record<string, number> } | null | "loading">("loading");
  const key = JSON.stringify([form.chips, form.slots, form.min_followers, form.location, form.requires_presence, form.category]);
  useEffect(() => {
    let cancelled = false;
    setState("loading");
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) { if (!cancelled) setState(null); return; }
        const res = await fetch("/api/campaigns/reach-estimate", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ chips: form.chips, slots: form.slots, min_followers: form.min_followers, location: form.location, requires_presence: form.requires_presence, category: form.category, title: form.title, description: form.description }),
        });
        const body = res.ok ? await res.json() : null;
        if (!cancelled) setState(body?.estimate || null);
      } catch {
        if (!cancelled) setState(null);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (state === null) return null;
  const el = lang === "el";
  const plats = state !== "loading" && state.platforms ? Object.entries(state.platforms).sort((x, y) => y[1] - x[1]) : [];
  return (
    <div className="mt-4 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-violet-50 p-4 sm:p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-blue-700">{el ? "Εκτιμώμενες προβολές" : "Estimated views"}</p>
      <p className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">
        {state === "loading" ? "…" : `~${fmtPeople(state.views_low || state.low)}–${fmtPeople(state.views_high || state.high)}`}
      </p>
      {state !== "loading" && (
        <>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex -space-x-2" aria-hidden>
              {Array.from({ length: Math.min(4, state.creators) }).map((_, i) => (
                <span key={i} className="h-8 w-8 rounded-full ring-2 ring-white bg-gradient-to-br from-slate-300 to-slate-400 blur-[1px]" />
              ))}
            </div>
            <p className="text-sm font-medium text-slate-800">
              {el
                ? `${state.creators} ${state.creators === 1 ? "creator ταιριάζει" : "creators ταιριάζουν"} με την καμπάνιά σας`
                : `${state.creators} creator${state.creators === 1 ? "" : "s"} match your campaign`}
            </p>
          </div>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
            <div className="rounded-lg bg-white/80 border border-slate-100 px-3 py-2">
              <dt className="text-xs text-slate-500">{el ? "Ακόλουθοι ανά creator" : "Followers per creator"}</dt>
              <dd className="font-semibold text-slate-900">{state.followers_max ? `${compactNum(state.followers_min || 0)}–${compactNum(state.followers_max)}` : "—"}</dd>
            </div>
            <div className="rounded-lg bg-white/80 border border-slate-100 px-3 py-2">
              <dt className="text-xs text-slate-500">{el ? "Μέσος όρος ακολούθων" : "Average followers"}</dt>
              <dd className="font-semibold text-slate-900">{state.followers_avg ? compactNum(state.followers_avg) : "—"}</dd>
            </div>
            <div className="rounded-lg bg-white/80 border border-slate-100 px-3 py-2">
              <dt className="text-xs text-slate-500">{el ? "Πλατφόρμες" : "Platforms"}</dt>
              <dd className="font-semibold text-slate-900">{plats.length ? plats.map(([p, n]) => `${PLATFORM_SHORT[p] || p} ${n}`).join(" · ") : "—"}</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-500 mt-3">
            {el
              ? `${state.defaulted ? `Δεν έχετε ορίσει θέσεις, οπότε η εκτίμηση γίνεται με βάση ${state.creators} creators. ` : ""}Η εκτίμηση βασίζεται στους ακολούθους και τις μέσες προβολές των creators που ταιριάζουν, με τυπικά ποσοστά ανά πλατφόρμα, και αλλάζει με τα παραδοτέα και τις θέσεις. Δεν είναι εγγύηση. Τους συγκεκριμένους creators τους βλέπετε μετά τη δημοσίευση, στο βήμα της πρόσκλησης.`
              : `${state.defaulted ? `No spots set, so the estimate is based on ${state.creators} creators. ` : ""}Based on followers and average views of matching creators, using typical ratios per platform; it changes with deliverables and spots. Not a guarantee. You see the specific creators after publishing, in the invite step.`}
          </p>
        </>
      )}
    </div>
  );
}

export default function BrandCampaignsSection({
  brandId,
  lang,
  brandVerified,
  pendingApplicationsCount = 0,
  pendingApplicationsOldestDays = 0,
  focusApplications = 0,
  focusApplicationId = null,
  focusDeliverable = false,
  onApplicationsUpdated,
  onOpenInfluencerMessage,
  startNew = false,
}: {
  brandId: string;
  lang: "el" | "en";
  brandVerified: boolean;
  pendingApplicationsCount?: number;
  /** Age in days of the oldest pending application (SLA banner). */
  pendingApplicationsOldestDays?: number;
  focusApplications?: number;
  /** Deep-link from chat tip: open this application’s deliverable. */
  focusApplicationId?: string | null;
  focusDeliverable?: boolean;
  onApplicationsUpdated?: () => void;
  onOpenInfluencerMessage?: (p: { influencerId: string; displayName: string; conversationId?: string | null }) => void;
  /** Opens the existing create form once, from /brand/dashboard?tab=campaigns&new=1. */
  startNew?: boolean;
}) {
  const t = txt[lang];
  const x = extra[lang];
  const wz = wiz[lang];
  const stepLabels =
    lang === "el" ? ["Βασικά", "Παραδοτέα & αμοιβή", "Προεπισκόπηση"] : ["Basics", "Deliverables & budget", "Preview"];
  const [rows, setRows] = useState<BrandCampaignRow[]>([]);
  const [appCounts, setAppCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"campaigns" | "applications">("campaigns");
  const [appsPanelLoading, setAppsPanelLoading] = useState(false);
  const [appsPanelError, setAppsPanelError] = useState<string | null>(null);
  const [schemaError, setSchemaError] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [appsByCampaign, setAppsByCampaign] = useState<Record<string, ApplicationRow[]>>({});
  const [loadingApps, setLoadingApps] = useState<string | null>(null);
  const [editing, setEditing] = useState<BrandCampaignRow | "new" | null>(null);
  /** Explicit custom slots mode so typing a preset number (e.g. 5) does not collapse the input. */
  const [slotsCustom, setSlotsCustom] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [form, setForm] = useState(emptyForm);
  const [contactFieldErrors, setContactFieldErrors] = useState<Partial<Record<"title" | "description" | "deliverables" | "location", string>>>({});
  const [invites, setInvites] = useState<InviteMatch[]>([]);
  const [inviteCampaignId, setInviteCampaignId] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  /** Application id while accept/reject/shortlist is in flight (blocks double submit). */
  const [decidingAppId, setDecidingAppId] = useState<string | null>(null);
  const [appSort, setAppSort] = useState<"new" | "price" | "followers" | "status" | "er" | "rating">("status");
  const [rejectingRestId, setRejectingRestId] = useState<string | null>(null);
  const [cancelApplication, setCancelApplication] = useState<ApplicationRow | null>(null);
  const [cancelApplicationSaving, setCancelApplicationSaving] = useState(false);
  /** Brand showcase consent at deliverable approval (default on unless stored === false). */
  const [approveShowcaseByApp, setApproveShowcaseByApp] = useState<Record<string, boolean>>({});
  /** Application ids whose deliverable details are expanded (marks seen on open). */
  const [openDeliverableIds, setOpenDeliverableIds] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState(1);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [draftRestored, setDraftRestored] = useState(false);
  const [slotsById, setSlotsById] = useState<Record<string, number | null>>({});
  const [aiOpen, setAiOpen] = useState(false);
  /** Logo/colors read from the brand site (preview only; not stored). */
  const [siteBrand, setSiteBrand] = useState<SiteBrandInfo>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  // Own brand name/logo for the card badge (dashboard rows are loaded without the brands join).
  const [ownBrand, setOwnBrand] = useState<{ brand_name: string | null; logo_url: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.resolve(supabase.from("brands").select("brand_name, logo_url").eq("id", brandId).maybeSingle()).then(({ data }) => {
      if (alive && data) setOwnBrand(data as { brand_name: string | null; logo_url: string | null });
    });
    return () => {
      alive = false;
    };
  }, [brandId]);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setSchemaError(false);
    setLoadError(null);
    const baseColumns =
      "id, brand_id, title, title_en, description, description_en, budget, category, deliverables, deliverables_en, status, deadline, created_at, opened_at, updated_at, platforms, min_followers, location, starts_on, compensation_type, requires_presence";
    const fetchRows = (columns: string) =>
      supabase
        .from("brand_campaigns")
        .select(columns)
        .eq("brand_id", brandId)
        .order("created_at", { ascending: false });
    let data: unknown;
    let error: { code?: string; message?: string } | null = null;
    try {
      const first = await withTimeout(
        Promise.resolve(fetchRows(`${baseColumns}, cover_url`)) as Promise<{
          data: unknown;
          error: { code?: string; message?: string } | null;
        }>,
        20000
      );
      data = first.data;
      error = first.error;
    } catch (err) {
      setLoadError(
        isTimeoutError(err)
          ? (lang === "el" ? "Η φόρτωση άργησε." : "Loading took too long.")
          : (lang === "el" ? "Οι καμπάνιες δεν φορτώθηκαν." : "Campaigns could not be loaded.")
      );
      setRows([]);
      setLoading(false);
      return;
    }
    // Newer optional columns may be missing on older DBs: retry without them.
    if (error && /title_en|description_en|deliverables_en/i.test(error.message || "")) {
      const legacy =
        "id, brand_id, title, description, budget, category, deliverables, status, deadline, created_at, opened_at, updated_at, platforms, min_followers, location, starts_on, compensation_type, requires_presence";
      ({ data, error } = await fetchRows(`${legacy}, cover_url`));
      if (error && /cover_url/i.test(error.message || "")) {
        ({ data, error } = await fetchRows(legacy));
      }
    }
    // cover_url column not migrated yet (docs/ADD_CAMPAIGN_COVER_URL.sql): retry without it.
    if (error && /cover_url/i.test(error.message || "")) {
      ({ data, error } = await fetchRows(baseColumns));
    }
    if (error) {
      if (error.code === "42P01" || error.message?.includes("brand_campaigns")) setSchemaError(true);
      else {
        setLoadError(lang === "el" ? "Οι καμπάνιες δεν φορτώθηκαν." : "Campaigns could not be loaded.");
      }
      console.error(error);
      setRows([]);
      setLoading(false);
      return;
    }
    const list = (data as unknown as BrandCampaignRow[]) || [];
    const counts: Record<string, number> = {};
    for (const row of list) counts[row.id] = 0;
    if (list.length) {
      const apps = await supabase
        .from("campaign_applications")
        .select("campaign_id, status")
        .in("campaign_id", list.map((row) => row.id));
      if (!apps.error && apps.data) {
        for (const app of apps.data) {
          if (app.status === "withdrawn") continue;
          const campaignId = String(app.campaign_id);
          counts[campaignId] = (counts[campaignId] || 0) + 1;
        }
      }
    }
    setRows(list);
    setAppCounts(counts);
    setLoading(false);
  }, [brandId, lang]);

  useEffect(() => {
    load();
  }, [load]);

  const loadApplications = useCallback(async (campaignId: string) => {
    setLoadingApps(campaignId);
    let apps: ApplicationRow[] = [];
    try {
      // Service-role list for the owning brand — avoids browser RLS/embed false empties.
      const listRes = await sessionFetch(
        `/api/campaigns/applications?campaignId=${encodeURIComponent(campaignId)}`
      );
      if (listRes.ok) {
        const body = (await listRes.json()) as { applications?: ApplicationRow[] };
        apps = (Array.isArray(body.applications) ? body.applications : []).map((row) => ({
          ...row,
          influencers: row.influencers ?? null,
        }));
      } else {
        console.error("[BrandCampaigns] applications API", listRes.status);
        // Fallback: plain client select (no influencers embed — column grants break embeds).
        const plain = await supabase
          .from("campaign_applications")
          .select(
            `id, campaign_id, influencer_id, message, status, created_at, proposed_price, work_links,
             deliverable_url, deliverable_note, deliverable_status, deliverable_review_note, brand_showcase_consent, initiated_by`
          )
          .eq("campaign_id", campaignId)
          .order("created_at", { ascending: false });
        if (plain.error && /column|schema cache|initiated_by/i.test(plain.error.message)) {
          const basic = await supabase
            .from("campaign_applications")
            .select(
              `id, campaign_id, influencer_id, message, status, created_at,
               deliverable_url, deliverable_note, deliverable_status, deliverable_review_note, brand_showcase_consent`
            )
            .eq("campaign_id", campaignId)
            .order("created_at", { ascending: false });
          if (!basic.error && basic.data) apps = basic.data as unknown as ApplicationRow[];
          else if (basic.error) console.error("[BrandCampaigns] loadApplications fallback", basic.error);
        } else if (!plain.error && plain.data) {
          apps = plain.data as unknown as ApplicationRow[];
        } else if (plain.error) {
          console.error("[BrandCampaigns] loadApplications", plain.error);
        }
      }

      try {
        const res = await sessionFetch(
          `/api/campaigns/applicant-profiles?campaignId=${encodeURIComponent(campaignId)}`
        );
        if (res.ok) {
          const body = (await res.json()) as { profiles?: Record<string, ApplicantFull> };
          for (const app of apps) {
            const profile = body.profiles?.[app.influencer_id] ?? null;
            app.profile = profile;
            if (profile) {
              const merged = mergeApplicantProfile(app.influencers, {
                display_name: profile.display_name,
                avatar_url: profile.avatar_url,
                profile_slug: profile.profile_slug,
                category: Array.isArray(profile.categories) ? profile.categories.join(", ") : null,
                accounts: profile.accounts,
                engagement_rate: null,
              });
              if (merged) app.influencers = { ...merged, min_rate: profile.min_rate ?? null };
            }
          }
        }
      } catch {
        /* card falls back to basic fields */
      }

      if (!apps.some((app) => app.initiated_by != null)) {
        await attachInitiatedBy(apps);
      }
      setAppsByCampaign((prev) => ({ ...prev, [campaignId]: apps }));
      setAppCounts((prev) => ({
        ...prev,
        [campaignId]: apps.filter((app) => app.status !== "withdrawn").length,
      }));
    } catch (err) {
      console.error("[BrandCampaigns] loadApplications", err);
    } finally {
      setLoadingApps(null);
    }
  }, []);

  useEffect(() => {
    if (!focusApplications && !focusDeliverable && !focusApplicationId) return;
    setPanel("applications");
  }, [focusApplications, focusDeliverable, focusApplicationId]);

  useEffect(() => {
    if (!focusDeliverable || !focusApplicationId) return;
    if (panel !== "applications") return;
    setOpenDeliverableIds((prev) => ({ ...prev, [focusApplicationId]: true }));
    requestAnimationFrame(() => {
      document
        .getElementById(`brand-deliverable-${focusApplicationId}`)
        ?.scrollIntoView({ block: "center" });
    });
  }, [focusDeliverable, focusApplicationId, panel, appsByCampaign]);

  const campaignKey = rows.map((row) => row.id).join(",");
  const loadApplicationPanel = useCallback(async () => {
    if (!rows.length) {
      setAppsPanelError(null);
      return;
    }
    setAppsPanelLoading(true);
    setAppsPanelError(null);
    try {
      await withTimeout(Promise.all(rows.map((row) => loadApplications(row.id))), 20000);
    } catch (err) {
      setAppsPanelError(
        isTimeoutError(err)
          ? (lang === "el" ? "Η φόρτωση άργησε." : "Loading took too long.")
          : (lang === "el" ? "Οι αιτήσεις δεν φορτώθηκαν." : "Applications could not be loaded.")
      );
    } finally {
      setAppsPanelLoading(false);
    }
  }, [rows, loadApplications, lang]);

  useEffect(() => {
    if (panel !== "applications") return;
    void loadApplicationPanel();
  }, [panel, campaignKey, loadApplicationPanel]);

  function restoreDraftFull(): { form: CampaignForm; step: number } | null {
    try {
      const raw = localStorage.getItem(DRAFT_KEY(brandId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { form?: Partial<CampaignForm> & { deadline?: string }; step?: number; at?: number };
      if (!parsed.form || !parsed.at || Date.now() - parsed.at > 14 * 24 * 3600 * 1000) return null;
      const merged = { ...emptyForm(), ...parsed.form };
      delete (merged as { deadline?: string }).deadline;
      const w = Number(merged.application_window_days);
      if (!APPLICATION_WINDOW_DAYS.includes(w as ApplicationWindowDays)) {
        merged.application_window_days = 7;
      }
      return { form: merged, step: Math.max(1, Math.min(3, Number(parsed.step) || 1)) };
    } catch {
      return null;
    }
  }

  const startNewOnce = useRef(false);
  useEffect(() => {
    if (!startNew || startNewOnce.current || loading) return;
    startNewOnce.current = true;
    // Don't resume a previous AI preview when starting a new campaign.
    clearSessionKeys("influo:ai-wizard:");
    const draft = restoreDraftFull();
    const nextForm = draft?.form || emptyForm();
    setForm(nextForm);
    setSlotsCustom(slotsCustomFromStored(nextForm.slots));
    setDraftRestored(!!draft);
    setStep(draft?.step || 1);
    setContactFieldErrors({});
    setEditing("new");
  }, [startNew, loading]);


  const draftClearedRef = useRef(false);
  const clearDraft = () => {
    draftClearedRef.current = true;
    try {
      localStorage.removeItem(DRAFT_KEY(brandId));
    } catch {
      /* ignore */
    }
  };

  const openNew = () => {
    // Clear prior AI wizard result so "Create with AI" never flashes the last draft.
    clearSessionKeys("influo:ai-wizard:");
    const draft = restoreDraftFull();
    const nextForm = draft?.form || emptyForm();
    setForm(nextForm);
    setSlotsCustom(slotsCustomFromStored(nextForm.slots));
    setDraftRestored(!!draft);
    setStep(draft?.step || 1);
    setFieldErrors({});
    setContactFieldErrors({});
    setEditing("new");
  };

  const [customPick, setCustomPick] = useState(false);
  const [pickedTpl, setPickedTpl] = useState<string | null>(null);
  const applyPrefill = (fill: Partial<CampaignForm>, toStep = 1) => {
    setForm((prev) => {
      const next = { ...emptyForm(), starts_on: prev.starts_on, category: prev.category, ...fill };
      return next;
    });
    // Prefill slots are almost always presets; derive mode from the fill value (falls back to empty → not custom).
    setSlotsCustom(slotsCustomFromStored(fill.slots ?? ""));
    setFieldErrors({});
    setContactFieldErrors({});
    setDraftRestored(false);
    setStep(toStep);
    setEditing((prev) => prev || "new");
  };

  // Draft autosave (new campaigns only): debounced, plus an immediate flush when the page is hidden/left.
  useEffect(() => {
    if (editing !== "new") return;
    draftClearedRef.current = false;
    const save = () => {
      if (draftClearedRef.current) return;
      try {
        if (JSON.stringify(form) === JSON.stringify(emptyForm())) return;
        localStorage.setItem(DRAFT_KEY(brandId), JSON.stringify({ form, step, at: Date.now() }));
      } catch {
        /* storage full or blocked */
      }
    };
    const timer = setTimeout(save, 400);
    const onHide = () => save();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      save();
    };
  }, [form, step, editing, brandId]);

  // Browser / mobile back inside the form: previous step instead of leaving the page (draft kept).
  useBackGesture(!!editing && !aiOpen, () => {
    if (step > 1) {
      setStep(step - 1);
      return true;
    }
    setEditing(null);
    return false;
  });

  // Slots per campaign (separate read so a missing column never breaks the list).
  useEffect(() => {
    const ids = rows.map((r) => r.id);
    if (!ids.length) return;
    let alive = true;
    void Promise.resolve(supabase.from("brand_campaigns").select("id, slots").in("id", ids)).then(({ data, error }) => {
      if (!alive || error) return;
      const map: Record<string, number | null> = {};
      for (const r of (data as Array<{ id: string; slots: number | null }>) || []) map[r.id] = r.slots ?? null;
      setSlotsById(map);
    });
    return () => {
      alive = false;
    };
  }, [rows]);

  const openEdit = (row: BrandCampaignRow) => {
    const parsed = parseDeliverables(row.deliverables);
    const rowPlatforms = Array.isArray(row.platforms) ? row.platforms : [];
    const chipPlatforms = DELIVERABLE_CHIPS.filter((chip) => (parsed.chips[chip.id] || 0) > 0).map((chip) => chip.platform as string);
    const nextSlots = slotsById[row.id] != null ? String(slotsById[row.id]) : "";
    setStep(1);
    setForm({
      title: row.title,
      description: row.description,
      budget: String(row.budget ?? ""),
      category: normalizeCategoryToken(row.category) || row.category || "",
      deliverables: parsed.rest,
      cover_url: row.cover_url || "",
      chips: parsed.chips,
      application_window_days: inferApplicationWindowDays(row.deadline, row.opened_at, row.created_at),
      starts_on: ymd(row.starts_on),
      location: row.location || "",
      min_followers: row.min_followers != null ? String(row.min_followers) : "",
      required_gender:
        row.required_gender === "Female" || row.required_gender === "Male" || row.required_gender === "AI"
          ? row.required_gender
          : "",
      min_engagement_rate: row.min_engagement_rate != null ? String(row.min_engagement_rate) : "",
      max_engagement_rate: row.max_engagement_rate != null ? String(row.max_engagement_rate) : "",
      platforms: [...new Set([...rowPlatforms, ...chipPlatforms])],
      compensation_type: row.compensation_type || "",
      status: row.status,
      requires_presence: row.requires_presence === true,
      slots: nextSlots,
    });
    setSlotsCustom(slotsCustomFromStored(nextSlots));
    setFieldErrors({});
    setDraftRestored(false);
    setContactFieldErrors({});
    setEditing(row);
    // Bring the edit form into view (it renders above the list) and focus the first field.
    setTimeout(() => {
      const f = formRef.current;
      if (!f) return;
      const top = f.getBoundingClientRect().top + window.scrollY - 80;
      window.scrollTo(0, Math.max(0, top));
      setTimeout(() => (document.getElementById("cf-title") as HTMLInputElement | null)?.focus({ preventScroll: true }), 400);
    }, 60);
  };

  const togglePlatform = (id: string) => {
    setForm((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(id) ? prev.platforms.filter((p) => p !== id) : [...prev.platforms, id],
    }));
  };

  const setChipCount = (chipId: string, count: number) => {
    const next = Math.max(0, Math.min(20, count));
    setForm((prev) => {
      const chips = { ...prev.chips };
      if (next > 0) chips[chipId] = next;
      else delete chips[chipId];
      const chip = DELIVERABLE_CHIPS.find((c) => c.id === chipId);
      let platforms = prev.platforms;
      if (chip) {
        const stillUsed = DELIVERABLE_CHIPS.some((c) => c.platform === chip.platform && (chips[c.id] || 0) > 0);
        if (stillUsed && !platforms.includes(chip.platform)) platforms = [...platforms, chip.platform];
        else if (!stillUsed && next === 0 && platforms.includes(chip.platform)) {
          platforms = platforms.filter((p) => p !== chip.platform);
        }
      }
      return { ...prev, chips, platforms };
    });
  };

  const coverCrop = useImageCrop();
  const handleCoverFile = async (picked: File | null | undefined) => {
    if (coverInputRef.current) coverInputRef.current.value = "";
    if (!picked) return;
    const file = await coverCrop.cropFile(picked, COVER_CROP);
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      toastError(wz.cover_not_image);
      return;
    }
    setCoverUploading(true);
    try {
      const prepared = await prepareCampaignCover(file);
      const rand = Math.random().toString(36).slice(2, 8);
      const path = `${brandId}/${Date.now()}-${rand}.${prepared.type === "image/webp" ? "webp" : "jpg"}`;
      const { error: uploadError } = await supabase.storage
        .from("campaign-covers")
        .upload(path, prepared, { cacheControl: "31536000", upsert: false, contentType: prepared.type });
      if (uploadError) throw uploadError;
      const { data: pub } = supabase.storage.from("campaign-covers").getPublicUrl(path);
      if (!pub?.publicUrl) throw new Error("no-public-url");
      setForm((prev) => ({ ...prev, cover_url: pub.publicUrl }));
    } catch (err) {
      console.error("[campaign cover]", err);
      toastError(wz.cover_error);
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = "";
    }
  };

  const goToStep = (next: number) => {
    setStep(Math.max(1, Math.min(3, next)));
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: "nearest" }));
  };

  /** Per-field Greek/English messages for a step; empty object = can proceed. */
  const stepErrors = (n: number): Partial<Record<FieldKey, string>> => {
    const el = lang === "el";
    const e: Partial<Record<FieldKey, string>> = {};
    if (n === 1) {
      if (!form.title.trim()) e.title = el ? "Γράψτε έναν τίτλο για την καμπάνια." : "Add a campaign title.";
      else if (form.title.trim().length < 5) e.title = el ? "Ο τίτλος είναι πολύ σύντομος (τουλάχιστον 5 χαρακτήρες)." : "Title is too short (at least 5 characters).";
      if (!form.description.trim()) e.description = el ? "Περιγράψτε τι ζητάτε από τους creators." : "Describe what you need from creators.";
      else if (form.description.trim().length < 30) e.description = el ? "Η περιγραφή είναι πολύ σύντομη (τουλάχιστον 30 χαρακτήρες)." : "Description is too short (at least 30 characters).";
      if (!form.category) e.category = el ? "Επιλέξτε κατηγορία." : "Pick a category.";
      if (form.requires_presence && (!form.location.trim() || /^(πανελλαδικ|panelladik|ελλαδα|ελλάδα|greece|nationwide)/i.test(form.location.trim())))
        e.location = el ? "Με φυσική παρουσία, γράψτε συγκεκριμένη περιοχή (π.χ. Αθήνα)." : "With in-person presence, enter a specific area (e.g. Athens).";
      for (const f of ["title", "description", "location"] as const) {
        if (!e[f] && form[f].trim() && findContactInfo(form[f])) e[f] = CONTACT_BLOCKED[lang];
      }
    }
    if (n === 2) {
      if (!form.platforms.length) e.platforms = el ? "Επιλέξτε τουλάχιστον μία πλατφόρμα." : "Pick at least one platform.";
      if (form.deliverables.trim() && findContactInfo(form.deliverables)) e.deliverables = CONTACT_BLOCKED[lang];
      if (!form.compensation_type) e.compensation_type = el ? "Επιλέξτε τύπο αμοιβής." : "Pick a compensation type.";
      const needsMoney = form.compensation_type === "money" || form.compensation_type === "both";
      if (needsMoney && !(parseFloat(form.budget) > 0)) e.budget = el ? "Συμπληρώστε budget σε ευρώ για χρηματική αμοιβή." : "Enter a budget in euros for paid work.";
      if (!form.starts_on || !/^\d{4}-\d{2}-\d{2}$/.test(form.starts_on)) e.starts_on = el ? "Συμπληρώστε ημερομηνία έναρξης (ηη/μμ/εεεε)." : "Enter a start date (dd/mm/yyyy).";
      {
        const b = campaignDateBounds();
        const rangeMsg = DATE_RANGE_MSG[el ? "el" : "en"];
        if (!e.starts_on && form.starts_on > b.max) e.starts_on = rangeMsg;
        if (!e.starts_on && editing === "new" && form.starts_on < b.min) e.starts_on = rangeMsg;
      }
      if (form.slots && !(parseInt(form.slots, 10) > 0)) e.slots = el ? "Οι θέσεις πρέπει να είναι θετικός αριθμός ή «Χωρίς όριο»." : "Spots must be a positive number or “No limit”.";
    }
    if (n === 3) {
      if (form.status === "open" && !brandVerified) e.status = x.open_locked;
    }
    return e;
  };

  /** Returns an error message for the given step, or null if it can proceed (and shows inline errors). */
  const validateStep = (n: number): string | null => {
    const e = stepErrors(n);
    setFieldErrors(e);
    const keys = Object.keys(e) as FieldKey[];
    if (!keys.length) return null;
    return lang === "el" ? "Διορθώστε τα πεδία με κόκκινο." : "Fix the fields marked in red.";
  };

  const clearFieldError = (key: FieldKey) => setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));

  const goNext = () => {
    const problem = validateStep(step);
    if (problem) {
      toastError(problem);
      return;
    }
    goToStep(step + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      goNext();
      return;
    }
    if (saveLock.current) return;
    saveLock.current = true;
    try {
    await saveCampaign();
    } finally {
      saveLock.current = false;
    }
  };

  const saveCampaign = async () => {
    for (const n of [1, 2, 3]) {
      const e = stepErrors(n);
      if (Object.keys(e).length) {
        setFieldErrors(e);
        setStep(n);
        toastError(lang === "el" ? "Διορθώστε τα πεδία με κόκκινο." : "Fix the fields marked in red.");
        return;
      }
    }
    if (form.status === "open" && !brandVerified) {
      toastError(x.open_locked);
      return;
    }
    const wasOpen = editing !== "new" && editing && "status" in editing && editing.status === "open";
    if (form.status === "open" && !wasOpen) {
      const ok = await askConfirm({
        title: x.publish_title,
        body: x.publish_body,
        confirmLabel: x.publish_ok,
        cancelLabel: x.cancel,
      });
      if (!ok) return;
    }

    setSaving(true);
    try {
      const shouldNotify = brandVerified && form.status === "open" && !wasOpen;
      const saveBody: Record<string, unknown> = {
        title: form.title.trim(),
        description: form.description.trim(),
        budget: form.budget,
        category: normalizeCategoryToken(form.category) || form.category,
        deliverables: buildDeliverables(form.chips, form.deliverables),
        status: form.status,
        application_window_days: form.application_window_days,
        starts_on: form.starts_on,
        location: form.location.trim(),
        requires_presence: form.requires_presence,
        min_followers: form.min_followers || null,
        required_gender: form.required_gender || null,
        min_engagement_rate: form.min_engagement_rate || null,
        max_engagement_rate: form.max_engagement_rate || null,
        platforms: form.platforms,
        compensation_type: form.compensation_type,
      };
      // Only send slots when set or changed, so an unmigrated column never blocks a save.
      const originalSlots = editing !== "new" && editing && "id" in editing ? slotsById[editing.id] ?? null : null;
      const nextSlots = form.slots ? parseInt(form.slots, 10) : null;
      if (nextSlots !== originalSlots) saveBody.slots = nextSlots;
      if (editing !== "new" && editing && "id" in editing) {
        saveBody.id = editing.id;
      }
      // Only send cover_url when it changed, so saving never touches a missing column unnecessarily.
      const originalCover = editing !== "new" && editing && "id" in editing ? editing.cover_url || "" : "";
      if (form.cover_url !== originalCover) saveBody.cover_url = form.cover_url || null;

      const res = await sessionFetch("/api/campaigns/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saveBody),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        error?: string;
        message?: { el?: string; en?: string } | string;
        field?: string;
      };

      if (!res.ok) {
        if (data.error === "contact_info_not_allowed") {
          const blockedMsg =
            (typeof data.message === "object" && data.message?.[lang]) || CONTACT_BLOCKED[lang];
          if (data.field === "title" || data.field === "description" || data.field === "deliverables" || data.field === "location") {
            setContactFieldErrors({ [data.field]: blockedMsg });
            setStep(data.field === "deliverables" ? 2 : 1);
          }
          throw new Error(blockedMsg);
        }
        if (data.error === "open_locked" || /only_verified|policy|row-level/i.test(String(data.error || ""))) {
          const msg =
            (typeof data.message === "object" && data.message?.[lang]) || x.open_locked;
          throw new Error(msg);
        }
        if (typeof data.message === "object" && data.message?.[lang]) {
          throw new Error(data.message[lang]!);
        }
        throw new Error(typeof data.message === "string" ? data.message : data.error || "Error");
      }

      const campaignId = data.id || (editing && typeof editing !== "string" ? editing.id : null);
      if (shouldNotify && campaignId) {
        toastSuccess(x.published);
        const publishedId = campaignId;
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (token) {
          publishFollowUp(publishedId, token, (matches) => {
            setInvites(matches);
            setInviteCampaignId(publishedId);
          }).catch((err) => {
            console.error("[campaign publish] follow-up", err);
          });
        }
      } else if (form.status === "draft") {
        toastSuccess(x.draft_saved);
      } else {
        toastSuccess(x.saved);
      }
      if (editing === "new") {
        clearDraft();
        clearSessionKeys("influo:ai-wizard:");
      }
      setEditing(null);
      await load();
      onApplicationsUpdated?.();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: BrandCampaignRow) => {
    const { count } = await supabase
      .from("campaign_applications")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", row.id)
      .neq("status", "withdrawn");
    const ok = await askConfirm({
      title: x.delete_title,
      body: (count ?? 0) > 0 ? `${x.delete_with_apps} (${count})` : x.delete_plain,
      confirmLabel: t.delete,
      cancelLabel: x.cancel,
      danger: true,
    });
    if (!ok) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      toastError("Unauthorized");
      return;
    }
    const res = await fetch("/api/campaigns/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ campaignId: row.id }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      toastError(body.error || "Error");
      return;
    }
    toastSuccess(x.deleted);
    if (expandedId === row.id) setExpandedId(null);
    await load();
    onApplicationsUpdated?.();
  };

  const updateAppStatus = async (app: ApplicationRow, status: string) => {
    if (decidingAppId) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    setDecidingAppId(app.id);
    try {
      const res = await fetch("/api/campaigns/application", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ applicationId: app.id, status }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toastError(responseText(body, lang, body.error || "Error"));
        return;
      }
      toastSuccess(status === "accepted" ? x.accepted : x.status_updated);
      if (expandedId) await loadApplications(expandedId);
      onApplicationsUpdated?.();
      if (status === "accepted") {
        onOpenInfluencerMessage?.({
          influencerId: app.influencer_id,
          displayName: displayNameForLang(app.influencers?.display_name || "Influencer", lang),
          conversationId: body.conversationId || null,
        });
      }
    } finally {
      setDecidingAppId(null);
    }
  };


  const appFollowers = (app: ApplicationRow): number => {
    const accounts = Array.isArray(app.influencers?.accounts) ? app.influencers.accounts as Array<{ followers?: unknown }> : [];
    return accounts.reduce((max, a) => Math.max(max, parseFollowerString(String(a.followers ?? "")) || 0), 0);
  };

  const appEr = (app: ApplicationRow): number => {
    const accounts = Array.isArray(app.profile?.accounts) ? app.profile.accounts : [];
    let best = 0;
    for (const a of accounts) {
      const v = parseFloat(String(a.engagement_rate ?? "").replace("%", "").replace(",", "."));
      if (Number.isFinite(v)) best = Math.max(best, v);
    }
    return best;
  };
  const sortApps = (apps: ApplicationRow[]): ApplicationRow[] => {
    const statusRank: Record<string, number> = { pending: 0, shortlisted: 1, accepted: 2, completed: 3, rejected: 4, withdrawn: 5 };
    return [...apps].sort((a, b) => {
      if (appSort === "price") return (a.proposed_price ?? Number.MAX_SAFE_INTEGER) - (b.proposed_price ?? Number.MAX_SAFE_INTEGER);
      if (appSort === "followers") return appFollowers(b) - appFollowers(a);
      if (appSort === "er") return appEr(b) - appEr(a);
      if (appSort === "rating") return (b.profile?.avg_rating ?? -1) - (a.profile?.avg_rating ?? -1) || (b.profile?.total_reviews ?? 0) - (a.profile?.total_reviews ?? 0);
      if (appSort === "new") return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      return (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  };
  const rejectRest = async (campaignId: string, apps: ApplicationRow[]) => {
    const pending = apps.filter((a) => a.status === "pending");
    if (!pending.length || rejectingRestId) return;
    if (!window.confirm(lang === "el" ? `Απόρριψη ${pending.length} εκκρεμών αιτήσεων;` : `Reject ${pending.length} pending applications?`)) return;
    setRejectingRestId(campaignId);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return;
      for (const app of pending) {
        await fetch("/api/campaigns/application", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ applicationId: app.id, status: "rejected" }),
        });
      }
      await loadApplications(campaignId);
      onApplicationsUpdated?.();
    } finally {
      setRejectingRestId(null);
    }
  };
  const appsToolbar = (campaignId: string, apps: ApplicationRow[]) => (
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-xs text-slate-600">{lang === "el" ? "Ταξινόμηση" : "Sort"}</label>
      <select value={appSort} onChange={(e) => setAppSort(e.target.value as typeof appSort)} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900">
        <option value="status">{lang === "el" ? "Κατάσταση" : "Status"}</option>
        <option value="new">{lang === "el" ? "Νεότερες" : "Newest"}</option>
        <option value="price">{lang === "el" ? "Τιμή (χαμηλή πρώτα)" : "Price (low first)"}</option>
        <option value="followers">{lang === "el" ? "Followers (περισσότεροι πρώτα)" : "Followers (most first)"}</option>
        <option value="er">Engagement Rate</option>
        <option value="rating">{lang === "el" ? "Αξιολόγηση" : "Rating"}</option>
      </select>
      {apps.some((a) => a.status === "pending") && apps.some((a) => a.status === "accepted" || a.status === "shortlisted") ? (
        <button type="button" disabled={rejectingRestId === campaignId} onClick={() => void rejectRest(campaignId, apps)} className="min-h-9 rounded-lg border border-red-200 px-3 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">
          {lang === "el" ? "Απόρριψη υπολοίπων" : "Reject the rest"}
        </button>
      ) : null}
    </div>
  );


  const toggleApplications = (row: BrandCampaignRow) => {
    const opening = expandedId !== row.id;
    setExpandedId(opening ? row.id : null);
    if (opening) {
      void loadApplications(row.id);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        window.setTimeout(() => {
          document.getElementById(`campaign-apps-${row.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
      }
    }
  };

  const markDeliverableSeen = async (appId: string) => {
    try {
      const res = await sessionFetch("/api/campaigns/deliverable/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: appId }),
      });
      if (!res.ok) return;
      const body = (await res.json().catch(() => ({}))) as { seen_at?: string | null };
      const seenAt = typeof body.seen_at === "string" ? body.seen_at : null;
      if (!seenAt) return;
      setAppsByCampaign((prev) => {
        const next: Record<string, ApplicationRow[]> = {};
        for (const [campaignId, list] of Object.entries(prev)) {
          next[campaignId] = list.map((row) =>
            row.id === appId ? { ...row, deliverable_seen_at: row.deliverable_seen_at || seenAt } : row
          );
        }
        return next;
      });
    } catch (err) {
      console.error("[BrandCampaigns] markDeliverableSeen", err);
    }
  };

  const toggleDeliverableOpen = (appId: string) => {
    setOpenDeliverableIds((prev) => {
      const opening = !prev[appId];
      if (opening) void markDeliverableSeen(appId);
      return { ...prev, [appId]: opening };
    });
  };

  const reviewDeliverable = async (
    appId: string,
    next: "approved" | "changes_requested",
    note?: string,
    showcaseConsent?: boolean
  ) => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    try {
      const res = await fetch("/api/campaigns/deliverable", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          applicationId: appId,
          action: next === "approved" ? "approve" : "request_changes",
          note: note?.trim() || "",
          ...(next === "approved" && typeof showcaseConsent === "boolean"
            ? { showcaseConsent }
            : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toastError(typeof body.error === "string" ? body.error : "Error");
        return;
      }
      toastSuccess(x.status_updated);
      if (expandedId) await loadApplications(expandedId);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error");
    }
  };

  const invite = async (match: InviteMatch) => {
    if (!inviteCampaignId) return;
    const campaign = rows.find((row) => row.id === inviteCampaignId);
    setInvitingId(String(match.id));
    try {
      const budget = Math.max(1, Number(campaign?.budget) || 0);
      const res = await sessionFetch("/api/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          influencerId: match.id,
          serviceType: campaignServiceType(campaign?.title || "", lang),
          budget,
          message:
            lang === "el"
              ? `Θα θέλαμε να σας προσκαλέσουμε στην καμπάνια «${campaign?.title || ""}».`
              : `We would like to invite you to the campaign “${campaign?.title || ""}”.`,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(responseText(body, lang, "Error"));
      toastSuccess(x.invited);
      setInvites((prev) => prev.filter((row) => row.id !== match.id));
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : "Error");
    } finally {
      setInvitingId(null);
    }
  };

  const submitCancelApplication = async (reason: string) => {
    if (!cancelApplication) return;
    setCancelApplicationSaving(true);
    try {
      const res = await sessionFetch("/api/campaigns/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: cancelApplication.id, userType: "brand", reason }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : "Error");
      toastSuccess(lang === "el" ? "Η συμφωνία ακυρώθηκε." : "The agreement was cancelled.");
      setCancelApplication(null);
      if (expandedId) await loadApplications(expandedId);
      onApplicationsUpdated?.();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error");
    } finally {
      setCancelApplicationSaving(false);
    }
  };

  const deliverableLabel = (status?: string | null) => {
    if (status === "submitted") return t.deliverable_submitted;
    if (status === "approved") return t.deliverable_approved;
    if (status === "changes_requested") return t.deliverable_changes;
    return t.deliverable_none;
  };

  if (schemaError) {
    return <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-900 text-sm">{t.table_missing}</div>;
  }

  const req = <span className="text-red-600"> *</span>;

  // One card for every place a brand sees applications (campaign list and the «Αιτήσεις» panel).
  const renderApplicant = (app: ApplicationRow) => {
                          const inf = app.influencers;
                          const appStatusChip =
                            app.status === "accepted"
                              ? "bg-emerald-100 text-emerald-800"
                              : app.status === "rejected"
                                ? "bg-slate-200 text-slate-700"
                                : app.status === "shortlisted"
                                  ? "bg-blue-100 text-blue-800"
                                  : app.status === "withdrawn"
                                    ? "bg-slate-100 text-slate-500"
                                    : "bg-amber-100 text-amber-900";
                          const appStatusText =
                            app.status === "accepted"
                              ? t.app_accepted
                              : app.status === "rejected"
                                ? t.app_rejected
                                : app.status === "shortlisted"
                                  ? t.app_shortlisted
                                  : app.status === "withdrawn"
                                    ? t.app_withdrawn
                                    : t.app_pending;
                          return (
                            <ApplicantCard
                              key={app.id}
                              lang={lang}
                              influencerId={app.influencer_id}
                              profile={app.profile ?? null}
                              fallbackName={inf?.display_name || "Creator"}
                              fallbackAvatar={inf?.avatar_url ?? null}
                              status={app.status}
                              statusText={appStatusText}
                              statusClass={appStatusChip}
                              invite={app.initiated_by === "brand"}
                              message={app.message}
                              proposedPrice={app.proposed_price}
                              workLinks={app.work_links}
                              canDecide={app.status !== "withdrawn" && app.status !== "accepted"}
                              deciding={decidingAppId === app.id}
                              onAccept={() => updateAppStatus(app, "accepted")}
                              onReject={() => updateAppStatus(app, "rejected")}
                              onShortlist={() => updateAppStatus(app, "shortlisted")}
                              onMessage={() => onOpenInfluencerMessage?.({ influencerId: app.influencer_id, displayName: displayNameForLang(inf?.display_name || "Influencer", lang) })}
                              footer={
                                <>
                                  {(app.status === "cancelled" || app.status === "canceled") && app.cancel_reason ? (
                                    <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
                                      <p>
                                        {lang === "el" ? "Ακυρώθηκε από" : "Cancelled by"}:{" "}
                                        <span className="font-medium text-slate-800">
                                          {cancelledByDisplay(app.cancelled_by, lang)}
                                        </span>
                                      </p>
                                      <p className="mt-1">
                                        {lang === "el" ? "Λόγος" : "Reason"}: {app.cancel_reason}
                                      </p>
                                    </div>
                                  ) : null}
                                  {canCancelCampaignDeal(app) ? (
                                    <button
                                      type="button"
                                      onClick={() => setCancelApplication(app)}
                                      className="inline-flex min-h-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 text-[11px] font-medium text-red-700 hover:bg-red-100"
                                    >
                                      {lang === "el" ? "Ακύρωση συμφωνίας" : "Cancel agreement"}
                                    </button>
                                  ) : null}
                                  {app.deliverable_status ? <span className="text-xs text-slate-500">{deliverableLabel(app.deliverable_status)}</span> : null}
                                  {app.deliverable_status === "submitted" && (
                                    <div className="flex w-full flex-col gap-2">
                                      <button
                                        type="button"
                                        onClick={() => toggleDeliverableOpen(app.id)}
                                        className="text-[11px] self-start px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                                      >
                                        {openDeliverableIds[app.id] ? t.hide_deliverable : t.view_deliverable}
                                      </button>
                                      {openDeliverableIds[app.id] ? (
                                        <div
                                          id={`brand-deliverable-${app.id}`}
                                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 space-y-1.5 scroll-mt-24"
                                        >
                                          {app.deliverable_url ? (
                                            <a
                                              href={app.deliverable_url}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="block text-[11px] text-blue-700 underline break-all"
                                              onClick={() => void markDeliverableSeen(app.id)}
                                            >
                                              {app.deliverable_url}
                                            </a>
                                          ) : (
                                            <p className="text-[11px] text-slate-500">—</p>
                                          )}
                                          {app.deliverable_note ? (
                                            <p className="text-[11px] text-slate-600">
                                              <span className="font-medium text-slate-700">{t.deliverable_note_label}: </span>
                                              {app.deliverable_note}
                                            </p>
                                          ) : null}
                                        </div>
                                      ) : null}
                                      <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={
                                            approveShowcaseByApp[app.id] ??
                                            app.brand_showcase_consent !== false
                                          }
                                          onChange={(e) =>
                                            setApproveShowcaseByApp((prev) => ({
                                              ...prev,
                                              [app.id]: e.target.checked,
                                            }))
                                          }
                                          className="mt-0.5 h-4 w-4 rounded border-slate-300"
                                        />
                                        <span className="min-w-0">
                                          <span className="block font-medium text-slate-800">
                                            {lang === "el"
                                              ? "Να φαίνεται δημόσια στις «Πρόσφατες συνεργασίες»"
                                              : "Show publicly in “Recent collaborations”"}
                                          </span>
                                          <span className="mt-0.5 block text-[11px] text-slate-400">
                                            {lang === "el"
                                              ? "Η καμπάνια σας προβάλλεται στους δημιουργούς και στους επισκέπτες του Influo, οπότε θα δεχτείτε περισσότερες και καλύτερες αιτήσεις στις επόμενες καμπάνιες σας."
                                              : "Your campaign is shown to creators and Influo visitors, so you'll get more and better applications on your next campaigns."}
                                          </span>
                                        </span>
                                      </label>
                                      <div className="flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            void reviewDeliverable(
                                              app.id,
                                              "approved",
                                              undefined,
                                              (approveShowcaseByApp[app.id] ??
                                                app.brand_showcase_consent !== false)
                                            );
                                          }}
                                          className="text-[11px] px-2 py-1 rounded bg-emerald-600 text-white"
                                        >
                                          {t.approve_deliverable}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const note = window.prompt(t.review_note_ph) || "";
                                            void reviewDeliverable(app.id, "changes_requested", note);
                                          }}
                                          className="text-[11px] px-2 py-1 rounded border border-amber-300 text-amber-800 bg-amber-50"
                                        >
                                          {t.request_changes}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </>
                              }
                            />
                          );
  };

  return (
    <div className="space-y-6">
      {aiOpen && (
        <CampaignAiWizard
          onClose={() => setAiOpen(false)}
          onApply={(fill, siteBrand) => {
            setAiOpen(false);
            clearSessionKeys("influo:ai-wizard:");
            setSiteBrand(siteBrand);
            applyPrefill(siteBrand?.cover ? { ...fill, cover_url: siteBrand.cover } : fill, 3);
          }}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div role="tablist" aria-label={t.title} className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={panel === "campaigns"}
              onClick={() => setPanel("campaigns")}
              className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${
                panel === "campaigns" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t.title}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panel === "applications"}
              onClick={() => setPanel("applications")}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ${
                panel === "applications" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t.applications_heading}
              {pendingApplicationsCount > 0 && (
                <span className={`inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded-full text-xs font-bold ${panel === "applications" ? "bg-white text-slate-900" : "bg-amber-500 text-white"}`}>
                  {pendingApplicationsCount > 99 ? "99+" : pendingApplicationsCount}
                </span>
              )}
            </button>
          </div>
          <p className="text-slate-600 text-sm mt-1 max-w-2xl">{t.subtitle}</p>
          <Link href={lang === "en" ? "/en/campaigns" : "/campaigns"} className="inline-block mt-2 text-sm text-blue-600 hover:text-blue-800 font-medium">
            {lang === "el" ? "→ Δημόσια προβολή καμπανιών" : "→ Public campaigns page"}
          </Link>
        </div>
        <button type="button" onClick={openNew} className="shrink-0 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
          {t.new}
        </button>
      </div>

      {editing && (
        <form ref={formRef} onSubmit={submit} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-semibold text-slate-900">{editing === "new" ? t.new : t.edit}</h3>
            {editing === "new" && (
              <button
                type="button"
                onClick={() => {
                  // Clear before mount so useSessionState initializers see empty storage.
                  clearSessionKeys("influo:ai-wizard:");
                  setAiOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-800 hover:bg-blue-100"
              >
                {lang === "el" ? "Δημιουργία με AI" : "Create with AI"}
              </button>
            )}
          </div>

          {editing === "new" && draftRestored && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <span className="flex-1 min-w-0">{lang === "el" ? "Συνεχίζετε από το αποθηκευμένο πρόχειρο." : "Continuing from your saved draft."}</span>
              <button
                type="button"
                onClick={() => {
                  clearDraft();
                  clearSessionKeys("influo:ai-wizard:");
                  setForm(emptyForm());
                  setSlotsCustom(false);
                  setDraftRestored(false);
                  setFieldErrors({});
                  setStep(1);
                }}
                className="text-sm font-medium text-blue-700 hover:underline"
              >
                {lang === "el" ? "Νέα από την αρχή" : "Start over"}
              </button>
            </div>
          )}

          {editing === "new" && step === 1 && (
            <div>
              <p className="text-sm font-medium text-slate-700">{lang === "el" ? "Έτοιμα πακέτα" : "Ready templates"}</p>
              <p className="text-xs text-slate-500 mb-2">{lang === "el" ? "Για γρήγορο ξεκίνημα, ή φτιάξε το δικό σου." : "For a quick start, or build your own."}</p>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-stretch sm:gap-1.5">
                {TEMPLATES.map((tpl) => (
                  <Fragment key={tpl.id}>
                    <button
                      type="button"
                      aria-pressed={pickedTpl === tpl.id}
                      onClick={() => { setCustomPick(false); setPickedTpl(tpl.id); applyPrefill(tpl.fill); }}
                      className={`flex-1 min-w-0 rounded-xl border-2 p-3 text-left transition-colors ${pickedTpl === tpl.id ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50"}`}
                    >
                      <span className="block text-sm font-semibold text-slate-900">{lang === "el" ? tpl.el : tpl.en}</span>
                      <span className="block text-xs text-slate-500 mt-0.5">{tpl.hint}</span>
                      <span className="block text-xs font-medium text-slate-700 mt-1.5">{buildDeliverables(tpl.fill.chips || {}, "").replace(/, /g, " · ")}</span>
                    </button>
                  </Fragment>
                ))}
                <span aria-hidden="true" className="self-center text-xs font-medium text-slate-400 sm:px-0.5">{lang === "el" ? "ή" : "or"}</span>
                <button
                  type="button"
                  aria-pressed={customPick}
                  onClick={() => { applyPrefill({}); setPickedTpl(null); setCustomPick(true); setTimeout(() => document.getElementById("cf-title")?.focus(), 50); }}
                  className={`flex-1 min-w-0 rounded-xl border-2 border-dashed p-3 text-left transition-colors ${customPick ? "border-solid border-blue-600 bg-blue-50" : "border-blue-300 bg-white hover:border-blue-500 hover:bg-blue-50"}`}
                >
                  <span className="block text-sm font-semibold text-blue-700">{lang === "el" ? "＋ Φτιάξε το δικό σου" : "＋ Build your own"}</span>
                  <span className="block text-xs text-slate-500 mt-0.5">{lang === "el" ? "Διαλέγεις εσύ παραδοτέα & ποσότητες" : "Pick your own deliverables & quantities"}</span>
                </button>
              </div>
              {customPick && (
                <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
                  {lang === "el"
                    ? "Συμπλήρωσε τίτλο και περιγραφή παρακάτω και διάλεξε αν η συνεργασία είναι εξ αποστάσεως ή με φυσική παρουσία. Στο βήμα 2 επιλέγεις Stories, Reels, Posts, TikTok, YouTube κ.ά. με τις ποσότητες που θέλεις."
                    : "Fill in title and description below and choose remote or in person. In step 2 pick Stories, Reels, Posts, TikTok, YouTube etc. with quantities."}
                </p>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 mb-2">
              <span>{wz.step_of} {step}/3 · {stepLabels[step - 1]}</span>
              {editing === "new" && <span className="text-slate-400">{lang === "el" ? "Αυτόματη αποθήκευση προχείρου" : "Draft autosaved"}</span>}
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={`${wz.step_of} ${step}/3`}>
              <div className="h-full rounded-full bg-blue-600 transition-[width] duration-300" style={{ width: `${(step / 3) * 100}%` }} />
            </div>
            <ol className="mt-2 grid grid-cols-3 gap-1 text-[11px] sm:text-xs">
              {stepLabels.map((label, index) => {
                const n = index + 1;
                const done = n < step;
                return (
                  <li key={n} className="min-w-0">
                    <button type="button" disabled={n >= step} onClick={() => goToStep(n)} className={`w-full truncate text-left ${n === step ? "font-semibold text-blue-700" : done ? "text-slate-700 hover:text-blue-700" : "text-slate-400"}`}>
                      {n}. {label}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {step === 1 && (
            <div className="grid gap-4">
              <div>
                <label htmlFor="cf-title" className="block text-sm font-medium text-slate-700 mb-1">{t.form_title}{req}</label>
                <input id="cf-title" value={form.title} aria-invalid={!!(fieldErrors.title || contactFieldErrors.title)} onChange={(e) => { setForm({ ...form, title: e.target.value }); clearFieldError("title"); setContactFieldErrors((prev) => ({ ...prev, title: undefined })); }} className={inputCls(fieldErrors.title || contactFieldErrors.title)} placeholder={lang === "el" ? "π.χ. Launch νέας σειράς καλλυντικών" : "e.g. New skincare line launch"} />
                <FieldError msg={fieldErrors.title || contactFieldErrors.title} />
              </div>
              <div>
                <label htmlFor="cf-desc" className="block text-sm font-medium text-slate-700 mb-1">{t.form_desc}{req}</label>
                <textarea id="cf-desc" rows={5} value={form.description} aria-invalid={!!(fieldErrors.description || contactFieldErrors.description)} onChange={(e) => { setForm({ ...form, description: e.target.value }); clearFieldError("description"); setContactFieldErrors((prev) => ({ ...prev, description: undefined })); }} className={inputCls(fieldErrors.description || contactFieldErrors.description)} />
                <p className="text-xs text-slate-500 mt-1">{x.contact_hint}</p>
                <FieldError msg={fieldErrors.description || contactFieldErrors.description} />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cf-cat" className="block text-sm font-medium text-slate-700 mb-1">{t.form_category}{req}</label>
                  <select id="cf-cat" value={form.category} aria-invalid={!!fieldErrors.category} onChange={(e) => { setForm({ ...form, category: e.target.value }); clearFieldError("category"); }} className={`${inputCls(fieldErrors.category)} bg-white`}>
                    <option value="">—</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{categoryLabel(c, lang)}</option>
                    ))}
                  </select>
                  <FieldError msg={fieldErrors.category} />
                </div>
                <div>
                  <label htmlFor="cf-loc" className="block text-sm font-medium text-slate-700 mb-1">{x.form_location}</label>
                  <input id="cf-loc" value={form.location} onChange={(e) => { setForm({ ...form, location: e.target.value }); clearFieldError("location"); setContactFieldErrors((prev) => ({ ...prev, location: undefined })); }} className={inputCls(fieldErrors.location || contactFieldErrors.location)} placeholder={lang === "el" ? "Πανελλαδικά ή π.χ. Αθήνα (μόνο αν χρειάζεται φυσική παρουσία)" : "Nationwide, or e.g. Athens (only if in person)"} />
                  <FieldError msg={fieldErrors.location || contactFieldErrors.location} />
                  <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={form.requires_presence} onChange={(e) => { setForm({ ...form, requires_presence: e.target.checked }); clearFieldError("location"); }} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
                    <span>{lang === "el" ? "Απαιτείται φυσική παρουσία" : "In-person presence required"}<span className="block text-xs text-slate-500">{lang === "el" ? "Τότε ειδοποιούνται και προτείνονται μόνο creators της περιοχής." : "Then only creators in this area are notified and suggested."}</span></span>
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{wz.cover_label}</label>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleCoverFile(e.target.files?.[0])}
                />
                <p className="text-xs text-slate-500">{COVER_HINT}</p>
                {coverCrop.dialog}
                {galleryOpen && (
                  <CoverGalleryModal
                    category={form.category}
                    lang={lang === "el" ? "el" : "en"}
                    current={form.cover_url}
                    onClose={() => setGalleryOpen(false)}
                    onPick={(url) => {
                      setForm((prev) => ({ ...prev, cover_url: url }));
                      setGalleryOpen(false);
                    }}
                  />
                )}
                {form.cover_url ? (
                  <div className="space-y-2">
                    <div className="max-w-md rounded-xl overflow-hidden border border-slate-200">
                      <CampaignCover coverUrl={form.cover_url} title={form.title || "Campaign"} category={form.category} platforms={form.platforms} aspect="16/9" sizes="448px" />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={coverUploading} onClick={() => coverInputRef.current?.click()} className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {coverUploading ? wz.cover_uploading : wz.cover_change}
                      </button>
                      <button type="button" disabled={coverUploading} onClick={() => setGalleryOpen(true)} className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {lang === "el" ? "Επιλογή από γκαλερί" : "Choose from gallery"}
                      </button>
                      <button type="button" disabled={coverUploading} onClick={() => setForm({ ...form, cover_url: "" })} className="text-sm px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50">
                        {wz.cover_remove}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                  <button
                    type="button"
                    disabled={coverUploading}
                    onClick={() => coverInputRef.current?.click()}
                    className="w-full max-w-md aspect-video rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-600 text-sm font-medium flex items-center justify-center disabled:opacity-60"
                  >
                    {coverUploading ? wz.cover_uploading : `+ ${wz.cover_choose}`}
                  </button>
                  <button type="button" disabled={coverUploading} onClick={() => setGalleryOpen(true)} className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    {lang === "el" ? "Επιλογή από γκαλερί" : "Choose from gallery"}
                  </button>
                  </div>
                )}
                <p className="text-xs text-slate-500 mt-1">{wz.cover_hint}</p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4">
              <div>
                <p className="block text-sm font-medium text-slate-700">{wz.chips_label}</p>
                <p className="text-xs text-slate-500 mb-2">{wz.chips_hint}</p>
                <div className="flex flex-wrap gap-2">
                  {DELIVERABLE_CHIPS.map((chip) => {
                    const count = form.chips[chip.id] || 0;
                    const label = lang === "el" ? chip.el : chip.en;
                    return count > 0 ? (
                      <div key={chip.id} className="inline-flex items-center gap-1 rounded-full border border-blue-600 bg-blue-50 pl-3 pr-1 py-1 text-sm font-medium text-blue-800">
                        <span>{label}</span>
                        <button type="button" onClick={() => setChipCount(chip.id, count - 1)} className="w-6 h-6 rounded-full hover:bg-blue-100 leading-none" aria-label={`${label} −`}>−</button>
                        <span className="min-w-[1.25rem] text-center tabular-nums">{count}</span>
                        <button type="button" onClick={() => setChipCount(chip.id, count + 1)} className="w-6 h-6 rounded-full hover:bg-blue-100 leading-none" aria-label={`${label} +`}>+</button>
                      </div>
                    ) : (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setChipCount(chip.id, 1)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-blue-400 hover:bg-blue-50"
                      >
                        <span aria-hidden>+</span> {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="block text-sm font-medium text-slate-700 mb-2">{x.form_platforms}{req}</p>
                <div className="flex flex-wrap gap-3">
                  {[...PLATFORMS, ...LEGACY_PLATFORMS.filter((lp) => form.platforms.includes(lp.id))].map((platform) => (
                    <label key={platform.id} className="inline-flex items-center gap-2 text-sm text-slate-800">
                      <input type="checkbox" checked={form.platforms.includes(platform.id)} onChange={() => { togglePlatform(platform.id); clearFieldError("platforms"); }} />
                      {lang === "el" ? platform.el : platform.en}
                    </label>
                  ))}
                </div>
                <FieldError msg={fieldErrors.platforms} />
              </div>
              <div>
                <label htmlFor="cf-deliv" className="block text-sm font-medium text-slate-700 mb-1">{wz.other_deliverables}</label>
                <textarea id="cf-deliv" rows={2} value={form.deliverables} onChange={(e) => { setForm({ ...form, deliverables: e.target.value }); clearFieldError("deliverables"); setContactFieldErrors((prev) => ({ ...prev, deliverables: undefined })); }} className={inputCls(fieldErrors.deliverables || contactFieldErrors.deliverables)} placeholder={lang === "el" ? "π.χ. unboxing βίντεο" : "e.g. unboxing video"} />
                <FieldError msg={fieldErrors.deliverables || contactFieldErrors.deliverables} />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cf-comp" className="block text-sm font-medium text-slate-700 mb-1">{x.form_compensation}{req}</label>
                  <select id="cf-comp" value={form.compensation_type} onChange={(e) => { setForm({ ...form, compensation_type: e.target.value as typeof form.compensation_type }); clearFieldError("compensation_type"); clearFieldError("budget"); }} className={`${inputCls(fieldErrors.compensation_type)} bg-white`}>
                    <option value="">—</option>
                    <option value="money">{x.comp_money}</option>
                    <option value="product">{x.comp_product}</option>
                    <option value="both">{x.comp_both}</option>
                  </select>
                  <FieldError msg={fieldErrors.compensation_type} />
                </div>
                <div>
                  <label htmlFor="cf-budget" className="block text-sm font-medium text-slate-700 mb-1">
                    {t.form_budget}
                    {(form.compensation_type === "money" || form.compensation_type === "both") && req}
                  </label>
                  <input id="cf-budget" type="number" inputMode="decimal" min={0} step={1} value={form.budget} onChange={(e) => { setForm({ ...form, budget: e.target.value }); clearFieldError("budget"); }} className={inputCls(fieldErrors.budget)} />
                  {parseFloat(form.budget) > 0 && parseInt(form.slots, 10) > 0 && (<p className="text-xs text-slate-500 mt-1">{lang === "el" ? `Σύνολο για ${form.slots} creators: ${Math.round(parseFloat(form.budget) * parseInt(form.slots, 10))} €` : `Total for ${form.slots} creators: €${Math.round(parseFloat(form.budget) * parseInt(form.slots, 10))}`}</p>)}
                  <FieldError msg={fieldErrors.budget} />
                </div>
                <div>
                  <label htmlFor="cf-slots" className="block text-sm font-medium text-slate-700 mb-1">{lang === "el" ? "Θέσεις (πόσοι creators)" : "Spots (how many creators)"}</label>
                  <div className="flex gap-2">
                    <select
                      id="cf-slots"
                      value={slotsSelectValue(form.slots, slotsCustom)}
                      onChange={(e) => {
                        const next = applySlotsSelectChange(e.target.value, form.slots);
                        setForm({ ...form, slots: next.slots });
                        setSlotsCustom(next.isCustom);
                        clearFieldError("slots");
                      }}
                      className={`${inputCls(fieldErrors.slots)} bg-white`}
                    >
                      <option value="">{lang === "el" ? "Χωρίς όριο" : "No limit"}</option>
                      {SLOT_PRESETS.map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                      <option value="custom">{lang === "el" ? "Άλλο…" : "Other…"}</option>
                    </select>
                    {slotsCustom && (
                      <input type="number" min={1} max={500} inputMode="numeric" value={form.slots} onChange={(e) => { setForm({ ...form, slots: e.target.value }); clearFieldError("slots"); }} className={`${inputCls(fieldErrors.slots)} w-24`} aria-label={lang === "el" ? "Αριθμός θέσεων" : "Number of spots"} />
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{lang === "el" ? "Όταν συμπληρωθούν, η καμπάνια σταματά να δέχεται αιτήσεις." : "When filled, the campaign stops taking applications."}</p>
                  <FieldError msg={fieldErrors.slots} />
                </div>
                <div>
                  <span id="cf-minf" className="block text-sm font-medium text-slate-700 mb-1">{x.form_min_followers}</span>
                  {(() => {
                    const presets: Array<{ v: string; el: string; en: string }> = [
                      { v: "", el: "Χωρίς όριο", en: "No minimum" },
                      { v: "500", el: "Από 500", en: "500+" },
                      { v: "1000", el: "Από 1k", en: "1k+" },
                      { v: "5000", el: "Από 5k", en: "5k+" },
                      { v: "10000", el: "Από 10k", en: "10k+" },
                      { v: "50000", el: "Από 50k", en: "50k+" },
                    ];
                    const cur = form.min_followers && Number(form.min_followers) > 0 ? String(Number(form.min_followers)) : "";
                    const all = presets.some((p) => p.v === cur)
                      ? presets
                      : [...presets, { v: cur, el: `Από ${formatFollowerCount(Number(cur))}`, en: `${formatFollowerCount(Number(cur))}+` }];
                    return (
                      <div role="radiogroup" aria-labelledby="cf-minf" className="flex flex-wrap gap-2">
                        {all.map((p) => {
                          const on = p.v === cur;
                          return (
                            <button
                              key={p.v || "none"}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setForm({ ...form, min_followers: p.v })}
                              className={`min-h-9 rounded-full border px-3 text-sm font-medium transition ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                            >
                              {lang === "el" ? p.el : p.en}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{x.form_creator_gender}</label>
                  <select
                    value={form.required_gender}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        required_gender: e.target.value as CampaignForm["required_gender"],
                      })
                    }
                    className={inputCls(undefined)}
                  >
                    <option value="">{lang === "el" ? "Χωρίς" : "Any"}</option>
                    <option value="Female">{lang === "el" ? "Γυναίκα" : "Female"}</option>
                    <option value="Male">{lang === "el" ? "Άνδρας" : "Male"}</option>
                    <option value="AI">AI</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{x.form_er_range}</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      placeholder="Min"
                      value={form.min_engagement_rate}
                      onChange={(e) => setForm({ ...form, min_engagement_rate: e.target.value })}
                      className={`${inputCls(undefined)} w-24`}
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      placeholder="Max"
                      value={form.max_engagement_rate}
                      onChange={(e) => setForm({ ...form, max_engagement_rate: e.target.value })}
                      className={`${inputCls(undefined)} w-24`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{x.form_start}{req}</label>
                  <DmyDateField required min={editing === "new" ? campaignDateBounds().min : undefined} max={campaignDateBounds().max} value={form.starts_on} onChange={(starts_on) => { setForm({ ...form, starts_on }); clearFieldError("starts_on"); }} />
                  <p className="text-xs text-slate-500 mt-1">{x.date_order}</p>
                  <FieldError msg={fieldErrors.starts_on} />
                </div>
                <div>
                  <fieldset>
                    <legend className="block text-sm font-medium text-slate-700 mb-1">{t.form_app_window}</legend>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.form_app_window}>
                      {APPLICATION_WINDOW_DAYS.map((d) => {
                        const on = form.application_window_days === d;
                        const dayLabel = lang === "el" ? `${d} ημέρες` : `${d} days`;
                        return (
                          <button
                            key={d}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => {
                              setForm({ ...form, application_window_days: d });
                              clearFieldError("application_window_days");
                            }}
                            className={`min-h-9 rounded-full border px-4 text-sm font-medium transition ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                          >
                            {dayLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{applicationWindowHelp(lang)}</p>
                  </fieldset>
                  <FieldError msg={fieldErrors.application_window_days} />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900 mb-2">{wz.review}</p>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-slate-500">{t.form_title}</dt>
                  <dd className="text-slate-900">{form.title || wz.review_none}</dd>
                  <dt className="text-slate-500">{t.form_category}</dt>
                  <dd className="text-slate-900">{form.category ? categoryLabel(form.category, lang) || form.category : wz.review_none}</dd>
                  <dt className="text-slate-500">{x.form_platforms}</dt>
                  <dd className="text-slate-900">{form.platforms.length ? form.platforms.map((id) => [...PLATFORMS, ...LEGACY_PLATFORMS].find((p) => p.id === id)?.[lang] || id).join(", ") : wz.review_none}</dd>
                  <dt className="text-slate-500">{wz.deliverables_short}</dt>
                  <dd className="text-slate-900">{buildDeliverables(form.chips, form.deliverables) || wz.review_none}</dd>
                  <dt className="text-slate-500">{x.form_compensation}</dt>
                  <dd className="text-slate-900">{form.compensation_type ? { money: x.comp_money, product: x.comp_product, both: x.comp_both }[form.compensation_type] : wz.review_none}{parseFloat(form.budget) > 0 ? ` · ${Math.round(parseFloat(form.budget))} €` : ""}</dd>
                  <dt className="text-slate-500">{lang === "el" ? "Θέσεις" : "Spots"}</dt>
                  <dd className="text-slate-900">{form.slots ? form.slots : lang === "el" ? "Χωρίς όριο" : "No limit"}</dd>
                  <dt className="text-slate-500">{x.form_min_followers}</dt>
                  <dd className="text-slate-900">{form.min_followers || wz.review_none}</dd>
                  <dt className="text-slate-500">{x.form_location}</dt>
                  <dd className="text-slate-900">{form.location || (lang === "el" ? "Πανελλαδικά" : "Nationwide")}{form.requires_presence ? (lang === "el" ? " · φυσική παρουσία" : " · in person") : ""}</dd>
                </dl>
                <ReachEstimate lang={lang} form={form} />
                <div className="mt-4">
                  <p className="block text-sm font-medium text-slate-700 mb-2">{lang === "el" ? "Τι θέλετε να κάνετε;" : "What do you want to do?"}</p>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.form_status}>
                    <button type="button" role="radio" aria-checked={form.status === "open"} disabled={!brandVerified} onClick={() => { setForm({ ...form, status: "open" }); clearFieldError("status"); }} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold disabled:opacity-50 ${form.status === "open" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{lang === "el" ? "Δημοσίευση τώρα" : "Publish now"}</button>
                    <button type="button" role="radio" aria-checked={form.status === "draft"} onClick={() => { setForm({ ...form, status: "draft" }); clearFieldError("status"); }} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${form.status === "draft" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{lang === "el" ? "Αποθήκευση ως πρόχειρο" : "Save as draft"}</button>
                    {editing !== "new" && (<button type="button" role="radio" aria-checked={form.status === "closed"} onClick={() => setForm({ ...form, status: "closed" })} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${form.status === "closed" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{t.status_closed}</button>)}
                  </div>
                  {!brandVerified && <p className="text-xs text-amber-800 mt-2">{lang === "el" ? "Η επιχείρησή σας δεν έχει εγκριθεί ακόμη. Το προσχέδιο αποθηκεύεται εδώ και μπορείτε να το δημοσιεύσετε μόλις εγκριθείτε." : "Your business is not approved yet. The draft is saved here and you can publish it once approved."}</p>}
                  <FieldError msg={fieldErrors.status} />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 mb-2">{lang === "el" ? "Έτσι θα φαίνεται στους creators" : "How creators will see it"}</p>
                <div className="pointer-events-none rounded-2xl" style={siteBrand?.colors[0] ? { boxShadow: `0 0 0 3px ${siteBrand.colors[0]}` } : undefined}>
                  <CampaignCard
                    lang={lang}
                    campaign={{
                      id: "preview",
                      title: form.title || (lang === "el" ? "Τίτλος καμπάνιας" : "Campaign title"),
                      description: form.description,
                      budget: parseFloat(form.budget) || 0,
                      category: form.category || null,
                      deliverables: buildDeliverables(form.chips, form.deliverables) || null,
                      deadline: deadlineFromOpenedAt(new Date().toISOString(), form.application_window_days),
                      created_at: new Date().toISOString(),
                      platforms: form.platforms,
                      cover_url: form.cover_url || null,
                      compensation_type: form.compensation_type || null,
                      min_followers: form.min_followers ? parseInt(form.min_followers, 10) : null,
                      location: form.location || null,
                      status: form.status,
                      slots: form.slots ? parseInt(form.slots, 10) : null,
                      slots_filled: 0,
                      requires_presence: form.requires_presence,
                      brands: ownBrand || (siteBrand?.logo ? { brand_name: siteBrand.name, logo_url: siteBrand.logo } : undefined),
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {step > 1 && (
              <button type="button" onClick={() => goToStep(step - 1)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50">
                {wz.back}
              </button>
            )}
            {step < 3 ? (
              <button key="next" type="button" onClick={goNext} disabled={coverUploading} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                {wz.next}
              </button>
            ) : (
              <button key="save" type="submit" disabled={saving || coverUploading} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                {saving ? "…" : t.save}
              </button>
            )}
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 sm:ml-auto">{t.cancel}</button>
          </div>
          {step === 3 && (
            <p className="text-xs text-slate-500">{lang === "el" ? "Μπορείτε να κάνετε αλλαγές και μετά την αποθήκευση." : "You can still make changes after saving."}</p>
          )}
        </form>
      )}

      {invites.length > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <h3 className="font-semibold text-slate-900">{x.invites_title}</h3>
          <p className="text-sm text-slate-600 mt-1">{x.invites_body}</p>
          <ul className="mt-3 space-y-2">
            {invites.map((match) => (
              <li key={match.id} className="bg-white rounded-lg border border-blue-100 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <CreatorPhoto src={match.avatar_url} name={displayNameForLang(match.display_name, lang)} className="w-12 h-12" rounded="rounded-full" size={48} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{displayNameForLang(match.display_name, lang)}</p>
                  <PlatformFollowers accounts={match.accounts} lang={lang} />
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{match.reasons[0]}</p>
                </div>
                <button type="button" disabled={invitingId === String(match.id)} onClick={() => invite(match)} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-50">
                  {x.invite}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        {loadError && !loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">{loadError}</p>
            <button type="button" onClick={() => void load()} className="mt-4 inline-flex min-h-11 items-center px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold">
              {lang === "el" ? "Δοκίμασε ξανά" : "Try again"}
            </button>
          </div>
        ) : panel === "applications" ? (
          <div>
            <h3 className="text-lg font-medium text-slate-900 mb-3">{t.applications_heading}</h3>
            {pendingAppsSlaLabel(lang, pendingApplicationsCount, pendingApplicationsOldestDays) && (
              <p className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {pendingAppsSlaLabel(lang, pendingApplicationsCount, pendingApplicationsOldestDays)}
              </p>
            )}
            {loading || appsPanelLoading ? (
              <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
            ) : appsPanelError ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                <p className="text-sm text-slate-600">{appsPanelError}</p>
                <button type="button" onClick={() => void loadApplicationPanel()} className="mt-4 inline-flex min-h-11 items-center px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold">
                  {lang === "el" ? "Δοκίμασε ξανά" : "Try again"}
                </button>
              </div>
            ) : rows.length === 0 ? (
              <div className="text-slate-500 text-sm border border-dashed border-slate-200 rounded-xl p-8 text-center space-y-4">
                <p>{t.empty}</p>
                <button type="button" onClick={() => { setPanel("campaigns"); openNew(); }} className="inline-flex min-h-11 items-center px-5 rounded-lg bg-slate-900 text-white text-sm font-semibold">
                  {t.empty_cta}
                </button>
              </div>
            ) : rows.every((row) => (appsByCampaign[row.id]?.length ?? 0) === 0) ? (
              <div className="text-slate-500 text-sm border border-dashed border-slate-200 rounded-xl p-8 text-center space-y-4">
                <p>{t.no_apps}</p>
                <button type="button" onClick={() => setPanel("campaigns")} className="inline-flex min-h-11 items-center px-5 rounded-lg bg-slate-900 text-white text-sm font-semibold">
                  {t.title}
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {rows.map((row) => {
                  const apps = appsByCampaign[row.id] || [];
                  if (!apps.length) return null;
                  return (
                    <section key={row.id} className="space-y-3">
                      <h4 className="text-sm font-semibold text-slate-900">
                        {campaignField(row.title, row.title_en, lang === "en" ? "en" : "el")}
                      </h4>
                      {appsToolbar(row.id, apps)}
                      <div className="space-y-3">
                        {sortApps(apps).map((app) => renderApplicant(app))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <>
        <h3 className="text-lg font-medium text-slate-900 mb-3">{t.list_title}</h3>
        {loading ? (
          <div className="space-y-3">
            <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : rows.length === 0 ? (
          <div className="text-slate-500 text-sm border border-dashed border-slate-200 rounded-xl p-8 text-center space-y-4">
            <p>{t.empty}</p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              {t.empty_cta}
            </button>
          </div>
        ) : (
          <ul className="grid items-start gap-4 md:grid-cols-2">
            {rows.map((row) => (
              <li key={row.id} className={expandedId === row.id ? "space-y-3 lg:col-span-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0" : "space-y-3"}>
                <CampaignCard
                  campaign={ownBrand ? { ...row, brands: ownBrand } : row}
                  lang={lang}
                  hideBrand
                  onOpen={() => {
                    // Owner view: drafts open the editor; live/closed campaigns open their applications.
                    if (row.status === "draft") {
                      openEdit(row);
                    } else {
                      toggleApplications(row);
                    }
                  }}
                  footer={
                    <div className="flex flex-col gap-3">
                      <p className="text-xs text-slate-600">
                        {[
                          row.starts_on ? `${x.card_start} ${formatDate(row.starts_on, lang)}` : "",
                          `${appCounts[row.id] ?? 0} ${t.applications}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {row.status === "open" && (
                        <Link href={`/campaigns/${row.id}`} target="_blank" rel="noopener" className="relative z-10 inline-block self-start text-xs text-slate-500 hover:text-blue-600 hover:underline">
                          {x.public_page}
                        </Link>
                      )}
                      <div className="relative z-10 flex flex-wrap gap-2">
                        <button type="button" onClick={() => toggleApplications(row)} className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">
                          {t.applications}
                        </button>
                        <button type="button" onClick={() => openEdit(row)} className="text-sm px-3 py-1.5 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50">{t.edit}</button>
                        <button type="button" onClick={() => remove(row)} className="text-sm px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50">{t.delete}</button>
                      </div>
                    </div>
                  }
                />
                {expandedId === row.id && (
                  <div id={`campaign-apps-${row.id}`} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    {loadingApps === row.id ? (
                      <div className="h-16 rounded-lg bg-slate-200 animate-pulse" />
                    ) : (appsByCampaign[row.id]?.length ?? 0) === 0 ? (
                      <p className="text-sm text-slate-500">{t.no_apps}</p>
                    ) : (
                      <div className="space-y-3">
                        {appsToolbar(row.id, appsByCampaign[row.id] || [])}
                        {sortApps(appsByCampaign[row.id] || []).map((app) => renderApplicant(app))}
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        </>
        )}
      </div>
      <DealCancelDialog
        open={!!cancelApplication}
        lang={lang}
        saving={cancelApplicationSaving}
        onCancel={() => !cancelApplicationSaving && setCancelApplication(null)}
        onConfirm={(reason) => void submitCancelApplication(reason)}
      />
    </div>
  );
}

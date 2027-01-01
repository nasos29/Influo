import { athensCalendarDaysElapsed } from "@/lib/athensCalendar";
import { isCampaignRealDeliveryComplete } from "@/lib/campaignDealCompletion";
import { isCampaignServiceType } from "@/lib/campaignProposalIdempotency";
import {
  DELIVERABLE_AUTOCANCEL_DAYS_AFTER_WARNING,
  DELIVERABLE_AUTOCANCEL_WARNING_DAYS,
  deliverableAutocancelSinceMs,
} from "@/lib/deliveryFlags";
import { isRealDeliveryComplete } from "@/lib/deliveryCompletion";

export type CollaboratorSource = "proposal" | "campaign";

export type AutocancelRow = {
  source: CollaboratorSource;
  id: string;
  influencer_id: string;
  brand_name: string;
  brand_email?: string | null;
  status?: string | null;
  showcase_admin_hidden?: boolean | null;
  deliverable_warning_sent_at?: string | null;
  auto_cancelled_at?: string | null;
  restored_at?: string | null;
  agreement_accepted_at?: string | null;
  reviewed_at?: string | null;
  campaign_title?: string | null;
  service_type?: string | null;
  delivery_submitted_at?: string | null;
  delivery_confirmed_at?: string | null;
  auto_completed_at?: string | null;
  published_post_url?: string | null;
  deliverable_url?: string | null;
  deliverable_status?: string | null;
  delivery_mode?: string | null;
};

/** Proposal fields used to link a campaign application (no FK in production). */
export type LinkedProposalCandidate = {
  id: string;
  influencer_id: string;
  brand_name: string;
  status?: string | null;
  service_type?: string | null;
  agreement_accepted_at?: string | null;
};

const LIVE_PROPOSAL_STATUSES = new Set(["pending", "accepted", "completed"]);

export function normalizeBrandKey(name: string | null | undefined): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function pairKey(influencerId: string, brandName: string): string {
  return `${String(influencerId).trim()}::${normalizeBrandKey(brandName)}`;
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function campaignTitleFromServiceType(serviceType: string | null | undefined): string | null {
  const match = /^(?:Καμπάνια|Campaign):\s*([\s\S]*)$/.exec(String(serviceType || ""));
  const title = match?.[1]?.trim();
  return title || null;
}

function titlesLooselyMatch(a: string, b: string): boolean {
  const left = normalizeBrandKey(a);
  const right = normalizeBrandKey(b);
  if (!left || !right) return false;
  return left === right || left.startsWith(right) || right.startsWith(left);
}

function isLiveProposalStatus(status: string | null | undefined): boolean {
  const st = String(status || "").toLowerCase();
  return !st || LIVE_PROPOSAL_STATUSES.has(st);
}

/**
 * Match a campaign application to a proposal by influencer + brand name.
 * There is no FK; title/service_type disambiguates when a pair has multiple proposals.
 * Ambiguous or missing matches return null so the countdown does not start.
 */
export function matchLinkedProposalForCampaign(
  campaign: { influencer_id: string; brand_name: string; campaign_title?: string | null },
  proposals: LinkedProposalCandidate[]
): LinkedProposalCandidate | null {
  const key = pairKey(campaign.influencer_id, campaign.brand_name);
  const live = proposals.filter((proposal) => {
    if (pairKey(proposal.influencer_id, proposal.brand_name) !== key) return false;
    return isLiveProposalStatus(proposal.status);
  });
  if (!live.length) return null;

  const title = String(campaign.campaign_title || "").trim();
  if (title) {
    const titled = live.filter((proposal) => {
      const fromService = campaignTitleFromServiceType(proposal.service_type);
      return fromService ? titlesLooselyMatch(title, fromService) : false;
    });
    if (titled.length === 1) return titled[0];
    if (titled.length > 1) return null;
  }

  const campaignTyped = live.filter((proposal) => isCampaignServiceType(String(proposal.service_type || "")));
  if (campaignTyped.length === 1) return campaignTyped[0];
  if (campaignTyped.length > 1) return null;

  if (live.length === 1) return live[0];
  return null;
}

/** Copy linked proposal agreement_accepted_at onto a campaign row. Unmatched campaigns stay without agreement. */
export function hydrateCampaignAgreement(
  row: AutocancelRow,
  proposals: LinkedProposalCandidate[]
): AutocancelRow {
  if (row.source !== "campaign") return row;
  const linked = matchLinkedProposalForCampaign(row, proposals);
  return {
    ...row,
    agreement_accepted_at: linked?.agreement_accepted_at ?? null,
  };
}

export function hydrateCampaignAgreements(
  rows: AutocancelRow[],
  proposals: LinkedProposalCandidate[]
): AutocancelRow[] {
  return rows.map((row) => hydrateCampaignAgreement(row, proposals));
}

export function isAutocancelBlockedRow(row: {
  auto_cancelled_at?: string | null;
  cancelled_by?: string | null;
  status?: string | null;
}): boolean {
  if (row.auto_cancelled_at) return true;
  if (String(row.cancelled_by || "").toLowerCase() === "system") return true;
  const st = String(row.status || "").toLowerCase();
  return st === "cancelled" && !!row.auto_cancelled_at;
}

export function hasSubmittedDeliverable(row: AutocancelRow): boolean {
  if (row.delivery_submitted_at || row.delivery_confirmed_at || row.auto_completed_at) return true;
  const url = String(row.published_post_url || row.deliverable_url || "").trim();
  if (url) return true;
  const dStatus = (row.deliverable_status || "").toLowerCase();
  if (dStatus === "submitted" || dStatus === "approved") return true;
  if (row.source === "proposal" && isRealDeliveryComplete(row)) return true;
  if (row.source === "campaign" && isCampaignRealDeliveryComplete(row)) return true;
  return false;
}

/**
 * Countdown start: agreement_accepted_at is required for proposals and campaigns.
 * restored_at restarts the clock only when it is on/after the agreement instant.
 * Campaign reviewed_at is never a fallback.
 */
export function acceptanceInstant(row: AutocancelRow): string | null {
  const agreed = row.agreement_accepted_at || null;
  const agreedMs = parseMs(agreed);
  if (agreedMs == null) return null;
  const restoredMs = parseMs(row.restored_at);
  if (restoredMs != null && restoredMs >= agreedMs) return row.restored_at || null;
  return agreed;
}

/** Warning counts only when it was stamped at or after the agreement/restore countdown start. */
export function hasValidDeliverableWarning(row: AutocancelRow): boolean {
  const start = acceptanceInstant(row);
  const warned = row.deliverable_warning_sent_at;
  if (!start || !warned) return false;
  const startMs = parseMs(start);
  const warnedMs = parseMs(warned);
  if (startMs == null || warnedMs == null) return false;
  return warnedMs >= startMs;
}

export function isPrematureDeliverableWarning(row: AutocancelRow): boolean {
  return !!row.deliverable_warning_sent_at && !hasValidDeliverableWarning(row);
}

export function isAutomaticWarningEligible(row: AutocancelRow, nowMs: number, sinceMs: number | null): boolean {
  if (row.showcase_admin_hidden) return false;
  if (hasSubmittedDeliverable(row)) return false;
  if (hasValidDeliverableWarning(row)) return false;
  if (isAutocancelBlockedRow(row)) return false;
  const accepted = acceptanceInstant(row);
  if (!accepted) return false;
  const acceptedMs = new Date(accepted).getTime();
  if (!Number.isFinite(acceptedMs)) return false;
  if (sinceMs == null || acceptedMs < sinceMs) return false;
  const dueMs = acceptedMs + DELIVERABLE_AUTOCANCEL_WARNING_DAYS * 86_400_000;
  return nowMs >= dueMs;
}

/** Eligible for cron auto-cancel when a valid warning was stamped and 3 Athens days passed. */
export function isAutocancelDue(row: AutocancelRow, nowMs: number): boolean {
  if (row.showcase_admin_hidden) return false;
  if (hasSubmittedDeliverable(row)) return false;
  if (isAutocancelBlockedRow(row)) return false;
  if (!hasValidDeliverableWarning(row)) return false;
  const warned = row.deliverable_warning_sent_at;
  if (!warned) return false;
  return athensCalendarDaysElapsed(warned, DELIVERABLE_AUTOCANCEL_DAYS_AFTER_WARNING, nowMs);
}

export function isActiveDealForAutocancel(row: AutocancelRow): boolean {
  const st = String(row.status || "").toLowerCase();
  if (row.source === "campaign") return st === "accepted";
  return st === "completed" || st === "accepted";
}

export function passesSinceCutoff(row: AutocancelRow, env?: NodeJS.ProcessEnv): boolean {
  const sinceMs = deliverableAutocancelSinceMs(env);
  if (sinceMs == null) return false;
  const accepted = acceptanceInstant(row);
  if (!accepted) return false;
  const ms = new Date(accepted).getTime();
  return Number.isFinite(ms) && ms >= sinceMs;
}

export function canAdminRestoreDeal(row: {
  status?: string | null;
  auto_cancelled_at?: string | null;
  cancelled_by?: string | null;
  delivery_confirmed_at?: string | null;
  auto_completed_at?: string | null;
  deliverable_status?: string | null;
  delivery_submitted_at?: string | null;
  published_post_url?: string | null;
  deliverable_url?: string | null;
  source?: CollaboratorSource;
}): boolean {
  const st = String(row.status || "").toLowerCase();
  if (st !== "cancelled") return false;
  if (isRealDeliveryComplete(row) || isCampaignRealDeliveryComplete(row)) return false;
  const source = row.source ?? "proposal";
  if (
    hasSubmittedDeliverable({
      source,
      id: "",
      influencer_id: "",
      brand_name: "",
      delivery_submitted_at: row.delivery_submitted_at,
      delivery_confirmed_at: row.delivery_confirmed_at,
      auto_completed_at: row.auto_completed_at,
      published_post_url: row.published_post_url,
      deliverable_url: row.deliverable_url,
      deliverable_status: row.deliverable_status,
    })
  ) {
    return false;
  }
  return true;
}

/**
 * Remind the side that has not accepted the agreement summary (days 1, 3, 6; max 3)
 * after the other side accepted. Stop once both have accepted, the deal completes
 * or cancels, or the first acceptance is older than 14 days.
 */

import {
  STAGGERED_REMINDER_DAYS,
  STAGGERED_REMINDER_MAX_AGE_DAYS,
  STAGGERED_REMINDER_MAX_COUNT,
  nextStaggeredReminderWave,
  staggeredReminderCount,
  staggeredReminderEmailType,
  type StaggeredReminderWave,
} from "@/lib/staggeredReminder";

export const AGREEMENT_REMINDER_DAYS = STAGGERED_REMINDER_DAYS;
export const AGREEMENT_REMINDER_MAX_COUNT = STAGGERED_REMINDER_MAX_COUNT;
export const AGREEMENT_REMINDER_MAX_AGE_DAYS = STAGGERED_REMINDER_MAX_AGE_DAYS;

export type AgreementReminderWave = StaggeredReminderWave;
export type AgreementReminderParty = "brand" | "creator";

export type AgreementReminderRow = {
  status?: string | null;
  influencer_agreement_accepted?: boolean | null;
  brand_agreement_accepted?: boolean | null;
  influencer_agreement_accepted_at?: string | null;
  brand_agreement_accepted_at?: string | null;
  agreement_reminder_count?: number | null;
  agreement_reminder_last_sent_at?: string | null;
  agreement_reminder_sent_at?: string | null;
};

export type AgreementReminderDue = {
  target: AgreementReminderParty;
  wave: AgreementReminderWave;
};

/** Who should be reminded, ignoring the 1 / 3 / 6-day schedule, or null if none. */
export function agreementReminderTarget(row: AgreementReminderRow): AgreementReminderParty | null {
  if (String(row.status || "").toLowerCase() !== "accepted") return null;
  const creatorOk = row.influencer_agreement_accepted === true;
  const brandOk = row.brand_agreement_accepted === true;
  if (creatorOk === brandOk) return null;
  const firstAt = creatorOk ? row.influencer_agreement_accepted_at : row.brand_agreement_accepted_at;
  if (!firstAt || !Number.isFinite(Date.parse(firstAt))) return null;
  return creatorOk ? "brand" : "creator";
}

export function firstAgreementAcceptanceAt(row: AgreementReminderRow): string | null {
  const target = agreementReminderTarget(row);
  if (!target) return null;
  return (target === "brand" ? row.influencer_agreement_accepted_at : row.brand_agreement_accepted_at) ?? null;
}

/** Prefer the new stamp; fall back to the old one-shot column so already-reminded deals are not burst. */
export function agreementReminderCount(row: AgreementReminderRow): number {
  const n = staggeredReminderCount(row.agreement_reminder_count);
  if (n > 0) return n;
  return row.agreement_reminder_sent_at ? 1 : 0;
}

export function agreementReminderLastSentAt(row: AgreementReminderRow): string | null {
  return row.agreement_reminder_last_sent_at ?? row.agreement_reminder_sent_at ?? null;
}

export function agreementReminderEmailType(wave: AgreementReminderWave): string {
  return staggeredReminderEmailType("agreement_reminder", wave);
}

/** Which reminder wave is due now, and to whom, or null if none. */
export function nextAgreementReminder(
  row: AgreementReminderRow,
  nowMs = Date.now()
): AgreementReminderDue | null {
  const target = agreementReminderTarget(row);
  if (!target) return null;
  const wave = nextStaggeredReminderWave({
    startAt: firstAgreementAcceptanceAt(row),
    count: agreementReminderCount(row),
    lastSentAt: agreementReminderLastSentAt(row),
    nowMs,
  });
  if (!wave) return null;
  return { target, wave };
}

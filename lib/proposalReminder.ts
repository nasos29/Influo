/**
 * When to email a creator about an unanswered (still pending) brand proposal.
 * Waves at 1, 3 and 6 days after created_at; stop after 3 sends, if the proposal
 * leaves pending, if the creator already replied (counter), or if it is older than 14 days.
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

export const PROPOSAL_REMINDER_DAYS = STAGGERED_REMINDER_DAYS;
export const PROPOSAL_REMINDER_MAX_COUNT = STAGGERED_REMINDER_MAX_COUNT;
export const PROPOSAL_REMINDER_MAX_AGE_DAYS = STAGGERED_REMINDER_MAX_AGE_DAYS;

export type ProposalReminderWave = StaggeredReminderWave;

export type ProposalReminderRow = {
  status?: string | null;
  created_at?: string | null;
  counter_proposal_status?: string | null;
  proposal_reminder_count?: number | null;
  proposal_reminder_last_sent_at?: string | null;
};

export function proposalReminderCount(row: ProposalReminderRow): number {
  return staggeredReminderCount(row.proposal_reminder_count);
}

export function proposalReminderEmailType(wave: ProposalReminderWave): string {
  return staggeredReminderEmailType("proposal_reminder", wave);
}

function creatorAlreadyReplied(row: ProposalReminderRow): boolean {
  const status = String(row.counter_proposal_status || "none").trim().toLowerCase();
  return status !== "" && status !== "none";
}

/** Which reminder wave is due now, or null if none. */
export function nextProposalReminderWave(
  row: ProposalReminderRow,
  nowMs = Date.now()
): ProposalReminderWave | null {
  if (String(row.status || "").toLowerCase() !== "pending") return null;
  if (creatorAlreadyReplied(row)) return null;
  return nextStaggeredReminderWave({
    startAt: row.created_at,
    count: row.proposal_reminder_count,
    lastSentAt: row.proposal_reminder_last_sent_at,
    nowMs,
  });
}

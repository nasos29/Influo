/**
 * When to email a creator about an unanswered (still pending) brand proposal.
 * Waves at 1, 3 and 6 days after created_at; stop after 3 sends, if the proposal
 * leaves pending, if the creator already replied (counter), or if it is older than 14 days.
 * At most one wave is due at a time; later waves also wait the gap from the previous send
 * so a late first reminder does not burst the rest on the next days.
 */

export const PROPOSAL_REMINDER_DAYS = [1, 3, 6] as const;
export const PROPOSAL_REMINDER_MAX_COUNT = 3;
export const PROPOSAL_REMINDER_MAX_AGE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ProposalReminderWave = 1 | 2 | 3;

export type ProposalReminderRow = {
  status?: string | null;
  created_at?: string | null;
  counter_proposal_status?: string | null;
  proposal_reminder_count?: number | null;
  proposal_reminder_last_sent_at?: string | null;
};

export function proposalReminderCount(row: ProposalReminderRow): number {
  const n = Number(row.proposal_reminder_count ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function proposalReminderEmailType(wave: ProposalReminderWave): string {
  return wave === 1 ? "proposal_reminder" : `proposal_reminder_${wave}`;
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

  const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
  if (!Number.isFinite(createdMs)) return null;
  const ageMs = nowMs - createdMs;
  if (ageMs < PROPOSAL_REMINDER_DAYS[0] * DAY_MS) return null;
  if (ageMs > PROPOSAL_REMINDER_MAX_AGE_DAYS * DAY_MS) return null;

  const count = proposalReminderCount(row);
  if (count >= PROPOSAL_REMINDER_MAX_COUNT) return null;

  const wave = (count + 1) as ProposalReminderWave;
  const dueAfterDays = PROPOSAL_REMINDER_DAYS[wave - 1];
  if (ageMs < dueAfterDays * DAY_MS) return null;

  if (count > 0) {
    const lastMs = row.proposal_reminder_last_sent_at
      ? Date.parse(row.proposal_reminder_last_sent_at)
      : NaN;
    const gapDays = PROPOSAL_REMINDER_DAYS[wave - 1] - PROPOSAL_REMINDER_DAYS[wave - 2];
    if (Number.isFinite(lastMs) && nowMs - lastMs < gapDays * DAY_MS) return null;
  }

  return wave;
}

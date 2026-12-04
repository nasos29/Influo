/**
 * Shared 1 / 3 / 6-day reminder schedule (max 3), used for unanswered proposals,
 * counter-proposals, and brand chat follow-ups. At most one wave is due at a time;
 * later waves also wait the gap from the previous send so a late first reminder
 * does not burst the rest.
 */

export const STAGGERED_REMINDER_DAYS = [1, 3, 6] as const;
export const STAGGERED_REMINDER_MAX_COUNT = 3;
export const STAGGERED_REMINDER_MAX_AGE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export type StaggeredReminderWave = 1 | 2 | 3;

export function staggeredReminderCount(value: number | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function staggeredReminderEmailType(prefix: string, wave: StaggeredReminderWave): string {
  return wave === 1 ? prefix : `${prefix}_${wave}`;
}

/** Which reminder wave is due now, or null if none. */
export function nextStaggeredReminderWave(opts: {
  startAt: string | null | undefined;
  count?: number | null;
  lastSentAt?: string | null;
  nowMs?: number;
  maxAgeDays?: number;
}): StaggeredReminderWave | null {
  const nowMs = opts.nowMs ?? Date.now();
  const createdMs = opts.startAt ? Date.parse(opts.startAt) : NaN;
  if (!Number.isFinite(createdMs)) return null;
  const ageMs = nowMs - createdMs;
  if (ageMs < STAGGERED_REMINDER_DAYS[0] * DAY_MS) return null;
  const maxAgeDays = opts.maxAgeDays ?? STAGGERED_REMINDER_MAX_AGE_DAYS;
  if (ageMs > maxAgeDays * DAY_MS) return null;

  const count = staggeredReminderCount(opts.count);
  if (count >= STAGGERED_REMINDER_MAX_COUNT) return null;

  const wave = (count + 1) as StaggeredReminderWave;
  const dueAfterDays = STAGGERED_REMINDER_DAYS[wave - 1];
  if (ageMs < dueAfterDays * DAY_MS) return null;

  if (count > 0) {
    const lastMs = opts.lastSentAt ? Date.parse(opts.lastSentAt) : NaN;
    const gapDays = STAGGERED_REMINDER_DAYS[wave - 1] - STAGGERED_REMINDER_DAYS[wave - 2];
    if (Number.isFinite(lastMs) && nowMs - lastMs < gapDays * DAY_MS) return null;
  }

  return wave;
}

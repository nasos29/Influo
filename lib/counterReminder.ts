/**
 * When to remind a brand about an unanswered creator counter-proposal.
 * Same 1 / 3 / 6-day schedule as pending-proposal reminders, clocked from
 * counter_proposal_created_at. Stops if the counter is no longer pending or
 * the proposal leaves pending.
 */

import {
  nextStaggeredReminderWave,
  staggeredReminderCount,
  staggeredReminderEmailType,
  type StaggeredReminderWave,
} from "@/lib/staggeredReminder";

export type CounterReminderWave = StaggeredReminderWave;

export type CounterReminderRow = {
  status?: string | null;
  counter_proposal_status?: string | null;
  counter_proposal_created_at?: string | null;
  counter_reminder_count?: number | null;
  counter_reminder_last_sent_at?: string | null;
};

export function counterReminderCount(row: CounterReminderRow): number {
  return staggeredReminderCount(row.counter_reminder_count);
}

export function counterReminderEmailType(wave: CounterReminderWave): string {
  return staggeredReminderEmailType("counter_reminder", wave);
}

export function isPendingCounter(row: CounterReminderRow): boolean {
  if (String(row.status || "").toLowerCase() !== "pending") return false;
  return String(row.counter_proposal_status || "").trim().toLowerCase() === "pending";
}

export function nextCounterReminderWave(
  row: CounterReminderRow,
  nowMs = Date.now()
): CounterReminderWave | null {
  if (!isPendingCounter(row)) return null;
  return nextStaggeredReminderWave({
    startAt: row.counter_proposal_created_at,
    count: row.counter_reminder_count,
    lastSentAt: row.counter_reminder_last_sent_at,
    nowMs,
  });
}

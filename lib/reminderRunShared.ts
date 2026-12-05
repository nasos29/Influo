/** Shared helpers for the daily 1 / 3 / 6-day reminder crons. */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  allowRemindersEmail,
  loadNotificationPreferences,
} from "@/lib/notificationPreferences";
import { STAGGERED_REMINDER_MAX_AGE_DAYS } from "@/lib/staggeredReminder";

export async function brandAllowsReminders(
  admin: SupabaseClient,
  brandEmail: string
): Promise<boolean> {
  const email = brandEmail.trim();
  if (!email) return true;
  const brandId =
    (await admin.from("brands").select("id").ilike("contact_email", email).maybeSingle()).data?.id ??
    (await admin.from("brand_private").select("brand_id").ilike("contact_email", email).maybeSingle()).data
      ?.brand_id;
  if (!brandId) return true;
  return allowRemindersEmail(await loadNotificationPreferences(admin, "brand", String(brandId)));
}

export function reminderRunWindow(opts?: { nowMs?: number; limit?: number; dryRun?: boolean }): {
  nowMs: number;
  nowIso: string;
  minCreated: string;
  maxCreated: string;
  limit: number;
  dryRun: boolean;
} {
  const nowMs = opts?.nowMs ?? Date.now();
  return {
    nowMs,
    nowIso: new Date(nowMs).toISOString(),
    minCreated: new Date(nowMs - STAGGERED_REMINDER_MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    maxCreated: new Date(nowMs - 1 * 24 * 60 * 60 * 1000).toISOString(),
    limit: Math.min(Math.max(opts?.limit ?? 40, 1), 100),
    dryRun: opts?.dryRun === true,
  };
}

type StampOpts = {
  table: "proposals" | "conversations";
  id: string | number;
  wave: number;
  currentCount: number;
  countColumn: string;
  lastSentColumn: string;
  logLabel: string;
};

export async function claimReminderStamp(
  admin: SupabaseClient,
  opts: StampOpts & {
    sentAt: string;
    matchEq?: Record<string, string | number | boolean>;
    matchIs?: string[];
  }
): Promise<boolean> {
  if (opts.currentCount !== opts.wave - 1) return false;
  let query = admin
    .from(opts.table)
    .update({
      [opts.countColumn]: opts.wave,
      [opts.lastSentColumn]: opts.sentAt,
    })
    .eq("id", opts.id)
    .eq(opts.countColumn, opts.currentCount);
  for (const [key, value] of Object.entries(opts.matchEq || {})) {
    query = query.eq(key, value);
  }
  for (const key of opts.matchIs || []) {
    query = query.is(key, null);
  }
  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    console.error(`[${opts.logLabel}] claim failed`, opts.id, error.message);
    return false;
  }
  return !!data?.id;
}

export async function releaseReminderStamp(
  admin: SupabaseClient,
  opts: StampOpts & { previousLastSentAt: string | null }
): Promise<void> {
  const { error } = await admin
    .from(opts.table)
    .update({
      [opts.countColumn]: opts.currentCount,
      [opts.lastSentColumn]: opts.previousLastSentAt,
    })
    .eq("id", opts.id)
    .eq(opts.countColumn, opts.wave);
  if (error) console.error(`[${opts.logLabel}] release failed`, opts.id, error.message);
}

export type ReminderRunTotals<T> = {
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  errors: string[];
  dryRun: boolean;
  dueList: T[];
};

export function emptyReminderResult<T>(errorMessage: string, dryRun: boolean): ReminderRunTotals<T> {
  return { checked: 0, due: 0, sent: 0, skipped: 0, errors: [errorMessage], dryRun, dueList: [] };
}

export function noteReminderError(
  errors: string[],
  id: string | number,
  err: unknown,
  logLabel: string
): void {
  const message = err instanceof Error ? err.message : "send failed";
  errors.push(`#${id}: ${message}`);
  console.error(`[${logLabel}]`, id, message);
}

export async function listStampedPendingRows<T>(
  admin: SupabaseClient,
  opts: {
    columns: string;
    createdColumn: string;
    countColumn: string;
    minCreated: string;
    maxCreated: string;
    extraEq?: Record<string, string>;
  }
): Promise<{ rows: T[]; error?: string }> {
  let query = admin
    .from("proposals")
    .select(opts.columns)
    .eq("status", "pending")
    .gte(opts.createdColumn, opts.minCreated)
    .lte(opts.createdColumn, opts.maxCreated)
    .lt(opts.countColumn, 3)
    .order(opts.createdColumn, { ascending: true })
    .limit(200);
  for (const [key, value] of Object.entries(opts.extraEq || {})) {
    query = query.eq(key, value);
  }
  const { data, error } = await query;
  if (error) return { rows: [], error: error.message };
  return { rows: (data || []) as T[] };
}

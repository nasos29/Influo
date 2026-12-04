/**
 * Daily cron: remind brands about unanswered pending counter-proposals (days 1, 3, 6; max 3).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { brandHasAccount, influencerContact } from "@/lib/proposalAccess";
import { mailCounterReminder } from "@/lib/proposalMail";
import { pushParty } from "@/lib/proposalNotify";
import {
  counterReminderCount,
  counterReminderEmailType,
  nextCounterReminderWave,
  type CounterReminderWave,
} from "@/lib/counterReminder";
import {
  brandAllowsReminders,
  claimReminderStamp,
  releaseReminderStamp,
  reminderRunWindow,
} from "@/lib/reminderRunShared";

type Row = {
  id: string | number;
  status: string | null;
  brand_name: string | null;
  brand_email: string | null;
  influencer_id: string;
  service_type: string | null;
  budget: string | null;
  selected_extras: unknown;
  publish_deadline: string | null;
  counter_proposal_status: string | null;
  counter_proposal_budget: string | null;
  counter_proposal_message: string | null;
  counter_proposal_created_at: string | null;
  counter_reminder_count: number | null;
  counter_reminder_last_sent_at: string | null;
};

const SELECT_COLS =
  "id, status, brand_name, brand_email, influencer_id, service_type, budget, selected_extras, publish_deadline, counter_proposal_status, counter_proposal_budget, counter_proposal_message, counter_proposal_created_at, counter_reminder_count, counter_reminder_last_sent_at";

export type CounterReminderDue = {
  id: string | number;
  wave: CounterReminderWave;
  brandName: string;
  createdAt: string | null;
};

function counterStamp(row: Row, wave: CounterReminderWave) {
  return {
    table: "proposals" as const,
    id: row.id,
    wave,
    currentCount: counterReminderCount(row),
    countColumn: "counter_reminder_count",
    lastSentColumn: "counter_reminder_last_sent_at",
    logLabel: "counter-reminders",
  };
}

async function claimCounterReminder(
  admin: SupabaseClient,
  row: Row,
  wave: CounterReminderWave,
  sentAt: string
): Promise<boolean> {
  return claimReminderStamp(admin, {
    ...counterStamp(row, wave),
    sentAt,
    matchEq: { status: "pending", counter_proposal_status: "pending" },
  });
}

async function releaseClaim(admin: SupabaseClient, row: Row, wave: CounterReminderWave): Promise<void> {
  await releaseReminderStamp(admin, {
    ...counterStamp(row, wave),
    previousLastSentAt: row.counter_reminder_last_sent_at,
  });
}

export async function runCounterReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean }
): Promise<{
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  errors: string[];
  dryRun: boolean;
  dueList: CounterReminderDue[];
}> {
  const { nowMs, nowIso, minCreated, maxCreated, limit, dryRun } = reminderRunWindow(opts);
  const errors: string[] = [];
  const dueList: CounterReminderDue[] = [];

  const { data, error } = await admin
    .from("proposals")
    .select(SELECT_COLS)
    .eq("status", "pending")
    .eq("counter_proposal_status", "pending")
    .gte("counter_proposal_created_at", minCreated)
    .lte("counter_proposal_created_at", maxCreated)
    .lt("counter_reminder_count", 3)
    .order("counter_proposal_created_at", { ascending: true })
    .limit(200);
  if (error) {
    return { checked: 0, due: 0, sent: 0, skipped: 0, errors: [error.message], dryRun, dueList };
  }

  const rows = (data || []) as Row[];
  let due = 0;
  let sent = 0;
  let skipped = 0;

  for (const row of rows) {
    if (sent >= limit) break;
    const wave = nextCounterReminderWave(row, nowMs);
    if (!wave) continue;
    due += 1;
    const brandName = row.brand_name || "Επιχείρηση";
    dueList.push({
      id: row.id,
      wave,
      brandName,
      createdAt: row.counter_proposal_created_at,
    });
    if (dryRun) continue;

    if (!(await claimCounterReminder(admin, row, wave, nowIso))) continue;

    try {
      const brandEmail = (row.brand_email || "").trim();
      if (!(await brandAllowsReminders(admin, brandEmail))) {
        await releaseClaim(admin, row, wave);
        skipped += 1;
        continue;
      }
      const influencer = await influencerContact(row.influencer_id);
      const result = await mailCounterReminder({
        to: brandEmail || null,
        brandName,
        influencerName: influencer.name,
        service: row.service_type || "",
        budget: String(row.budget || ""),
        counterBudget: String(row.counter_proposal_budget || ""),
        counterMessage: String(row.counter_proposal_message || ""),
        proposalId: row.id,
        extras: row.selected_extras,
        publishDeadline: row.publish_deadline,
        createdAt: row.counter_proposal_created_at,
        brandHasAccount: brandEmail ? await brandHasAccount(brandEmail) : false,
        wave,
      });
      if (result !== "ok") {
        await releaseClaim(admin, row, wave);
        errors.push(`#${row.id}: send ${result}`);
        continue;
      }
      await pushParty({
        type: counterReminderEmailType(wave),
        side: "brand",
        influencerId: row.influencer_id,
        brandEmail,
        payload: {
          title: wave === 3 ? "Τελευταία υπενθύμιση αντιπρότασης" : "Υπενθύμιση αντιπρότασης",
          body: `${influencer.name} περιμένει την απάντησή σας`.slice(0, 120),
          url: "/brand/dashboard?tab=proposals",
          tag: `counter-reminder-${row.id}`,
        },
      });
      sent += 1;
    } catch (err) {
      await releaseClaim(admin, row, wave);
      const message = err instanceof Error ? err.message : "send failed";
      errors.push(`#${row.id}: ${message}`);
      console.error("[counter-reminders]", row.id, message);
    }
  }

  return { checked: rows.length, due, sent, skipped, errors, dryRun, dueList };
}

/**
 * Daily cron: remind creators about unanswered pending proposals (days 1, 3, 6; max 3).
 * Claims via proposal_reminder_count + proposal_reminder_last_sent_at so two runs cannot
 * double-send. Sends email and a web push. Dry-run lists due rows without claiming, mailing, or pushing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isCollabEmailExcludedInfluencer } from "@/lib/collabEmailExclusion";
import {
  allowRemindersEmail,
  loadNotificationPreferences,
} from "@/lib/notificationPreferences";
import { influencerContact } from "@/lib/proposalAccess";
import { mailPendingProposalReminder } from "@/lib/proposalMail";
import { pushParty } from "@/lib/proposalNotify";
import {
  nextProposalReminderWave,
  proposalReminderCount,
  proposalReminderEmailType,
  type ProposalReminderWave,
} from "@/lib/proposalReminder";

type Row = {
  id: string | number;
  status: string | null;
  created_at: string | null;
  brand_name: string | null;
  brand_email: string | null;
  influencer_id: string;
  service_type: string | null;
  budget: string | null;
  selected_extras: unknown;
  publish_deadline: string | null;
  counter_proposal_status: string | null;
  proposal_reminder_count: number | null;
  proposal_reminder_last_sent_at: string | null;
};

const SELECT_COLS =
  "id, status, created_at, brand_name, brand_email, influencer_id, service_type, budget, selected_extras, publish_deadline, counter_proposal_status, proposal_reminder_count, proposal_reminder_last_sent_at";

export type ProposalReminderDue = {
  id: string | number;
  wave: ProposalReminderWave;
  brandName: string;
  createdAt: string | null;
};

async function claimProposalReminder(
  admin: SupabaseClient,
  row: Row,
  wave: ProposalReminderWave,
  sentAt: string
): Promise<boolean> {
  const current = proposalReminderCount(row);
  if (current !== wave - 1) return false;
  const { data, error } = await admin
    .from("proposals")
    .update({
      proposal_reminder_count: wave,
      proposal_reminder_last_sent_at: sentAt,
    })
    .eq("id", row.id)
    .eq("status", "pending")
    .eq("proposal_reminder_count", current)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[pending-proposal-reminders] claim failed", row.id, error.message);
    return false;
  }
  return !!data?.id;
}

async function releaseClaim(admin: SupabaseClient, row: Row, wave: ProposalReminderWave): Promise<void> {
  const current = proposalReminderCount(row);
  const { error } = await admin
    .from("proposals")
    .update({
      proposal_reminder_count: current,
      proposal_reminder_last_sent_at: row.proposal_reminder_last_sent_at,
    })
    .eq("id", row.id)
    .eq("proposal_reminder_count", wave);
  if (error) console.error("[pending-proposal-reminders] release failed", row.id, error.message);
}

export async function runPendingProposalReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean }
): Promise<{
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  errors: string[];
  dryRun: boolean;
  dueList: ProposalReminderDue[];
}> {
  const nowMs = opts?.nowMs ?? Date.now();
  const limit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
  const dryRun = opts?.dryRun === true;
  const errors: string[] = [];
  const dueList: ProposalReminderDue[] = [];
  const nowIso = new Date(nowMs).toISOString();
  const minCreated = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();
  const maxCreated = new Date(nowMs - 1 * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("proposals")
    .select(SELECT_COLS)
    .eq("status", "pending")
    .gte("created_at", minCreated)
    .lte("created_at", maxCreated)
    .lt("proposal_reminder_count", 3)
    .order("created_at", { ascending: true })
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
    const wave = nextProposalReminderWave(row, nowMs);
    if (!wave) continue;
    due += 1;
    const brandName = row.brand_name || "Επιχείρηση";
    dueList.push({
      id: row.id,
      wave,
      brandName,
      createdAt: row.created_at,
    });
    if (dryRun) continue;

    if (!(await claimProposalReminder(admin, row, wave, nowIso))) continue;

    try {
      if (isCollabEmailExcludedInfluencer(row.influencer_id)) {
        await releaseClaim(admin, row, wave);
        skipped += 1;
        continue;
      }
      const allows = allowRemindersEmail(
        await loadNotificationPreferences(admin, "influencer", row.influencer_id)
      );
      if (!allows) {
        await releaseClaim(admin, row, wave);
        skipped += 1;
        continue;
      }
      const influencer = await influencerContact(row.influencer_id);
      const result = await mailPendingProposalReminder({
        influencerId: row.influencer_id,
        to: influencer.email,
        recipientName: influencer.name,
        brandName,
        service: row.service_type || "",
        budget: String(row.budget || ""),
        proposalId: row.id,
        extras: row.selected_extras,
        publishDeadline: row.publish_deadline,
        createdAt: row.created_at,
        wave,
      });
      if (result !== "ok") {
        await releaseClaim(admin, row, wave);
        errors.push(`#${row.id}: send ${result}`);
        continue;
      }
      await pushParty({
        type: proposalReminderEmailType(wave),
        side: "influencer",
        influencerId: row.influencer_id,
        brandEmail: row.brand_email,
        payload: {
          title: wave === 3 ? "Τελευταία υπενθύμιση πρότασης" : "Υπενθύμιση πρότασης συνεργασίας",
          body: `${brandName} περιμένει την απάντησή σου`.slice(0, 120),
          url: "/dashboard?tab=proposals",
          tag: `proposal-reminder-${row.id}`,
        },
      });
      sent += 1;
    } catch (err) {
      await releaseClaim(admin, row, wave);
      const message = err instanceof Error ? err.message : "send failed";
      errors.push(`#${row.id}: ${message}`);
      console.error("[pending-proposal-reminders]", row.id, message);
    }
  }

  return { checked: rows.length, due, sent, skipped, errors, dryRun, dueList };
}

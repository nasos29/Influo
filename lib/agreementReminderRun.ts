/**
 * Daily cron: remind the side that has not accepted the agreement summary
 * (days 1, 3, 6; max 3). Claims via agreement_reminder_count +
 * agreement_reminder_last_sent_at so two runs cannot double-send. Sends email
 * and a web push. Dry-run lists due rows without claiming, mailing, or pushing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  agreementReminderCount,
  agreementReminderEmailType,
  agreementReminderLastSentAt,
  nextAgreementReminder,
  type AgreementReminderParty,
  type AgreementReminderRow,
  type AgreementReminderWave,
} from "@/lib/agreementReminder";
import { isCollabEmailExcludedInfluencer } from "@/lib/collabEmailExclusion";
import {
  allowRemindersEmail,
  loadNotificationPreferences,
} from "@/lib/notificationPreferences";
import { brandHasAccount, influencerContact } from "@/lib/proposalAccess";
import { mailAgreementReminder } from "@/lib/proposalMail";
import { pushParty } from "@/lib/proposalNotify";
import {
  brandAllowsReminders,
  claimReminderStamp,
  emptyReminderResult,
  noteReminderError,
  releaseReminderStamp,
  reminderRunWindow,
} from "@/lib/reminderRunShared";

type Row = AgreementReminderRow & {
  id: string | number;
  brand_name: string | null;
  brand_email: string | null;
  influencer_id: string;
  service_type: string | null;
  budget: string | null;
  counter_proposal_budget: string | null;
  counter_proposal_status: string | null;
  selected_extras: unknown;
  publish_deadline: string | null;
};

const SELECT_COLS =
  "id, status, brand_name, brand_email, influencer_id, service_type, budget, counter_proposal_budget, counter_proposal_status, selected_extras, publish_deadline, influencer_agreement_accepted, brand_agreement_accepted, influencer_agreement_accepted_at, brand_agreement_accepted_at, agreement_reminder_count, agreement_reminder_last_sent_at, agreement_reminder_sent_at";

function dealAmount(row: Row): string {
  if (row.counter_proposal_status === "accepted" && row.counter_proposal_budget) {
    return String(row.counter_proposal_budget);
  }
  return String(row.budget || "");
}

export type AgreementReminderDueListItem = {
  id: string | number;
  wave: AgreementReminderWave;
  target: AgreementReminderParty;
  brandName: string;
  firstAcceptedAt: string | null;
};

function agreementStamp(row: Row, wave: AgreementReminderWave) {
  return {
    table: "proposals" as const,
    id: row.id,
    wave,
    currentCount: agreementReminderCount(row),
    countColumn: "agreement_reminder_count",
    lastSentColumn: "agreement_reminder_last_sent_at",
    logLabel: "agreement-reminders",
  };
}

async function claimAgreementReminder(
  admin: SupabaseClient,
  row: Row,
  wave: AgreementReminderWave,
  target: AgreementReminderParty,
  sentAt: string
): Promise<boolean> {
  const waitingFlag = target === "brand" ? "brand_agreement_accepted" : "influencer_agreement_accepted";
  return claimReminderStamp(admin, {
    ...agreementStamp(row, wave),
    sentAt,
    matchEq: { status: "accepted", [waitingFlag]: false },
  });
}

async function releaseClaim(admin: SupabaseClient, row: Row, wave: AgreementReminderWave): Promise<void> {
  await releaseReminderStamp(admin, {
    ...agreementStamp(row, wave),
    previousLastSentAt: agreementReminderLastSentAt(row),
  });
}

export async function runAgreementReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean }
): Promise<{
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  errors: string[];
  dryRun: boolean;
  dueList: AgreementReminderDueListItem[];
}> {
  const { nowMs, nowIso, minCreated, limit, dryRun } = reminderRunWindow(opts);
  const errors: string[] = [];
  const dueList: AgreementReminderDueListItem[] = [];

  const { data, error } = await admin
    .from("proposals")
    .select(SELECT_COLS)
    .eq("status", "accepted")
    .lt("agreement_reminder_count", 3)
    .or(
      "and(influencer_agreement_accepted.eq.true,brand_agreement_accepted.eq.false),and(influencer_agreement_accepted.eq.false,brand_agreement_accepted.eq.true)"
    )
    .or(
      `influencer_agreement_accepted_at.gte.${minCreated},brand_agreement_accepted_at.gte.${minCreated}`
    )
    .order("id", { ascending: true })
    .limit(200);
  if (error) return emptyReminderResult(error.message, dryRun);
  const rows = (data || []) as Row[];
  let due = 0;
  let sent = 0;
  let skipped = 0;

  for (const row of rows) {
    if (sent >= limit) break;
    const dueNow = nextAgreementReminder(row, nowMs);
    if (!dueNow) continue;
    due += 1;
    const brandName = row.brand_name || "Επιχείρηση";
    dueList.push({
      id: row.id,
      wave: dueNow.wave,
      target: dueNow.target,
      brandName,
      firstAcceptedAt:
        dueNow.target === "brand"
          ? row.influencer_agreement_accepted_at ?? null
          : row.brand_agreement_accepted_at ?? null,
    });
    if (dryRun) continue;

    if (!(await claimAgreementReminder(admin, row, dueNow.wave, dueNow.target, nowIso))) continue;

    const common = {
      service: row.service_type || "",
      budget: dealAmount(row),
      proposalId: row.id,
      extras: row.selected_extras,
      publishDeadline: row.publish_deadline,
      wave: dueNow.wave,
      influencerId: row.influencer_id,
    };
    try {
      const influencer = await influencerContact(row.influencer_id);
      const brandEmail = (row.brand_email || "").trim();
      if (dueNow.target === "brand") {
        if (!(await brandAllowsReminders(admin, brandEmail))) {
          await releaseClaim(admin, row, dueNow.wave);
          skipped += 1;
          continue;
        }
      } else {
        if (isCollabEmailExcludedInfluencer(row.influencer_id)) {
          await releaseClaim(admin, row, dueNow.wave);
          skipped += 1;
          continue;
        }
        const allows = allowRemindersEmail(
          await loadNotificationPreferences(admin, "influencer", row.influencer_id)
        );
        if (!allows) {
          await releaseClaim(admin, row, dueNow.wave);
          skipped += 1;
          continue;
        }
      }
      const result =
        dueNow.target === "brand"
          ? await mailAgreementReminder({
              ...common,
              to: brandEmail || null,
              recipientName: brandName,
              otherName: influencer.name,
              toBrand: true,
              brandHasAccount: brandEmail ? await brandHasAccount(brandEmail) : false,
            })
          : await mailAgreementReminder({
              ...common,
              to: influencer.email,
              recipientName: influencer.name,
              otherName: brandName,
              toBrand: false,
              brandHasAccount: false,
            });
      if (result !== "ok") {
        await releaseClaim(admin, row, dueNow.wave);
        if (result === "skipped") skipped += 1;
        else errors.push(`#${row.id}: send ${result}`);
        continue;
      }
      const otherName = dueNow.target === "brand" ? influencer.name : brandName;
      await pushParty({
        type: agreementReminderEmailType(dueNow.wave),
        side: dueNow.target === "brand" ? "brand" : "influencer",
        influencerId: row.influencer_id,
        brandEmail: row.brand_email,
        payload: {
          title: dueNow.wave === 3 ? "Τελευταία υπενθύμιση συμφωνίας" : "Υπενθύμιση συμφωνίας",
          body: `${otherName} έχει ήδη αποδεχτεί τη συμφωνία #${row.id}`.slice(0, 120),
          url: dueNow.target === "brand" ? "/brand/dashboard?tab=proposals" : "/dashboard?tab=proposals",
          tag: `agreement-reminder-${row.id}`,
        },
      });
      sent += 1;
    } catch (err) {
      await releaseClaim(admin, row, dueNow.wave);
      noteReminderError(errors, row.id, err, "agreement-reminders");
    }
  }

  return { checked: rows.length, due, sent, skipped, errors, dryRun, dueList };
}

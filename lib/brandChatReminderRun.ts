/**
 * Daily cron: remind brands about unanswered creator chat (days 1, 3, 6; max 3).
 * One reminder thread per conversation. Does not touch messages.email_sent
 * (that flag belongs to the 20-minute unread digest).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { conversationLink } from "@/lib/messageSummary";
import { brandHasAccount } from "@/lib/proposalAccess";
import { mailBrandChatReminder, siteUrl } from "@/lib/proposalMail";
import { pushParty } from "@/lib/proposalNotify";
import {
  brandChatReminderCount,
  brandChatReminderEmailType,
  nextBrandChatReminderWave,
  shouldResetBrandChatReminder,
  type BrandChatReminderWave,
  type BrandChatMessage,
} from "@/lib/brandChatReminder";
import {
  brandAllowsReminders,
  claimReminderStamp,
  releaseReminderStamp,
  reminderRunWindow,
} from "@/lib/reminderRunShared";

type ConversationRow = {
  id: string;
  influencer_id: string | null;
  influencer_name: string | null;
  brand_email: string | null;
  brand_name: string | null;
  closed_at: string | null;
  conversation_kind: string | null;
  last_message_at: string | null;
  brand_chat_reminder_count: number | null;
  brand_chat_reminder_last_sent_at: string | null;
};

type MessageRow = BrandChatMessage & { conversation_id: string };

const CONV_COLS =
  "id, influencer_id, influencer_name, brand_email, brand_name, closed_at, conversation_kind, last_message_at, brand_chat_reminder_count, brand_chat_reminder_last_sent_at";

export type BrandChatReminderDue = {
  id: string;
  wave: BrandChatReminderWave;
  brandName: string;
  creatorName: string;
  unreadCount: number;
  createdAt: string | null;
};

function chatStamp(row: ConversationRow, wave: BrandChatReminderWave) {
  return {
    table: "conversations" as const,
    id: row.id,
    wave,
    currentCount: brandChatReminderCount(row),
    countColumn: "brand_chat_reminder_count",
    lastSentColumn: "brand_chat_reminder_last_sent_at",
    logLabel: "brand-chat-reminders",
  };
}

async function claimChatReminder(
  admin: SupabaseClient,
  row: ConversationRow,
  wave: BrandChatReminderWave,
  sentAt: string
): Promise<boolean> {
  return claimReminderStamp(admin, {
    ...chatStamp(row, wave),
    sentAt,
    matchIs: ["closed_at"],
  });
}

async function releaseClaim(
  admin: SupabaseClient,
  row: ConversationRow,
  wave: BrandChatReminderWave
): Promise<void> {
  await releaseReminderStamp(admin, {
    ...chatStamp(row, wave),
    previousLastSentAt: row.brand_chat_reminder_last_sent_at,
  });
}

async function resetSettledStamps(admin: SupabaseClient, row: ConversationRow): Promise<void> {
  const { error } = await admin
    .from("conversations")
    .update({
      brand_chat_reminder_count: 0,
      brand_chat_reminder_last_sent_at: null,
    })
    .eq("id", row.id)
    .gt("brand_chat_reminder_count", 0);
  if (error) console.error("[brand-chat-reminders] reset failed", row.id, error.message);
}

export async function runBrandChatReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean }
): Promise<{
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  reset: number;
  errors: string[];
  dryRun: boolean;
  dueList: BrandChatReminderDue[];
}> {
  const { nowMs, nowIso, minCreated: minLast, limit, dryRun } = reminderRunWindow(opts);
  const errors: string[] = [];
  const dueList: BrandChatReminderDue[] = [];

  const { data, error } = await admin
    .from("conversations")
    .select(CONV_COLS)
    .eq("conversation_kind", "peer")
    .is("closed_at", null)
    .gte("last_message_at", minLast)
    .order("last_message_at", { ascending: true })
    .limit(200);
  if (error) {
    return { checked: 0, due: 0, sent: 0, skipped: 0, reset: 0, errors: [error.message], dryRun, dueList };
  }

  const rows = (data || []) as ConversationRow[];
  const ids = rows.map((row) => row.id);
  const messagesByConv = new Map<string, MessageRow[]>();
  if (ids.length) {
    const { data: unreadCreator, error: unreadError } = await admin
      .from("messages")
      .select("id, conversation_id, sender_type, read, created_at, content")
      .in("conversation_id", ids)
      .eq("sender_type", "influencer")
      .eq("read", false)
      .order("created_at", { ascending: true })
      .limit(4000);
    if (unreadError) {
      return {
        checked: rows.length,
        due: 0,
        sent: 0,
        skipped: 0,
        reset: 0,
        errors: [unreadError.message],
        dryRun,
        dueList,
      };
    }
    for (const message of (unreadCreator || []) as MessageRow[]) {
      const list = messagesByConv.get(message.conversation_id) || [];
      list.push(message);
      messagesByConv.set(message.conversation_id, list);
    }
    // Latest brand message per thread (may be older than 14 days) so a later streak starts correctly.
    const { data: brandMessages, error: brandError } = await admin
      .from("messages")
      .select("id, conversation_id, sender_type, read, created_at, content")
      .in("conversation_id", ids)
      .eq("sender_type", "brand")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (brandError) {
      return {
        checked: rows.length,
        due: 0,
        sent: 0,
        skipped: 0,
        reset: 0,
        errors: [brandError.message],
        dryRun,
        dueList,
      };
    }
    const seenBrand = new Set<string>();
    for (const message of (brandMessages || []) as MessageRow[]) {
      if (seenBrand.has(message.conversation_id)) continue;
      seenBrand.add(message.conversation_id);
      const list = messagesByConv.get(message.conversation_id) || [];
      list.push(message);
      messagesByConv.set(message.conversation_id, list);
    }
  }

  let due = 0;
  let sent = 0;
  let skipped = 0;
  let reset = 0;

  for (const row of rows) {
    const messages = messagesByConv.get(row.id) || [];
    if (!dryRun && shouldResetBrandChatReminder(row, messages)) {
      await resetSettledStamps(admin, row);
      reset += 1;
      continue;
    }

    if (sent >= limit) continue;
    const dueNow = nextBrandChatReminderWave(row, messages, nowMs);
    if (!dueNow) continue;
    due += 1;
    const brandName = row.brand_name || "Επιχείρηση";
    const creatorName = row.influencer_name || "Δημιουργός";
    dueList.push({
      id: row.id,
      wave: dueNow.wave,
      brandName,
      creatorName,
      unreadCount: dueNow.streak.unreadCount,
      createdAt: dueNow.streak.startAt,
    });
    if (dryRun) continue;

    if (!(await claimChatReminder(admin, row, dueNow.wave, nowIso))) continue;

    try {
      const brandEmail = (row.brand_email || "").trim();
      if (!(await brandAllowsReminders(admin, brandEmail))) {
        await releaseClaim(admin, row, dueNow.wave);
        skipped += 1;
        continue;
      }
      const link = conversationLink(siteUrl(), "brand", row.id);
      const result = await mailBrandChatReminder({
        to: brandEmail || null,
        brandName,
        creatorName,
        unreadCount: dueNow.streak.unreadCount,
        preview: dueNow.streak.lastPreview,
        link,
        conversationId: row.id,
        wave: dueNow.wave,
        brandHasAccount: brandEmail ? await brandHasAccount(brandEmail) : false,
      });
      if (result !== "ok") {
        await releaseClaim(admin, row, dueNow.wave);
        errors.push(`${row.id}: send ${result}`);
        continue;
      }
      if (row.influencer_id) {
        await pushParty({
          type: brandChatReminderEmailType(dueNow.wave),
          side: "brand",
          influencerId: row.influencer_id,
          brandEmail,
          conversationId: row.id,
          payload: {
            title: dueNow.wave === 3 ? "Τελευταία υπενθύμιση μηνύματος" : "Υπενθύμιση αδιάβαστου μηνύματος",
            body: `${creatorName}: ${dueNow.streak.unreadCount === 1 ? "1 αναπάντητο μήνυμα" : `${dueNow.streak.unreadCount} αναπάντητα μηνύματα`}`.slice(0, 120),
            url: `/brand/dashboard?tab=messages&conversation=${encodeURIComponent(row.id)}`,
            tag: `brand-chat-reminder-${row.id}`,
          },
        });
      }
      sent += 1;
    } catch (err) {
      await releaseClaim(admin, row, dueNow.wave);
      const message = err instanceof Error ? err.message : "send failed";
      errors.push(`${row.id}: ${message}`);
      console.error("[brand-chat-reminders]", row.id, message);
    }
  }

  return { checked: rows.length, due, sent, skipped, reset, errors, dryRun, dueList };
}

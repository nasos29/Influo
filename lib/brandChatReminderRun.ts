/**
 * Daily cron: remind brands about unanswered creator chat (days 1, 3, 6; max 3).
 * One reminder thread per conversation. Does not touch messages.email_sent
 * (that flag belongs to the 20-minute unread digest).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { conversationLink } from "@/lib/messageSummary";
import {
  allowRemindersEmail,
  loadNotificationPreferences,
} from "@/lib/notificationPreferences";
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

async function brandAllowsReminders(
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

async function claimChatReminder(
  admin: SupabaseClient,
  row: ConversationRow,
  wave: BrandChatReminderWave,
  sentAt: string
): Promise<boolean> {
  const current = brandChatReminderCount(row);
  if (current !== wave - 1) return false;
  const { data, error } = await admin
    .from("conversations")
    .update({
      brand_chat_reminder_count: wave,
      brand_chat_reminder_last_sent_at: sentAt,
    })
    .eq("id", row.id)
    .is("closed_at", null)
    .eq("brand_chat_reminder_count", current)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[brand-chat-reminders] claim failed", row.id, error.message);
    return false;
  }
  return !!data?.id;
}

async function releaseClaim(
  admin: SupabaseClient,
  row: ConversationRow,
  wave: BrandChatReminderWave
): Promise<void> {
  const current = brandChatReminderCount(row);
  const { error } = await admin
    .from("conversations")
    .update({
      brand_chat_reminder_count: current,
      brand_chat_reminder_last_sent_at: row.brand_chat_reminder_last_sent_at,
    })
    .eq("id", row.id)
    .eq("brand_chat_reminder_count", wave);
  if (error) console.error("[brand-chat-reminders] release failed", row.id, error.message);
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
  const nowMs = opts?.nowMs ?? Date.now();
  const limit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
  const dryRun = opts?.dryRun === true;
  const errors: string[] = [];
  const dueList: BrandChatReminderDue[] = [];
  const nowIso = new Date(nowMs).toISOString();
  const minLast = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();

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

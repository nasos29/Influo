/**
 * Daily cron: remind a peer-chat side about unanswered messages (days 1, 3, 6; max 3).
 * One reminder thread per conversation per side. Does not touch messages.email_sent
 * (that flag belongs to the 20-minute unread digest).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isCollabEmailExcludedInfluencer } from "@/lib/collabEmailExclusion";
import { conversationLink } from "@/lib/messageSummary";
import {
  allowRemindersEmail,
  loadNotificationPreferences,
} from "@/lib/notificationPreferences";
import { brandHasAccount, influencerContact } from "@/lib/proposalAccess";
import { mailPeerChatReminder, siteUrl } from "@/lib/proposalMail";
import { pushParty } from "@/lib/proposalNotify";
import {
  chatReminderCount,
  chatReminderEmailType,
  chatReminderLastSentAt,
  chatReminderStamp,
  nextChatReminderWave,
  shouldResetChatReminder,
  type BrandChatMessage,
  type ChatReminderSide,
  type ChatReminderWave,
} from "@/lib/brandChatReminder";
import {
  brandAllowsReminders,
  claimReminderStamp,
  noteReminderError,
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
  creator_chat_reminder_count: number | null;
  creator_chat_reminder_last_sent_at: string | null;
};

type MessageRow = BrandChatMessage & { conversation_id: string };

const CONV_COLS =
  "id, influencer_id, influencer_name, brand_email, brand_name, closed_at, conversation_kind, last_message_at, brand_chat_reminder_count, brand_chat_reminder_last_sent_at, creator_chat_reminder_count, creator_chat_reminder_last_sent_at";

const SIDES: ChatReminderSide[] = ["brand", "influencer"];

export type PeerChatReminderDue = {
  id: string;
  side: ChatReminderSide;
  wave: ChatReminderWave;
  brandName: string;
  creatorName: string;
  unreadCount: number;
  createdAt: string | null;
};

export type BrandChatReminderDue = Omit<PeerChatReminderDue, "side">;

export type ChatReminderSideResult = {
  checked: number;
  due: number;
  sent: number;
  skipped: number;
  reset: number;
  errors: string[];
  dryRun: boolean;
  dueList: BrandChatReminderDue[];
};

function stampFor(row: ConversationRow, side: ChatReminderSide, wave: ChatReminderWave) {
  const cols = chatReminderStamp(side);
  return {
    table: "conversations" as const,
    id: row.id,
    wave,
    currentCount: chatReminderCount(row, side),
    countColumn: cols.countColumn,
    lastSentColumn: cols.lastSentColumn,
    logLabel: cols.logLabel,
  };
}

async function resetSettledStamps(
  admin: SupabaseClient,
  row: ConversationRow,
  side: ChatReminderSide
): Promise<void> {
  const cols = chatReminderStamp(side);
  const { error } = await admin
    .from("conversations")
    .update({
      [cols.countColumn]: 0,
      [cols.lastSentColumn]: null,
    })
    .eq("id", row.id)
    .gt(cols.countColumn, 0);
  if (error) console.error(`[${cols.logLabel}] reset failed`, row.id, error.message);
}

function emptySide(dryRun: boolean, errors: string[] = []): ChatReminderSideResult {
  return { checked: 0, due: 0, sent: 0, skipped: 0, reset: 0, errors, dryRun, dueList: [] };
}

function withoutSide(item: PeerChatReminderDue): BrandChatReminderDue {
  const { side: _side, ...rest } = item;
  return rest;
}

async function loadMessages(
  admin: SupabaseClient,
  ids: string[]
): Promise<{ messagesByConv: Map<string, MessageRow[]>; error?: string }> {
  const messagesByConv = new Map<string, MessageRow[]>();
  if (!ids.length) return { messagesByConv };

  const { data: unread, error: unreadError } = await admin
    .from("messages")
    .select("id, conversation_id, sender_type, read, created_at, content")
    .in("conversation_id", ids)
    .in("sender_type", ["influencer", "brand"])
    .eq("read", false)
    .order("created_at", { ascending: true })
    .limit(4000);
  if (unreadError) return { messagesByConv, error: unreadError.message };
  for (const message of (unread || []) as MessageRow[]) {
    const list = messagesByConv.get(message.conversation_id) || [];
    list.push(message);
    messagesByConv.set(message.conversation_id, list);
  }

  const { data: recent, error: recentError } = await admin
    .from("messages")
    .select("id, conversation_id, sender_type, read, created_at, content")
    .in("conversation_id", ids)
    .in("sender_type", ["influencer", "brand"])
    .order("created_at", { ascending: false })
    .limit(4000);
  if (recentError) return { messagesByConv, error: recentError.message };

  const seenLatest = new Set<string>();
  for (const message of (recent || []) as MessageRow[]) {
    const key = `${message.conversation_id}:${message.sender_type}`;
    if (seenLatest.has(key)) continue;
    seenLatest.add(key);
    const list = messagesByConv.get(message.conversation_id) || [];
    const already = list.some(
      (item) => item.created_at === message.created_at && item.sender_type === message.sender_type
    );
    if (!already) {
      list.push(message);
      messagesByConv.set(message.conversation_id, list);
    }
  }
  return { messagesByConv };
}

export async function runPeerChatReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean; sides?: ChatReminderSide[] }
): Promise<{ brand: ChatReminderSideResult; creator: ChatReminderSideResult }> {
  const { nowMs, nowIso, minCreated: minLast, limit, dryRun } = reminderRunWindow(opts);
  const sides = opts?.sides?.length ? opts.sides : SIDES;
  const brand = emptySide(dryRun);
  const creator = emptySide(dryRun);
  const bySide = { brand, influencer: creator } as const;

  const { data, error } = await admin
    .from("conversations")
    .select(CONV_COLS)
    .eq("conversation_kind", "peer")
    .is("closed_at", null)
    .gte("last_message_at", minLast)
    .order("last_message_at", { ascending: true })
    .limit(200);
  if (error) {
    brand.errors.push(error.message);
    creator.errors.push(error.message);
    return { brand, creator };
  }

  const rows = (data || []) as ConversationRow[];
  brand.checked = rows.length;
  creator.checked = rows.length;

  const loaded = await loadMessages(admin, rows.map((row) => row.id));
  if (loaded.error) {
    brand.errors.push(loaded.error);
    creator.errors.push(loaded.error);
    return { brand, creator };
  }

  for (const row of rows) {
    const messages = loaded.messagesByConv.get(row.id) || [];
    const brandName = row.brand_name || "Επιχείρηση";
    const creatorName = row.influencer_name || "Δημιουργός";

    for (const side of sides) {
      const result = bySide[side];
      if (shouldResetChatReminder(row, messages, side)) {
        if (!dryRun) await resetSettledStamps(admin, row, side);
        result.reset += 1;
        continue;
      }

      if (result.sent >= limit) continue;
      const dueNow = nextChatReminderWave(row, messages, side, nowMs);
      if (!dueNow) continue;
      result.due += 1;
      result.dueList.push(
        withoutSide({
          id: row.id,
          side,
          wave: dueNow.wave,
          brandName,
          creatorName,
          unreadCount: dueNow.streak.unreadCount,
          createdAt: dueNow.streak.startAt,
        })
      );
      if (dryRun) continue;

      const stamp = stampFor(row, side, dueNow.wave);
      if (!(await claimReminderStamp(admin, { ...stamp, sentAt: nowIso, matchIs: ["closed_at"] }))) {
        continue;
      }

      try {
        const brandEmail = (row.brand_email || "").trim();
        if (side === "brand") {
          if (!(await brandAllowsReminders(admin, brandEmail))) {
            await releaseReminderStamp(admin, {
              ...stamp,
              previousLastSentAt: chatReminderLastSentAt(row, side),
            });
            result.skipped += 1;
            continue;
          }
        } else {
          if (!row.influencer_id || isCollabEmailExcludedInfluencer(row.influencer_id)) {
            await releaseReminderStamp(admin, {
              ...stamp,
              previousLastSentAt: chatReminderLastSentAt(row, side),
            });
            result.skipped += 1;
            continue;
          }
          const allows = allowRemindersEmail(
            await loadNotificationPreferences(admin, "influencer", row.influencer_id)
          );
          if (!allows) {
            await releaseReminderStamp(admin, {
              ...stamp,
              previousLastSentAt: chatReminderLastSentAt(row, side),
            });
            result.skipped += 1;
            continue;
          }
        }

        const recipient = side === "brand" ? "brand" : "influencer";
        const to =
          side === "brand"
            ? brandEmail || null
            : (await influencerContact(row.influencer_id || "")).email;
        const resultMail = await mailPeerChatReminder({
          side,
          to,
          recipientName: side === "brand" ? brandName : creatorName,
          counterpartName: side === "brand" ? creatorName : brandName,
          unreadCount: dueNow.streak.unreadCount,
          preview: dueNow.streak.lastPreview,
          link: conversationLink(siteUrl(), recipient, row.id),
          conversationId: row.id,
          wave: dueNow.wave,
          influencerId: row.influencer_id,
          brandHasAccount: side === "brand" && brandEmail ? await brandHasAccount(brandEmail) : false,
        });
        if (resultMail !== "ok") {
          await releaseReminderStamp(admin, {
            ...stamp,
            previousLastSentAt: chatReminderLastSentAt(row, side),
          });
          result.errors.push(`${row.id}: send ${resultMail}`);
          continue;
        }
        if (row.influencer_id) {
          const unreadLabel =
            dueNow.streak.unreadCount === 1
              ? "1 αναπάντητο μήνυμα"
              : `${dueNow.streak.unreadCount} αναπάντητα μηνύματα`;
          await pushParty({
            type: chatReminderEmailType(side, dueNow.wave),
            side,
            influencerId: row.influencer_id,
            brandEmail,
            conversationId: row.id,
            payload: {
              title: dueNow.wave === 3 ? "Τελευταία υπενθύμιση μηνύματος" : "Υπενθύμιση αδιάβαστου μηνύματος",
              body: `${side === "brand" ? creatorName : brandName}: ${unreadLabel}`.slice(0, 120),
              url:
                side === "brand"
                  ? `/brand/dashboard?tab=messages&conversation=${encodeURIComponent(row.id)}`
                  : `/dashboard?tab=messages&conversation=${encodeURIComponent(row.id)}`,
              tag: `${chatReminderStamp(side).emailPrefix}-${row.id}`,
            },
          });
        }
        result.sent += 1;
      } catch (err) {
        await releaseReminderStamp(admin, {
          ...stamp,
          previousLastSentAt: chatReminderLastSentAt(row, side),
        });
        noteReminderError(result.errors, row.id, err, chatReminderStamp(side).logLabel);
      }
    }
  }

  return { brand, creator };
}

/** Brand-only entry used by tests / callers that do not need the creator side. */
export async function runBrandChatReminders(
  admin: SupabaseClient,
  opts?: { nowMs?: number; limit?: number; dryRun?: boolean }
): Promise<ChatReminderSideResult> {
  const { brand } = await runPeerChatReminders(admin, { ...opts, sides: ["brand"] });
  return brand;
}

/**
 * Follow-up reminders when a brand has not answered a creator in a peer chat.
 * One thread per conversation (not per message). Clock starts at the first
 * unread creator message after the brand's last reply. The 20-minute unread
 * digest in messageSummary.ts remains the first notice; this is the day 1 / 3 / 6
 * follow-up only, and only for brands.
 */

import {
  nextStaggeredReminderWave,
  staggeredReminderCount,
  staggeredReminderEmailType,
  type StaggeredReminderWave,
} from "@/lib/staggeredReminder";

export type BrandChatReminderWave = StaggeredReminderWave;

export type BrandChatMessage = {
  sender_type?: string | null;
  read?: boolean | null;
  created_at?: string | null;
  content?: string | null;
};

export type BrandChatReminderRow = {
  closed_at?: string | null;
  conversation_kind?: string | null;
  brand_chat_reminder_count?: number | null;
  brand_chat_reminder_last_sent_at?: string | null;
};

export type BrandChatUnansweredStreak = {
  startAt: string;
  unreadCount: number;
  lastPreview: string;
};

export function brandChatReminderCount(row: BrandChatReminderRow): number {
  return staggeredReminderCount(row.brand_chat_reminder_count);
}

export function brandChatReminderEmailType(wave: BrandChatReminderWave): string {
  return staggeredReminderEmailType("brand_chat_reminder", wave);
}

export function clipChatPreview(text: string, max = 140): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Συνημμένο αρχείο";
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

/**
 * Current unanswered streak from the creator to the brand, or null when the
 * brand has replied after those messages, has read them, or the thread is closed.
 */
export function brandChatUnansweredStreak(
  row: BrandChatReminderRow,
  messages: BrandChatMessage[]
): BrandChatUnansweredStreak | null {
  if (row.closed_at) return null;
  if (String(row.conversation_kind || "peer").toLowerCase() !== "peer") return null;

  const sorted = [...messages].sort(
    (a, b) => Date.parse(String(a.created_at || "")) - Date.parse(String(b.created_at || ""))
  );

  let lastBrandMs = Number.NaN;
  for (const message of sorted) {
    if (String(message.sender_type || "").toLowerCase() === "brand") {
      const t = Date.parse(String(message.created_at || ""));
      if (Number.isFinite(t)) lastBrandMs = t;
    }
  }

  const unanswered = sorted.filter((message) => {
    if (String(message.sender_type || "").toLowerCase() !== "influencer") return false;
    if (message.read === true) return false;
    const t = Date.parse(String(message.created_at || ""));
    if (!Number.isFinite(t)) return false;
    return !Number.isFinite(lastBrandMs) || t > lastBrandMs;
  });
  if (!unanswered.length) return null;

  const last = unanswered[unanswered.length - 1];
  return {
    startAt: String(unanswered[0].created_at),
    unreadCount: unanswered.length,
    lastPreview: clipChatPreview(String(last?.content || "")),
  };
}

export function nextBrandChatReminderWave(
  row: BrandChatReminderRow,
  messages: BrandChatMessage[],
  nowMs = Date.now()
): { wave: BrandChatReminderWave; streak: BrandChatUnansweredStreak } | null {
  const streak = brandChatUnansweredStreak(row, messages);
  if (!streak) return null;
  const wave = nextStaggeredReminderWave({
    startAt: streak.startAt,
    count: row.brand_chat_reminder_count,
    lastSentAt: row.brand_chat_reminder_last_sent_at,
    nowMs,
  });
  if (!wave) return null;
  return { wave, streak };
}

/** True when stamps should be cleared so a later streak can start fresh. */
export function shouldResetBrandChatReminder(
  row: BrandChatReminderRow,
  messages: BrandChatMessage[]
): boolean {
  if (brandChatReminderCount(row) <= 0 && !row.brand_chat_reminder_last_sent_at) return false;
  return brandChatUnansweredStreak(row, messages) == null;
}

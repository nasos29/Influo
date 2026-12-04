/**
 * Follow-up reminders when one side of a peer chat has not answered the other.
 * One thread per conversation (not per message). Clock starts at the first
 * unread message from the other side after this side's last reply. The
 * 20-minute unread digest in messageSummary.ts remains the first notice;
 * this is the day 1 / 3 / 6 follow-up.
 */

import {
  nextStaggeredReminderWave,
  staggeredReminderCount,
  staggeredReminderEmailType,
  type StaggeredReminderWave,
} from "@/lib/staggeredReminder";

export type ChatReminderSide = "brand" | "influencer";
export type BrandChatReminderWave = StaggeredReminderWave;
export type ChatReminderWave = StaggeredReminderWave;

export type BrandChatMessage = {
  sender_type?: string | null;
  read?: boolean | null;
  created_at?: string | null;
  content?: string | null;
};

export type ChatReminderRow = {
  closed_at?: string | null;
  conversation_kind?: string | null;
  brand_chat_reminder_count?: number | null;
  brand_chat_reminder_last_sent_at?: string | null;
  creator_chat_reminder_count?: number | null;
  creator_chat_reminder_last_sent_at?: string | null;
};

export type BrandChatReminderRow = ChatReminderRow;

export type BrandChatUnansweredStreak = {
  startAt: string;
  unreadCount: number;
  lastPreview: string;
};

export type ChatUnansweredStreak = BrandChatUnansweredStreak;

export function chatReminderStamp(side: ChatReminderSide): {
  countColumn: "brand_chat_reminder_count" | "creator_chat_reminder_count";
  lastSentColumn: "brand_chat_reminder_last_sent_at" | "creator_chat_reminder_last_sent_at";
  emailPrefix: string;
  logLabel: string;
} {
  if (side === "influencer") {
    return {
      countColumn: "creator_chat_reminder_count",
      lastSentColumn: "creator_chat_reminder_last_sent_at",
      emailPrefix: "creator_chat_reminder",
      logLabel: "creator-chat-reminders",
    };
  }
  return {
    countColumn: "brand_chat_reminder_count",
    lastSentColumn: "brand_chat_reminder_last_sent_at",
    emailPrefix: "brand_chat_reminder",
    logLabel: "brand-chat-reminders",
  };
}

export function chatReminderCount(row: ChatReminderRow, side: ChatReminderSide): number {
  const { countColumn } = chatReminderStamp(side);
  return staggeredReminderCount(row[countColumn]);
}

export function chatReminderLastSentAt(row: ChatReminderRow, side: ChatReminderSide): string | null {
  const { lastSentColumn } = chatReminderStamp(side);
  return row[lastSentColumn] ?? null;
}

export function chatReminderEmailType(side: ChatReminderSide, wave: ChatReminderWave): string {
  return staggeredReminderEmailType(chatReminderStamp(side).emailPrefix, wave);
}

export function brandChatReminderCount(row: ChatReminderRow): number {
  return chatReminderCount(row, "brand");
}

export function brandChatReminderEmailType(wave: BrandChatReminderWave): string {
  return chatReminderEmailType("brand", wave);
}

export function clipChatPreview(text: string, max = 140): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Συνημμένο αρχείο";
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

/**
 * Current unanswered streak waiting on `side`, or null when that side has
 * replied after those messages, has read them, or the thread is closed.
 */
export function chatUnansweredStreak(
  row: ChatReminderRow,
  messages: BrandChatMessage[],
  side: ChatReminderSide
): ChatUnansweredStreak | null {
  if (row.closed_at) return null;
  if (String(row.conversation_kind || "peer").toLowerCase() !== "peer") return null;

  const other: ChatReminderSide = side === "brand" ? "influencer" : "brand";
  const sorted = [...messages].sort(
    (a, b) => Date.parse(String(a.created_at || "")) - Date.parse(String(b.created_at || ""))
  );

  let lastOwnMs = Number.NaN;
  for (const message of sorted) {
    if (String(message.sender_type || "").toLowerCase() === side) {
      const t = Date.parse(String(message.created_at || ""));
      if (Number.isFinite(t)) lastOwnMs = t;
    }
  }

  const unanswered = sorted.filter((message) => {
    if (String(message.sender_type || "").toLowerCase() !== other) return false;
    if (message.read === true) return false;
    const t = Date.parse(String(message.created_at || ""));
    if (!Number.isFinite(t)) return false;
    return !Number.isFinite(lastOwnMs) || t > lastOwnMs;
  });
  if (!unanswered.length) return null;

  const last = unanswered[unanswered.length - 1];
  return {
    startAt: String(unanswered[0].created_at),
    unreadCount: unanswered.length,
    lastPreview: clipChatPreview(String(last?.content || "")),
  };
}

export function nextChatReminderWave(
  row: ChatReminderRow,
  messages: BrandChatMessage[],
  side: ChatReminderSide,
  nowMs = Date.now()
): { wave: ChatReminderWave; streak: ChatUnansweredStreak } | null {
  const streak = chatUnansweredStreak(row, messages, side);
  if (!streak) return null;
  const wave = nextStaggeredReminderWave({
    startAt: streak.startAt,
    count: chatReminderCount(row, side),
    lastSentAt: chatReminderLastSentAt(row, side),
    nowMs,
  });
  if (!wave) return null;
  return { wave, streak };
}

export function shouldResetChatReminder(
  row: ChatReminderRow,
  messages: BrandChatMessage[],
  side: ChatReminderSide
): boolean {
  if (chatReminderCount(row, side) <= 0 && !chatReminderLastSentAt(row, side)) return false;
  return chatUnansweredStreak(row, messages, side) == null;
}

export function brandChatUnansweredStreak(
  row: ChatReminderRow,
  messages: BrandChatMessage[]
): ChatUnansweredStreak | null {
  return chatUnansweredStreak(row, messages, "brand");
}

export function nextBrandChatReminderWave(
  row: ChatReminderRow,
  messages: BrandChatMessage[],
  nowMs = Date.now()
): { wave: ChatReminderWave; streak: ChatUnansweredStreak } | null {
  return nextChatReminderWave(row, messages, "brand", nowMs);
}

export function shouldResetBrandChatReminder(
  row: ChatReminderRow,
  messages: BrandChatMessage[]
): boolean {
  return shouldResetChatReminder(row, messages, "brand");
}

import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_NEXT_STEPS } from "../lib/emailNextSteps.ts";
import {
  brandChatReminderEmailType,
  brandChatUnansweredStreak,
  chatReminderEmailType,
  chatUnansweredStreak,
  nextBrandChatReminderWave,
  nextChatReminderWave,
  shouldResetBrandChatReminder,
  shouldResetChatReminder,
} from "../lib/brandChatReminder.ts";
import { isPendingCounter, nextCounterReminderWave, counterReminderEmailType } from "../lib/counterReminder.ts";
import { nextProposalReminderWave } from "../lib/proposalReminder.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-05T07:15:00.000Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

test("counter reminders follow days 1, 3 and 6 and stop when not pending", () => {
  const row = {
    status: "pending",
    counter_proposal_status: "pending",
    counter_proposal_created_at: ago(1),
    counter_reminder_count: 0,
  };
  assert.equal(nextCounterReminderWave(row, NOW), 1);
  assert.equal(nextCounterReminderWave({ ...row, counter_proposal_created_at: ago(0.5) }, NOW), null);
  assert.equal(
    nextCounterReminderWave(
      { ...row, counter_proposal_created_at: ago(3), counter_reminder_count: 1, counter_reminder_last_sent_at: ago(2) },
      NOW
    ),
    2
  );
  assert.equal(nextCounterReminderWave({ ...row, status: "accepted" }, NOW), null);
  assert.equal(nextCounterReminderWave({ ...row, counter_proposal_status: "accepted" }, NOW), null);
  assert.equal(isPendingCounter({ status: "pending", counter_proposal_status: "pending" }), true);
  assert.equal(counterReminderEmailType(1), "counter_reminder");
  assert.equal(counterReminderEmailType(3), "counter_reminder_3");
});

test("brand chat reminders are one thread per conversation and stop when the brand replies or reads", () => {
  const row = { conversation_kind: "peer", closed_at: null, brand_chat_reminder_count: 0 };
  const unanswered = [
    { sender_type: "influencer", read: false, created_at: ago(2), content: "Γεια σας" },
  ];
  assert.equal(nextBrandChatReminderWave(row, unanswered, NOW)?.wave, 1);
  assert.equal(brandChatUnansweredStreak(row, unanswered)?.unreadCount, 1);

  const replied = [
    { sender_type: "influencer", read: false, created_at: ago(3), content: "Πρώτο" },
    { sender_type: "brand", read: true, created_at: ago(2), content: "Απάντηση" },
  ];
  assert.equal(brandChatUnansweredStreak(row, replied), null);
  assert.equal(nextBrandChatReminderWave(row, replied, NOW), null);

  const readOnly = [{ sender_type: "influencer", read: true, created_at: ago(2), content: "Διαβασμένο" }];
  assert.equal(brandChatUnansweredStreak(row, readOnly), null);

  const closed = { ...row, closed_at: ago(0.1) };
  assert.equal(brandChatUnansweredStreak(closed, unanswered), null);

  const laterStreak = [
    { sender_type: "influencer", read: false, created_at: ago(10), content: "Παλιό" },
    { sender_type: "brand", read: true, created_at: ago(8), content: "Οκ" },
    { sender_type: "influencer", read: false, created_at: ago(2), content: "Νέο" },
  ];
  const streak = brandChatUnansweredStreak(row, laterStreak);
  assert.equal(streak?.unreadCount, 1);
  assert.equal(streak?.startAt, ago(2));
  assert.equal(nextBrandChatReminderWave(row, laterStreak, NOW)?.wave, 1);

  const twoUnread = [
    { sender_type: "influencer", read: false, created_at: ago(3), content: "Ένα" },
    { sender_type: "influencer", read: false, created_at: ago(2), content: "Δύο" },
  ];
  assert.equal(brandChatUnansweredStreak(row, twoUnread)?.unreadCount, 2);
  // Clock starts at the first unanswered message, so at day 3 with count 0 only wave 1 is due.
  assert.equal(nextBrandChatReminderWave(row, twoUnread, NOW)?.wave, 1);
});

test("brand chat stamps reset only after the brand has acted", () => {
  const stamped = { conversation_kind: "peer", closed_at: null, brand_chat_reminder_count: 1, brand_chat_reminder_last_sent_at: ago(2) };
  const stillOpen = [{ sender_type: "influencer", read: false, created_at: ago(4), content: "Γεια" }];
  assert.equal(shouldResetBrandChatReminder(stamped, stillOpen), false);
  const settled = [
    { sender_type: "influencer", read: false, created_at: ago(4), content: "Γεια" },
    { sender_type: "brand", read: true, created_at: ago(0.2), content: "Οκ" },
  ];
  assert.equal(shouldResetBrandChatReminder(stamped, settled), true);
  assert.equal(brandChatReminderEmailType(2), "brand_chat_reminder_2");
});

test("a pending proposal with a counter is not reminded to the creator", () => {
  assert.equal(
    nextProposalReminderWave(
      { status: "pending", created_at: ago(2), counter_proposal_status: "pending", proposal_reminder_count: 0 },
      NOW
    ),
    null
  );
});

test("creator chat reminders mirror the brand path and stop when the creator replies or reads", () => {
  const row = { conversation_kind: "peer", closed_at: null, creator_chat_reminder_count: 0 };
  const unanswered = [
    { sender_type: "brand", read: false, created_at: ago(2), content: "Γεια σας" },
  ];
  assert.equal(nextChatReminderWave(row, unanswered, "influencer", NOW)?.wave, 1);
  assert.equal(chatUnansweredStreak(row, unanswered, "influencer")?.unreadCount, 1);
  // A creator-to-brand unanswered streak is not due for the creator.
  assert.equal(chatUnansweredStreak(row, unanswered, "brand"), null);

  const replied = [
    { sender_type: "brand", read: false, created_at: ago(3), content: "Πρώτο" },
    { sender_type: "influencer", read: true, created_at: ago(2), content: "Απάντηση" },
  ];
  assert.equal(chatUnansweredStreak(row, replied, "influencer"), null);
  assert.equal(nextChatReminderWave(row, replied, "influencer", NOW), null);

  const readOnly = [{ sender_type: "brand", read: true, created_at: ago(2), content: "Διαβασμένο" }];
  assert.equal(chatUnansweredStreak(row, readOnly, "influencer"), null);

  const closed = { ...row, closed_at: ago(0.1) };
  assert.equal(chatUnansweredStreak(closed, unanswered, "influencer"), null);

  const stamped = {
    conversation_kind: "peer",
    closed_at: null,
    creator_chat_reminder_count: 1,
    creator_chat_reminder_last_sent_at: ago(2),
  };
  assert.equal(shouldResetChatReminder(stamped, unanswered, "influencer"), false);
  assert.equal(shouldResetChatReminder(stamped, replied, "influencer"), true);
  assert.equal(chatReminderEmailType("influencer", 2), "creator_chat_reminder_2");
});

test("reminder next-step copy exists", () => {
  for (const key of ["counter_reminder_brand", "brand_chat_reminder", "creator_chat_reminder"] as const) {
    const steps = EMAIL_NEXT_STEPS[key];
    assert.ok(steps.length >= 1 && steps.length <= 4);
    for (const s of steps) assert.ok(s.el.trim() && s.en.trim());
  }
});

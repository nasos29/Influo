import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_NEXT_STEPS } from "../lib/emailNextSteps.ts";
import {
  PROPOSAL_REMINDER_DAYS,
  PROPOSAL_REMINDER_MAX_AGE_DAYS,
  PROPOSAL_REMINDER_MAX_COUNT,
  nextProposalReminderWave,
  proposalReminderEmailType,
} from "../lib/proposalReminder.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-05T07:15:00.000Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const pending = {
  status: "pending",
  counter_proposal_status: "none",
  proposal_reminder_count: 0,
  proposal_reminder_last_sent_at: null as string | null,
};

test("first reminder is due at 1 day and not before", () => {
  assert.equal(nextProposalReminderWave({ ...pending, created_at: ago(1) }, NOW), 1);
  assert.equal(nextProposalReminderWave({ ...pending, created_at: ago(0.9) }, NOW), null);
  assert.equal(nextProposalReminderWave({ ...pending, created_at: ago(2) }, NOW), 1);
});

test("second and third reminders follow days 3 and 6, one wave at a time", () => {
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(3), proposal_reminder_count: 1, proposal_reminder_last_sent_at: ago(2) },
      NOW
    ),
    2
  );
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(2.9), proposal_reminder_count: 1, proposal_reminder_last_sent_at: ago(1.9) },
      NOW
    ),
    null
  );
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(6), proposal_reminder_count: 2, proposal_reminder_last_sent_at: ago(3) },
      NOW
    ),
    3
  );
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(6), proposal_reminder_count: 1, proposal_reminder_last_sent_at: ago(1) },
      NOW
    ),
    null,
    "still waiting the 2-day gap after the first send even if day 6 has passed"
  );
});

test("already-pending proposals do not burst: at most the next single wave", () => {
  // 3 days old, never reminded → only wave 1 (not 2 in the same decision)
  assert.equal(nextProposalReminderWave({ ...pending, created_at: ago(3) }, NOW), 1);
  // 10 days old with one reminder sent yesterday → still not wave 2 (gap 2 days)
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(10), proposal_reminder_count: 1, proposal_reminder_last_sent_at: ago(1) },
      NOW
    ),
    null
  );
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(10), proposal_reminder_count: 1, proposal_reminder_last_sent_at: ago(2) },
      NOW
    ),
    2
  );
});

test("stops after 3 sends, when not pending, when the creator replied, or after 14 days", () => {
  assert.equal(
    nextProposalReminderWave(
      { ...pending, created_at: ago(10), proposal_reminder_count: PROPOSAL_REMINDER_MAX_COUNT, proposal_reminder_last_sent_at: ago(4) },
      NOW
    ),
    null
  );
  assert.equal(nextProposalReminderWave({ ...pending, status: "accepted", created_at: ago(2) }, NOW), null);
  assert.equal(nextProposalReminderWave({ ...pending, status: "rejected", created_at: ago(2) }, NOW), null);
  assert.equal(nextProposalReminderWave({ ...pending, status: "cancelled", created_at: ago(2) }, NOW), null);
  assert.equal(
    nextProposalReminderWave({ ...pending, created_at: ago(2), counter_proposal_status: "pending" }, NOW),
    null
  );
  assert.equal(
    nextProposalReminderWave({ ...pending, created_at: ago(PROPOSAL_REMINDER_MAX_AGE_DAYS) }, NOW),
    1,
    "exactly 14 days is still eligible for a first reminder"
  );
  assert.equal(
    nextProposalReminderWave({ ...pending, created_at: ago(PROPOSAL_REMINDER_MAX_AGE_DAYS + 0.01) }, NOW),
    null
  );
});

test("email types and next-step copy exist", () => {
  assert.equal(proposalReminderEmailType(1), "proposal_reminder");
  assert.equal(proposalReminderEmailType(2), "proposal_reminder_2");
  assert.equal(proposalReminderEmailType(3), "proposal_reminder_3");
  assert.deepEqual(PROPOSAL_REMINDER_DAYS, [1, 3, 6]);
  const steps = EMAIL_NEXT_STEPS.proposal_reminder_creator;
  assert.ok(steps.length >= 1 && steps.length <= 4);
  for (const s of steps) assert.ok(s.el.trim() && s.en.trim());
});

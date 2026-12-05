import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_NEXT_STEPS } from "../lib/emailNextSteps.ts";
import {
  AGREEMENT_REMINDER_DAYS,
  AGREEMENT_REMINDER_MAX_AGE_DAYS,
  agreementReminderCount,
  agreementReminderEmailType,
  agreementReminderTarget,
  nextAgreementReminder,
} from "../lib/agreementReminder.ts";
import { BRAND_REVIEW_MARKER, CREATOR_TARGET_REVIEW_FILTER, isBrandTargetReview } from "../lib/brandReview.ts";

const H = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-06T07:20:00.000Z");
const ago = (hours: number) => new Date(NOW - hours * H).toISOString();

const creatorAccepted = {
  status: "accepted",
  influencer_agreement_accepted: true,
  brand_agreement_accepted: false,
  influencer_agreement_accepted_at: ago(36),
};

test("creator accepted → brand is the waiting side", () => {
  assert.equal(agreementReminderTarget(creatorAccepted), "brand");
});

test("brand accepted → creator is the waiting side", () => {
  const row = {
    status: "accepted",
    influencer_agreement_accepted: false,
    brand_agreement_accepted: true,
    brand_agreement_accepted_at: ago(36),
  };
  assert.equal(agreementReminderTarget(row), "creator");
  assert.deepEqual(nextAgreementReminder(row, NOW), { target: "creator", wave: 1 });
});

test("waves at days 1, 3 and 6; never past 14 days or after 3 sends", () => {
  const base = { ...creatorAccepted };
  assert.equal(nextAgreementReminder({ ...base, influencer_agreement_accepted_at: ago(23.9) }, NOW), null);
  assert.deepEqual(nextAgreementReminder({ ...base, influencer_agreement_accepted_at: ago(24) }, NOW), {
    target: "brand",
    wave: 1,
  });
  assert.deepEqual(nextAgreementReminder({ ...base, influencer_agreement_accepted_at: ago(47) }, NOW), {
    target: "brand",
    wave: 1,
  });
  assert.deepEqual(
    nextAgreementReminder(
      {
        ...base,
        influencer_agreement_accepted_at: ago(72),
        agreement_reminder_count: 1,
        agreement_reminder_last_sent_at: ago(48),
      },
      NOW
    ),
    { target: "brand", wave: 2 }
  );
  assert.deepEqual(
    nextAgreementReminder(
      {
        ...base,
        influencer_agreement_accepted_at: ago(6 * 24),
        agreement_reminder_count: 2,
        agreement_reminder_last_sent_at: ago(3 * 24),
      },
      NOW
    ),
    { target: "brand", wave: 3 }
  );
  assert.equal(
    nextAgreementReminder(
      {
        ...base,
        influencer_agreement_accepted_at: ago(72),
        agreement_reminder_count: 1,
        agreement_reminder_last_sent_at: ago(24),
      },
      NOW
    ),
    null,
    "wave 2 waits the 2-day gap after wave 1"
  );
  assert.equal(
    nextAgreementReminder(
      {
        ...base,
        influencer_agreement_accepted_at: ago((AGREEMENT_REMINDER_MAX_AGE_DAYS + 0.1) * 24),
      },
      NOW
    ),
    null,
    "older than 14 days is skipped"
  );
  assert.equal(
    nextAgreementReminder(
      {
        ...base,
        influencer_agreement_accepted_at: ago(10 * 24),
        agreement_reminder_count: 3,
        agreement_reminder_last_sent_at: ago(4 * 24),
      },
      NOW
    ),
    null
  );
  assert.deepEqual(AGREEMENT_REMINDER_DAYS, [1, 3, 6]);
});

test("old one-shot stamp counts as wave 1 so already-reminded deals are not burst", () => {
  const row = {
    ...creatorAccepted,
    influencer_agreement_accepted_at: ago(60),
    agreement_reminder_sent_at: ago(12),
  };
  assert.equal(agreementReminderCount(row), 1);
  assert.equal(nextAgreementReminder(row, NOW), null, "too early for wave 2 and gap is short");
  assert.deepEqual(
    nextAgreementReminder(
      {
        ...creatorAccepted,
        influencer_agreement_accepted_at: ago(5 * 24),
        agreement_reminder_sent_at: ago(3 * 24),
      },
      NOW
    ),
    { target: "brand", wave: 2 }
  );
});

test("both/none accepted, missing timestamp, completed, cancelled or wrong status → no reminder", () => {
  const ok = creatorAccepted;
  assert.equal(agreementReminderTarget({ ...ok, brand_agreement_accepted: true }), null);
  assert.equal(agreementReminderTarget({ ...ok, influencer_agreement_accepted: false }), null);
  assert.equal(agreementReminderTarget({ ...ok, influencer_agreement_accepted_at: null }), null);
  assert.equal(nextAgreementReminder({ ...ok, status: "pending" }, NOW), null);
  assert.equal(nextAgreementReminder({ ...ok, status: "rejected" }, NOW), null);
  assert.equal(nextAgreementReminder({ ...ok, status: "cancelled" }, NOW), null);
  assert.equal(nextAgreementReminder({ ...ok, status: "completed" }, NOW), null);
});

test("email types stay agreement_reminder / _2 / _3", () => {
  assert.equal(agreementReminderEmailType(1), "agreement_reminder");
  assert.equal(agreementReminderEmailType(2), "agreement_reminder_2");
  assert.equal(agreementReminderEmailType(3), "agreement_reminder_3");
});

test("agreement_reminder has a bilingual «Τι κάνω τώρα;» step list", () => {
  const steps = EMAIL_NEXT_STEPS.agreement_reminder;
  assert.ok(steps.length >= 1 && steps.length <= 4);
  for (const s of steps) assert.ok(s.el.trim() && s.en.trim());
});

test("brand-target review marker and creator-review filter", () => {
  assert.equal(isBrandTargetReview(BRAND_REVIEW_MARKER), true);
  assert.equal(isBrandTargetReview(null), false);
  assert.equal(isBrandTargetReview("Instagram post"), false);
  assert.equal(CREATOR_TARGET_REVIEW_FILTER, `project_type.is.null,project_type.neq.${BRAND_REVIEW_MARKER}`);
});

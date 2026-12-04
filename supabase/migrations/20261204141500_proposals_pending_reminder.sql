-- Stamp unanswered (pending) proposal reminder emails sent to the creator.
-- At most three reminders (days 1, 3 and 6), only while the proposal is still pending
-- and at most 14 days old.

alter table public.proposals
  add column if not exists proposal_reminder_count integer not null default 0,
  add column if not exists proposal_reminder_last_sent_at timestamptz;

comment on column public.proposals.proposal_reminder_count is
  'How many unanswered-proposal reminder emails were sent to the creator (max 3).';
comment on column public.proposals.proposal_reminder_last_sent_at is
  'When the last pending-proposal reminder email was sent to the creator.';

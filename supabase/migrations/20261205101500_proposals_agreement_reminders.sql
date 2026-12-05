-- Staggered agreement-acceptance reminders (days 1, 3 and 6; max 3).
-- Backfill from the old one-shot stamp so already-reminded deals are not
-- treated as wave 1 again.

alter table public.proposals
  add column if not exists agreement_reminder_count integer not null default 0,
  add column if not exists agreement_reminder_last_sent_at timestamptz;

update public.proposals
set
  agreement_reminder_count = 1,
  agreement_reminder_last_sent_at = agreement_reminder_sent_at
where agreement_reminder_sent_at is not null
  and coalesce(agreement_reminder_count, 0) = 0;

comment on column public.proposals.agreement_reminder_count is
  'How many agreement-acceptance reminder emails were sent to the waiting side (max 3).';
comment on column public.proposals.agreement_reminder_last_sent_at is
  'When the last agreement-acceptance reminder was sent to the waiting side.';

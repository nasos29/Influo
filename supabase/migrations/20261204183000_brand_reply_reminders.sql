-- Brand follow-up reminders for unanswered counter-proposals and creator chat.
-- Same 1 / 3 / 6-day schedule as pending-proposal reminders (max 3, at most 14 days old).

alter table public.proposals
  add column if not exists counter_reminder_count integer not null default 0,
  add column if not exists counter_reminder_last_sent_at timestamptz;

comment on column public.proposals.counter_reminder_count is
  'How many reminder emails were sent to the brand for an unanswered counter-proposal (max 3).';
comment on column public.proposals.counter_reminder_last_sent_at is
  'When the last counter-proposal reminder email was sent to the brand.';

alter table public.conversations
  add column if not exists brand_chat_reminder_count integer not null default 0,
  add column if not exists brand_chat_reminder_last_sent_at timestamptz;

comment on column public.conversations.brand_chat_reminder_count is
  'How many follow-up reminder emails were sent to the brand for unanswered creator chat (max 3).';
comment on column public.conversations.brand_chat_reminder_last_sent_at is
  'When the last brand chat follow-up reminder was sent.';

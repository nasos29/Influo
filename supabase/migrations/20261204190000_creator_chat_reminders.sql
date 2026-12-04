-- Creator follow-up reminders for unanswered brand chat (same 1 / 3 / 6-day schedule as brands).

alter table public.conversations
  add column if not exists creator_chat_reminder_count integer not null default 0,
  add column if not exists creator_chat_reminder_last_sent_at timestamptz;

comment on column public.conversations.creator_chat_reminder_count is
  'How many follow-up reminder emails were sent to the creator for unanswered brand chat (max 3).';
comment on column public.conversations.creator_chat_reminder_last_sent_at is
  'When the last creator chat follow-up reminder was sent.';

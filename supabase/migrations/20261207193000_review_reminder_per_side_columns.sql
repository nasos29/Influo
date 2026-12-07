-- Per-party review reminder stamps were added in 20261120100000 but that
-- migration never reached production. Re-apply the columns idempotently so
-- campaign (and proposal) review reminder crons can stamp each side.

alter table public.proposals
  add column if not exists brand_review_reminder_sent_at timestamptz,
  add column if not exists influencer_review_reminder_sent_at timestamptz,
  add column if not exists brand_review_reminder_second_sent_at timestamptz,
  add column if not exists influencer_review_reminder_second_sent_at timestamptz;

alter table public.campaign_applications
  add column if not exists brand_review_reminder_sent_at timestamptz,
  add column if not exists influencer_review_reminder_sent_at timestamptz,
  add column if not exists brand_review_reminder_second_sent_at timestamptz,
  add column if not exists influencer_review_reminder_second_sent_at timestamptz;

comment on column public.proposals.brand_review_reminder_sent_at is
  'When the brand received the first delayed review reminder for this deal.';
comment on column public.proposals.influencer_review_reminder_sent_at is
  'When the creator received the first delayed review reminder for this deal.';

-- Copy any real legacy combined stamps onto empty per-side columns.
update public.proposals
set
  brand_review_reminder_sent_at = coalesce(brand_review_reminder_sent_at, review_reminder_sent_at),
  influencer_review_reminder_sent_at = coalesce(influencer_review_reminder_sent_at, review_reminder_sent_at)
where review_reminder_sent_at is not null;

update public.proposals
set
  brand_review_reminder_second_sent_at = coalesce(brand_review_reminder_second_sent_at, review_reminder_second_sent_at),
  influencer_review_reminder_second_sent_at = coalesce(influencer_review_reminder_second_sent_at, review_reminder_second_sent_at)
where review_reminder_second_sent_at is not null;

update public.campaign_applications
set
  brand_review_reminder_sent_at = coalesce(brand_review_reminder_sent_at, review_reminder_sent_at),
  influencer_review_reminder_sent_at = coalesce(influencer_review_reminder_sent_at, review_reminder_sent_at)
where review_reminder_sent_at is not null;

update public.campaign_applications
set
  brand_review_reminder_second_sent_at = coalesce(brand_review_reminder_second_sent_at, review_reminder_second_sent_at),
  influencer_review_reminder_second_sent_at = coalesce(influencer_review_reminder_second_sent_at, review_reminder_second_sent_at)
where review_reminder_second_sent_at is not null;

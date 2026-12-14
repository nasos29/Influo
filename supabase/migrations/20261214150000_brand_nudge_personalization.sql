-- Cached personal opening lines for the per-brand «create a campaign» nudge (Resend).
-- One row per brand; regenerated only when source_hash (site title/meta + bio, or bio) changes.
-- Additive only.

create table if not exists public.brand_nudge_personalization (
  brand_id uuid primary key references public.brands(id) on delete cascade,
  personal_lines_el text,
  source text,
  source_hash text,
  generated_at timestamptz not null default now(),
  constraint brand_nudge_personalization_source_check
    check (source is null or source in ('site', 'bio', 'industry'))
);

comment on table public.brand_nudge_personalization is
  'Cached Greek personal lines for personalized brand no-campaign nudges. Service role only.';

alter table public.brand_nudge_personalization enable row level security;
-- No policies: service role (cron) only.
revoke all on table public.brand_nudge_personalization from anon, authenticated;

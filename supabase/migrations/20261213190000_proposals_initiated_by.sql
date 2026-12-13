-- Who opened the proposal: brand (default) or creator.
-- Do NOT apply to prod from the agent — ship in the PR for ops.

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '120s';

ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS initiated_by text NOT NULL DEFAULT 'brand';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'proposals_initiated_by_check'
      AND conrelid = 'public.proposals'::regclass
  ) THEN
    ALTER TABLE public.proposals
      ADD CONSTRAINT proposals_initiated_by_check
      CHECK (initiated_by IN ('brand', 'creator'));
  END IF;
END $$;

COMMENT ON COLUMN public.proposals.initiated_by IS
  'Who opened the proposal: brand (default) or creator. Existing rows stay brand.';

COMMIT;

-- YouTube official connect: widen social_connections.platform CHECK + oauth nonce table.
-- Idempotent. Apply manually on prod (see docs/YOUTUBE_CONNECT.md).

ALTER TABLE public.social_connections
  DROP CONSTRAINT IF EXISTS social_connections_platform_check;

ALTER TABLE public.social_connections
  ADD CONSTRAINT social_connections_platform_check
  CHECK (platform IN ('instagram', 'tiktok', 'youtube'));

COMMENT ON TABLE public.social_connections IS
  'Encrypted OAuth tokens for social providers (instagram, tiktok, youtube). Service role only.';

-- One-time OAuth state nonces for YouTube (Google) creator connect. Separate PK space per provider.
CREATE TABLE IF NOT EXISTS public.youtube_oauth_used_nonces (
  nonce TEXT PRIMARY KEY,
  influencer_id UUID NULL REFERENCES public.influencers(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS youtube_oauth_used_nonces_expires_idx
  ON public.youtube_oauth_used_nonces (expires_at);

ALTER TABLE public.youtube_oauth_used_nonces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS youtube_oauth_used_nonces_deny_all ON public.youtube_oauth_used_nonces;
CREATE POLICY youtube_oauth_used_nonces_deny_all ON public.youtube_oauth_used_nonces
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

COMMENT ON TABLE public.youtube_oauth_used_nonces IS
  'Consumed OAuth state nonces for YouTube creator connect. Service role only.';

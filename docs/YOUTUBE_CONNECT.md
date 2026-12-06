# YouTube official connect (Google OAuth)

Creator YouTube connect mirrors Instagram/TikTok official connect. The public UI and start route stay off unless `NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED` is on (rebuild required). While the flag is off, admins, emails in `YOUTUBE_CONNECT_TESTER_EMAILS`, or a visitor with the `yt_test` query param / `influo_yt_tester` cookie (derived from `YOUTUBE_CONNECT_TESTER_KEY`) can still connect. The public sees no button. Start still returns 404 for everyone else.

## Environment variables (names only)

| Name | Purpose |
|------|---------|
| `YOUTUBE_OAUTH_CLIENT_ID` | Google OAuth web client ID |
| `YOUTUBE_OAUTH_CLIENT_SECRET` | Google OAuth client secret (server-only) |
| `YOUTUBE_OAUTH_REDIRECT_URI` | Must be `https://www.influo.gr/api/social/youtube/callback` in production |
| `NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED` | `true` / `1` / `yes` to open YouTube connect for everyone (rebuild required); default off |
| `YOUTUBE_CONNECT_TESTER_EMAILS` | Server-only comma-separated allowlist of tester account emails |
| `YOUTUBE_CONNECT_TESTER_KEY` | Server-only secret; `?yt_test=<key>` unlocks the button for that browser (httpOnly cookie) |
| `SOCIAL_TOKEN_ENCRYPTION_KEY` | Existing AES key for encrypting tokens (shared with IG/TT) |
| `SOCIAL_OAUTH_STATE_SECRET` | Existing HMAC secret for signed OAuth state (falls back to encryption key) |

Also relies on existing `NEXT_PUBLIC_SITE_URL` for callback redirects.

## Scopes

- `https://www.googleapis.com/auth/youtube.readonly`
- `https://www.googleapis.com/auth/yt-analytics.readonly`

Authorize uses `access_type=offline`, `prompt=consent`, `include_granted_scopes=true` so a refresh token is always returned on first consent.

## Migration (apply manually on prod)

File: `supabase/migrations/20261207120000_social_connections_youtube.sql`

```sql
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
```

## Routes

- `GET /api/social/youtube/creator/eligibility` — `{ enabled }` for this visitor (admin / allowlist / tester key or cookie / public flag)
- `POST /api/social/youtube/creator/start` — `{ mode: "connect" | "signup", returnTo? }` → `{ authorizeUrl }` (404 `youtube_connect_disabled` unless allowed)
- `GET /api/social/youtube/callback` — creator connect + signup only (nonce replay protection)
- Existing `POST /api/social/creator/disconnect` with `platform: "youtube"` best-effort revokes the Google token
- Existing status / pending claim / avatar routes accept `youtube`

## Accounts username format

Platform label: `YouTube`. Username = channel handle (stored via `normalizeAccountUsername` / leading `@` for handles) or bare `UC…` channel id when no handle.

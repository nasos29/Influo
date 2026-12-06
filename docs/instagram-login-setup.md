# Instagram API with Instagram Login (setup)

Influo creator Instagram connect can use **Instagram API with Instagram Login** (Business Login for Instagram) instead of Facebook Login for Business. No Facebook Page is required. Admin/test IG flow stays on Facebook Login.

## Feature flag

| Env | Values | Default |
| --- | --- | --- |
| `SOCIAL_IG_LOGIN_MODE` | `instagram` \| `facebook` | unset → `facebook` (current behavior) |

When `instagram` but `INSTAGRAM_LOGIN_APP_ID` / `INSTAGRAM_LOGIN_APP_SECRET` are missing, the app **falls back to facebook** and logs a one-line warning.

## Env vars (names only — never commit secrets)

```env
SOCIAL_IG_LOGIN_MODE=instagram
INSTAGRAM_LOGIN_APP_ID=
INSTAGRAM_LOGIN_APP_SECRET=
INSTAGRAM_LOGIN_REDIRECT_URI=https://www.influo.gr/api/social/instagram/callback
# optional:
# INSTAGRAM_LOGIN_FORCE_REAUTH=true
```

Same callback route as today: `/api/social/instagram/callback`.

Connected rows store `config_id = instagram_login` (no DB migration). Stats/token refresh use `graph.instagram.com` for those rows; existing Facebook Login rows keep working on `graph.facebook.com`.

## Meta App Dashboard checklist

1. **Create / open a Meta app** with the **Instagram** product.
2. Open **Instagram → API setup with Instagram login** (not “API setup with Facebook login”).
3. **Business login settings**
   - Copy **Instagram App ID** → `INSTAGRAM_LOGIN_APP_ID`
   - Copy **Instagram App Secret** → `INSTAGRAM_LOGIN_APP_SECRET`
   - Add **Valid OAuth redirect URIs**, exactly matching `INSTAGRAM_LOGIN_REDIRECT_URI`  
     (e.g. `https://www.influo.gr/api/social/instagram/callback` — check trailing slash in the dashboard).
4. **Permissions / scopes** requested by Influo:
   - `instagram_business_basic`
   - `instagram_business_manage_insights`
5. **Deauthorize callback URL** and **Data deletion request URL**  
   Configure under the app’s Instagram / settings so Meta can notify you when a user removes the app or requests deletion (required for App Review / privacy compliance). Point them at your existing privacy/deletion handlers if you already have them.
6. **Development mode / Instagram testers**  
   While the app is in Development, only Instagram accounts added as **Instagram Testers** (and who accept the invite) can complete Login. Add each tester under App Roles / Instagram testers.
7. **App Review / Advanced Access**  
   For creators who are **not** testers (production / Live mode):
   - Submit **App Review** for `instagram_business_basic` and `instagram_business_manage_insights`.
   - Request **Advanced Access** for those permissions so you can serve Instagram professional accounts you do not own or manage.
   - Provide use-case details, screencast of the connect flow, and privacy policy URL.

## What Influo does with the tokens

1. Authorize: `https://www.instagram.com/oauth/authorize` (scopes above; `enable_fb_login=false`).
2. Exchange code: `POST https://api.instagram.com/oauth/access_token` (strip trailing `#_` from `code`).
3. Long-lived (~60 days): `GET https://graph.instagram.com/access_token?grant_type=ig_exchange_token`.
4. Refresh (token ≥24h old, still valid): `GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token` — wired into the existing official sync / token refresh path.
5. Profile: `GET https://graph.instagram.com/<version>/me?fields=user_id,username,name,account_type,...`  
   Only `BUSINESS` / `MEDIA_CREATOR` are accepted; otherwise same `personal_account` error as today.
6. Stats / insights: `graph.instagram.com` (`/me/media`, `/{ig-id}/insights`, follower demographics when followers ≥ 100).

## Facebook Login path (unchanged)

Leave `SOCIAL_IG_LOGIN_MODE` unset or `facebook`. Admin spike at `/admin/integrations/instagram` always uses Facebook Login for Business (`config_id`, Page/account picker). Existing creator rows with a Meta config id continue to use `graph.facebook.com`.

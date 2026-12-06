# Influo – Google OAuth verification pack (YouTube) — DRAFT, NOT SUBMITTED

Project: influo-analytics · App: Influo · Domain: influo.gr
Redirect URI: https://www.influo.gr/api/social/youtube/callback
Scopes (both "sensitive", not "restricted"):
- https://www.googleapis.com/auth/youtube.readonly
- https://www.googleapis.com/auth/yt-analytics.readonly

## 1. Scope justification (paste into the verification form, English)

**App purpose.** Influo (https://www.influo.gr) is a marketplace where content creators publish a profile and brands in Greece/Europe find and hire them for paid collaborations. Brands decide based on a creator's audience size and engagement. Today creators type these numbers by hand or we estimate them by scraping public pages, which is inaccurate and easy to fake. With "Connect YouTube" a creator proves ownership of their channel and Influo shows the real numbers with a "Verified stats" badge.

**youtube.readonly** – Used to read, with the creator's consent, (a) the creator's own channel identity (channel ID, title, handle, avatar) to prefill their Influo profile and to make sure one channel is linked to one Influo profile, (b) channel statistics (subscriber count, total views, video count), and (c) statistics of the creator's recent public uploads (views, likes, comment counts, titles, thumbnails) to compute average views and engagement rate and to show top videos on the profile. We never upload, edit, delete, like, comment on or otherwise modify anything. A narrower scope is not enough: channels.list with mine=true, playlistItems.list and videos.list statistics require youtube.readonly; there is no more limited scope that returns the creator's own channel statistics.

**yt-analytics.readonly** – Used only to read aggregated audience demographics of the creator's own channel (viewerPercentage by age group and gender, and by country, last 90 days) through the YouTube Analytics API. Brands choose creators by audience (for example "mostly women 25-34 in Greece"), and these figures are only available from the owner's Analytics. We do not request revenue or monetary reports and only call reports with these audience dimensions. If demographics are not available for a channel (too small or no data) the profile simply shows no demographics.

**Data handling.** Tokens are stored encrypted on our server; only aggregated numbers and public channel info are stored in the profile; nothing is sold, shared with advertisers or used for ads or to train generative AI models. Sync runs once a day. The creator can disconnect at any time in Profile → Edit → Platforms (we revoke the Google token) or at https://myaccount.google.com/permissions. On disconnect or account deletion we delete tokens immediately and derived stats within 30 days. Influo's use and transfer to any other app of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.

## 2. Demo video script (English UI, ~3–4 min, unlisted YouTube link)

Requirements from Google: show the real OAuth consent screen in a browser with the address bar visible and the client ID in the URL, show the app name and the full flow for every scope, and show where the data is used. Use English language for the Google screens (add `&hl=en` if needed). Record with the production app (https://www.influo.gr) with the flag NEXT_PUBLIC_SOCIAL_YT_CONNECT_ENABLED on, using a test user added in the OAuth consent screen "Test users" list while in Testing mode.

1. (0:00) Show https://www.influo.gr homepage, then the footer link to the Privacy Policy; open /en/privacy and scroll to the "YouTube API Services" section (Limited Use statement, revoke instructions).
2. (0:25) Click "Sign up as creator". Point at the "Sign up with YouTube" button and the text that mentions the YouTube Terms of Service and Privacy Policy.
3. (0:40) Click it. Show the Google account chooser and the consent screen: zoom on the address bar (client_id=… visible, redirect_uri=https://www.influo.gr/api/social/youtube/callback) and read the two requested permissions aloud: "view your YouTube account" and "view YouTube Analytics reports for your YouTube content". Click Allow.
4. (1:10) Back on Influo: show the signup form prefilled with channel name, handle, avatar, subscribers. Finish signup (or, alternatively, open the dashboard of an existing creator → Edit profile → Platforms → "Connect YouTube" → same consent screen).
5. (1:50) Open the creator's public profile: show the YouTube card with "Verified stats" badge, subscribers, average views, engagement rate, top videos (youtube.readonly use) and the audience age/gender/country charts (yt-analytics.readonly use). Say that brands see these numbers when choosing a creator.
6. (2:40) Show where the creator controls data: Edit profile → Platforms → "Disconnect". Click it and show the status goes back to "not connected". Then open https://myaccount.google.com/permissions and show Influo listed (and that access can be removed there).
7. (3:10) Close: state that Influo never modifies the channel, stores tokens encrypted, and does not sell or share Google data.

## 3. What else Google asks for (checklist)

- [ ] Domain influo.gr verified in Google Search Console (same Google account as the Cloud project owner/editor) and added under "Authorized domains" in the consent screen.
- [ ] Consent screen: app name "Influo", logo 120×120, support email, developer contact email, homepage https://www.influo.gr, privacy policy https://www.influo.gr/privacy (must be on the verified domain, link visible on the homepage), terms https://www.influo.gr/terms.
- [ ] Privacy policy contains the Limited Use sentence + YouTube ToS/Google Privacy Policy links (done in the PR; goes live after deploy).
- [ ] Publishing status → "In production" then "Prepare for verification"; paste section 1; add the video link; answer the sensitive-scope questionnaire. Review time is typically a few days to ~3 weeks. Until verified: only the test users (max 100) can connect, with an "unverified app" warning, and Testing-mode refresh tokens expire after 7 days (the cron will mark such connections as "reauth needed").
- [ ] Separate from OAuth verification: YouTube API Services quota. Default quota is 10,000 units/day, enough for ~hundreds of daily syncs (each sync ≈ 5–8 units). If we exceed it, submit the YouTube API Services Audit & Quota Extension form.
- [ ] Do NOT submit before the user approves.

# Launch checklist

The code, infrastructure-as-code, tests and docs are complete (see `FEATURES.md`). Everything below needs a person: an account to open, a contract or KYC to sign, a registration with a regulator, a design, a legal review, or a production change. Work roughly top to bottom; several items take days or weeks of third-party review, so start those first (marked ⏱).

Current production (December 2026): API, worker, realtime and web on **Railway** (auto-deploy from `main`, migrations on deploy), Postgres on **Supabase** (`touchgrass-live`, ap-south-1), phone sign-in with **Firebase**, email with **Brevo**, moderation with **Google Cloud Vision**, weather with **open-meteo**, payments with **Cashfree**. Variables are listed in `infra/railway/production-variables.env` (names only). The Terraform/AWS setup in `infra/terraform` is the documented alternative and is not used.

## 1. Company, legal and compliance

- [ ] ⏱ Company incorporated, PAN/TAN, current account (needed by Cashfree, Apple and Google).
- [ ] ⏱ GST registration; then set `seller_gstin` (receipts print it, D-069).
- [ ] ⏱ **Lawyer review of the legal pages.** `/privacy`, `/terms`, `/refunds`, `/contact` (text in `apps/web/lib/legal.ts`): DPDP Act 2023, consumer law, your company's facts. The terms include the zero-tolerance clause Apple asks for (guideline 1.2, D-239) and the child safety standards Google Play asks social apps for; the privacy policy now lists the production processors, stored contact hashes, cross-border processing and the sign-up selfie (launch review, `STORE_REVIEW_SWEEP.md`).
- [ ] Railway web: `LEGAL_ENTITY_NAME`, `LEGAL_ADDRESS`, `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL`, `SUPPORT_EMAIL`, `SUPPORT_PHONE` (they appear on the legal and contact pages).
- [ ] Appoint the **Grievance Officer** (IT Rules 2021, DPDP Act); answer within 24 hours, resolve within 15 days, as `/contact` promises.
- [ ] Third-party penetration test before the public launch (`SECURITY.md` → remaining risks).

## 2. Payments (Cashfree)

Production has `PAYMENTS_PROVIDER=cashfree` with live keys. Anyone who can host free plans can sell tickets (D-238); payout details can come any time before the payout. The gateway is **Cashfree** (D-236); Razorpay still works as an alternative (`PAYMENTS_PROVIDER=razorpay`, Route payouts). Every ticket's money lands in the TouchGrass Cashfree account; hosts are paid automatically through **Easy Split** once Cashfree enables it, and by hand (bank transfer / UPI from the admin console) until then or whenever Easy Split cannot carry a seat.

**Account and keys**

- [x] ⏱ Cashfree Payment Gateway account and **KYC** (business PAN, bank account, GSTIN if registered, website with the policy pages above). Whitelist the website domain (`touchgrass.co.in`) for checkout in the dashboard (approved).
- [ ] Sandbox first: Dashboard (Test mode) → Developers → API Keys → **App ID** and **Secret Key** → on staging set `PAYMENTS_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=sandbox`.
- [x] Production keys from the same page in Live mode → Railway variables on **both the API and the worker** services: `PAYMENTS_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=production`, and `PAYOUT_DETAILS_KEY` (`openssl rand -base64 48`; it seals hosts' bank details: store it in the password manager and never change it, or hosts must re-enter their details). Leave `PAYMENTS_FAKE_AUTO_SETTLE` and `PAYOUT_METHOD` unset.
- [ ] Webhook (added and verified for payment success, failed, user dropped; **still tick Refund status**): Dashboard → Developers → Webhooks → add `https://api.touchgrass.co.in/v1/webhooks/payments` (webhook version 2025-01-01 or later; signed with the Secret Key, nothing else to configure) and enable: **Payment** success, failed and user dropped; **Refund** status; and, for Easy Split, **Vendor status update** and **Vendor settlement** (initiated, success, failed, reversed). Use the dashboard's "Test" button: the API answers 200 for a signed delivery and 401 otherwise.

**Easy Split (automatic payouts)**

- [ ] ⏱ Ask Cashfree (account manager or support) to **activate Easy Split** on the account, in sandbox and production.
- [ ] Settings → Easy Split → Feature configuration: **Order split delay** at least T+1 (we split each seat within minutes; the default T+1 is fine, longer is safer). If it is set longer, raise Admin → Settings → "Cashfree split window" (`cashfree_split_delay_hours`, default 24) to match.
- [ ] Settings → **Defer Settlement** on, **Defer by days ≥ 47** (`max_paid_sale_days` 45 + 2). Paid plans cannot be sold more than `max_paid_sale_days` ahead, so the vendor's money is always still held when the plan ends; we release it 48 hours after the plan.
- [ ] Vendor settlement cycle: leave Admin → Settings → `cashfree_vendor_schedule` at 2 (T+2) unless Cashfree approved another.
- [ ] Admin → Settings → **payout_method = 1** (Easy Split). Hosts add payout details, PAN and email in the app (Hosting → Payout method); seats sold before their vendor account is active are split once it is, or paid by hand (D-238). Keep it at 0 (manual) until Cashfree confirms live Easy Split.
- [ ] Sandbox test run: a host adds a UPI ID + PAN (sandbox vendors turn active in about 10 minutes), plots a ₹1 plan, a buyer pays, check the split in Easy Split → Transactions after ~3 minutes, end the plan (or move it back in time on staging), check in one buyer, and confirm the release and the no-show debit after the due time, then the settlement webhook marks the payout paid with its UTR.

**Manual payouts (until Easy Split is on, and for anything it cannot carry)**

- [ ] Brief whoever pays hosts (admin role). The routine, every morning: open **Admin → Finance**. The banner says how many payouts are due today or overdue. For each card under "To pay": press **Reveal** (logged) or use **Export due payouts (CSV)** (logged) for a bulk upload in the bank portal (beneficiary, NEFT/UPI, account, IFSC, UPI ID, amount in rupees, the payout id as the reference). Send the money, then **Mark as paid** with the bank's UTR and date. The host is told. A payout is due 48 hours after its plan ends (`payout_due_hours`); overdue cards are red.
- [ ] Holds: "Payout details changed" means the host changed their bank/UPI while money was waiting: call the host on their registered number before pressing **Release**. "No payout method" clears itself when the host adds one. Use **Hold** with a reason for anything suspicious; disputes and headcount flags are answered in Admin → Payments as before.
- [ ] Refunds after a host was paid are taken off their next payout automatically (shown as "Earlier refunds").
- [ ] Decide whether to switch on `refundable_deposits` (Admin → Feature flags, default off). Forfeited deposits stay with the platform (D-229).
- [ ] One real ₹1 plan end to end in production: pay, receipt email, check-in, payout (split + release, or a manual transfer marked paid), a refund, a ticket transfer and a paid +1 claimed by a second account. Export the month's ledger CSV for the accountant.

## 3. Other provider accounts and keys

Railway variables (API and worker unless noted). Empty values count as unset.

- [x] Firebase project: phone sign-in (`PHONE_AUTH_PROVIDER=firebase`, `FIREBASE_PROJECT_ID`); web admin sign-in (`FIREBASE_WEB_API_KEY` on web).
- [x] Brevo (`EMAIL_PROVIDER`, key, verified sender domain).
- [x] Google Cloud Vision for image moderation (`MODERATION_PROVIDER=google-vision`).
- [ ] Expo push: access token with push permission → `EXPO_ACCESS_TOKEN`; APNs key and FCM v1 service account uploaded to EAS (`eas credentials`).
- [ ] Google Maps keys restricted to the app IDs and signing certificates: `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` (expo.dev production environment); server key `GOOGLE_MAPS_API_KEY`.
- [ ] **Sentry** (D-239, D-241): org `touchgrass-5t` has projects `touchgrass-api`, `touchgrass-app` and `touchgrass-web` (created 24 Dec 2026; a test error from each of api and web arrived). Railway: `SENTRY_DSN` (touchgrass-api DSN) on api, worker and realtime; `NEXT_PUBLIC_SENTRY_DSN` (touchgrass-web DSN) on web, then redeploy web (it is baked in at build). App: `EXPO_PUBLIC_SENTRY_DSN` (touchgrass-app DSN) in the expo.dev production and preview environments, then a new build or OTA. Readable stack traces: create a Sentry org auth token and set `SENTRY_AUTH_TOKEN` on the web service (build) and as an EAS secret with `SENTRY_ORG=touchgrass-5t`. Optional: Sentry → Settings → Security & Privacy → Prevent storing of IP addresses (the SDKs already send none).
- [ ] Sentry alert rules (D-240) on the API project: new issues tagged `source:http`, `source:queue:*`, `source:payments.webhook` and `source:outbox-relay` notify the on-call phone/email.
- [ ] `CONTACT_HASH_SECRET` on Railway (API and worker, D-240): `openssl rand -base64 48`, different from every other secret. Until set it is derived from `TOKEN_HASH_PEPPER`; setting it later only means contacts re-match on each member's next sync.
- [ ] Check the API's boot log for `ConfigWarning` lines (D-240: non-https public URLs, example or reused secrets). Fix any on Railway, then the checks can be made fatal.
- [ ] PostHog project → `POSTHOG_API_KEY` (optional; analytics stay first-party otherwise).
- [ ] Uptime monitor on `https://api.touchgrass.co.in/v1/health` and `https://touchgrass.co.in` (for example Better Stack or UptimeRobot, free tier) alerting the on-call phone; GitHub notifications on failed workflows (the nightly live smoke and Maestro runs).

## 4. App stores

The full route through Play Console and App Store Connect is in `STORE_SUBMISSION.md`; listing copy and privacy answers in `STORE_LISTING.md`. Version **1.0.0** (D-239) needs new store builds: OTA updates only reach builds of the same version.

- [ ] ⏱ Google Play Console (organisation account, identity verification) and Apple Developer Program (organisation, D-U-N-S number).
- [ ] Firebase: Android app `app.touchgrass` with the Play app-signing SHA-256; iOS app `app.touchgrass` with `GOOGLE_SERVICE_INFO_PLIST` and the APNs key (silent-push verification needs it; the app declares `remote-notification` background mode).
- [ ] expo.dev production environment has the same variables as preview (Maps key, Sentry DSN).
- [ ] Production Android bundle (Actions → Android build → production) → Play internal testing first; production iOS build → TestFlight.
- [ ] `eas.json` → `submit.production.ios`: `ascAppId` and `appleTeamId` once the App Store Connect app exists; set `EXPO_PUBLIC_APP_STORE_URL` / `EXPO_PUBLIC_PLAY_STORE_URL` (forced-update button) and `NEXT_PUBLIC_APP_STORE_URL` / `NEXT_PUBLIC_PLAY_STORE_URL` on Railway web after approval.
- [ ] Railway web: `ANDROID_SHA256_CERT_FINGERPRINTS` (Play app-signing key) and `APPLE_TEAM_ID`, so share and invite links open the app.
- [ ] Graphics (`STORE_LISTING.md` → Graphics): monochrome notification icon, Play feature graphic, screenshots in English, Telugu and Hindi.
- [ ] Native Telugu and Hindi speakers read the store descriptions and spot-check the app.
- [ ] Screen-reader pass on physical devices (VoiceOver, TalkBack) with the largest system font (`A11Y.md`).
- [ ] Privacy nutrition label (Apple) and Data safety form (Play) from `STORE_LISTING.md` (they now match the privacy policy and the iOS privacy manifest; change all of them together).
- [ ] Reviewer account: a Firebase test phone number, onboarded once, in both stores' review notes; remove it after approval.
- [ ] Clear or accept the open items in `STORE_REVIEW_SWEEP.md` (code changes C1 permission primers and C2 stored contact hashes are the likely rejections).
- [ ] Decide the store name and subtitle (`STORE_KEYWORDS.md` proposes "TouchGrass: Social Plans IRL" / "Weekend meetups with friends"); fill the Apple Ads popularity column first. iOS name, subtitle and keywords only change with a new version.
- [ ] App Store age rating: answer the questionnaire, then set **18+**; Play target audience 18 and over (`STORE_LISTING.md` → Content rating).
- [ ] Play → App content → **Child safety standards** declaration (standards in `/terms` → Child safety, point of contact = Grievance Officer), Health apps (none), Advertising ID (no, after checking the merged manifest).
- [ ] Release build on real phones before submitting: clean install, no dev server, cold start in airplane mode once, then sign-in → Explore → plan → chat → check-in; open the first-run screens on an iPad simulator (iPhone layout in compatibility mode); a Sentry test event from that build arrives.
- [ ] Before the first cloud build: `npx expo-doctor` and `eas config --platform ios --profile production` (and android). After the first Android release build, read the merged manifest's permissions against `STORE_LISTING.md` → Permissions.
- [ ] Reviewer account ready on the day: onboarded in Hyderabad, selfie approved, tutorial done, going to two upcoming plans, in a crew, no unfinished "How was it?" plan; at least five open plans in Hyderabad during the review; server minimum app version left at 1.0.0. Paste the review notes from `STORE_SUBMISSION.md`.
- [ ] Screenshots from `STORE_SCREENSHOTS.md` (current Apple sizes; 4 on Play at 1080×1920 or more), per language.
- [ ] After store release, publish OTA updates to the **production** channel too.

## 5. Production operations

- [x] Domain `touchgrass.co.in` (web), `api.` and `rt.` subdomains on Railway with TLS.
- [x] Database migrated and bootstrapped; first super admin set.
- [x] Live smoke test (`live-smoke.yml`) runs nightly against production.
- [ ] Supabase: confirm the plan's daily backups (and point-in-time recovery if on Pro); restore one backup into a scratch project once. Turn off the Data API (Supabase → Settings → API) if nothing uses it: the app talks to Postgres only through our API.
- [ ] Redis persistence on (Railway Redis volume), so queued jobs survive a restart.
- [ ] Sign in to `/admin`, add the team, set the curator for Hyderabad, check flags (invite gate on for the beta, `paid_needs_host_approval` off unless abuse shows up), create the first invite codes.
- [ ] Smoke test production by hand: sign-up with an invite, onboarding, plot a plan, pull up, chat, check-in, a ₹1 paid plan, report, account export and deletion, `/e/<slug>` and `/invite/<code>` opening the app.

## 6. Launch day

- [ ] Partner venues onboarded (staff PINs given out) and perks configured.
- [ ] Seed real launch plans with hosts; feature a few.
- [ ] Moderation rota for the first weeks (verification queue, reports within 24 hours, held content).
- [ ] Watch the uptime monitor, Sentry and the admin analytics overview.

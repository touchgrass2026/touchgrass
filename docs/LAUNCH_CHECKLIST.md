# Launch checklist

The code, infrastructure-as-code, tests and docs are complete (see `FEATURES.md`). Everything below needs a person: an account to open, a contract or KYC to sign, a registration with a regulator, a design, a legal review, or a production change. Work roughly top to bottom; several items take days or weeks of third-party review, so start those first (marked ⏱).

## 1. Company, legal and compliance

- [ ] ⏱ Company incorporated, PAN/TAN, current account. Needed by Razorpay, Apple, Google and DLT.
- [ ] ⏱ GST registration; then set `seller_gstin` in Terraform (receipts print it, D-069).
- [ ] ⏱ **Lawyer review of the legal pages.** `/privacy`, `/terms`, `/refunds` and `/contact` are built and linked from the website footer, the app's sign-up screen and Settings → Legal (D-163). Their wording lives in `apps/web/lib/legal.ts` and describes what the app really does (data collected, processors, retention, DPDP rights, 18+, community rules, host duties, platform fee, refund rules). Have a lawyer review and edit that file for the DPDP Act 2023, consumer law and your company's facts.
- [ ] Fill the company details in Terraform (`legal_entity_name`, `legal_address`, `grievance_officer_name`, `grievance_officer_email`); they appear on the legal pages.
- [ ] Appoint the **Grievance Officer** (IT Rules 2021, DPDP Act) and make sure someone answers within 24 hours and resolves within 15 days, as `/contact` promises.
- [ ] Choose the support address; set `support_email` in Terraform (shown on `/delete-account` and used as the DMARC report address).
- [ ] Third-party penetration test before public launch (`SECURITY.md` → remaining risks).

## 2. SMS (MSG91) and DLT

- [ ] ⏱ **DLT registration** (TRAI) on a telco portal (Jio, Vodafone Idea or Airtel): principal entity, sender ID (header, e.g. `TCHGRS`), and content templates. Approval takes a few days.
- [ ] Register these templates on DLT and in MSG91 with the same wording:
  - OTP (suggested wording, service-implicit): "{#var#} is your TouchGrass code. It expires in 5 minutes. Don't share it."
  - Flow template used by `MSG91_SMS_FLOW_ID`: live-location share, SOS alert to trusted contacts and invite links (variables as in `apps/api/src/adapters/sms/msg91.sms.ts`).
- [ ] MSG91 account, KYC, credits; put `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`, `MSG91_SMS_FLOW_ID` in the providers secret.
- [ ] Test delivery to Jio, Airtel, Vi and BSNL numbers from production.

## 3. Payments (Cashfree)

Production runs free plans only (`PAYMENTS_PROVIDER=disabled`, D-165) until this section is done. The gateway is **Cashfree** (D-236); Razorpay still works as an alternative (`PAYMENTS_PROVIDER=razorpay`, Route payouts). Every ticket's money lands in the TouchGrass Cashfree account; hosts are paid automatically through **Easy Split** once Cashfree enables it, and by hand (bank transfer / UPI from the admin console) until then or whenever Easy Split cannot carry a seat.

**Account and keys**

- [ ] ⏱ Cashfree Payment Gateway account and **KYC** (business PAN, bank account, GSTIN if registered, website with the policy pages above). Whitelist the website domain (`touchgrass.co.in`) for checkout in the dashboard.
- [ ] Sandbox first: Dashboard (Test mode) → Developers → API Keys → **App ID** and **Secret Key** → on staging set `PAYMENTS_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=sandbox`.
- [ ] Production keys from the same page in Live mode → Railway variables on **both the API and the worker** services: `PAYMENTS_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=production`, and `PAYOUT_DETAILS_KEY` (`openssl rand -base64 48`; it seals hosts' bank details: store it in the password manager and never change it, or hosts must re-enter their details). Leave `PAYMENTS_FAKE_AUTO_SETTLE` and `PAYOUT_METHOD` unset.
- [ ] Webhook: Dashboard → Developers → Webhooks → add `https://api.touchgrass.co.in/v1/webhooks/payments` (webhook version 2025-01-01 or later; signed with the Secret Key, nothing else to configure) and enable: **Payment** success, failed and user dropped; **Refund** status; and, for Easy Split, **Vendor status update** and **Vendor settlement** (initiated, success, failed, reversed). Use the dashboard's "Test" button: the API answers 200 for a signed delivery and 401 otherwise.

**Easy Split (automatic payouts)**

- [ ] ⏱ Ask Cashfree (account manager or support) to **activate Easy Split** on the account, in sandbox and production.
- [ ] Settings → Easy Split → Feature configuration: **Order split delay** at least T+1 (we split each seat within minutes; the default T+1 is fine, longer is safer). If it is set longer, raise Admin → Settings → "Cashfree split window" (`cashfree_split_delay_hours`, default 24) to match.
- [ ] Settings → **Defer Settlement** on, **Defer by days ≥ 47** (`max_paid_sale_days` 45 + 2). Paid plans cannot be sold more than `max_paid_sale_days` ahead, so the vendor's money is always still held when the plan ends; we release it 48 hours after the plan.
- [ ] Vendor settlement cycle: leave Admin → Settings → `cashfree_vendor_schedule` at 2 (T+2) unless Cashfree approved another.
- [ ] Admin → Settings → **payout_method = 1** (Easy Split). From then on approved hosts must add their payout details, PAN and email in the app (Hosting → Payout method) and wait for Cashfree to make their vendor account active before they can sell paid plans.
- [ ] Sandbox test run: a host adds a UPI ID + PAN (sandbox vendors turn active in about 10 minutes), plots a ₹1 plan, a buyer pays, check the split in Easy Split → Transactions after ~3 minutes, end the plan (or move it back in time on staging), check in one buyer, and confirm the release and the no-show debit after the due time, then the settlement webhook marks the payout paid with its UTR.

**Manual payouts (until Easy Split is on, and for anything it cannot carry)**

- [ ] Brief whoever pays hosts (admin role). The routine, every morning: open **Admin → Finance**. The banner says how many payouts are due today or overdue. For each card under "To pay": press **Reveal** (logged) or use **Export due payouts (CSV)** (logged) for a bulk upload in the bank portal (beneficiary, NEFT/UPI, account, IFSC, UPI ID, amount in rupees, the payout id as the reference). Send the money, then **Mark as paid** with the bank's UTR and date. The host is told. A payout is due 48 hours after its plan ends (`payout_due_hours`); overdue cards are red.
- [ ] Holds: "Payout details changed" means the host changed their bank/UPI while money was waiting: call the host on their registered number before pressing **Release**. "No payout method" clears itself when the host adds one. Use **Hold** with a reason for anything suspicious; disputes and headcount flags are answered in Admin → Payments as before.
- [ ] Refunds after a host was paid are taken off their next payout automatically (shown as "Earlier refunds").
- [ ] Decide whether to switch on `refundable_deposits` (Admin → Feature flags, default off). Forfeited deposits stay with the platform (D-229).
- [ ] One real ₹1 plan end to end in production: pay, receipt email, check-in, payout (split + release, or a manual transfer marked paid), a refund, a ticket transfer and a paid +1 claimed by a second account. Export the month's ledger CSV for the accountant.

## 4. Other provider accounts and keys

All go into the providers secret (`terraform output provider_secret_name`) unless noted. Empty values count as unset.

- [ ] Expo: organisation, EAS project (`eas init`) → `EXPO_PUBLIC_EAS_PROJECT_ID` in `eas.json` env; access token with push permission → `EXPO_ACCESS_TOKEN`.
- [ ] Push credentials: APNs key uploaded to EAS (`eas credentials`); FCM v1 service account uploaded to EAS for Android.
- [ ] Google Cloud: Maps SDK for Android/iOS keys restricted to the app IDs and signing certs → `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` / `_IOS_KEY` (EAS secrets); Places/Geocoding server key restricted to the NAT gateway IPs → `GOOGLE_MAPS_API_KEY`.
- [ ] OpenWeather key → `OPENWEATHER_API_KEY`.
- [ ] PostHog project (EU host, as configured) → `POSTHOG_API_KEY`.
- [ ] Sentry projects (API, mobile) → `SENTRY_DSN`; `EXPO_PUBLIC_SENTRY_DSN` as an EAS secret.
- [ ] ⏱ AWS SES: request production access (leave the sandbox) for the domain; DKIM and DMARC records are created by Terraform.
- [ ] AWS Rekognition is used in ap-south-1 through the task role; no key needed. Confirm the service quota.

## 5. App stores

- [ ] ⏱ Apple Developer Program (organisation, D-U-N-S number) → `apple_team_id` in Terraform (universal links).
- [ ] ⏱ Google Play Console (organisation account, identity verification).
- [ ] Create the apps: bundle ID / package `app.touchgrass`.
- [ ] Play: download the app-signing key SHA-256 fingerprint → `android_sha256_cert_fingerprints` in Terraform (App Links); service account JSON for `eas submit` saved as `apps/mobile/play-service-account.json` (gitignored).
- [ ] Design work (`STORE_LISTING.md` → Graphics): app icon, adaptive icon and splash are set from the company logo (D-152); still needed: a monochrome notification icon and the Play feature graphic.
- [ ] Screenshots in English, Telugu and Hindi (`STORE_LISTING.md` lists the screens).
- [ ] Native Telugu and Hindi speakers read the store descriptions (and spot-check the app).
- [ ] Screen-reader pass on physical devices: VoiceOver (iOS) and TalkBack (Android) through sign-up, discover, plan detail, pull up, chat, check-in and safety, with the largest system font (`A11Y.md` → Phase 12).
- [ ] Privacy nutrition label (Apple) and Data safety form (Play) from `STORE_LISTING.md`.
- [ ] Content rating questionnaires (18+ audience).
- [ ] Store review account: set `STORE_REVIEW_PHONE` and `STORE_REVIEW_OTP` in the providers secret, onboard that account once, put both in the review notes, rotate the code after approval.
- [ ] Builds: `eas build --profile production --platform all`, then `eas submit --profile production` (Play goes to the internal track as a draft first).
- [ ] After approval, set `EXPO_PUBLIC_APP_STORE_URL` / `EXPO_PUBLIC_PLAY_STORE_URL` (landing page and share pages link to them).

## 6. Domain and infrastructure

- [ ] ⏱ Register the domain (the configs assume `touchgrass.app`; change `domain` in Terraform and `EXPO_PUBLIC_LINK_HOST` in `eas.json` if different) and create the Route 53 hosted zone; point the registrar's name servers at it.
- [ ] AWS organisation/account for production (and one for staging), root MFA, SSO for the team, billing alarms.
- [ ] Terraform state bucket (versioned, encrypted) and DynamoDB lock table.
- [ ] Office VPN or fixed egress IPs → `admin_allowed_cidrs` (otherwise `/admin` is open to the internet behind OTP only).
- [ ] On-call email for `alarm_email`; confirm the SNS subscription email.

## 7. Production deployment

Follow `infra/terraform/README.md` → First deployment:

- [ ] `terraform init` with the backend config, `terraform apply -target=aws_ecr_repository.app`.
- [ ] Build and push the `api` and `web` images tagged with the git SHA.
- [ ] `terraform apply -var image_tag=<sha>`.
- [ ] Fill the providers secret, then force a new deployment of all four services.
- [ ] Run the migrate task.
- [ ] Run the bootstrap task with `--super-admin <your number>` (reference data + first admin; the dev seed refuses to run in production).
- [ ] Sign in to `/admin`, add the team, set the curator for Hyderabad, check flags (invite gate on for the beta), create the first invite codes.
- [ ] Smoke test production: sign-up with an invite, onboarding, plot a plan, pull up, chat, check-in with the venue PIN, paid plan, report, account export and deletion, `/e/<slug>` share page and the app opening from it (universal links / App Links).
- [ ] Staging load test at production size (`PERFORMANCE.md` → Prove it) and record the results there.
- [ ] Enable RDS and S3 backups checks: restore a snapshot into staging once.

## 8. Launch day

- [ ] Partner venues onboarded (staff PINs given out) and perks configured.
- [ ] Seed real launch plans with the approved hosts; feature a few.
- [ ] Moderation rota for the first weeks (verification queue, reports, held content).
- [ ] Watch the alarms, Sentry and the admin analytics overview.

# Putting TouchGrass on Google Play and the App Store

Step by step, in order. The listing copy, privacy answers and content rating answers are in `STORE_LISTING.md`; this file is the route through the consoles. Production runs on Railway (API, worker, web) and Supabase (database); the app is built on GitHub Actions with `eas build --local` (D-237).

## 0. Before either store

1. **Firebase, production package.** Firebase console → Project settings → Your apps: the Android app `app.touchgrass` must exist (the preview app is `app.touchgrass.preview`). Download `google-services.json` again (it now lists both packages) and replace the GitHub secret `GOOGLE_SERVICES_JSON` with its contents. The production build stops with an error if the file has no client for `app.touchgrass`.
2. **expo.dev production environment.** expo.dev → project → Environment variables: copy every variable the preview builds use (Google Maps Android key, Sentry DSN, and so on) to the **production** environment too. `eas build --profile production` reads that environment, not the preview one.
3. **Reviewer account.** Firebase console → Authentication → Sign-in method → Phone → Phone numbers for testing: add an unused number with a random 6-digit code. Sign in once on a phone with it, use an invite code, and finish onboarding. Keep the number and code for the review notes.
4. **Website.** Railway → web service: set `LEGAL_ENTITY_NAME` (registered business name) and `SUPPORT_PHONE`; both show on `/contact` and the legal pages, which both stores link to.

## 1. Google Play

1. **Developer account**: play.google.com/console, organisation account (D-U-N-S number), identity verification. One-time fee USD 25. Takes a few days.
2. **Create the app**: name TouchGrass, default language English (India), App, Free. Declarations: no ads.
3. **Build the bundle**: GitHub → Actions → **Android build** → Run workflow → profile **production**. About 25 minutes; download the `touchgrass-production` artifact (an `.aab`). The build number goes up by itself on every run.
4. **Internal testing first**: Testing → Internal testing → Create release → upload the `.aab`. Choose **Google-generated app signing key** when asked. Add your own Google account as a tester, install from the opt-in link and check sign-in, Explore, a plan, chat and check-in on a real phone.
5. **App signing fingerprints** (after the first upload): Setup → App signing. Copy both **SHA-256** fingerprints (app signing key and upload key):
   - Firebase console → Project settings → Android app `app.touchgrass` → Add fingerprint (both). Without the app-signing one, phone sign-in fails on Play-installed copies.
   - Railway → web service → `ANDROID_SHA256_CERT_FINGERPRINTS` = both, comma-separated. Share links (`/e/…`) then open the app (check `https://touchgrass.co.in/.well-known/assetlinks.json` is no longer `[]`).
   - Google Cloud console → the Android Maps key → restrict it to `app.touchgrass` with both fingerprints.
6. **Store listing**: Grow → Store presence → Main store listing. Short and full description from `STORE_LISTING.md` (English, then add Telugu and Hindi translations), 512×512 icon, 1024×500 feature graphic, 2–8 phone screenshots.
7. **App content** (Policy → App content), answers in `STORE_LISTING.md`:
   - Privacy policy: `https://touchgrass.co.in/privacy`
   - App access: "All or some functionality is restricted" → the reviewer number and code, plus "use invite code … if asked".
   - Ads: No. Content rating questionnaire: social, user-generated content, users can interact and share location. Target audience: 18 and over.
   - Data safety: from `STORE_LISTING.md`; account deletion URL `https://touchgrass.co.in/delete-account`.
   - Financial features: none (paid plans are tickets for real-world events, paid on the web checkout).
8. **Countries**: India only.
9. **Production release**: new personal developer accounts must run a closed test with 12+ testers for 14 days before production; organisation accounts can go straight to production. Release → Production → Create release → promote the tested build → Send for review (usually 1–7 days).

## 2. Apple App Store

1. **Apple Developer Program** (organisation, D-U-N-S number), USD 99 a year. Approval takes a few days to two weeks.
2. **Team ID** (developer.apple.com → Membership) → Railway web variable `APPLE_TEAM_ID` (universal links), and add it to `apps/mobile/eas.json` `submit.production.ios` together with the App Store Connect app id once the app exists.
3. **Firebase iOS app**: add the iOS app `app.touchgrass` in Firebase, download `GoogleService-Info.plist`, and add it on expo.dev as the file variable `GOOGLE_SERVICE_INFO_PLIST` (production). Upload an APNs key in Firebase (Project settings → Cloud Messaging) so Firebase phone sign-in can verify silently.
4. **Build**: iOS builds need macOS. Use the EAS cloud build from any computer with Node: `npx eas-cli build --platform ios --profile production` in `apps/mobile` (EAS creates the certificates and the provisioning profile when you sign in with the Apple account), then `npx eas-cli submit --platform ios --profile production` to upload it to App Store Connect.
5. **App Store Connect** → the app → TestFlight: install on your iPhone and check the same flows as on Android.
6. **App information**: name, subtitle "Plans, people, IRL", category Social Networking / Lifestyle, age rating questionnaire (unrestricted user content and meeting strangers → 17+), privacy policy URL, App Privacy answers from `STORE_LISTING.md`, screenshots 6.9″ (1320×2868).
7. **Review notes**: reviewer number and code, the invite code, "paid plans are real-world events paid on the web (guideline 3.1.3(e))", and "launch city is Hyderabad".
8. Submit for review (usually 1–3 days).

## 3. After approval

- Railway web: set `NEXT_PUBLIC_PLAY_STORE_URL` and `NEXT_PUBLIC_APP_STORE_URL` (the landing page shows store buttons once they are set) and reply to Cashfree's website review with the store links.
- **Updates**: JavaScript-only changes reach store installs with Actions → **App update** → channel **production** (and **preview** for test phones). Native changes (new native modules, permissions, Expo SDK upgrades) need a new store build and review.
- Rotate or remove the Firebase test number after both reviews.

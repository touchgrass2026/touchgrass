# Putting TouchGrass on Google Play and the App Store

Step by step, in order. The listing copy, privacy answers and content rating answers are in `STORE_LISTING.md`; this file is the route through the consoles. Production runs on Railway (API, worker, web) and Supabase (database); the app is built on GitHub Actions with `eas build --local` (D-237).

## 0. Before either store

1. **Firebase, production package.** Firebase console → Project settings → Your apps: the Android app `app.touchgrass` must exist (the preview app is `app.touchgrass.preview`). Download `google-services.json` again (it now lists both packages) and replace the GitHub secret `GOOGLE_SERVICES_JSON` with its contents. The production build stops with an error if the file has no client for `app.touchgrass`.
2. **expo.dev production environment.** expo.dev → project → Environment variables: copy every variable the preview builds use (Google Maps Android key, Sentry DSN, and so on) to the **production** environment too. `eas build --profile production` reads that environment, not the preview one.
3. **Reviewer account.** Firebase console → Authentication → Sign-in method → Phone → Phone numbers for testing: add an unused number with a random 6-digit code. Sign in once on a phone with it, use an invite code, and finish onboarding (Hyderabad, a neighbourhood, photos, the selfie; approve the selfie in `/admin` so the account is verified). Then give it something to look at: pull up to two upcoming plans, join their chats, add it to a crew, and keep at least five open plans in Hyderabad for the review window (reviewers are not in India, and an empty Explore reads as an incomplete app, guideline 2.1). Keep the number and code for the review notes, and a spare single-use invite code in case the reviewer makes a second account. The account must not expire or be removed by moderation while either review is open.
4. **Website.** Railway → web service: set `LEGAL_ENTITY_NAME` (registered business name) and `SUPPORT_PHONE`; both show on `/contact` and the legal pages, which both stores link to.
5. **Rejection sweep.** Read `STORE_REVIEW_SWEEP.md` and clear its open items (or accept each risk in writing) before the first submission; it lists the code changes still owed outside the config.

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
   - Health apps: none of the listed health features.
   - Advertising ID: **No** (no ads SDK). Check the merged release manifest has no `com.google.android.gms.permission.AD_ID`; if a library adds it, block it in `app.config.ts` before answering.
   - **Child safety standards** (required for social apps): standards URL `https://touchgrass.co.in/terms` (section "Child safety", which names CSAE and CSAM), in-app reporting **yes** (report on every person, message, plan, comment, story and photo), CSAM handled by removal, bans and reports to the authorities, child safety point of contact = the Grievance Officer (name and email from `/contact`).
   - Government apps, news apps: no.
8. **Countries**: India only.
9. **Production release**: new personal developer accounts must run a closed test with 12+ testers for 14 days before production (Google lists low tester engagement as a reason to refuse, so pick testers who will actually use the app); organisation accounts can go straight to production. If Release → Production is greyed out, the closed test applies. Release → Production → Create release → promote the tested build → Send for review (usually 1–7 days).

## 2. Apple App Store

1. **Apple Developer Program** (organisation, D-U-N-S number), USD 99 a year. Approval takes a few days to two weeks.
2. **Team ID** (developer.apple.com → Membership) → Railway web variable `APPLE_TEAM_ID` (universal links), and add it to `apps/mobile/eas.json` `submit.production.ios` together with the App Store Connect app id once the app exists.
3. **Firebase iOS app**: add the iOS app `app.touchgrass` in Firebase, download `GoogleService-Info.plist`, and add it on expo.dev as the file variable `GOOGLE_SERVICE_INFO_PLIST` (production). Upload an APNs key in Firebase (Project settings → Cloud Messaging) so Firebase phone sign-in can verify silently.
4. **Build**: iOS builds need macOS. Use the EAS cloud build from any computer with Node: `npx eas-cli build --platform ios --profile production` in `apps/mobile` (EAS creates the certificates and the provisioning profile when you sign in with the Apple account), then `npx eas-cli submit --platform ios --profile production` to upload it to App Store Connect.
5. **App Store Connect** → the app → TestFlight: install on your iPhone and check the same flows as on Android.
6. **App information**: name and subtitle from `STORE_LISTING.md` (decide on the proposed ones first: they only change with a new version), category Social Networking / Lifestyle, age rating questionnaire then set the rating to **18+** (see `STORE_LISTING.md` → Content rating), privacy policy URL `https://touchgrass.co.in/privacy`, support URL `https://touchgrass.co.in/contact`, license agreement: Apple's standard EULA (our terms are linked in the app), App Privacy answers from `STORE_LISTING.md` (the App Privacy form is only on the website; the Account Holder, an Admin or an App Manager fills it), screenshots from `STORE_SCREENSHOTS.md`.
7. **Review notes**: paste the text below into App Review Information → Notes, and the number and code into the sign-in fields.
8. Submit for review (usually 1–3 days). The first release with paid tickets needs nothing in App Store Connect's in-app purchase pages: there are none.

## Review notes (paste into both stores)

Apple allows 4,000 bytes; this is about 2,000. Replace the angle-bracket values on the day; never commit them.

```text
Sign-in: TouchGrass signs in with a phone number and a one-time code. Use the test number <+91 number> with code <6-digit code> (no SMS is sent to it). The account is already set up in Hyderabad, verified, going to upcoming plans, and in a crew. If you create a second account, use invite code <code>.

What the app is: plans to meet people in person (run clubs, board-game nights, food walks), starting in Hyderabad, India. The app is available in India only. Anyone can browse plans; joining is free unless the host sells tickets.

Paid plans: a paid plan is a ticket to an in-person event run by the host. Payment opens our web checkout (Cashfree), as guideline 3.1.3(e) allows for services consumed outside the app. The app sells no digital goods or subscriptions.

18+: TouchGrass is for adults only. Sign-up asks for a birthday and refuses anyone under 18.

Sign-up selfie: new members copy a random pose in a selfie so a reviewer can check their photos are really them. This is the safety step that keeps fake profiles out of in-person meetups; the selfie is deleted once reviewed.

User content and safety (guideline 1.2): every person, message, plan, comment, story and photo has Report (the three-dot or flag menu). Block is on every other member's profile; blocked people are listed in Settings > Blocked people. Text and photos are screened automatically and held for review; our team answers reports within 24 hours. The terms (Settings > Terms of use) prohibit objectionable content and abusive users. Contact: Settings > Contact and grievances, or https://touchgrass.co.in/contact.

Where things are: your Profile is the picture at the top of Explore; Settings is on your Profile.

Delete account: Settings > Account > Delete account.

Location: used only while the app is open: nearby plans, check-in at the venue, and live location or SOS that the person starts and shares with trusted contacts they chose. No background location.

Contacts: optional, to find friends. Numbers are hashed on the phone before upload.

SOS (Profile > Safety): calls 112 and alerts the person's trusted contacts. Please do not test the call.
```

Check every path in the notes against the build you submit (Settings labels move), and update this text when they change.

## 3. After approval

- Railway web: set `NEXT_PUBLIC_PLAY_STORE_URL` and `NEXT_PUBLIC_APP_STORE_URL` (the landing page shows store buttons once they are set) and reply to Cashfree's website review with the store links.
- **Updates**: JavaScript-only changes reach store installs with Actions → **App update** → channel **production** (and **preview** for test phones). Native changes (new native modules, permissions, Expo SDK upgrades) need a new store build and review.
- Rotate or remove the Firebase test number after both reviews.

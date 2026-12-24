# Store listing checklist

Everything the App Store and Google Play listings need, with the copy written and the facts taken from the code. Items marked **☐ human** need someone with the store accounts, a designer or a lawyer; they're repeated in `LAUNCH_CHECKLIST.md`.

## Identity

| Field                              | Value                                                                                                   | Source                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| App name (both stores, ≤ 30 chars) | TouchGrass (current). Proposed: **TouchGrass: Social Plans IRL** (28), see `STORE_KEYWORDS.md`          | `BRAND.name`                                                 |
| iOS subtitle (≤ 30 chars)          | Plans, people, IRL (current). Proposed: **Weekend meetups with friends** (28)                           | `BRAND.storeSubtitle`                                        |
| Home screen label                  | TouchGrass (set in `app.config.ts`, independent of the store name)                                      | `app.config.ts`                                              |
| Bundle ID / package                | `app.touchgrass` (preview and development builds add `.preview` / `.development` and install beside it) | `app.config.ts`, `eas.json`                                  |
| Version                            | 1.0.0 (D-239); build numbers are incremented by EAS (`autoIncrement` in the production profile)         | `app.config.ts`, `eas.json`                                  |
| Category                           | Primary **Social Networking** (iOS) / **Social** (Play); secondary **Lifestyle** (iOS)                  | —                                                            |
| Languages                          | English, Telugu, Hindi (app UI and listing)                                                             | `packages/shared/src/i18n`                                   |
| Availability                       | India only at launch                                                                                    | Hyderabad launch; cities beyond it are data (`cities` table) |
| Price                              | Free; paid plans are bought from hosts through Cashfree on the web checkout                             | D-236 (Cashfree)                                             |

Paid plans are tickets for real-world events, which both stores allow outside in-app purchase (Apple guideline 3.1.3(e), "goods and services outside of the app"; Google Play's payments policy exempts physical goods and services). Everything the app charges for is a seat at an in-person plan (`PaymentKind`: seat, plus-one, resale, deposit); there are no digital goods, subscriptions or paid features, so nothing falls under 3.1.1. Referral passes and credits are earned, never sold. Keep the store review notes saying so, and re-run this check before adding anything paid that is used inside the app (a boost, a badge, a premium tier): that would need in-app purchase on iOS and Play Billing on Android.

The proposed name and subtitle are the owner's call: the brand alone ranks for nothing a new user types, and "social plans" is a phrase a new app can win (evidence and the rules for changing it in `STORE_KEYWORDS.md`). Name, subtitle and keywords only change with a new app version on iOS, so decide before the first submission.

## Copy

Keep these in sync with the app's own wording (Pull up, Plot, Squad, Lore, Crew).

### English

- **Play short description (≤ 80 chars, 71):** Find plans near you, pull up with your squad, and meet people for real.
- **iOS promotional text (≤ 170 chars, 110; changes without a new build, not indexed):** Plans near you in Hyderabad this week. Pull up with your squad or meet new people, with safety tools built in.
- **iOS keywords (≤ 100 bytes, 96; no word already in the proposed name or subtitle, no competitor names, guideline 2.3.7):** hyderabad,events,meet,people,make,new,group,run,club,crew,squad,nearby,local,hangout,outing,city
- **iOS description (≤ 4,000 chars; not indexed by Apple, so written for the reader). The first three lines show before "more":**

  > Log off. Pull up.
  >
  > TouchGrass is for meeting people in real life. Find plans happening near you this week, from run clubs and board-game nights to food walks and open mics, and pull up with your squad or on your own.
  >
  > • Discover plans by neighbourhood, interest and vibe, with friends-of-friends who are going.
  > • Plot your own plan in a minute, keep it small, invite-only or open to the city.
  > • Chat with the people going before you meet, with icebreakers to get things started.
  > • Join crews that meet every week, and save the photos from each plan as Lore.
  > • Safety built in: verified profiles, trusted contacts, live location you choose to share, and one-tap reporting.
  >
  > Starting in Hyderabad. Available in English, తెలుగు and हिन्दी.
  >
  > TouchGrass is for adults 18 and over. Paid plans are tickets to in-person events, bought from the host on our secure checkout.

- **Play full description (≤ 4,000 chars; Play indexes it, so the phrases people search for, "social plans", "weekend plans", "make new friends", "meetups", "things to do in Hyderabad", appear naturally, a few times each, never stuffed):**

  > Log off. Pull up.
  >
  > TouchGrass is the app for social plans in real life. Find weekend plans and meetups happening near you, from run clubs and board-game nights to food walks and open mics, and pull up with your squad or on your own to make new friends.
  >
  > • Things to do in Hyderabad this week, by neighbourhood, interest and vibe, with friends of friends who are going.
  > • Plot your own social plan in a minute: keep it small, invite-only or open to the city.
  > • Chat with the people going before you meet, with icebreakers to get things started.
  > • Join crews that meet every week, and keep the photos from each plan as Lore.
  > • Safety built in: verified profiles, trusted contacts, live location you choose to share, SOS, blocking and one-tap reporting.
  >
  > Weekend plans, weeknight meetups and new friends, all in one place. Starting in Hyderabad. Available in English, తెలుగు and हिन्दी.
  >
  > TouchGrass is for adults 18 and over. Paid plans are tickets to in-person events, bought from the host on our secure checkout.

### తెలుగు

- **చిన్న వివరణ:** మీ దగ్గరలోని ప్లాన్‌లు చూడండి, మీ స్క్వాడ్‌తో వెళ్లండి, నిజంగా కలవండి.
- **పూర్తి వివరణ:**

  > లాగ్ ఆఫ్. పుల్ అప్.
  >
  > TouchGrass మనుషులను నిజ జీవితంలో కలవడానికి. ఈ వారం మీ దగ్గర జరిగే ప్లాన్‌లు చూడండి — రన్ క్లబ్‌లు, బోర్డ్ గేమ్ నైట్స్, ఫుడ్ వాక్స్, ఓపెన్ మైక్స్ — మీ స్క్వాడ్‌తో లేదా ఒంటరిగా వెళ్లండి.
  >
  > • ఏరియా, ఆసక్తి, వైబ్ ఆధారంగా ప్లాన్‌లు, ఎవరు వస్తున్నారో కూడా చూడండి.
  > • ఒక్క నిమిషంలో మీ సొంత ప్లాన్ ప్లాట్ చేయండి.
  > • కలిసే ముందు వెళ్లేవాళ్లతో చాట్ చేయండి.
  > • ప్రతి వారం కలిసే క్రూలలో చేరండి, ఫోటోలను లోర్‌గా దాచుకోండి.
  > • భద్రత: వెరిఫైడ్ ప్రొఫైల్స్, నమ్మకమైన కాంటాక్ట్‌లు, మీరు ఎంచుకుంటేనే లైవ్ లొకేషన్, ఒక్క ట్యాప్‌తో రిపోర్ట్.
  >
  > హైదరాబాద్‌లో మొదలవుతోంది.

### हिन्दी

- **छोटा विवरण:** पास के प्लान खोजें, अपने स्क्वाड के साथ जाएँ, सच में मिलें।
- **पूरा विवरण:**

  > लॉग ऑफ़. पुल अप.
  >
  > TouchGrass असल ज़िंदगी में लोगों से मिलने के लिए है। इस हफ़्ते अपने आस-पास के प्लान देखें — रन क्लब, बोर्ड गेम नाइट, फ़ूड वॉक, ओपन माइक — और अपने स्क्वाड के साथ या अकेले जाएँ।
  >
  > • इलाक़े, दिलचस्पी और वाइब के हिसाब से प्लान, और देखें कि कौन जा रहा है।
  > • एक मिनट में अपना प्लान प्लॉट करें।
  > • मिलने से पहले जाने वालों से चैट करें।
  > • हर हफ़्ते मिलने वाले क्रू से जुड़ें, फ़ोटो को लोर में सहेजें।
  > • सुरक्षा: वेरिफ़ाइड प्रोफ़ाइल, भरोसेमंद संपर्क, आपकी मर्ज़ी से लाइव लोकेशन, एक टैप में रिपोर्ट।
  >
  > हैदराबाद से शुरुआत।

☐ human: a native Telugu and a native Hindi speaker read both descriptions before submission (the app strings had the same review, see A11Y.md).

## URLs

All live on `https://touchgrass.co.in` (D-163, D-169; Cashfree's website review asked for the commerce pages, D-236).

| Field                             | URL                                       | Status                                                                                       |
| --------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| Marketing / website               | `https://touchgrass.co.in/`               | Live (landing page and waitlist)                                                             |
| Support                           | `https://touchgrass.co.in/contact`        | Live: support email, phone (`SUPPORT_PHONE`), address, grievance officer                     |
| Account deletion (Play, required) | `https://touchgrass.co.in/delete-account` | Live: in-app steps, the 14-day grace period, what's kept, and the support address (en/te/hi) |
| Privacy policy (both, required)   | `https://touchgrass.co.in/privacy`        | Live; ☐ human: lawyer review (DPDP Act 2023)                                                 |
| Terms of use                      | `https://touchgrass.co.in/terms`          | Live; ☐ human: lawyer review                                                                 |
| Refunds, pricing, shipping        | `/refunds`, `/pricing`, `/shipping`       | Live (payment gateway requirements)                                                          |

## Graphics

App icon, Android adaptive icon (background `#E5FB46`) and splash are made from the company logo (D-152, `apps/mobile/assets`). Still ☐ human:

| Asset                       | Spec                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Notification icon (Android) | 96×96 white-on-transparent PNG; add `icon` to the `expo-notifications` plugin options (until then Android tints the app icon)                                                                                                                                                                                                                                |
| Play feature graphic        | 1024×500 PNG/JPG                                                                                                                                                                                                                                                                                                                                             |
| Play icon                   | 512×512 PNG (scale `apps/mobile/assets/icon.png`)                                                                                                                                                                                                                                                                                                            |
| iPhone screenshots          | Required: iPhone with Dynamic Island, medium display, 1206×2622 or 1179×2556 portrait (App Store Connect help, checked 2026-12-24). Also upload 1320×2868 (large Dynamic Island) or 1284×2778 (Face ID large, required when the large Dynamic Island set is missing). 1 to 10 per size, PNG or JPEG, no transparency. No iPad set: `supportsTablet` is false |
| Android phone screenshots   | 2–8, JPEG or 24-bit PNG, no transparency, each side 320–3840 px, long side at most twice the short side; 4+ at 1080×1920 or more to appear in Play's recommendation formats                                                                                                                                                                                  |

The shot list, captions and capture steps are in `STORE_SCREENSHOTS.md`. Avoid real people's faces and phone numbers (seeded members only), and no prices in screenshots.

## Permissions (as the app asks for them)

Purpose strings are in `app.config.ts`; each is asked only in context.

| Permission             | When                                                                          | iOS purpose string key                                                                           |
| ---------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Location (while using) | Discover nearby, check-in on arrival, live location and SOS the person starts | `NSLocationWhenInUseUsageDescription` (+ temporary full accuracy text, written by expo-location) |
| Camera                 | Verification selfie; hosts scanning check-in codes                            | `NSCameraUsageDescription`                                                                       |
| Photos                 | Profile photos, stories (photo or video), Lore uploads; saving Lore photos    | `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`                            |
| Contacts               | Find friends (hashed on the phone)                                            | `NSContactsUsageDescription`                                                                     |
| Calendar               | Add a plan to the calendar                                                    | `NSCalendarsUsageDescription`, `NSCalendarsFullAccessUsageDescription`                           |
| Notifications          | After sign-in, explained first                                                | —                                                                                                |

Not requested: background location, microphone, motion, Face ID. Android permissions in the resolved config (`npx expo config --type introspect`, 2026-12-24): `CAMERA`, `READ_CONTACTS`, `READ_CALENDAR`, `WRITE_CALENDAR`, `WRITE_EXTERNAL_STORAGE` (Android 12 and older, saving Lore photos), `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `INTERNET`, plus the libraries' `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE`, `WAKE_LOCK` and network state. `RECORD_AUDIO`, `WRITE_CONTACTS`, `READ_EXTERNAL_STORAGE`, the `READ_MEDIA_*` set, background location, foreground service, exact alarms, SMS and `SYSTEM_ALERT_WINDOW` are blocked even if a library adds them. Precise location stays: check-in compares the phone's position with the venue. Before the first upload, read the merged manifest of a release build (`android/app/build/outputs/logs/manifest-merger-release-report.txt`) and confirm this list.

Every purpose string names a real feature, and no text is a library default (an automated App Review check rejects placeholder strings under 5.1.1(ii)). Change a string here and in `app.config.ts` together; it ships only in a new store build.

## Privacy answers

### Apple privacy "nutrition label"

Data **linked to the user**, not used for tracking, no third-party advertising:

| Apple category                        | What                                                                                                         | Purpose                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| Contact info: Phone number            | Sign-in (Firebase phone verification)                                                                        | App functionality                          |
| Contact info: Name                    | Display name                                                                                                 | App functionality                          |
| Contact info: Email address           | Optional, for receipts                                                                                       | App functionality                          |
| User content: Photos or videos        | Profile photos, verification selfie (deleted after review), Lore, photo and video stories                    | App functionality                          |
| User content: Emails or text messages | Plan chats and direct messages                                                                               | App functionality                          |
| User content: Other user content      | Bios, plans, comments, reviews, reports                                                                      | App functionality                          |
| Location: Precise                     | Check-in at the venue (only at that moment); live location when the user starts sharing                      | App functionality                          |
| Location: Coarse                      | Nearby plans                                                                                                 | App functionality, product personalisation |
| Contacts                              | Hashed phone numbers from the address book, kept for friend suggestions; trusted contacts' names and numbers | App functionality                          |
| Identifiers: User ID, Device ID       | Account, push token                                                                                          | App functionality                          |
| Purchases                             | Paid plan history (card data stays with Cashfree)                                                            | App functionality                          |
| Financial info: Other financial info  | Hosts' payout details (bank account or UPI ID, PAN), stored encrypted                                        | App functionality                          |
| Usage data: Product interaction       | First-party product analytics (`CLIENT_ANALYTICS_EVENTS`), tied to the account                               | Analytics                                  |
| Diagnostics: Crash data, Performance  | Sentry                                                                                                       | App functionality                          |
| Other data                            | Birthday (18+ check), gender if given (women-only and men-only plans)                                        | App functionality                          |

The selfie is a photo a person compares by eye, not a face template, so it is declared under Photos, not Sensitive info. The same list is in the iOS privacy manifest (`COLLECTED_DATA_TYPES` in `app.config.ts`) and the privacy policy (`apps/web/lib/legal.ts`); change all three together, and both stores' forms the same day.

"Data used to track you": **none**. No IDFA, so no App Tracking Transparency prompt.

### Google Play data safety

- Data is encrypted in transit: **Yes** (HTTPS/WSS only).
- Users can request deletion: **Yes**, in the app and at `/delete-account`.
- Photos and videos: declare **Photos** and **Videos** (profile photos, verification selfie, Lore, video stories).
- Personal info: **Name**, **Email address** (optional), **Phone number**, **Other info** (birthday, gender). Messages: **Other in-app messages** (chats). App activity: **App interactions**, **Other user-generated content**. Location: **Approximate** and **Precise**. **Contacts** (hashed address book numbers and trusted contacts). App info and performance: **Crash logs**, **Diagnostics**. **Device or other IDs** (push token). Financial info: **Purchase history**, **Other financial info** (host payout details).
- Location sent to trusted contacts during SOS or live location is a transfer the person starts and expects, which Play does not count as sharing; say so in the form's notes if asked.
- Collected (same list as above), **shared** with third parties: **No** (processors such as Google Firebase, Cashfree, Supabase, Railway, Brevo, Google Cloud Vision, PostHog and Sentry act on our behalf, which Play does not count as sharing). Payment info is collected by Cashfree on the web checkout, not by the app. Hosts' payout details (bank account or UPI ID, PAN) are collected in the app and stored encrypted: declare **Financial info: other** (required for hosts who sell paid plans).
- Optional vs required: phone number and name required; everything else optional.

## Content rating

- Audience: **18+ only** (`LIMITS.minAgeYears = 18`, enforced at onboarding). Play target audience: 18 and over.
- Questionnaire answers: user-generated content and user-to-user communication **yes**, with reporting, blocking and moderation; location sharing between users **yes** (opt-in live location); no violence, gambling, drugs or sexual content in the app itself. Plans can be at bars and pubs, so answer alcohol references honestly (infrequent).
- App Store: the age ratings are now 4+, 9+, 13+, 16+ and 18+ (App Store Connect help, checked 2026-12-24); user-generated content and messaging alone do not raise the computed rating. The questionnaire will likely compute 13+ or 16+; choose the option to set a higher rating and pick **18+** so the store matches the in-app age gate. Answer the in-app controls questions truthfully: age assurance (birthday at sign-up), user-generated content, messaging. Google Play: target audience 18 and over; expect IARC 18+ or Mature 17+.
- iOS "Made for Kids": No.

## Review notes (both stores)

The text to paste is in `STORE_SUBMISSION.md` → Review notes. What it has to cover:

- Demo account: the app signs in with Firebase phone verification (D-166), and reviewers can't receive SMS. ☐ human: Firebase console → Authentication → Sign-in method → Phone → **Phone numbers for testing**: add an unused number (for example +91 90000 12345) with a random 6-digit code. Sign in once on a phone with that number and code (Firebase never texts a test number), use an invite code if the invite gate is on, and finish onboarding so the account has a profile. Put the number and code in both stores' review notes; remove or change the test number after approval. (`STORE_REVIEW_PHONE` / `STORE_REVIEW_OTP` only apply to the server's own SMS codes, which production does not use.)
- Explain that paid plans are real-world events paid on the web (see Identity).
- Live location sharing only updates while the app is open (foreground only); there is no background location.
- SOS opens the phone's dialler on 112 and alerts the person's trusted contacts; if the server can't text them, the app opens a ready-to-send SMS.
- Mention that the app is limited to India and starts in Hyderabad, so the reviewer may see few plans outside it.

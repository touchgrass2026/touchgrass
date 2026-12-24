# Store screenshots and screen atlas

What goes in the store screenshots, how to capture them, and every screen in the app grouped by the journeys people walk (method: the store-listing and screen-atlas skills from The Last Mile, MIT). Sizes and limits are in `STORE_LISTING.md` → Graphics.

**What this is and is not.** The screen list below comes from the route files in `apps/mobile/app` and the navigation calls in the code, read on 2026-12-24. Nothing here was captured from a running build (the audit ran in a cloud session with no simulator), so no screenshot in this file exists yet, and the order of steps is written by hand from the code, not recorded. The Maestro flows in `apps/mobile/.maestro` walk most of these journeys on the CI emulator and are the place to capture from.

## The first three screenshots

They show in search results at thumbnail size, and most people decide from them. Each sells an outcome, shows a real screen with realistic seeded content (never an empty state), carries a 3 to 6 word headline, and the first one shows what no competitor can. No welcome or sign-in screen, no prices, no real phone numbers.

| #   | Caption (headline / smaller line)                                 | Screen and state                                                                                          | Route             |
| --- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------- |
| 1   | Plans near you this weekend / Run clubs, game nights, food walks  | Explore with the Hyderabad feed: three or four free plans, friends-of-friends going, a neighbourhood chip | `(tabs)/discover` |
| 2   | See who's going before you go / Your squad and friends of friends | Plan detail of a free plan with squad avatars, "Pull up" button, the neighbourhood (not the exact spot)   | `events/[id]`     |
| 3   | Break the ice before you meet / Chat with everyone pulling up     | Plan chat with an icebreaker card and a few friendly messages                                             | `chats/[id]`      |

Optional 4 to 6, only if they say something the first three do not:

| #   | Caption                                                 | Screen                                  | Route          |
| --- | ------------------------------------------------------- | --------------------------------------- | -------------- |
| 4   | Plot a plan in a minute                                 | Plot form, filled in                    | `plot`         |
| 5   | Safety built in / Verified profiles, SOS, live location | Safety screen with two trusted contacts | `safety/index` |
| 6   | Your crew, every week                                   | Crew page with upcoming sessions        | `crews/[id]`   |

Play needs at least 2 and shows more in its recommendation formats with 4 at 1080×1920 or larger, so ship 4 on Play. The App Store needs 1 per required size; ship the same 3 (or 4).

Localisation: one set per listing language (English, Telugu, Hindi), captured with the app language switched in Settings → Language. The captions are store copy, so they are translated with the listing and read by the native speakers in `LAUNCH_CHECKLIST.md` §4.

### How to capture

1. `pnpm dev` (seeded data), sign in as seeded member #2 (OTP `000000`): two crews, squad members free now, inbox items. Run `apps/mobile/.maestro/subflows/skip-after-prompt.yaml` if the "How was it?" prompt opens.
2. iOS: an iPhone simulator with a medium Dynamic Island display (iPhone 17 or 17 Pro class gives 1206×2622) and a large one (Pro Max class, 1320×2868). Android: a 1080×2400 or larger emulator. Set the status bar to a clean state (`xcrun simctl status_bar booted override --time 9:41 --batteryLevel 100`; Android demo mode).
3. Screenshot only once the screen has finished loading (no skeletons or spinners in a store image).
4. Frame and caption in a screenshot editor (for example AppScreens) with the matcha tokens and Inter (`packages/shared/src/tokens.ts`); never the editor's palette. Accent once per image, sentence case, no emoji.
5. Before upload: exact pixel sizes, PNG or JPEG without alpha, captions in the listing's language.

**Faces.** The seeded avatars are Pexels portraits (D-233). The licence allows commercial use, but a store image implies these people use TouchGrass. Prefer the team's own photos (with consent) or crop so no face is identifiable; never use a real member's photo.

**Apple 2.3.3 / 2.3.4.** Screenshots must show the app in use, not only title art, and a preview video (optional) may only use captures of the app itself and must work muted.

## Screen atlas

Every screen, by journey. ★ marks store screenshot candidates; ⚑ marks screens a reviewer can only reach from a push, a link or a specific state (mention them in the review notes only if a reviewer would need them).

### Sign in and onboarding

1. `index`: launch, decides where to go (signed out, onboarding, tutorial, app).
2. `(auth)/phone`: phone number; terms and privacy links under the button.
3. `(auth)/otp`: the one-time code (Firebase in production).
4. `(auth)/invite`: invite code, only while the invite gate is on.
5. `(onboarding)/start` → `name` → `birthday` (refuses under 18) → `gender` (skippable) → `city` (cities outside the launch list go to `waitlisted`) → `neighbourhood` (skippable) → `interests` → `vibes` (skippable) → `photos` → `verify` (selfie copying a random pose) → `contacts` → `notifications` → `location` (finishes onboarding). The step order comes from `ONBOARDING_STEPS` and the server's onboarding state, not from links between screens.
6. `tutorial`: how the app works, then Explore.

### Find and join a plan

1. ★ `(tabs)/discover` (Explore): feed, map, filters; profile picture at the top opens Profile.
2. `search`, `weekend` ⚑ (Thursday digest push).
3. ★ `events/[id]`: plan detail, Pull up, report, share, directions; also `attendees`, `newcomers`, `requests` (host), `invite`, `plus-one`, `gift`, `transfer`, `cancel`.
4. `events/[id]/checkout` → web checkout in the browser → `events/[id]/ticket`; `payments/[id]`, `payments/[id]/receipt`; `transfers/[id]` ⚑ (a transfer link).
5. `e/[slug]`, `c/[id]`, `u/[id]`, `invite/[code]`, `claim/[token]` ⚑: share and invite links that open the app.

### Plot and host

1. ★ `plot` (dock "+ Plot").
2. `hosting/index`, `hosting/apply`, `hosting/event/[id]`, `hosting/account`, `hosting/payout-details`, `hosting/payouts`.
3. At the door: `events/[id]/scan` (camera), `events/[id]/perk`, `events/[id]/signal`.

### Talk

1. `(tabs)/chats` → ★ `chats/[id]` (report on each message) → `chats/[id]/poll`.
2. `events/[id]/icebreakers`.

### Squad, crews and proposals

1. `(tabs)/squad`, `contacts`, `free`, `invites`, `referrals`.
2. `crews/index` → ★ `crews/[id]` → `crews/[id]/invite`, `crews/[id]/schedule`; `crews/new`.
3. `proposals/index` → `proposals/[id]`; `proposals/new`.

### After the plan

1. `after/[id]` ⚑ (opens itself once per session for the newest checked-in plan not wrapped up, for 7 days): "How was it?".
2. `events/[id]/feedback`, `events/[id]/lore` (report on each photo), `events/[id]/story`, `stories/new`, `stories/[userId]` (report on each story).
3. `recaps/index` → `recaps/[id]` ⚑ (recap push); `badges`, `challenges`.

### Safety

1. ★ `safety/index` (Profile → Safety): SOS, trusted contacts, live location.
2. `safety/contacts`, `safety/share`, `safety/got-home/[id]` ⚑ (after a plan, push), `verification`.
3. `report` (opened from every report action), `users/[id]` (block, report).

### Profile and settings

1. `(tabs)/profile` (from Explore) → `profile-edit`; `(tabs)/plans`.
2. `(tabs)/settings` (from Profile): legal links (terms, privacy, refunds, contact).
3. `settings/account` (export, delete account), `settings/privacy`, `settings/blocked`, `settings/notifications`, `settings/language`, `settings/appearance`, `settings/calendar`, `settings/payments`, `settings/sessions`; `notifications` (inbox).

**Screens no journey reaches:** none found. Every route is reached from a navigation call, a notification template's `link` (`packages/shared/src/notifications.ts`), the onboarding step order, or an app link. This was checked by searching for each route's path in `app`, `src` and `components`; a route reached only through a computed path could be missed, so re-check when adding one. No gate enforces this list yet; the a11y audit and Maestro flows cover screens, not this document, so it can drift.

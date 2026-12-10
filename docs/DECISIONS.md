# Decisions log

Ambiguities resolved during the build, newest last. Each entry: context → decision → consequence.

## D-001 TypeScript 5.9, not 6.x/7.x

TypeScript 7 (native port) and 6.x are out, but `typescript-eslint` supports `<6.1` and Expo/Nest tooling is validated on 5.x. **Use 5.9.3 everywhere.** Revisit when typescript-eslint supports 7.

## D-002 The API is an ESM package

NestJS 12 ships ESM-only. `apps/api` uses `"type": "module"`, `NodeNext` resolution and `.js` import suffixes. Tests run through SWC (`unplugin-swc`) so decorator metadata is emitted. `packages/shared` compiles to CommonJS, which Node, Metro and Next all consume.

## D-003 Express platform for Nest

Express 5 has the widest middleware compatibility (Helmet, Socket.IO, Razorpay raw bodies). The p95 targets are reachable with horizontal scaling; Fastify can be swapped in later behind `bootstrap.ts` if load tests show a need.

## D-004 RustFS instead of MinIO for local S3

MinIO stopped publishing container images (Docker Hub and Quay). The storage adapter is plain S3 (AWS SDK v3), so any S3-compatible server works. **docker-compose and Testcontainers use `rustfs/rustfs:1.0.4`** (Apache-2.0, S3 API). Buckets are created by `storage:init` instead of the `mc` client. Production uses real S3 + CloudFront.

## D-005 Hand-written reversible SQL migrations

The spec requires versioned _and reversible_ migrations; drizzle-kit does not generate down migrations. Migrations live in `apps/api/migrations/NNNN_name/{up,down}.sql`, applied by `src/infra/database/migrator.ts` under a Postgres advisory lock, one transaction per migration, with SHA-256 checksums so edited migrations are rejected. Drizzle is used for typed queries only (schema in `src/infra/database/schema`). An integration test runs up → down (all) → up on every CI run.

## D-006 Access tokens: HS256 JWT built on `node:crypto`

Access tokens are 15-minute HS256 JWTs (`src/common/auth/jwt.ts`). Refresh tokens (Phase 1) are opaque random values stored as peppered hashes, so a JWT library is unnecessary. Secret: `JWT_ACCESS_SECRET` (Secrets Manager in AWS).

## D-007 pnpm `node-linker=hoisted`

React Native/Metro and several Expo config plugins still assume a flat `node_modules`. Hoisting avoids symlink resolution bugs; strict peer isolation is traded for build reliability.

## D-008 ESLint 9 (not 10)

`eslint-plugin-react`, `-jsx-a11y` and `-react-native-a11y` do not yet declare ESLint 10 support. ESLint 9.39 with flat config. `eslint-plugin-react-native-a11y` declares `<=8` as a peer but works with flat config (`all` ruleset enabled).

## D-009 Test-file lint relaxations

In `*.test.ts(x)` and `test/**` only, the `no-unsafe-*`, `unbound-method`, `no-confusing-void-expression` and `no-non-null-assertion` rules are off (supertest bodies are untyped JSON; vitest/jest mocks are unbound). `no-explicit-any`, floating promises and the TODO/FIXME ban stay on.

## D-010 Accepted audit advisory GHSA-mrhx-c7xc-m3w5

Only reachable through `@expo/cli`'s bundled zod 3.x (a developer CLI, not shipped in the app or run on servers). No patched 3.x exists. Ignored in `pnpm-workspace.yaml` `auditConfig`; our code uses zod 4.6.7. Re-check on each Expo SDK upgrade.

## D-011 API coverage counts unit + integration suites

Gate 3 (≥85% lines on `apps/api/src`) is measured with `vitest run --coverage` over both projects, because adapters/infra are exercised against real Postgres/Redis/S3 rather than mocks. Entry points (`main.ts`, `realtime.ts`, `worker.ts`), CLIs and telemetry bootstrap are excluded.

## D-012 Sliding-window-log rate limiter in Lua

One Redis sorted set per bucket, trimmed atomically in a Lua script: exact limits under concurrency across instances (verified: 50 concurrent requests against a limit of 10 → exactly 10 allowed). Bucket keys hash any body-derived identifier (e.g. phone numbers never appear in Redis).

## D-013 Presigned POST (not PUT) for uploads

A presigned POST policy lets S3 enforce `content-length-range` and `Content-Type`, so the size/type limits in `LIMITS.upload` are enforced by the store, not only the client.

## D-014 Idempotency stored in Redis for 24 h

Keys are scoped per user (or IP when anonymous) and fingerprinted by method + URL + body. Same key + same body → stored response replayed (`Idempotent-Replayed: true`); different body → `IDEMPOTENCY_KEY_REUSED`; concurrent duplicate → `CONFLICT`; handler failure releases the key. Business-level uniqueness (one RSVP per user per event, one ticket per payment) is additionally enforced by database constraints in later phases.

## D-015 Exact dependency pins

All dependencies are pinned to exact versions (Expo-managed native modules use Expo's `~` ranges as `expo install` expects). Upgrades are deliberate PRs.

## D-016 Phase 0 gate applicability

- Gate 6 (privacy) and gate 9 (load) have nothing to test until user data (Phase 1) and the feed/RSVP/chat endpoints (Phases 3–5) exist; their suites are added in those phases.
- Gate 7 Maestro: flows live in `apps/mobile/.maestro` and run in CI on an Android emulator. This build sandbox has no emulator, so Maestro is verified in CI only. The JS bundle is verified locally with `expo export`.
- Gate 11: `pnpm dev` boots infra, migrates, seeds Hyderabad + neighbourhoods and starts api/realtime/worker/web/mobile. The 200 users / 50 venues / 100 events seed grows phase by phase as those tables are created.

## D-017 Web language selection

Public pages pick the language from `?lang=` first, then `Accept-Language`, then English. No cookies are needed for anonymous visitors.

## D-018 Store download CTAs come from env

`NEXT_PUBLIC_PLAY_STORE_URL` / `NEXT_PUBLIC_APP_STORE_URL` are set once listings exist (see LAUNCH_CHECKLIST in Phase 12); buttons render only when configured, so no dead links ship.

## D-019 OTP codes are HMAC-hashed and bound to the number

`otp_requests.code_hash = HMAC(TOKEN_HASH_PEPPER, "otp:<e164>:<code>")`. A leaked table cannot be replayed and a code for one number is useless for another. A new request supersedes the outstanding code. Wrong guesses burn an attempt with a guarded atomic update so parallel guesses cannot exceed 5. Missing an invite does **not** consume the code, so the user can add one and retry without another SMS.

## D-020 Age-blocked accounts keep only the phone hash

A DOB under 18 is never stored. The account's profile, photos and raw phone number are erased; `users.phone_hash` is retained (status `age_blocked`) so the same number cannot sign up again. That is the minimum data needed to enforce the rule.

## D-021 `has-accessibility-hint` lint rule disabled

The rule requires a hint on every labelled element. Apple HIG and Android guidance reserve hints for actions whose result is not obvious; blanket hints make VoiceOver/TalkBack noisier. Hints are added deliberately (toggles, chips, navigation rows, retry). All other `react-native-a11y` rules stay on and caught a real nested-touchable bug in the photo grid.

## D-022 Account deletion: 14-day grace, daily purge

`POST /me/deletion` deactivates immediately (sessions revoked, devices disabled). Signing in during the grace period cancels. The daily worker job (03:17 IST) purges after 14 days, comfortably inside the DPDP 30-day expectation. Purge erases every registered `AccountDataContributor` (later phases register theirs) and leaves an anonymous `users` tombstone so the consent ledger (kept as evidence) and foreign keys stay valid.

## D-023 Profile photos are served through hour-bucketed signed URLs

Bucket objects are private. URLs are presigned with a signing date rounded to the hour (2 h expiry), so a photo's URL is stable for an hour and caches on device and CDN, while access stays revocable. Originals (which may carry EXIF GPS) are deleted after the webp variants are produced. HEIC is converted to JPEG on device because the server image library cannot decode it.

## D-024 Swagger-safe controller parameter types

SWC (used in tests) emits decorator metadata that points at the Zod schema value when a parameter is typed with a name that is both a schema and a type, and Swagger then crashes treating it as a DTO class. Controller parameters validated with `ZodPipe` are typed via a type-only namespace import (`import type * as Dto from '@touchgrass/shared'`, `body: Dto.X`), which every compiler erases to `Object`.

## D-025 Admin dashboard keeps tokens server-side

The admin web never exposes tokens to browser JavaScript: OTP sign-in goes through a Next route handler, tokens live in `httpOnly`, `SameSite=Strict`, path-scoped (`/admin`) cookies, server components call the API, and an expired access token bounces through `/admin/api/refresh`. Accounts without an admin role are refused at sign-in. The Next 16 `proxy.ts` guards every `/admin` route.

## D-026 Social graph and stats ports before their phases

Profiles need mutual friends (Phase 2) and attendance stats (Phases 3/7). Rather than reading tables that do not exist yet, `ProfilesService` depends on the `SocialGraphReader` and `ProfileStatsReader` ports. The Phase 1 implementations stated the truthful facts that no friendships, blocks or events could exist yet. **Update (Phase 2):** the graph port was removed; profiles now use `SocialGraphService` directly. `ProfileStatsReader` and the social `SharedEventsReader` remain until Phases 3/7. Those phases replace the providers; the profile policy and its tests already cover squad/friend-of-friend/blocked cases.

## D-027 Typed routes generated before typechecking

`expo-router` typed routes normally appear only after `expo start`. `apps/mobile/scripts/generate-route-types.cjs` runs Expo's own generator so `pnpm typecheck` (and CI) validate every `router.push` target without Metro.

## D-028 Test-harness realism

Integration tests bind the API to an ephemeral port, trust one proxy hop and give each test client its own `X-Forwarded-For` (production runs behind the ALB), so per-IP limits are exercised realistically without coupling unrelated tests. Simulating "time has passed" for the OTP resend cooldown is done by ageing rows, never by weakening limits.

## D-029 One friendship row per pair

`friendships` stores each unordered pair once (`user_low < user_high`) with the requester and a status. Simultaneous requests from both people therefore meet on one row: the request path takes an advisory lock on the pair and turns a reverse pending request into an acceptance ("mutual pull"). `squad_edges` (a view) expands accepted rows into both directions for the squad, mutual-friend and friend-of-friend queries.

## D-030 Declines are silent and rate-limited by design

A declined request shows the requester "Request sent" for 30 days and does not notify the recipient again. People can't tell they were declined, and can't re-ping someone who said no. Friend requests are also capped at 50/day per user.

## D-031 Blocks are "doesn't exist" everywhere

Every surface treats a block (in either direction) as if the other person did not exist: profiles and squad requests return 404, mutual-friend counts and samples skip them, and suggestions, contact matches and the activity feed drop them. Block sets are cached in Redis for 5 minutes and invalidated for both people on every block/unblock. Reporting is the exception: you can always report someone you blocked.

## D-032 Contact matching stores hashes, replaced on each upload

Only SHA-256 hashes of normalised E.164 numbers are accepted (the schema rejects anything else). Each upload replaces the stored set, so removed contacts disappear. Stored hashes power "they have your number" suggestions in both directions. Members can opt out of being found by number (`discoverableByContacts`); people who opt out are never matched or suggested via contacts.

## D-033 Suggestions are explainable and never random

Suggestions combine mutual friends (diminishing returns), contacts, shared events (Phase 3) and shared interests with weights in `SUGGESTION_WEIGHTS`. Each suggestion carries its reasons. Interest-only candidates need at least two shared interests and must be in the same city, so the feature never degrades into random matching (spec: no swiping, no random matching).

## D-034 Report severity routing and escalation

The category sets the base severity (underage/violence → critical; harassment/hate/nudity/unsafe event → high; scam/impersonation → medium; spam/other → low). Distinct reporters escalate the target one level at 3 and two at 10. One open queue item exists per target, its severity never decreases, and one person reporting the same thing on the same IST day is deduplicated. Reports outlive account deletion but lose the reporter link.

## D-035 Activity is derived from domain events

Feed rows are written by worker handlers from outbox events (`friendship.accepted`, `user.onboarded`; later phases add pull-ups, plots, badges and Lore), keyed by the source event id so redelivery inserts nothing. Reads filter by squad membership, blocks, and the share-activity setting of every person a row mentions. The filtering happens after the keyset scan, which can scan up to five windows to fill a page.

## D-036 Global per-IP limit applies to anonymous traffic only

Indian mobile networks put large numbers of subscribers behind shared carrier-grade NAT addresses, so a per-IP cap on signed-in traffic would throttle unrelated people. The global 600/min per-IP bucket applies only to unauthenticated requests; signed-in requests are limited per user (300/min). Route-specific IP limits that protect anonymous endpoints (OTP request/verify, invite checks, refresh) are unchanged. The full integration run surfaced this when many signed-in test users shared one address.

## D-037 One mystery-safe serializer; the exact spot is a separate read

Every endpoint that returns an event goes through `EventViewService`. The exact location is not part of the cached or passed-around event "core"; it is fetched (`EventStore.exactLocations`) only for events where `isLocationRevealed` says this viewer may see it (hosts always; people holding a seat once the reveal time arrives). Everyone else gets a deterministic approximate centre: HMAC-keyed (with `SIGNED_URL_SECRET`) offset 1–1.5 km from the neighbourhood centroid or the spot, guaranteed ≥1 km and ≤1.7 km from the spot so the 2 km circle always contains it. Deterministic per event, so repeated reads cannot be averaged to triangulate. Outbox payloads and the Redis cache never carry location; self check-in by geofence is refused before reveal so it cannot be used as a distance oracle. Leak tests cover every route plus cache, outbox and the web share page.

## D-038 Invisible plans are 404, not 403

A plan the viewer may not see (blocked host, invite-only without an invite, friends-of-friends outside the graph, women-only for anyone but verified women, drafts) is indistinguishable from a missing one on every endpoint, including RSVP, attendees, invites, tickets and reports. Hosts who are blocked never learn it from an error.

## D-039 Seats reserved for the waitlist; offers are sequential, then broadcast

While anyone is waitlisted, newcomers cannot take a freed seat; it is offered to the next person in line. More than 6 h before the start, offers go one at a time with an exclusive claim window (`waitlist_claim_minutes`, admin setting, default 30) and reserve the seat; a lapsed offer sends that person to the back of the line. Inside 6 h every eligible waiting person is told at once, broadcast offers do not reserve, and the first claim wins (the rest are withdrawn when the plan fills again). A minute-by-minute sweep expires offers and issues new ones, which also switches plans into broadcast mode as they enter the last 6 h.

## D-040 Balanced plans count verified gender only, with three buckets

Balanced plans cap each of `woman`, `man` and `other` at `floor(capacity × share%)`. Only verified gender counts for `woman`/`man`; everyone unverified, non-binary or not saying shares `other`, as do unclaimed guest +1 seats. Someone whose bucket is full joins the waitlist, and promotion skips people whose bucket is still full. Women-only plans are visible and joinable only by verified women; their hosts, co-hosts and member +1s must be verified women too, and guest +1s are not allowed.

## D-041 Hosting needs verification behind a flag; paid plans wait for Phase 6

`require_verification_to_host` (default on) makes plotting require a verified profile (F-SAF-01). Ops can relax it while verification capacity ramps. Plans with a price are refused (`NOT_ELIGIBLE`, reason `PAID_NEEDS_HOST_APPROVAL`) until the host programme and payments land in Phase 6, rather than accepting money flows that do not exist yet. Curated events need a curator/admin role.

## D-042 +1s: squad members or a hashed guest claim link

A member +1 must be in your squad, able to see the plan (being brought counts as an invite; blocks and women-only still apply) and not already on it; both seats are taken atomically or the request fails with `EVENT_FULL` — a +1 is never silently dropped. A guest +1 holds one extra seat on your RSVP and returns a claim link (`/claim/<token>`, token stored peppered-hashed). The link lets a non-member sign up without an invite code and moves the held seat to their new account in the same transaction (no capacity change, so no lock needed). Dropping out releases an unclaimed guest seat; a member +1 keeps their own seat.

## D-043 Share-link invites and "invited by"

Hosts (and people going to public, balanced or friends-of-friends plans) can create share links carrying a hashed token. Opening the plan with a valid token records a personal invite from the link's creator, which opens invite-only/fof visibility for that person and shows "X invited you". When several people invited you, the earliest invite wins. Squad invites only reach your squad; non-squad ids are skipped silently rather than erroring, so the endpoint cannot be used to probe who exists.

## D-044 Check-in tickets are signed, not stored

QR tickets are `tg1.<event>.<user>.<HMAC>`; hosts scan, the API verifies the signature and that the person is going. Tickets work offline once loaded and cannot be forged or replayed at another plan. Self check-in uses a PostGIS `ST_DWithin` (150 m) against the exact spot without returning it. The window is 30 min before to 2 h after the start (or the end). "On time" is within 15 min of the start, for reliability.

## D-045 Interim reliability tier from attendance

Until the full reliability score (Phase 7) the tier shown on profiles is computed from kept commitments: check-ins vs. no-shows (seat held at a completed plan without checking in) and late cancels (within 3 h). Fewer than three commitments is "new". Thresholds: ≥95% super reliable, ≥80% reliable, ≥60% hit or miss, else flaky.

## D-046 Edits are partial and never reset what they did not mention

`UpdateEventBody` is derived from the create schema with every default removed, so a PATCH carrying only a title leaves visibility, mystery, flags and accessibility untouched (a regression test covers this). Only time, place and price changes are "material" and emit `event.updated` to attendees; capacity can never drop below the seats already taken, and raising it offers the new seats to the waitlist immediately.

## D-047 Share-link host and deep links

Share links are `<WEB_PUBLIC_URL>/e/<slug>`. The web app serves `apple-app-site-association` and `assetlinks.json` from env (`APPLE_TEAM_ID`, `ANDROID_SHA256_CERT_FINGERPRINTS`), and the app declares the same host (`EXPO_PUBLIC_LINK_HOST`, default `tg.app`) for `/e/`, `/claim/` and `/invite/`. The share page's "Open in TouchGrass" button uses the `touchgrass://` scheme as the fallback when the OS does not intercept the universal link. Link previews show title, time, neighbourhood (never an address) and host for public/balanced plans, and only "<host> has a plan" for everything else.

## D-048 Feed paging over a short-lived ranked snapshot

A ranked feed cannot use keyset pagination (scores are per viewer and change as plans fill). Each first-page request ranks up to 400 candidates once and stores the ordered ids, scores and reasons in Redis for 5 minutes; the cursor carries the snapshot id and offset. Paging is therefore stable and cheap, and the "cached feed" is the snapshot (reused for an identical first-page request within 60 s; GPS rounded to ~100 m so jitter does not defeat it). When a snapshot has expired the API answers `INVALID_CURSOR` and the app reloads from the top instead of silently mixing two rankings.

## D-049 Discovery measures distance from the public centre

Feed radius, "nearest" ordering, distances on cards and map pins all use `approx_center`, which equals the exact spot for normal plans and is the fuzzed centre for mystery plans. Mystery plans are drawn as their 2 km circle. No discovery surface can therefore be used as a distance oracle for a mystery spot.

## D-050 What the feed leaves out

The feed shows plans you could join: it excludes plans you host, are going to, or are waitlisted for (they live in "Your plans"), plans that already ended, and anything the visibility policy hides. Plans already under way appear only when the time window starts now ("any", "tonight"); "tomorrow" and "weekend" list plans starting in that window.

## D-051 Ranking weights live in code, tuned from logs

`DISCOVERY_WEIGHTS` are constants (reviewed changes, unit-tested monotonicity), not an admin setting: a bad weight change can bury every plan, so it goes through review. Every served item is logged with its score and reasons, and clicks with their position, which is what weight changes are justified against. Reasons are shown when a signal contributes at least 0.75 points.

## D-052 People search shows only full-access profiles

Name search returns someone only when their profile settings would show the viewer the full profile (everyone; friends-of-friends to squad and mutuals; squad-only to squad). Limited profiles stay reachable through shared plans and squads, not by typing a name, and blocked people never appear. Crews join search when crews exist (Phase 8).

## D-053 Weather comes from a per-city hourly cache

The worker refreshes each launched city's 48-hour forecast every hour into Redis (3 h TTL so one failed refresh does not blank the feed); a cold cache is filled on demand. Rain (or ≥60% chance), storms and ≥36 °C favour indoor plans; dry 18–32 °C favours outdoor ones. A provider failure means "no weather", never a failed feed.

## D-054 Append-only logs are monthly partitions

Impression and click logs (and, later, chat messages and notifications) are `PARTITION BY RANGE` on their timestamp with monthly partitions created ahead by `ensure_monthly_partitions` and expired by dropping whole partitions (`drop_monthly_partitions_before`) from a daily worker job. Retention: impressions 6 months, clicks 12 months. Account erasure still deletes a person's rows across all partitions.

## D-055 Chat fans out to user rooms, not conversation rooms

Every socket joins `user:{id}` on connect; the API publishes a message to each recipient's user room (via the Redis emitter, so the API never holds sockets). One subscription covers every chat, the inbox updates without joining anything, and blocked people are filtered out per recipient at send time. `chat:join` only records presence (Redis key, 90 s TTL, refreshed every 60 s) so push is skipped for people looking at the thread.

## D-056 Message de-duplication by client id

The app gives every message a random `clientId` and keeps unsent ones in a persistent outbox. The API claims `(sender_id, client_id)` in `message_client_ids` with `ON CONFLICT DO NOTHING` inside the send transaction and returns the existing message on a repeat, so retries after a lost response or a reconnect never duplicate. Claims are kept 7 days (daily purge); the app never retries older messages.

## D-057 Message ids are UUID v7 and carry their partition

`messages` is partitioned monthly by `created_at`, and `created_at` is derived from the id's UUID v7 timestamp. Lookups by id (replies, reactions, deletes, cursors) compute the timestamp from the id and prune to one partition instead of scanning all of them.

## D-058 Event chat window

A plan's chat opens 24 h before the start (worker job every 10 min posts the opening icebreaker), is writable until 48 h after the end, then read-only; a cancelled plan's chat is read-only at once; drafts have none. Members are seat holders (going / checked in) and hosts; waitlisted and interested people are not. Leaving the plan removes you from future messages but history stays readable while you hold a seat.

## D-059 Message requests decline silently

Outside the squad and without a plan together in the last 30 days, the first DM is a request: the sender may send one message until it is accepted. Declining returns 204 and the sender keeps seeing "request sent" — no rejection signal that could be used to harass. Blocking hides the conversation from both sides (404).

## D-060 Read receipts are reciprocal

If you turn read receipts off you neither send nor see them (the same setting as the privacy screen's read receipts). Group chats show unread counts but no per-message receipts.

## D-061 Polls are created by hosts in plan chats

Only hosts (host, co-host, welcome host) create polls in event chats so the chat does not fill with polls; any member votes. Votes take a row lock on the poll so concurrent changes of the same person's choice serialise; a deadline or a host close ends voting (worker closes due polls every 2 min).

## D-062 Find-your-group signals are assigned once, under a lock

A plan's colour + icon is picked the first time anyone asks (from 30 min before the start) avoiding pairs used by plans overlapping in time within 300 m, under a transaction-scoped advisory lock keyed by city so two nearby plans asking at once cannot collide. Colours are spread first (visible from afar), then icons; the API returns machine names so screen readers announce "Blue Wave".

## D-063 The realtime process serves no HTTP routes but health

The realtime app imports feature modules for their services, which would also register their controllers without the API's guards. A middleware answers 404 to every HTTP path except `/v1/health*`, so only Socket.IO (with its own token auth) is reachable there.

## D-064 Phase 4 scheduled jobs fix

`weather.refresh` and `partitions.maintain` were defined in Phase 4 but not registered with the scheduler. Phase 5 registers them and a boot test now asserts the full list of scheduled job ids.

## D-065 A checkout holds the seat as an RSVP status

Paying takes a seat out of circulation for ten minutes. The hold is an RSVP row with status `held`, written under the event lock in the same transaction as the payment row, so seat counts (which include `held`), the waitlist and balanced-gender caps need no second source of truth. `held` is not "going": no chat, ticket or check-in until a verified webhook turns it into `going`. A worker job releases lapsed holds every minute and offers the seat to the waitlist.

## D-066 Only signed webhooks confirm money

The app and the checkout page never confirm a payment. `POST /v1/webhooks/razorpay` verifies the HMAC on the raw body, records the delivery once (provider event id, else a hash of the body) and queues it; the worker applies it idempotently. A sweep job re-queues deliveries that were recorded but never applied. Amount mismatches fail loudly for ops instead of being trusted.

## D-067 Late and duplicate payments are refunded, not rejected

A bank can confirm after the hold lapsed, or the person can pay twice from two tabs. The capture is always recorded (with a receipt), the person gets a seat if one is free, and otherwise — or for a second payment for the same plan — a full refund (`HOLD_EXPIRED` / `DUPLICATE`) is written in the same transaction. Only one checkout per person per plan can be open (`payments_one_open`).

## D-068 Refund policy and cut-offs

Paid plans default to "full refund until 24 h before". Hosts can choose partial (1–99%) or none, with a cut-off up to 7 days. The policy at the moment of cancelling decides (the cancel event carries its timestamp); host cancellations always refund in full. The same pure function (`refundFor`, shared package) gives the app's quote and the API's refund.

## D-069 Platform fee, GST and payouts

The platform fee is an admin setting in basis points (default 10%), snapshotted on each payment. GST (18%) is charged on the platform fee, not on the ticket; ticket prices are inclusive. A payout is created once per completed paid plan after `payout_delay_hours` (default 24) and freezes the ledger: per payment, kept = paid − refunds (including refunds still in flight), fee and GST on what was kept, host share sent as a Route transfer from that payment. Without an active Route account (KYC) the payout waits `on_hold` and is released by the `account.activated` webhook. Gateway fees are absorbed by the platform fee.

## D-070 Paid plans need an approved application and have no +1s

Any verified person hosts free plans (F-HST-01). Selling tickets needs an approved host application (admin or city curator). Paid plans cannot allow +1s (every seat is a ticket) and the price cannot change once anyone has paid or is paying.

## D-071 Checkout runs on a web page opened from the app

Expo managed apps cannot embed Razorpay's native SDK without a custom build, so the app opens `/pay/<token>` (Razorpay Checkout with the UPI block first) in the browser and returns through `touchgrass://payments/<id>`. The token is random, stored hashed, rotates on every request and reads one order. In development the fake gateway lets that page simulate the bank through the real webhook path; the API refuses simulation in production.

## D-072 Receipts and receipt email

Receipts are numbered `TG-<year>-<sequence>` at capture. Email is optional: a receipt address is asked at checkout (or in settings), stored on the user and used for nothing else. The worker emails each receipt at most once (the row is claimed before sending and released on failure so retries work). Payment records are kept for tax law; account erasure detaches them from the person and clears the receipt email.

## D-073 Perk redemption with a venue PIN

Perks show on plans held at partner venues. A person holding a seat gets a pass on the plan's day (midnight IST until 6 h after the end): a QR (a link to `/r/<token>`, token hashed at rest) and a 6-character code. Venue staff confirm with the venue's PIN (hashed with the server pepper). Ten wrong PINs per venue per hour lock that venue's redemptions, whatever the IP, so a 4-digit PIN cannot be brute-forced. Staff see only the first name and group size.

## D-074 Host analytics count distinct daily viewers

"Views" are distinct people opening a plan per IST day (hosts excluded), deduplicated in Redis before a single insert, so repeat opens cost no database writes. Conversion is RSVPs per 100 views. Ratings and feedback themes come from the after-the-event module (Phase 7) through `FeedbackReader`; until then they read as "no ratings yet".

## D-075 Modules extend events through hooks, not imports

Payments, hosting and perks depend on events (holds, cores, access), so events cannot import them back. `EventHooks` lets them register `canHostPaid`, `hasPayments`, `viewerPayment` and `perks`; unregistered hooks answer conservatively (nobody sells tickets, no perks).

## D-076 Reliability: decayed kept share, tiers only

Each commitment in the last year counts with weight `0.5^(age/90 days)`: check-ins as kept, no-shows as missed, late cancellations (within 3 hours of the start) as half missed. Score = kept share × 100, mapped to tiers (super reliable ≥ 95, reliable ≥ 80, hit or miss ≥ 60, flaky below). Fewer than three commitments reads "new" so one bad night does not label anyone. The number itself is never shown: profiles show the tier, and hosts (only) see attendees' tiers to plan for no-shows. The worker recomputes a person when their ledger changes and everyone nightly (`reliability.recompute`, 03:47 UTC) so decay applies without activity.

## D-077 Cooldown after repeat no-shows

Two no-shows within 60 days start a 14-day cooldown from the latest one. It only applies to popular plans (≤ 20% of spots left, or anyone waitlisted), where a no-show costs someone else a seat; quiet plans stay open. The plan page explains the block with its end date (`RELIABILITY_COOLDOWN`, `{{until, istDate}}`), and RSVP returns the same reason with `until`.

## D-078 Feedback window and anonymity

Only people who checked in can leave feedback, from the plan's end for 14 days, and can change it in that window. Hosts see counts, averages and tag counts at once, but written comments only once three people answered, and never with names or per-person ratings. The admin list shows averages and the most common "could be better" tags, not comments.

## D-079 Host ratings

Attendees rate the primary host separately from the plan (optional). A host's average appears on their profile and in discovery only from three ratings. Ranking adds `hostRating × 1.5` where the factor is `(average − 3.5) / 1.5` clamped to 0…1, so only well-rated hosts are lifted (reason "Highly rated host") and unrated or average hosts are neutral rather than penalised.

## D-080 Mutual pull uses the squad request flow

"Pull" records the intent for that plan (`reconnect_pulls`) and sends a squad request through the social graph, so blocks, privacy and request rules stay in one place. When the other person pulls back, their request meets the open one and the graph accepts it: both become squad. Until then the person pulled sees "Pulled you · tap to connect" on their post-event card (and the request in their squad requests); nobody else sees pulls.

## D-081 Post-event prompt

The app asks `GET /v1/me/after` at launch and on every return to the foreground. The API returns the newest plan the person checked in to that ended in the last 7 days and that they have not wrapped up. The app opens it once per session ("Later"); "Done" records the plan as wrapped up so it never comes back. Badges on the card come from `BadgesReader`, empty until gamification (Phase 8) registers.

## D-082 Lore access and visibility

People who checked in and the hosts can add up to 30 photos each; uploads must have passed moderation (`ready`) before they join the album, so nothing unchecked is ever in a Lore or its cover. The album is visible to the plan's people, or — if the host chooses — also to their squads. Blocks hide photos both ways. Uploaders remove their own photos and hosts remove any. Photos can be reported (`lore_media`).

## D-083 Saving Lore photos

Downloads are short-lived (24 h) signed links to the full-size image, minted per request and leaving out photos from blocked people. The app saves through the system share sheet (`expo-sharing`) rather than writing to the photo library, so it needs no extra media-library permission.

## D-084 Collage covers

The worker redraws an album cover as a 2×2 collage of the four newest visible photos (a single photo fills the cover) whenever that set changes (sharp, webp, stored as a generated `lore` media asset), and clears it when the album empties. A plan's own cover is never replaced.

## D-085 Recurrence rules: a supported RRULE subset, evaluated in IST

Crews store a real RRULE string, but only FREQ=DAILY|WEEKLY|MONTHLY, INTERVAL, BYDAY (MONTHLY may use ordinals such as 1SU or -1FR), COUNT and UNTIL are accepted; anything else is rejected at the API. Occurrences are expanded by a small pure function in `@touchgrass/shared` in IST (UTC+05:30, no daylight saving), keeping DTSTART's time of day. This avoids a timezone-heavy dependency and means every accepted rule is one the app can describe in plain words.

## D-086 Crew sessions are ordinary invite-only plans

The crews module creates each occurrence through `EventsService.create` as a `crew_session` hosted by the admin who set the schedule, 14 days ahead (hourly top-up, Redis-locked per crew, `crew_sessions` keyed by occurrence so re-runs create nothing). Active members are invited without notifications (`grantInvites`), new members are invited to sessions already on the calendar. Changing the schedule cancels upcoming sessions nobody but the host has pulled up to and regenerates; sessions people committed to stay. Pausing stops new sessions only.

## D-087 Crew membership

Open crews (`request`) are listed in their city and anyone can ask to join; admins approve. Invite-only crews are invisible to outsiders (404) and admins invite from their own squad. The last admin can't leave or step down while others remain; when an admin's account is erased the longest-standing member takes over, and the last person out archives the crew.

## D-088 Collaborative plans

Invitees come from the organiser's squad. Anyone in the vote can suggest times (in the future), places and activities and vote for as many options as they like until the deadline (30 minutes to 14 days away). The organiser can lock any time; with auto-lock the worker picks the most-voted time still in the future, the most-voted place and the top activity with votes, ties going to the earliest suggestion. Without a time and a place the vote closes as `NO_OPTIONS`. The plan is invite-only, hosted by the organiser and inherits the vote's category (or the winning activity's interest).

## D-089 Free now

Availability lasts 1–6 hours and expires by time (reads ignore expired rows; an hourly job deletes them). The squad gets one push when someone becomes free, not on every edit. "Plan with them" opens the normal Plot flow and invites that friend once the plan exists.

## D-090 A facts ledger drives badges, challenges and recaps

Gamification records one row per person, kind and thing (`gamification_facts`) from domain events, so replays never double count and no rule reads another module's tables. Admin badges combine the supported rule types without code: how many facts (optionally on-time check-ins only), how many distinct values of a field, or the most inside one group. Built-in badges keep their key and rule; names, emoji and on/off are editable. Retired badges stay in collections once earned.

## D-091 Streaks

A week counts when the person checked in during that ISO week (IST). One missed week per calendar month is frozen automatically on Monday if the streak was alive, so nobody has to remember to "use" a freeze. The "streak at risk" push goes out on Saturday at 18:07 IST, at most once per week, and never during quiet hours (22:00–08:00).

## D-092 Challenge progress

Criteria are check-ins in the challenge window, optionally only in a category, only at places the person hadn't visited before the start (venue, or the neighbourhood for pinned spots), only where someone from their squad also checked in, and counted as plans or as distinct venues/neighbourhoods. Crew challenges pool the crew's active members and count each outing once. Completion records a fact (Challenge Champ) and awards the reward badge.

## D-093 Recaps

On the 1st of each month at 09:07 IST the worker writes last month's recap for everyone with a check-in that month (and last year's on 1 January). People are stored as ids and turned into cards when read, so photo links never go stale and later blocks apply. The 9:16 card is drawn in the app and captured with react-native-view-shot for the share sheet.

## D-094 Referral rewards

Each member has a permanent code; a friend who signs up with it passes the invite gate (their "skip the waitlist") and is linked to the referrer. Rewards are granted to the referrer once, at the friend's first check-in, and are admin-configurable: priority passes (default 2), free-entry credits (default 1, each covering plans up to ₹500), and the Plug badge, with a lifetime cap (default 20). Fraud checks: a phone number or device that already earned a reward never earns another (unique indexes on rewarded rows), and signing up on the referrer's own device earns nothing. After erasure the rewarded phone hash and device id stay, unlinked, only to keep those checks working.

## D-095 Spending rewards

A priority pass moves a waitlisted person to the front of that plan's line; the pass is consumed in the same transaction as the move. A free-entry credit pays a whole ticket for plans priced up to its limit: the seat is held and confirmed immediately with a receipt (method `credit`). The host is still paid their full share: because there is no captured payment to split, the payout sends that share as a Razorpay direct transfer from the platform balance. If the ticket is refunded in full the credit comes back; partial refunds don't apply to credits (a ticket isn't money).

## D-096 Flagged text is held, short labels are refused

The text filter (`screenText`, shared) matches whole words after folding case, look-alike digits/symbols, zero-width characters, stretched letters and plurals, in English, Hinglish/Tenglish and Devanagari/Telugu script, plus a few threat phrases. Words that only look bad inside longer ones ("Scunthorpe", "chod do") are not matched. Longer free text that trips it is saved but held: messages, bios, plan titles/descriptions, Lore captions, crew names/descriptions and plan votes are visible to their author (and a plan to its hosts, a crew to its members) with an "under review" note, and an `auto_text` queue item is opened. Display names and plan-vote activity labels are shown everywhere and can't be partially hidden, so a flagged one is refused with a validation error instead. Held plans, crews and votes announce themselves (feeds, invites, pushes) only when released.

## D-097 Moderation goes through each module

Reviewing never touches another module's tables. Each content module registers a `ModerationTargetRegistry` handler (`preview`, `release`, `remove`) for its target type: messages are deleted for everyone, plans are hidden and an upcoming one cancelled through the normal cancellation path (refunds included), Lore photos are removed, crews archived, votes cancelled, bios cleared, images rejected and their files deleted. Taking something down settles every other open item about it. A resolve, its optional sanction and the audit entry share one transaction; cache invalidation, realtime fan-out and the owner's notice run after it commits.

## D-098 Sanctions

Warn (a push with the reason), mute (no messages, plans, Lore, crews or votes until a date; shown in the app as a reason with its end), suspend (signed out everywhere and refused at sign-in until a date) and ban (the same, until lifted). Mutes and suspensions are 1–365 days; the worker lifts expired ones every 5 minutes and restores the account once no ban or running suspension remains. Staff accounts (moderator, admin, super admin, support) can't be sanctioned from these tools. Crew sessions generated on a crew's behalf ignore a mute: it applies to what a person posts.

## D-099 Verification

A pose is picked at random per attempt and must be answered within 15 minutes; each new pose spends one of three daily attempts (the day starts at midnight IST). A ready profile photo is required so there is something to compare against. The automatic face match (best score against any ready profile photo) only helps the reviewer; a failed comparison never blocks a submission. Rejections carry one of five reasons the person sees. After any review the selfie is deleted (data minimisation). Admins can also grant or revoke the badge by hand from the users page; both are audited.

## D-100 Live location links are signed, not stored

The viewer link is `<shareId>.<expiresAtSeconds>.<HMAC-SHA256>` signed with `SIGNED_URL_SECRET`, valid until 24 hours after the share's scheduled end, so a link can be re-sent (WhatsApp) without storing a token. The share row decides what is shown: while active the name, latest fix, a 20-point trail and the plan; once stopped or expired only "stopped sharing". Plan details come from the event view as the sharer sees them, so a mystery spot stays approximate until it is revealed to them. Plans can be shared only by people going (or hosting), from 2 hours before the start to 3 hours after the end.

## D-101 Points while the app is open

Expo can't run JavaScript reliably in the background without a foreground service and extra store review, so the app reports fixes while the share screen is open (every 30 s or 25 m) and says so. Shares end on their own at the chosen time (15 minutes to 4 hours). Points are raw latitude/longitude rows, never queried spatially, so no geography column or GIST index is used.

## D-102 Location retention

The hourly purge deletes points recorded, and shares ended, more than 23 hours ago; run hourly, nothing is kept longer than 24 hours. Trusted contacts are kept until removed or the account is erased.

## D-103 SOS never says no

SOS opens the dialler on 112 first, then posts. The server starts a 60-minute share if none is running, marks it SOS and texts every contact (`sos_alert`) with the link; it ignores the `live_location` flag and answers even with no contacts, so nothing on our side can stand between someone and help. Each text is sent separately and one failed number doesn't stop the rest.

## D-104 One running share

A partial unique index allows one unended share per person, and starts are serialised with an advisory lock per person; a share whose time is up is closed before a new one starts.

## D-105 Helplines

The safety centre lists 112 (all emergencies), 100 (police), 181 (women's helpline), 108 (ambulance) and 1930 (cyber crime) from shared constants, each tap-to-call. "Report a problem" points to the in-context report menus and to the safety team by email.

## D-106 Notifications rendered at read time

The inbox stores a notification's kind and parameters, never rendered text. Parameters are strings, numbers, `{at}` instants, `{t}` translation keys or `{en, te, hi}` user text, and `renderNotification` fills the template in the reader's current language when the inbox is read. Changing language re-labels the whole inbox, and copy fixes reach old notifications.

## D-107 Quiet hours, batching and digests

Each person has one quiet window (default 22:00–08:00 IST, editable or off). Pushes that land inside it are held in `pending_pushes` until it ends; kinds marked `batch` (squad requests, free now, badges) wait for a 10-minute window. The flush job collapses rows that share a collapse key and, when several are left for one person, sends one localised digest ("4 new updates") instead. The inbox entry is always written at once.

## D-108 Urgent kinds skip the hold

Chat messages, cancellations, the 2-hour reminder, waitlist offers, mystery reveals and sanction notices are `urgent`: they are pushed immediately even in quiet hours, because waiting would make them useless. Chat stays out of the inbox (the chat list is its inbox).

## D-109 Reminders are claimed once

Every reminder is claimed by inserting `(user_id, ref_id, kind)` into `reminder_log` before sending, so overlapping scans and replayed events never double-send. The log is pruned after 30 days.

## D-110 The day-before reminder opens the chat

The 24-hour reminder doubles as the "group chat is open" nudge (the plan chat opens a day before), so attendees get one message, not two. The 2-hour reminder is separate.

## D-111 Templates carry their own deep links

Each template names its path (`events/{{eventId}}`, `after/{{eventId}}`, `squad`, …); push payloads carry `url` and `notificationId` so a tap routes and marks that item read.

## D-112 Calendar feed tokens

The private iCal feed URL is `/v1/calendar/<userId>.<version>.<hmac>.ics`, signed with `SIGNED_URL_SECRET`. Resetting bumps the stored version, which revokes every old link. The feed covers plans the person is going to or hosting from 30 days back to 180 days ahead, and gives a mystery plan's area, never its address, until the reveal.

## D-113 Device calendar copies

"Add to calendar" writes through `expo-calendar` (legacy API, which works on both platforms with write-only access on iOS 17+) and remembers the device event id per plan, so edits update the copy and cancellations remove it the next time the plan is opened.

## D-114 Analytics without personal data

Server analytics come from domain events through a fixed map (`TRACKED_EVENTS`); clients may only send an allow-listed set of events (`CLIENT_ANALYTICS_EVENTS`: app opened, screen viewed, share tapped, calendar added/subscribed, notification opened, update prompt and offline shown) in batches of at most 20. Property names that suggest personal data (name, phone, email and the like) and values that look like phone numbers or emails are refused, not scrubbed.

## D-115 Offline cache allow-list

The mobile query cache is persisted to AsyncStorage only for allow-listed roots (`me`, `events`, `discover`, `chat`, `notifications`, `crews`, `proposals`, `app-config`, interests, vibe tags), skipping search and map results, kept for 24 h with a buster bumped when cached shapes change, and wiped on sign-out. Mutations are never persisted.

## D-116 Share pages for profiles and crews

Public profile pages show first name and last initial, verification and a photo only when the person's photo visibility is "everyone". Crew pages exist only for crews that accept requests and are not held. Invite-only crews and anything else 404, so a shared link never leaks more than the app would show a stranger.

## D-117 Feature flag cache generations

Flag writes bump a Redis generation counter instead of deleting the cache key; readers look up the current generation first. A plain delete let a reader that had loaded the old rows just before a write re-cache the stale value for 30 s (seen as a flaky admin toggle).

## D-118 City-scoped staff roles

Admins and super admins act in every city. A city curator acts only in the cities they curate: the API checks it on every curator-reachable route (`AdminScopeService.assertCity`, lists filtered by scope) for cities, events, venues, perks, host applications (by the applicant's home city) and the analytics overview. Moderators and support are not city-bound; their sections hold no city content. Who may open each section lives in one shared matrix (`ADMIN_SECTIONS`) that both the API's `@Roles` and the web navigation read. A page a role can't open shows a no-access note instead of an error.

## D-119 Every admin action is audit-logged

Services keep recording specific entries in the same transaction as their change. On top, a global interceptor wraps every non-GET route that requires an admin role: if the handler succeeded without recording anything, it writes a generic entry (route, ids, non-sensitive request fields; phone, email, PIN, token and secret fields are dropped, long text is cut). It runs inside the idempotency interceptor, so a replayed response isn't logged twice.

## D-120 City waitlist

People pick a city during onboarding. A city still on the waitlist (or a place that isn't on TouchGrass at all, typed by name) puts them on that city's waitlist instead of continuing. They see their place in line, can pick another city or leave. A waitlist city can't be anyone's home city, and plans can only be placed in open (beta or launched) cities. When an admin opens a city, everyone waiting for it, plus anyone who asked for it by name before it existed, is marked notified in the same transaction and told by the worker (`city.launched` → `city_launched`). Their entry stays until they pick the city, which onboarding pre-selects.

## D-121 Recommendation weights are data

The discovery weights moved from code to `ranking_weights` (defaults in shared). Admins set each between 0 and 10 in steps of 0.25, or reset all of them. Reads are cached per generation like feature flags (D-117), so feeds pick up a change within a minute.

## D-122 Featured plans

A curator can pin a published, public, unheld plan in their city to the top of the recommended feed until a time before it ends, with a rank from 1 to 10. Pinned plans still pass every visibility and filter check, come first by rank, and carry a "Featured in your city" reason, so the pin is shown, not hidden. Cancelling a plan unpins it.

## D-123 Curated plans

Curated plans are created from the admin dashboard (or the plot endpoint by curators) and hosted by the staff member creating them. They are published on TouchGrass's behalf, so the selfie-verification requirement for hosting doesn't apply to them; a curator can only place them in cities they curate. Staff can edit and cancel any plan in their cities. Attendees are told and refunded exactly as when a host cancels.

## D-124 Notification wording overrides

Admins can reword any notification kind's title and body per language. An override may only use placeholders that the kind's default wording (in that language or English) or link uses, so nothing renders as an empty gap. Overrides apply wherever the template is rendered (inbox, push, digest head) and are cached per generation.

## D-125 Analytics overview read model

The admin overview reads per-city, per-local-day counters and daily "active" markers kept by the worker from the same domain events that feed product analytics, so no module's tables are queried. Each outbox event is counted once (a Redis marker per event id, for at-least-once delivery). The city comes from the payload, then the plan, then the person's home city. Active markers are personal, kept 90 days and erased with the account. Seeded history is labelled seed data.

## D-126 City time zones

Each city has an IANA time zone. Plan times are shown in the plan's city zone on the plan, on its share page, in calendar files and in notification moments (`{ at, tz }`). Every city so far is in India, so this is IST in practice. The admin dashboard shows times in IST.

## D-127 Team management

Only super admins grant or remove staff roles. Curators need a city; other roles apply everywhere. Removing a role signs that person out of every session, because signed tokens carry roles. The last super admin can't be removed.

## D-128 Cities stay a leaf module

Profiles, events and venues import the cities module, so it imports none of them (or notifications or account). Launch notifications go out from the worker on `city.launched`, and the account module registers the waitlist's export and erasure.

## D-129 Share page polish

Public plan pages carry schema.org Event structured data with the area and city only (never the address, mystery-safe), a canonical URL and hreflang alternates for the three languages, a "Picked by the TouchGrass team" label on curated plans, and times in the city's zone. Private plans emit no structured data.

## D-130 Per-process snapshots for slow-changing reference data

The interest and vibe taxonomy, city time zones and neighbourhood names are read on almost every plan request and change only when an admin edits them. Each API process keeps a 60-second snapshot of them (`common/cache/snapshot.ts`): one load at a time, a failed load isn't cached, and the admin writes that change them invalidate the snapshot in that process. Other processes see an edit within 60 seconds, which is acceptable for labels and names. Event detail went from 28 to 23 queries.

## D-131 Several API processes per container

`API_WORKERS` forks that many API processes sharing the port (`node:cluster`) and replaces any that exit. The API keeps no in-process state that has to be shared (sessions, rate limits, locks and caches that matter are in Redis or Postgres; snapshots are per process by design), so any count works. Terraform sets it from the task's vCPUs. Realtime and the worker stay single-process and scale by task count.

## D-132 Feed hydration reuses the ranking context

Ranking a fresh feed builds the viewer's context (friends, blocks, interests, reliability). Hydrating the page now reuses it instead of building it again, which cut a fresh first page from 45 to 38 queries. Later pages come from the ranked snapshot in Redis, as before.

## D-133 Content-Security-Policy on the web

The web app sends a CSP: scripts, styles and requests from its own origin, images from HTTPS and the media origin, only the OpenStreetMap frame for the live viewer, `frame-ancestors 'none'`, `object-src 'none'`, and `base-uri`/`form-action` limited to the site. Next.js needs inline bootstrap scripts, so `'unsafe-inline'` stays for scripts until we move to per-request nonces; `'unsafe-eval'` is only allowed in development.

## D-134 End-to-end tests use their own database

Playwright's API server migrates and seeds a fresh `<db>_e2e` database on every run and uses its own emptied Redis database (15), so a run never depends on what earlier runs (or manual testing) left behind and never changes the development data. Redis has to be separate too: caches keyed by a generation counter would otherwise serve values that an earlier run cached from a different database.

## D-135 Form field borders are their own token

Input borders use the `inputBorder` token (3:1 against the surface in both themes, WCAG 1.4.11) instead of the decorative border colour. Contrast pairs for text, focus rings and input borders are pinned in `tokens.test.ts`.

## D-136 Translation review is partly automated

Every Telugu string must contain Telugu script and no Devanagari, and every Hindi string the reverse, apart from a short allow-list (brand name, language names, GST, SOS) and strings made only of placeholders. This catches untranslated English and pasted wrong-language text; a native-speaker read is still on the launch checklist for tone.

## D-137 Accessibility rules are checked statically on mobile

A test parses every screen and component and fails if a pressable lacks a role and label, an input or switch lacks a label, an image is neither labelled nor marked decorative, or raw React Native `Text` is used instead of the kit's `Text` (which caps font scaling at 200%). Spread props are trusted, since the kit components that receive them are checked themselves.

## D-138 Crews in search

Search returns crews by name (trigram and substring match on active crews): crews the viewer belongs to and crews anyone can ask to join, never held ones or ones whose creator the viewer blocked. A partial trigram index covers active crews only.

## D-139 Badges appear in the squad activity feed

Earning a badge records an activity item (`badge_earned`) through the activity module's domain event, shown to squad members who can see the person's activity, with the badge name in the viewer's language.

## D-140 Infrastructure as code

Production runs in AWS ap-south-1 (data stays in India) from `infra/terraform`: ECS Fargate for api, realtime, worker and web (one API image runs api, realtime, worker and migrations with different commands), RDS PostgreSQL 16 Multi-AZ with a read replica, ElastiCache Redis with TLS and auth, S3 + CloudFront for media, WAF on the ALB and CloudFront, Secrets Manager under one KMS key, and SES for email. Generated secrets live in an app secret Terraform manages; third-party keys live in a providers secret Terraform creates empty and never overwrites. Admin pages can be limited to office IPs at the ALB. Images use multi-stage builds with production-only dependencies (`pnpm deploy`).

## D-141 Mobile builds and store variants

EAS profiles: development (dev client, simulator/APK), preview (internal distribution) and production (store, auto-incremented build numbers). Non-production builds get a `.development`/`.preview` suffix on the bundle ID and name, so they install beside the store app. The app declares a purpose string for every permission it asks for, asks for no background location, microphone, motion or Face ID, blocks unused Android permissions that libraries add, and turns off Android backups.

## D-142 Production bootstrap and store review sign-in

Production gets reference data (the launch city, neighbourhoods, flags, taxonomy, icebreaker deck) and its first super admin from an idempotent bootstrap command, never the development seed, which refuses to run in production. Store reviewers can't receive SMS, so one configured number signs in with one configured 6-digit code (never the development code); attempt caps and rate limits still apply and no SMS is sent for it. Empty environment values count as unset, so blank keys in the providers secret don't break validation.

## D-143 Account deletion page

`/delete-account` explains the in-app steps, the 14-day grace period (signing in cancels it), what is erased and what tax law keeps, in all three languages. It shows the support address only when `SUPPORT_EMAIL` is set. Google Play requires such a page.

## D-144 The matcha look and the dock

The app's visual design follows the founder's mock: deep forest-black surfaces (`#0B130E`, frosted cards `#142017`), a neon lime accent (`#CCFF00`, dark text on it), Plus Jakarta Sans, photo-led plan cards with the title over the cover, and a bottom dock with a big lime "+" to plot. The app is dark-only; the web keeps a light variant for people whose system is light (lime is unreadable on white, so light uses a deep lime-green `#3D5E0F`). Every text pair still passes WCAG AA (`tokens.test.ts`). The dock holds Explore, Plans, Plot, Chats and Squad; Profile opens from the avatar at the top of Explore and Settings from Profile, and members land on Explore after sign-in. Plan cards stay one button whose label reads every fact; the pills, faces and "Pull up" pill on them are visual only, and pulling up still happens on the plan, where price, questions and approval are handled. The mock's "Squad Lore" reel needs a feed of recent albums the viewer may see, which the API doesn't have yet, so it isn't shown.

## D-145 Icons, Inter and a calmer voice

No emoji in the app's interface or copy. Controls and labels use Lucide line icons (ISC licence, free for commercial use) through the kit's `Icon`, `IconText` and `Pill` components; icons are decorative, so the text or button label still carries the meaning. Badges get a Lucide icon per key (`src/features/gamification/badge-icons.ts`, medal fallback). Emoji stay where people write them: chat reactions and admin-entered catalog data (shown in the admin console only). Ratings read "4.5/5". The typeface is Inter with lighter weights (titles bold, labels semibold); `src/theme/fonts.ts` is the one place to change it. The copy keeps the brand words (Pull up, Plot, Squad, Crew, Lore) and the "Log off. Pull up." tagline but drops slang, jokes and exclamation marks ("Vibes" is now "Mood"). Telugu and Hindi keep their informal register for now.

## D-146 A custom icon set

The app draws its own icons instead of a library set: about 40 original line icons on a 24pt grid with 1.75pt round strokes, and the lime dot from the logo on the icons people use most (explore, plans, chats, squad, bell, pin, date, lock, flame, ticket, medal). Each icon is one SVG string in `apps/mobile/components/icons/glyphs.ts`, rendered with `SvgXml`, and the design preview is generated from the same strings, so the preview is exactly what ships. The dot takes the icon's own colour on lime backgrounds so it never disappears. The find-your-group signal is drawn from its icon name instead of the server's emoji glyph, and the sample data no longer has emoji in chat messages, notes or captions. This replaces the Lucide set from D-145.

## D-147 Free now ping and the plan screen order

Tapping someone in Free now opens a card (their note and until when) with three actions: Ping, Message and Plan together, instead of jumping straight to Plot. A ping is a push to a squad member who is free right now; it needs the squad relation, no block either way and an active free status, and one ping per pair per 30 minutes (Redis `SET NX EX`), plus a per-user rate limit. The worker re-checks the audience before notifying. The plan screen now reads top to bottom as the plan card, the Pull up block, this plan's chat (the latest three messages and Open chat), then the details.

## D-148 Squad social-proof notifications

"N of your squad are pulling up" goes to a viewer who can see the plan (`canViewEvent`), when 3+ of their squad who share their activity are going and the plan starts within 24 hours: once per viewer per plan and at most once an hour across plans (`reminder_log`). "Your squad is outside. Are you?" goes once a day when 2+ squad members who share their activity checked in to any plan in the last 3 hours and the reader has not; it names no plan and no place, so it reveals nothing a mystery or invite-only plan would hide.

## D-149 Squad stories

Stories are photos that last 24 hours. The author picks the audience per story: their squad, or their squad and their squads (friends of friends); there is no follower graph, so stories reuse the relations that already drive plan visibility. `canViewStory` (pure, unit-tested) decides every read: removed and expired stories are seen by nobody; the author sees their own; everyone else needs an active author, no block either way, no hold, and to be in the audience. Not found is returned whenever a story is not visible, so outsiders can't tell it exists. Photos use the normal media pipeline (EXIF/GPS stripped, image moderation, only `ready` photos post). A caption that trips the text filter holds the whole story (only the author sees it) until a moderator releases it. Likes are visible only to the author, together with who viewed; people can't like their own. Authors delete at once (rows and files); moderators take stories down from the queue; expired stories stay hidden for 72 hours so reports filed just before expiry can still be reviewed, then the hourly purge deletes rows and files. The `stories` flag switches posting off and empties the tray. Linking a story to a plan is left out for now: it would need the plan's own visibility check on every read.

## D-150 Story playback and accessibility

Stories move on after 6 seconds, except while paused, while the viewers sheet is open or while a screen reader is on (WCAG 2.2.2). The sides of the photo are labelled Previous/Next buttons, the progress reads "Story 1 of 3", and the like, reply, report, viewers and delete controls are 44 pt buttons with labels. A story is marked seen once per visit as it comes on screen. Reply opens the existing direct chat with the author, so message requests and blocks apply as for any DM.

## D-151 A more spacious, premium layout

The founder found the app crowded, so the design system was loosened rather than individual screens patched: screens get 28 pt between sections and more room at the top and bottom; cards have 20 pt padding, a larger 28 pt radius and a hairline edge; filled buttons are 52 pt pill shapes (ghost buttons stay at the 44 pt minimum); text fields are 52 pt; titles are larger, semi-bold and tightly tracked, body text has more line height, and section labels are widely tracked. On Explore the brand is larger, plan cards have taller photos (220 pt) and 28 pt between them, and the story and Free now rows breathe more. Touch targets, contrast and the 200% text reflow are unchanged.

## D-152 The company logo

The founder's logo (pixel grass over a "touchgrass" wordmark on lime `#E5FB46`) is the app icon, the Android adaptive icon (lime background, artwork inside the safe zone), the splash screen (artwork on lime) and the web favicon and Apple touch icon. Every file is generated from `apps/mobile/assets/brand/logo-source.png` with nearest-neighbour scaling so the pixels stay sharp; the square store icon puts the artwork on a clean lime square, because iOS rounds the corners itself. Inside the app the logo leads the welcome screen (labelled "TouchGrass" for screen readers) and sits beside the name on Explore (decorative there, since the name is written next to it). The app's accent lime moved from `#CCFF00` to the logo's `#E5FB46` so the icon, splash and screens match; every text and control contrast check still passes. Still to do by a designer: a monochrome Android notification icon.

## D-153 Light and dark, a compact scale, and a full-screen map

The app follows the phone's light or dark setting again (`userInterfaceStyle: automatic`); Settings → Appearance can pin Light or Dark for this device (stored locally, like the language). The light scheme is the existing light token set (lime-800 accent for contrast on light surfaces); the status bar follows the theme. After D-151 the founder found text, buttons, icons and cards too large, so the scale was brought down while keeping the calm spacing: body 15, titles 21, buttons and fields 46 pt (still above the 44 pt minimum), 22 pt between sections, card padding 16, plan photos 168 pt, smaller story and Free now avatars, dock and header icons. The map view now fills the whole screen edge to edge (like Ripple Social), with search and the list/map switch floating on a glass bar at the top and the plans in view as a swipeable row of cards at the bottom; the map follows the light/dark theme on iOS. Those cards are real buttons, so the map is never the only way to reach a plan.

## D-154 Motion, and the Plot place search fix

**Search fix.** Search results on Plot (and the Search screen) could not be picked on the first tap: on iOS a tap inside a scroll view while the keyboard is open only closed the keyboard. Every `Screen` (and the chat list) now keeps taps (`keyboardShouldPersistTaps="handled"`) and drags the keyboard away on scroll. The Plot place search also says "Searching places…", shows a no-matches message (with the pin-on-map alternative) and an error when search fails, instead of showing nothing. The API search itself was verified against the dev stack (known venues and Places both return).

**Motion.** Built on React Native's `Animated` with the native driver (works in Expo Go and tests; no new native module), in `components/ui/motion.tsx`: springy press feedback on every kit button, icon button, plan card and the dock's Plot button; plan cards, story rings, Free now faces, notifications, search results and map cards cascade in; plan detail sections rise in order; new chat messages fade in; the Explore feed loads with shimmering card placeholders; story progress bars fill over each story's 6 seconds and hold when paused; likes, the Pull up status and the selected dock tab pop; the Free now bolt breathes. Everything is off with the phone's Reduce Motion setting (things appear in their final state), and nothing that moves on its own carries information that isn't also in text.

## D-155 Explore browses like an events app

Modelled on the scrolling pattern of big Indian events apps (the founder pointed at District), not their branding: when no filter narrows the feed and it has at least three plans, Explore opens with a hero carousel (featured plans first, then the best-ranked, up to five) of large photo cards that snap one at a time with the next card peeking, neighbours shrinking and dimming as you swipe and a sliding page indicator; it moves on every 5 seconds unless the person is touching it, a screen reader is on or Reduce Motion is set. Below it, themed rails scroll sideways with snapping poster tiles: "Your squad is going", "Tonight" (judged in each plan's city zone), "This weekend" and "Good to go solo", each shown only with two or more plans. Then "All plans", the full ranked list as before. Everything is built from the feed already loaded (no new request, the same privacy filtering), every card and tile is a labelled button, and taps log the plan's real feed position. Any active filter returns to the plain list.

## D-156 Comments on plans, and the host's group chat switch

Every plan has a public comments section under it, for anyone who can see the plan: questions for the host and chatter before the day. Reads go through the plan's own visibility (`canViewEvent`), so invite-only, women-only and mystery plans never leak comments to people who can't see them; blocks hide comments both ways. Comments are screened (held for review, visible only to the author, and no host notification until released), muted people can't post, they can be reported and taken down from the moderation queue, and account export/erase covers them. Authors delete their own; any host role deletes on its plan. Cancelled and draft plans don't take comments. Hosts get one batched notification per plan ("X commented on …").

The group chat stays as it was: people holding a seat (on paid plans, only once payment is confirmed) plus hosts, opening 24 h before. Hosts can now switch it off per plan (`chatEnabled`, on by default, editable later); while it is off nobody can open the chat, and people going see a note pointing them to the comments.

## D-157 A calmer Plot screen

The "where" step showed every known venue, every map suggestion and every saved place stacked under the search box. Now: while typing, one short suggestion card (known venues first, then map places, at most five) appears under the field; once a place is picked, only that place shows, with "Change place" to search again; with nothing typed, saved places are a single sideways row. Long choices (categories, visibility, vibes, refund rules, quick times) are sideways-scrolling chip rows instead of wrapped walls, date and time sit side by side, and the map pin is a quiet link. Price is behind a Free / Paid switch: plans start free; Paid appears only for approved hosts (others see one line on how to become one), and the price, the host's share and the refund rules show only after choosing Paid. The group chat switch (D-156) sits in the main form with a one-line explanation; everything else stays under "More options".

## D-158 Sideways browsing everywhere

Following the founder's references (District, BookMyShow, Ripple), browsing is sideways rows rather than long vertical lists. Explore gets a category row under the stories: round tiles ("All", then every interest with an icon for its group) that filter the feed; tapping the selected one again clears it. The Plans tab shows the next plan as a big card, then sideways rows for the rest of what's coming up, what you host and what's done (all three load at once). The Squad tab shows "People you might know" as sideways cards (photo, why, Add) above its lists. All rows snap card by card, cascade in, and every tile is a labelled button or radio.

## D-159 Profile layout

My profile was a profile card followed by ten full-width buttons. Now: the profile card, then one primary "Edit profile" with Share and Settings as icon buttons beside it, the streak card, your upcoming plans as a sideways row, and the rest (invites, host plans, badges, challenges, recaps, referrals, safety) as a two-column grid of icon tiles. Flags still hide challenges, recaps and referrals.

## D-160 No category tiles; every plan scrolls sideways

The founder did not want category tiles (D-158's Explore row is removed; Plot keeps its category picker because every plan needs one). Instead Explore is made only of themed sideways rows, each shown with at least two plans and never when it would hold every plan: Your squad is going, Tonight, This weekend, Good to go solo, Near you (within 3 km), Through friends of friends, Small groups, Free plans, Mystery plans, Popular right now and Picked for you. Plan cards never stack vertically: "All plans" on Explore and plan results in Search are one sideways row of full plan cards (next card peeking, loading more at the end). Filters narrow what goes into the rows; the layout stays the same.

## D-161 A cheap test server, and test sign-ins without SMS

Before launch, testers use a single-machine test server (`infra/staging`: Docker Compose with Caddy for HTTPS on `sslip.io` names; documented for Oracle Cloud Always Free in Hyderabad) instead of AWS. It runs in test mode (fake SMS, payments, maps). The development shortcut that accepts `000000` for any number is now a setting, `OTP_DEV_BYPASS` (on by default for local development), and the test server turns it off; instead `TEST_LOGINS` gives each tester their own number and 6-digit code, so testers cannot sign in as each other or as the admin. `TEST_LOGINS` is refused in production, codes must not be `000000`, and attempt caps and rate limits still apply.

## D-162 Supabase + Railway test server

At the founder's choice, the test server can also run on managed services: Supabase holds only the database (PostgreSQL + PostGIS, in its own free organisation, separate from other projects), and Railway runs the API, realtime, worker, website, Redis and RustFS photo storage (`infra/railway`). Supabase's own Data API is switched off and every grant to its `anon`/`authenticated` roles is revoked (`supabase-lockdown.sql`), because TouchGrass never uses it and it would otherwise expose tables with a public key. Supabase signs database certificates with a private CA, so the API takes the CA from `DATABASE_CA_CERT` and verifies the server (TLS is never downgraded); every entry point (API, worker, migrations, seed, bootstrap) shares one pool factory. Supabase Storage is not used for photos because uploads rely on S3 presigned POST forms; RustFS supports them, as in local development. Email gets a fake adapter (`EMAIL_PROVIDER=fake`, refused in production) that keeps messages and logs only the subject and recipient domain.

## D-163 Launch audit fixes

A pre-launch audit (security, user flows, data lifecycle) led to these rules:

- **A cancelled ticket's payment is released.** When an attendee cancels a paid seat, that payment gets `ticket_released_at` (migration `0016`) whatever the refund, and never backs a seat again: it is skipped for refund quotes, a later cancel and the duplicate-payment check. A payment is refunded as a duplicate only when the person already held a seat before it arrived, so paying again after cancelling is a new ticket even if the release is still on its way. Before this, re-buying could get the new payment refunded as a "duplicate" while keeping the seat.
- **Per-number rate limits use the canonical number.** Rate-limit rules keyed on a body field can normalise it (`normalize`); OTP request and verify limits key on the E.164 number, so `+91 98480…` and `98480-…` share one bucket.
- **Media is read through the content that holds it.** `GET /v1/media/:id` answers only the uploader (upload progress). Everyone else gets photos from profiles, stories, chat and Lore, which apply blocks, audiences and expiry; an old asset id no longer mints fresh links.
- **Held messages stay hidden by id** (`GET …/messages/:id`), as in history.
- **Notifications that quote removed content are withdrawn.** Comment notifications carry the comment id; removing, taking down or erasing the comment deletes them from inboxes and pending pushes (`NotificationsService.withdraw`).
- **Short texts pushed to others are screened, and muted people can't send them.** The free-now note and poll wording go through `SanctionsReader.assertCanPost` and the text screen; flagged words are refused (like names and labels), not held.
- **No orphaned sensitive photos.** Hourly jobs delete verification selfies never submitted and story photos never posted, a day after upload.
- **Sanctions are exported but kept on erasure.** They are part of a person's data download (without the moderator's name) and are deliberately kept after account deletion so a banned person can't return by deleting their account.
- **Production refuses incomplete providers:** MSG91 needs the flow template id (SOS, live location and invite texts), and SMTP can't point at localhost.
- **Legal pages are part of the product.** `/privacy`, `/terms`, `/refunds` and `/contact` (with the Grievance Officer, IT Rules 2021) are rendered from `apps/web/lib/legal.ts`, written to match what the app does, with company details from settings (`LEGAL_ENTITY_NAME`, `LEGAL_ADDRESS`, `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL`). English is the binding version; a lawyer reviews the wording before launch. The app links to them from sign-up and Settings.
- Story posts and plan comments are counted in product analytics (ids only).

## D-164 Video stories

Stories can be a photo or a video of up to 15 seconds (M4 of `PLAN_PHASE_13.md`). Videos are allowed only for stories, up to 30 MB, as MP4 or QuickTime (what phones record). The worker re-encodes every video with ffmpeg and never serves the upload: H.264 High/AAC MP4, short side at most 720 px, at most 15 s, the phone's rotation applied to the pixels, all container metadata and chapters dropped (phone videos carry GPS), `+faststart` so playback starts while downloading. ffmpeg and ffprobe read only the local file (`-protocol_whitelist file`) and each step has a 2-minute timeout, so a crafted upload can't make the worker fetch URLs, read files or hang. Anything that isn't an ISO media file with a video track, or runs longer than 15 s, is rejected. The first frame becomes the poster (the usual three image sizes, so trays and moderation previews work unchanged) and three frames across the clip go through image moderation; any flagged frame holds the video for review. The video's length is stored (`media_assets.duration_ms`, migration `0017`) and the story viewer shows a video story for exactly that long. The app picks videos from the library only (the picker can trim to 15 s); in-app recording would need the microphone, which the app deliberately does not request. The worker task has 2 vCPUs for transcoding.

## D-165 Lean launch without a company

The founder launches as an individual and spends as little as possible. Each paid or company-only service gets an option that is allowed in production:

- **Free plans only:** `PAYMENTS_PROVIDER=disabled`. Nobody can sell tickets: host applications are refused (`TICKETS_OFF`), paid plots are refused, payment webhooks are rejected, `HostStatus.ticketsEnabled` is false and the hosting screen explains paid plans come later. Free plans work unchanged. Razorpay stays available for when a company exists.
- **Weather:** `WEATHER_PROVIDER=open-meteo` (no key; Open-Meteo's free tier is non-commercial, so a commercial deployment sets `OPEN_METEO_API_KEY` for their paid API) or `none` (no weather shown).
- **Photo checks:** `MODERATION_PROVIDER=google-vision` (SafeSearch; holds likely nudity or violence and very likely racy photos), so the Google project used for sign-in and maps also checks photos and AWS isn't needed. Google Vision cannot compare faces; verification selfies are matched by the reviewer, as face matching only ever assisted them.

## D-166 Firebase phone sign-in and no server SMS

Indian SMS sending requires DLT registration, which needs a business. Instead Firebase Authentication texts and checks the sign-in code on the phone, and the app sends the resulting ID token to `POST /v1/auth/phone-proof`. The API verifies it itself (RS256 against Google's published keys, issuer and audience = our Firebase project, unexpired, a phone sign-in, code entered within 15 minutes), accepts each proof once (Redis, until the token expires), takes the phone number only from the proof, and then follows exactly the same rules as our own codes (blocks, invite gate, new or returning account, session). `PHONE_AUTH_PROVIDER=firebase|fake|none` (fake refused in production).

`SMS_PROVIDER=none` means the server sends no texts; it requires a phone auth provider. Our own codes then work only for `TEST_LOGINS` and the store review number. SOS and live-location shares still start and return the signed link with zero contacts texted, and the app opens the phone's Messages app pre-filled with every trusted contact and the link, so safety never depends on a paid SMS service.

The app includes React Native Firebase only in builds made with the Firebase config files (EAS file variables `GOOGLE_SERVICES_JSON`, `GOOGLE_SERVICE_INFO_PLIST`; iOS then links static frameworks). Expo Go and builds without them keep using the server's codes. The module is loaded lazily, so Expo Go never touches it.

## D-167 Admin console signs in with Firebase too

With `SMS_PROVIDER=none` (D-166) the API texts no codes, so the website's admin sign-in (which asked the API for a code) would have locked every admin out. The console now signs in the same way as the app when the web service has a Firebase web app configured (`FIREBASE_WEB_API_KEY` + `FIREBASE_PROJECT_ID`, optional `FIREBASE_AUTH_DOMAIN`; public values, read per request): Firebase's browser SDK runs an invisible reCAPTCHA, texts and checks the code, and the console's server route passes only the resulting ID token to `POST /v1/auth/phone-proof`, then applies the unchanged admin-role check and httpOnly cookies. Firebase's own browser session is signed out at once; nothing of it is kept. Without those variables the console keeps using the API's codes (development, tests).

Firebase is loaded on demand from the login page only, and only `/admin/login` gets a widened Content-Security-Policy (Google reCAPTCHA scripts and frames, Firebase identity endpoints); every other page keeps the strict policy (tested). The web service's domain must be listed under Firebase → Authentication → Settings → Authorized domains.

## D-168 Live domain touchgrass.co.in

The launch domain is `touchgrass.co.in` (Namecheap). The website, share links, `/.well-known` app-link files and admin console live on the apex; `api.` is the API, `rt.` the realtime service and `media.` the photo store (Railway custom domains). Every EAS profile now points at these hosts: there is one live server and no staging until it is needed. Mail is sent as `hello@touchgrass.co.in`; the safety address in the app is `safety@touchgrass.co.in` (forwarded to the team's inbox).

## D-169 Landing page and public launch waitlist

The website's home page is now a real landing page (server component, three languages, existing `?ref=` referral code, language switcher, store buttons only when `NEXT_PUBLIC_PLAY_STORE_URL` / `NEXT_PUBLIC_APP_STORE_URL` are set, legal footer): what TouchGrass is, how it works (Find or Plot, Pull up, Meet, Lore), features (plans, crews, squad, chat), safety, why it is invite-only, an invite code checker, a waitlist form and a short FAQ. Copy lives under `landing.*` in the shared i18n files. No images and no third-party scripts, so the strict CSP is unchanged.

- **Invite checker:** a server action calls the existing `POST /v1/auth/invites/check` and shows only valid or not (plus the inviter's name for member codes, as the app already does) and the next steps. Rate-limit and other errors show the shared error copy.
- **Public waitlist:** `POST /v1/public/waitlist` (`@Public`, 10 per hour per address; per address and not per contact so it cannot be used to probe whether someone is listed). Body `LaunchWaitlistBody` (shared): name 1–60, an Indian mobile (normalised to E.164) and/or an email (at least one), city (free text kept as a slug, Hyderabad by default), optional note up to 200 characters, the visitor's language, and consent that must be `true`. The note is length-limited, not screened: only the team sees it. Stored in `launch_waitlist` (migration `0018`), unique per phone and per email; a re-submission updates the entry found by phone (else by email) and only fills in contacts that are empty and not held by another entry, so nobody can take over or overwrite someone else's contact. The answer is the same `{ received: true }` either way. The table is not tied to accounts, so there is no `AccountDataContributor`; removal on request is an admin action.
- **Admin:** new `waitlist` section (`admin`, `support`) at `/admin/waitlist`: newest first with cursors, "not invited yet" by default. Inviting needs the `inviteCodes` roles: it creates a single-use admin code labelled `waitlist`, valid 30 days, through `InvitesService` (the waitlist module never writes `invite_codes`), marks the entry invited and records `waitlist.invite` in the same transaction, then emails the code through the `EmailSender` port in the visitor's language when the entry has an email (best effort: a failed email is logged and the admin still gets the code to send). "Remove" deletes the entry and records `waitlist.remove`.
- **Visitor addresses:** the website forwards the visitor's `X-Forwarded-For` to the API, as the admin sign-in route does, so per-address limits are per visitor only if the API sees that chain with the visitor as the last trusted hop. If the website reaches the API through a proxy that adds its own address (for example a public edge with `TRUST_PROXY_HOPS=1`), every visitor shares the website's bucket for the invite check (20/h) and the waitlist (10/h); so on Railway the web service calls the API over the private network (`API_URL=http://api.railway.internal:4000`); the API listens on all IPv4 and IPv6 addresses for that.

## D-170 EAS Update for the app

Builds carry `expo-updates` pointed at the expo.dev project (`@touchgrass2026s-team/touchgrass`), each EAS profile on its own channel (`development`, `preview`, `production`). JavaScript-only fixes go out with `eas update --channel <channel>`; `runtimeVersion` follows the app version, so a change to native code (a new native module or permission) still needs a new build with a higher version. Updates ship only what is in the repository at that commit; publish them from a clean, pushed checkout.

## D-171 Staff can use the admin console before finishing a member profile

The first super admin is created by the production bootstrap with no profile, so `ActiveUserGuard` blocked every admin route with `ONBOARDING_INCOMPLETE` and the console failed on every page. A user still onboarding may now call a route marked `@Roles(...)` when they hold one of its roles (`isStaffRoute`); `RolesGuard` still enforces the roles, routes their role doesn't cover stay closed, and member routes still require a finished profile.

## D-172 Email through Brevo's HTTPS API

Railway blocks outbound SMTP on plans below Pro, so waitlist invite emails timed out (`Connection timeout`) after holding the admin's request for about two minutes. `EMAIL_PROVIDER=brevo` sends through Brevo's transactional API (`POST https://api.brevo.com/v3/smtp/email`, `BREVO_API_KEY`, 10 s timeout) instead; the sender comes from `EMAIL_FROM` and must be a verified sender in Brevo. SMTP and SES stay available for hosts that allow them.

## D-173 Three photos to join

New members need at least three profile photos (`LIMITS.profile.minPhotos = 3`) before onboarding can finish; the photos step and `onboardingState` both count ready or processing photos. Anyone who finished onboarding under the earlier one-photo rule stays in, and profile editing won't let a member drop below three.

## D-174 "Maybe" is the `interested` RSVP, pencilled in as tentative

The second button on a plan now reads "Maybe" (the stored status stays `interested`, so nothing migrates). Tapping it adds the plan to the phone's calendar as tentative (`Availability.TENTATIVE`), the calendar button is offered for maybes too, and the subscribed feed includes them with `STATUS:TENTATIVE`. Pulling up later turns the same calendar entry into a busy one.

## D-175 Date and time are picked, not typed

Plot uses our own `DateField` (month calendar, Monday first, days before today in IST disabled) and `TimeField` (hour, quarter-hour minutes, am/pm) from `components/DateTimeFields.tsx`. They are plain React Native, so they follow the theme, ship in a JavaScript update and need no native module. The form still stores `DD/MM/YYYY` and `HH:MM` in IST.

## D-176 The logo is the grass mark alone

The app icon, adaptive icon, splash, in-app logo and website icons show the pixel grass without the "touchgrass" wordmark. The icon change reaches phones with the next build, not an update.

## D-177 The logo is alive

`BrandLogo` draws the grass (`assets/brand/grass.png`) on a lime tile and animates it with React Native's `Animated` on the native driver: it grows up from the ground line when it appears, then sways a few degrees in a slow loop. At launch `LaunchAnimation` covers the app in the splash's lime while the grass grows, then fades to the screen underneath, so the system splash hands over without a jump. Both stand still (and the launch cover is skipped) with Reduce Motion. The home-screen icon itself cannot animate: Android and iOS only allow a still image there.

## D-178 Guest preference: everyone, women only or men only

`men_only` joins `women_only` as an event visibility (migration `0019`), and both follow one rule, `genderOnly(visibility)` (shared) with `matchesGenderOnly` in the event policy: only members whose gender a reviewer has verified can see, host, co-host or pull up to such a plan, guest +1s are refused, and the refusal reason is `WOMEN_ONLY` or `MEN_ONLY` (or `VERIFICATION_REQUIRED` for the right gender, unverified). Discovery lists men-only plans only to verified men.

## D-179 Private plans: ask to join, the host approves

A plan with visibility `approval` shows its basics (title, time, area, hosts, how many are going) to anyone who could see a public plan, and nothing that lets someone turn up uninvited: the spot is published as a fuzzed centre exactly like a mystery plan's (`hidesSpot`), the guest list is empty and the chat stays closed until the person is going. Pulling up, or saying maybe, needs a host's yes (`APPROVAL_REQUIRED`).

- **Asking:** `POST /v1/events/:id/join-request` (60 a day) records one `event_join_requests` row per person and plan (migration `0020`) and tells the host and co-hosts once (`join_requested`). The person can take it back while it is pending.
- **Answering:** hosts and co-hosts list the people waiting, oldest first, and approve or decline each. Approving records an invite from that host, so everything that already works for invited people applies: they may pull up, seats and the waitlist are unchanged, and going reveals the spot, guests and chat. They are told (`join_approved`). Declining is final (`JOIN_DECLINED` on a second request) and is not announced.
- A host can still invite people directly; that is the same yes without the request.
- Requests are part of the events module's account export and are erased with the account.

## D-180 SOS from the plan

People going to a plan and its hosts get an SOS button on the plan screen while it is published. It does what SOS always does (one confirmation, dials 112, starts a live share, F-SAF-04) and the text to their trusted contacts (up to three) also names the plan, when it is, and where: the place and address with a maps link when this person can see the exact spot, otherwise only the area. Because the server sends no SMS (D-166), the phone's Messages app now opens by itself with every contact and the message filled in; the button stays for a second try. With no trusted contacts saved, the plan screen says so and links to adding them.

## D-181 A verification selfie is part of profile setup

After adding photos, a new member copies a random pose in a selfie (the existing F-SAF-01 flow) before they can finish setup. Sending it is enough: the account goes live while a reviewer compares the selfie with the photos, and the verified badge (and what depends on it: hosting, women-only and men-only plans) follows on approval. A rejected selfie before setup is finished must be retaken; members who finished setup earlier are not sent back.

Profiles never reads verification's tables: modules register named requirements with `OnboardingChecks` (profiles), and `onboardingState.verification` is true when the check passes. The check is on while the `require_verification_to_join` flag is (default on), so the team can switch the step off from the admin console if reviews back up; the app's step then steps aside. The verification routes are `@AllowOnboarding()`.

## D-182 Every Indian city in the list, more interests, and lists instead of tiles

Migration `0021` adds 80 Indian cities on the waitlist (centre and a rough ±0.12° box each; admins refine bounds before opening one) and 46 more interests across the existing categories, never overwriting a slug that exists. Hyderabad stays the only open city.

Dozens of chips made profile setup crowded, so cities and interests now use `PickList`: one choice per row, a search box for long lists, and headings (open cities before those opening soon; interests under their category). Short single-choice lists (gender, neighbourhood, vibes) keep chips.

## D-183 Search starts with suggestions

The search screen used to be blank until two letters were typed. It now opens with the person's last six searches (kept on the phone only, with a Clear button) and a dozen interests to tap; the same suggestions follow a search that finds nothing. Tapping one searches at once. A search is remembered when it is submitted, picked from a suggestion, or leads to opening a plan or a person.

## D-184 A console that looks the part

The admin console gets a proper shell: a sidebar with its sections grouped under headings (Overview, People, Plans and places, Content, Growth, System), the current section highlighted, and the menu folding under a button on phones. The home page is now an overview: queue counts that need someone today (selfies to review, reports and held content, host applications, waitlist not yet invited), the last 30 days' numbers with a daily chart, then every section the person can open. Each block appears only for roles that can open its section. Shared styles under `.admin-main` give every existing page the same cards, tables and form controls without rewriting them one by one.

## D-185 Telugu that sounds like people talk

The Telugu was rewritten throughout for meaning rather than word for word: informal singular to the person (నువ్వు, చెయ్), the English loanwords Hyderabad actually uses written in Telugu script (ప్లాన్, ఫోటో, పేమెంట్, క్యాన్సిల్, డిలీట్) instead of literary words (చెల్లింపు, తొలగించు, ఐచ్ఛికం), and consistent app terms (ప్లాన్ వెయ్ for Plot, జ్ఞాపకాలు for Lore). Safety copy stays plain and calm; venue-staff strings keep the polite form. Keys and placeholders are unchanged (checked against English). Tests now read Telugu from the resources instead of repeating it, so copy edits don't break them.

## D-186 Every admin form answers

Admin forms used to throw on any refusal from the API, which left an error page with no reason. Every form action now runs inside `guarded()` (`lib/admin-action.ts`): on success it comes back to the same page with "Saved", on a refusal with the API's own reason (or the field problems for invalid input), shown by `AdminNotice` at the top of the console; redirects the work itself makes still happen. Team takes a phone number (any common way of writing an Indian number) or a user ID, and says plainly when nobody has signed up with that number yet.

## D-187 Branded emails

Emails use one layout (`common/email/branded.ts`): a forest header with the logo (served by the website at `/email-logo.png`) and the tagline, a white card with the content, the invite code in a lime-on-forest box, a lime button, and a footer saying why the person got it. Tables and inline styles only, so Gmail, Outlook and phone mail apps show it the same; the plain-text part is still sent. The waitlist invite and the payment receipt use it; any new email should too.

## D-188 About us

The website has an About page (`/about`, linked from the home page header and every page's footer) in English, Telugu and Hindi: why TouchGrass exists, the vision, the mission, four goals (start well in Hyderabad, safety first, free to join, open city by city across India) and the co-founders, Raghuram Srivatsa and Narain Malladi (`FOUNDERS` in shared constants). Copy lives under `landing.about`.

## D-189 Plot, Start a vote and chat, tidied

- **Category is a field, not a row of tiles.** With 79 interests a sideways chip row hid almost everything. Plot and Start a vote now use `SelectField`: it shows the choice and opens a sheet with the searchable, grouped `PickList` (the sheet scrolls and never covers more than most of the screen).
- **"Who can come" on Plot** is a vertical list of all seven options instead of a sideways row.
- **Start a vote** has a title, a one-line explanation and sections (the idea, who votes, when voting closes).
- **Chat:** the message box stays above the keyboard (`KeyboardAvoidingView`, offset by the header), and is a rounded input between a round photo button and a round send button, instead of two text buttons and a labelled field that wrapped onto several lines.

## D-190 Live smoke tests

`apps/web/e2e-live` is a read-only Playwright suite against the real site (`playwright.live.config.ts`, `LIVE_URL` to point it elsewhere). It checks that the home page loads in all three languages, About lists both founders, every legal page and the admin sign-in page load without script errors, an unknown share link is a clean 404, the app-link files and the email logo are served, the API's health checks pass, and photo storage answers. The `Live smoke` workflow runs it every three hours, eight minutes after each push to `main` (time for Railway to deploy), and on demand, and keeps the HTML report for 14 days. It never signs in or changes data. The local suite gains `buttons-admin.spec.ts` for the admin buttons nothing else exercised (adding a neighbourhood and a refused duplicate, template wording and reset, verifying a user, saving a partner venue, dismissing the notice).

## D-191 Where waitlist sign-ups come from

The website keeps the link's `utm_source` (normalised to lower-case letters, digits, `-` and `_`; anything else is dropped) and a friend's `?ref=` referral code through the waitlist form, across language switches. The API stores the source and, when the code belongs to an active member, that member as the referrer (migration `0022`; a referral link without a source counts as `referral`). Unknown codes and odd sources are ignored, never an error, and a re-submission keeps the first source.

The admin Waitlist page opens with insights over 7, 30 or 90 days: totals (period, today, last 7 days, waiting now, all time), sign-ups and invites per IST day (with a table for screen readers), how far the period's sign-ups got (invited, joined the app with their code, finished their profile), and breakdowns by source, referring member, city, language and contact given. Each list row says where the person came from. **Export CSV** downloads the whole list (formula-safe cells, UTF-8 with a byte-order mark so Excel reads Telugu and Hindi). Share links: `touchgrass.co.in?utm_source=instagram`, `touchgrass.co.in?utm_source=whatsapp`.

## D-192 Customer 360

`GET /v1/admin/customers/:id` and the admin page `/admin/customers/<id>` (opened from a person's admin page with **Customer 360**) put one person's story on one page: profile (age, gender, city and area, languages, interests, bio, who invited them and when), plan counts (pulled up, checked in, upcoming, hosted, no-shows, late cancels), reliability, rating as a host and ratings they gave, every plan they pulled up to or hosted (with their rating and what they paid), spending (paid, refunded, paid out as host, priority passes, referral credits), squad size, crews, the people they invited, safety (reports against and by them, staff actions, SOS count, trusted-contact count) and a dated timeline.

Who sees what is the shared `customerAccessFor`: super admins and admins get the full view; support gets the lighter one (profile, plans, squad and timeline, only the last four phone digits, no money and no safety). Moderators and curators keep the standing page only (`ADMIN_SECTIONS.customers`). Every opening writes `users.view_360` to the audit log with the access level. Never shown: chat messages, live-location points, who someone blocked, and their contacts (only counts). The page is assembled by the leaf `customers` module from read methods on the owning modules (`AdminEventsService.participation`, `HostRatingReader.feedbackBy`, `PaymentsService.spendOf`, `PayoutsService.earnedBy`, `ReportsService.countBy`, `SafetyService.summaryFor`, `InvitesService.redeemedAt`), so it never reads another module's tables. Deleted accounts show as "Deleted user".

## D-193 Invite network

`GET /v1/admin/network` (admins only, `ADMIN_SECTIONS.network`) and `/admin/network` show who brought in whom. Generation 1 is everyone who came in through a team (admin) code, labelled with the code's label, plus anyone who joined without a code; generation 2 is the people a generation-1 member invited with their own code; and so on to the deepest chain. Links come from `users.invited_by_user_id`, dates from the invite redemption (or sign-up). The shared `inviteForest` works out generations, direct invites and whole-family sizes, and treats a person whose inviter is outside the list as the start of a family.

The page has a time slider (`?until=YYYY-MM-DD`, end of that IST day) to see the network as it stood on any day, totals (team, members, no code, longest chain), people per generation, the top ten inviters by family size with **Show family** (`?root=<id>`: that person and everyone they brought in at any depth), a left-to-right graph (lines from inviter to invitee, filled circles for team invitees; people who have not invited anyone are hidden until **Show them too**; families over 400 people ask for a narrower view), and the same tree as a nested list. Every person links to their Customer 360 (D-192), which links back to their family. Capped at 20,000 people per request.

## D-194 Image links are signed once per hour

`MediaService` has always asked for links signed at the start of the hour (2-hour lifetime), so an image keeps one URL for an hour and phones and CDNs can cache it. The S3 adapter ignored that `signingDate` and signed every link afresh, so every feed, plan and profile response produced new URLs: images were downloaded again on every screen, and signing (the full AWS middleware stack per link) was the feed's largest CPU cost. The adapter now signs at the given hour and keeps each link in a per-process map for that hour (cleared when the hour changes, capped at 50,000 links). Links without a signing date (downloads) are still fresh each time. Load test before and after: `docs/PERFORMANCE.md`.

## D-195 Inviting again people who never joined

The admin Waitlist filter has a third view, **Invited, not joined** (`?status=invited`), and every invited row says whether the person joined the app with their code ("Joined 12 Nov" or "Not joined yet") and how often they were invited again. For anyone invited who has not joined, **Invite again** (`POST /v1/admin/waitlist/:id/reinvite`, same roles as inviting) revokes their current code, creates a fresh single-use code valid for the full period (the old one may have expired), emails it when they gave an address, and always shows it to the admin to send by hand. It is refused once they joined (`ALREADY_JOINED`), before a first invite (`NOT_INVITED`), and within 24 hours of the last invite (`REINVITE_TOO_SOON`, with the time it opens again in IST), so a double click or a busy week cannot spam anyone. Each re-invite is audited (`waitlist.reinvite`, with the revoked and new code and the count). Migration `0023` adds `reinvited_at` and `reinvite_count`; whether someone joined comes from the invites module (their code's redemption), never its tables. The CSV export gains "Invited again" and "Joined app" columns.

## D-196 Fixes from the first testers (14 Nov)

- **Sign-up repeated questions and asked for photos twice.** Two causes. The onboarding group could open on an arbitrary step right after sign-in (fixed by `initialRouteName: 'start'`), so people filled later steps first and were then sent back. And on Android the photo tiles collapsed to their border (percentage width with `aspectRatio`), so uploaded photos looked missing and people added them again; tiles now get an exact size from the grid's measured width (same fix for the Lore grid). Continue on onboarding steps now sits under the fields so the keyboard never covers it.
- **Everyone sees every plan.** Explore and the map no longer hide plans you host or already pulled up to, the default distance is the whole city (50 km; people can narrow it to 2/5/10/25 km), and a plan that is published, edited or cancelled invalidates cached ranked feeds at once (`DiscoveryHandlers` bumps `feed:v1:epoch`, which is part of the reuse key), instead of reaching others only after the 5-minute cache.
- **Plain map.** The Explore map hides Google's businesses, attractions and transit, so the only pins are plans, the same ones the list shows.
- **Cover photo when plotting.** Plot has an optional cover photo (uploaded as `event_cover`, awaited until ready, sent only when changed).
- **Hosts scan, they don't check in.** The plan screen never shows a host their own check-in code or self check-in; they get Scan check-ins.
- **One tap opens a result with the keyboard up** (horizontal card rows let taps through), and Plot's place suggestions scroll above the keyboard.

## D-197 Squad and Chats polish from testers (15 Nov)

- **Add to squad turns into "Requested"** and stays (tap again to cancel), instead of the card vanishing when suggestions refresh; `SquadActions` keeps what was just done until the server agrees, and the Squad screen keeps people it just requested in "Suggested".
- **Tabs are a segmented control**: one rounded track, equal-width segments, the selected one filled, counts in a small badge (`SegmentedTabs`, used across the app). "People you might know" is now "Suggested"; Crews is a header action next to the Squad title.
- **Contacts**: every contact is reachable (the list stopped at the first 200, around "C"); a search box and "Show more" in steps of 100.
- **Start a crew**: dropdowns instead of chip walls. "What does the crew do?" is a searchable list; when nothing matches, "Use “…”" makes what was typed the crew's activity (`crews.activity`, migration `0024`; a crew needs a listed interest or its own activity; sessions of a crew in its own words have no category). "Who can join" is a dropdown too. `PickList`/`SelectField` gained `onCreate` for this.
- **Chats list**: group chats carry a small outlined tag, "Crew" or "Plan".
- **Chat header**: the name is the title (with "Crew chat"/"Plan chat" under it); Mute and New poll are round icon buttons (new `poll` glyph), so actions never look like the title.
- **Polls like WhatsApp**: creating one stacks the options in one box with dividers and no gaps, a new row appears as you type, × removes one; in the chat each option is a row with a round tick, its count and a thin bar.

## D-198 Explore filters sheet, plan artwork, first-launch guide, calm labels

- Filters on Explore open as one bottom sheet (sort, distance, good for, category, mood) with a pinned Reset / Show plans footer, in place of rows of individual chips; category is a dropdown and mood a multi-select.
- Segmented tabs (Squad, Chats) keep labels on one line and shrink text before wrapping.
- `MultiSelectField`: dropdown multi-select with search and an optional "Use what I typed" row; used for mood and interests.
- Plans without a cover photo show `PlanArt` everywhere (cards, rails, the plan screen): a lit gradient from the plan id and a quiet category icon, no accent colour on it.
- First launch walks the dock one button at a time (`DockGuide`, once per install, Skip always available, Replay from Settings; off in e2e builds).
- Following the top ui-design skill repos (ui-ux-pro-max, taste-skill, anti-slop): section labels are 13px sentence case, never tracked all-caps; accent once per surface; running text in the ink colour.

## D-199 Plot is one image-led page

A tester found Plot unprofessional (a long stack of boxed fields and walls of chips) and did not want a step-by-step wizard. Plot now follows the single-page pattern of the best-liked event apps:

- **Cover first**: a large 16:9 cover area (`CoverPicker`); empty, it is one "Add a cover photo" target; set, the photo fills it with small Change and Remove buttons. Covers are cropped 16:9 (`pickImage(aspect)`), still sent as `coverMediaId` only when changed.
- **The name is the heading**: typed straight in under the cover, with an underline instead of a box.
- **One card of setting rows** (`components/plot/Settings.tsx`: icon, label, value in muted text, chevron; errors on the row): Category, When (date and time pills that open the existing calendar and time sheets, plus Tonight/Tomorrow/This weekend), Duration, Where (place search, saved places and the map in a sheet, which stays above the keyboard), Who can come, How many, and Price for approved hosts. Each row opens a sheet; non-hosts see the paid-plans note under the card.
- **Details** is always visible (it was hidden under More options) and lifts itself above the keyboard.
- **More options** is one row, folded by default, showing how many options are on; inside: Mood, the switches (solo-friendly, small group, mystery with its reveal time, +1s (off and disabled for paid plans), indoors, accessibility, group chat).
- **Pinned main button** (`Screen` gained `footer`): "Publish plan" / "Save changes", disabled until the plan has a name, a category (new plans), a place and a valid time, with a line saying what is missing. Other validation still runs on submit and lands on the matching row.
- Row icons are ink only: the lime accent stays on the main action and selected states.

## D-200 Profile redesign and interests in your own words

A tester found the profile "childish, not professional". Following Hinge/Bumble:

- **`ProfileCard`** (own and other people's profiles) leads with full-width photos, one per page, swipeable, rounded, with page dots; then the name with the age beside it (quieter) and the verified mark as an icon, pronouns and area as one muted line, the host rating, the bio, the bio at 16pt in normal ink, the stats as one calm hairline row (Pulled up · Hosted · Reliability; a count shows only once it is above zero) instead of coloured boxes, and Interests and Mood under sentence-case labels as small neutral tags. Lime is kept for the main action: the only accented tags are interests the viewer shares; the verified mark and host rating are in normal ink.
- **Own profile**: back, Share and Settings are small round header buttons; "Edit profile" is the one primary button under the card. The shortcuts are grouped rows (icon, label, chevron) like a settings list: Your activity (Hosting, Badges, Challenges, Recaps), Friends (Invite friends, Refer friends), Help and safety (Safety). TestIDs are unchanged. New `chevronRight` glyph.
- **Edit profile**: sections Photos and About you; Interests and Mood are `MultiSelectField` dropdowns (searchable checklist in a sheet) instead of a long checklist and a wall of chips.
- **Interests in your own words**: when an interest is not listed, searching for it offers "Use “…”" and it becomes a ticked option under "Your own". Stored as `profiles.custom_interests text[]` (migration `0025`; at most 5, 2-30 characters each, a CHECK backs this up). `PUT /v1/me/interests` takes an optional `customInterests`; listed and typed together must be 3-15. Leaving `customInterests` out (onboarding) keeps the saved ones, and they still count toward the limits and the onboarding interests step. Spaces are tidied and repeats (ignoring case) dropped. They are labels, so `ModerationService.screen` refuses a flagged one (400) instead of holding it. `MeResponse` and `PublicProfile` carry `customInterests` (empty on a limited profile; defaults to `[]` when an older API leaves it out); the account export includes them and erasing the profile row removes them. Matching (shared interests, suggestions, discovery) still uses listed interests only.

## D-201 UI/UX Pro Max as the design reference

- The `ui-ux-pro-max` skill (nextlevelbuilder/ui-ux-pro-max-skill, MIT, top of GitHub's ui-design topic) is vendored as a project skill under `.claude/skills/ui-ux-pro-max`, so UI work in this repo consults its UX guidelines and React Native stack rules.
- Its design-system generator suggested an orange/blue palette with Righteous/Poppins for "social events"; we keep the matcha brand and Inter (D-144) and adopt its interaction and layout rules instead.
- Applied from its checks: touch targets follow the platform (44pt iOS, 48dp Android); chips and pills keep their label on one line; the first-launch guide gains Back beside Skip.

## D-202 UI audit against ui-ux-pro-max's pre-delivery checklist

- Measured: every text colour passes 4.5:1 on the background and surface in both themes; input borders pass 3:1; the hero carousel already pauses for reduced motion, screen readers and touch.
- Press feedback: the kit now has `Pressable` (dims to 0.6 while held, opacity only so nothing moves, none when disabled). About 40 controls in 20 files that gave no feedback use it; import Pressable from the kit, not react-native.
- Touch targets: static styles use `TOUCH_TARGET` (44pt iOS, 48dp Android) instead of a hard-coded 44.
- Photo overlays: text, shadows, scrims and chips over photos come from the shared `media` tokens instead of hex values repeated in five components.
- Accent once per surface: on plan cards the date and people icons and the going count are ink, the action button keeps the accent, and the decorative arrow on every card button is gone (a check shows only when you are going).
- Type and icons: nothing under 12px apart from notification counts (dock labels and chat kind tags 11 → 12); icon sizes on the 14/16/18/20/24 scale (13 and 15 removed).

## D-203 Plot: co-hosts, GIF covers, finding any place

- **Co-hosts while plotting.** Plot has a "Co-hosts" row (primary host only, also when editing) that opens a sheet listing the whole squad with search (`PickList`, multi). The API has no cap on co-hosts, so the picker caps at 3 (`MAX_CO_HOSTS`); people promoted from the guest list stay listed so they can be removed. Co-hosts are added after the plan is saved with the existing `POST /v1/events/:id/hosts` (`co_host`) and removed with `DELETE .../hosts/:userId`, one person at a time. A failure never undoes the plan: a new plan shows who could not be added and why (no seat left, not in the squad, women/men only, unavailable) with "Open your plan" instead of Publish; an edit stays on the page with the same list, and saving again retries only what is still different.
- **GIF covers.** `image/gif` is accepted only for `event_cover` (`LIMITS.upload.gifPurposes`), up to 8 MB (`maxGifBytes`, enforced by the schema, the presigned policy and `complete`) and 200 frames. The worker keeps the animation: every frame is resized into animated webp variants (same three sizes, same per-frame pixel limit, 120 MP across all frames, delays and loop kept, metadata dropped). Moderation screens the first, middle and last frames; a flagged frame holds the cover. Other purposes and `ImageContentType` are unchanged.
- **Picking a GIF cover.** The picker's editor cannot be skipped after the fact, so: iOS keeps the 16:9 editor (it crops a GIF frame by frame and keeps it animated); Android's editor flattens GIFs to a still, so Android opens the library without the editor and centre-crops photos to 16:9 (exactly what the cover frame shows). GIFs are uploaded as picked, never re-encoded on the phone; expo-image animates them and the animated webp variants.
- **Finding any place.** The Where sheet lists up to 4 known venues and up to 8 map places (`LIMITS.placeSearch`, also applied by the API) under "On TouchGrass" and "From the map", scrolling inside the sheet; typing is debounced (250 ms) and the last results stay up while the next search runs. Google Places autocomplete itself returns at most 5 predictions per request, so in practice map places top out at 5; "Drop a pin" sits right under the search box for anything else (this replaces D-157's cap of 5).
- **Places outside neighbourhoods.** `CitiesService.locate` matches the city by its bounds and the neighbourhood with a LEFT JOIN, so a place inside an open city but outside every neighbourhood polygon was already accepted (neighbourhood null; mystery plans fuzz around the spot itself). Pinned by an integration test; no change. "Outside the cities TouchGrass serves" only means outside every beta/launched city's bounds.
- **Drop a pin.** Plot already took a custom point (`where: { point, address, placeName }`), so no new model. New `GET /v1/venues/reverse-geocode?lat&lng` (rate limited) returns the maps adapter's address and whether `locate` serves the spot; the app fills the address box with it (until the host types their own) and disables "Use this spot" outside served cities.

## D-204 Category colours and map pins

- Testers found the app "too green" and the default red map pins generic. Plans now get a colour by kind, from a small fixed set in `packages/shared/src/tokens.ts` (`categoryHues`): green, coral, amber, teal, sky, violet, rose and a neutral slate. Each hue has a `solid` (pins, icons), an opaque `soft` tint (tags, also over photos), a light `text` for labels, an `onSolid` ink for glyphs on the solid, and three `art` stops for plans without a cover photo. `tokens.test.ts` checks 4.5:1 for text (on the tint and every dark surface, ink on the solid, white on the artwork) and 3:1 for the solid as an icon or pin.
- Kinds come from keywords in the interest's slug, taxonomy group and English name, in a fixed order (`categoryKind` in `packages/shared/src/categories.ts`): food coral, games violet, learning sky, water and wellness teal, outdoors green, sport amber, creative rose, anything else slate. Admin-added interests fall into a kind by name or stay neutral; no new column. The app pairs each kind with a glyph (`components/category.ts`; a new `music` glyph for creative plans).
- The lime primary stays the only colour on actions and selected states. Category colour is informational and never alone: tags show the name and glyph, pins hold the glyph and read the category in their label, and card labels now include the category name.
- Where: `PlanArt` uses the category's gradient instead of a palette picked by plan id (plans of a kind look alike); a `CategoryPill` on plan cards (replacing the lime category pill), rail tiles, hero cards, the plan screen and the map's plan cards. Mystery plans keep their category to themselves in lists and on the map.
- Map pins (`components/PlanMarker.tsx`): a round badge in the category hue with the glyph in ink and a small pointer at the spot; tapping one selects it (bigger, lime ring, and its card in the row below gets the same ring) and shows the callout that opens the plan. Mystery plans get a neutral lock badge and a slate circle (no more green circle). Clusters are a neutral surface bubble with the count. Custom markers draw with `tracksViewChanges` on for a moment, then off, so the map does not re-snapshot them every frame. The plan screen's map uses the same pin.
- `MapPin` gains `category` (slug, group, name; defaults to null for older APIs), filled by the discovery service from the interests it already loads for the emoji. Ripple Social's map design could not be found publicly (closed beta); the pins follow the common friendly pattern of filled, icon-led badges.

## D-205 Tour aligned to real controls, checked-in tickets, badge celebrations

- The first-launch tour measures what it points at: each target registers its on-screen box with `useGuideTarget` (`components/guide/targets.ts`) and the ring, arrow and tip are drawn from it, in a full-screen modal so the coordinates match. It now starts with the List / Map switch on Explore, then the dock; a step whose control is not on screen is left out. The storage key moved to v2, so everyone sees the corrected tour once.
- An open ticket checks the plan every 4 seconds until a host scans it, then shows "You're checked in" instead of the code and stops checking. On the plan screen a checked-in guest sees that status instead of the ticket and "I'm here" buttons.
- Badges are celebrated as they are won: checked on launch, on returning to the app and every 2 minutes while open; each earned badge this install has not shown gets a moment (medal, name, confetti that Reduce Motion turns off, See your badges / Nice). The first check on an install records existing badges silently. Off in e2e builds, like the tour.

## D-206 Named list/map switch, no approval note on free plans, blue verified badge, place rows

- Explore's list/map control is one button that names where it goes: "Map" (map icon) in the list, "List" (list icon) on the map, next to search. It is the tour's first stop.
- Plot only mentions "needs an approved host account" while ticket sales are on (`HostStatus.ticketsEnabled`); with free plans only (D-165) every verified member just plots.
- Verified people carry a filled sky-blue disc with a tick (`VerifiedMark`) next to their name on profiles and person rows, the mark people already read as verified.
- Place results (Plot's Where, the venue picker) use `PlaceRow`: a pin, the name in bold on one line, the address under it, compact like a maps app. `ListRow` keeps its detail to half the row on one line, so a long detail can never squeeze the label to nothing (the cause of the tall, nameless rows).

## D-207 Instagram-style stories and story faces

- Testers wanted stories to look and work like Instagram's. The viewer (`app/(app)/stories/[userId].tsx`) is now full-bleed: the photo sits whole (`contain`) over a blurred copy of itself, a video fills on black, and `media` scrims fade in from the top and bottom behind the white chrome. Across the top, one segment per story; the current one fills over the story's length (a video's own `durationMs`, D-164) on the native driver and keeps the time already watched when paused. The header shows the avatar, name, how long ago it was posted ("Just now", "12m", "3h"; read out as "3 hours ago"), pause and close.
- Gestures: tap the right or left half for next or previous, hold to pause (the progress and the video stop and the chrome hides until let go), drag down to close (the story follows the finger and snaps back if let go early). With Reduce Motion nothing slides or fades and the bar steps once a second, but stories still advance. Gestures are not accessible, so the two halves are real buttons ("Next story", "Previous story") and pause is a visible header button; with a screen reader on, stories wait to be moved on.
- At the end of a person's stories the viewer moves on to the next person, in the tray's order as it was when the viewer opened (the tray reorders once stories are seen). The order travels as the route's `queue` param (comma-separated user ids), each person gets a fresh viewer (`router.replace`), and the last one closes.
- Your own story: "Seen by N" with an eye at the bottom-left (from the existing `viewCount`; no API change) opens a bottom sheet of viewers with avatar, name, when and a heart for likes, paged with the existing cursor API as you scroll (plus "Show more"). Delete moved behind a "Story options" button (new `more` glyph) into a sheet, so a stray tap can't delete.
- Replying: stories have no reply-to-story API, but "Reply" already opened a direct chat with the author (`POST /v1/chats/direct`). That is kept as Instagram's bottom bar ("Message Meera" pill, plus like and report); the chat gets no quoted story, since inventing a backend for that was out of scope.
- Story faces (`components/stories/StoryRing.tsx`): unseen stories get a gradient ring through three category hues (amber, coral, violet; `STORY_RING_COLORS`), seen ones a thin muted ring, with a background-colour gap between ring and photo. "Your story" is now your own face (first ready profile photo, or your initial, via `useMyFace`) with a small filled lime "+" badge outlined in the background colour, replacing the dashed "+" circle; with a live story your ringed face opens it and the badge stays as its own button to add more.
- "I'm free" (`FreeNowStrip`): your face with a small amber lightning badge replaces the dashed "+"; once you're free it gets an amber ring and "You" (opening the same screen to change it). "Free now" reads in amber throughout (header glyph, your status line, the squad's rings) so the lime accent stays on actions. testIDs `free-set`, `free-me`, `free-clear` and `free-now` are unchanged (`free-mine` is new for the free state); Maestro only uses `free-now`.

## D-208 Plan chats disappear 2 days after the plan

- Testers asked for event chats to go away after the plan instead of sitting read-only in Chats forever. A plan chat now **closes** 48 h after the plan ends (`LIMITS.chat.eventChatClosesAfterMs`, unchanged) and is then **ended**: it leaves everyone's Chats inbox (hosts too), its unread count no longer counts anywhere (the inbox is the only place chat unread counts are shown; there is no separate chat tab badge or unread total), it sends no more pushes, and opening it directly (an old push, a notification in the inbox, a deep link, the plan screen) gets `409 CHAT_UNAVAILABLE` with `details.reason = 'CHAT_ENDED'` instead of the conversation, its messages or any write. Outsiders still get 404, so nothing leaks. DMs and crew chats never close.
- Reused code, new reason: `CHAT_UNAVAILABLE` is the existing stable code for chats you cannot use; `CHAT_CLOSED` stays the reason for a read-only chat you can still open (a cancelled plan's), so the app can tell "read-only" from "gone". `chat.endedTitle` / `events.reasons.CHAT_ENDED` give the copy in en/te/hi.
- Cancelled plans, kept consistent with today: the chat turns read-only at the cancellation (as before) and closes 48 h after the cancellation, or 48 h after the planned end if that is sooner (`eventChatClosesAt` in `chat.policy.ts`, pure and unit-tested). The cancellation time comes from the events module (`EventStore.cancelledAt`, only read for cancelled plans; it is not part of the cached core). Drafts never open. The boundary is inclusive: usable up to the closing instant.
- No data is deleted. Messages, polls, reactions and memberships stay in the database: moderation (preview, release, remove), reports and account export/erasure work as before. People who were in the chat can still report a message from it (`reportTarget` reads with `allowEnded`); sockets cannot join an ended chat.
- Inbox in SQL: `conversations.closes_at` (migration `0026_event_chat_closes_at`, backfilled from the plans, null for DMs and crews, CHECK event-only) is the chat module's own copy of the closing time, so the inbox query filters `closes_at IS NULL OR closes_at >= now` before `LIMIT` and cursors keep working (pages stay full). It is set whenever the event chat is created or looked up (`ensureEventConversation`, also run by the 10-minute chat-opening job) and refreshed by worker handlers on `event.updated` and `event.cancelled`. Access itself is decided live from the plan (`EventChatGate`), and the inbox still drops anything access refuses, so a briefly stale copy can only hide a chat a few seconds late or early, never expose a closed one. No index: the inbox reaches `conversations` by primary key from `conversation_members (user_id, status)` (index register updated).
- In the app: the thread shows "This chat closes in X hours" (plural forms; "less than an hour" under one hour) under the header when an open plan chat closes within 24 h (`eventChatClosingNoticeMs`), and a closed chat shows "This plan's chat has ended" with "Back to chats" (back, or the Chats tab when opened from a push) and refreshes the inbox. The plan screen says the chat has ended instead of the preview.
- Seeds: seeded plan chats get `closes_at` from their plan; the four plans seeded to have ended ~15 h ago keep their chats for another ~33 h, older ones are already gone. Maestro `06-chat.yaml` only uses squad DMs, so it is unaffected.

## D-209 No invite code: join the waitlist from the app

- The invite screen has a "No invite code?" section: Join the waitlist opens a short sheet (name, phone or email, consent) that posts to the same public launch waitlist as the website (`POST /v1/public/waitlist`, rate limited per IP) with `source: app`, so app sign-ups show up in the admin waitlist and its insights, and admins invite them as usual. Visit our website opens the site from `webUrl`.
- The form checks one thing at a time in the order of the form (name, a way to reach them, consent), then the schema checks the phone and email formats.

## D-213 Replying to stories is off for now

- The story viewer shows like and report on other people's stories; the "Message <name>" reply bar is removed at the product owner's request. The reply strings stay in i18n so it can come back without new translations.

## D-211 Weekend digest and starts-soon directions

- **"This weekend" digest.** A new notification kind `weekend_digest` with its own preference category (`weekend_digest`, push and in-app on by default), so it shows up as its own row in Settings > Notifications. The worker job `reminders.weekend-digest` runs every 15 minutes (`1,16,31,46 * * * *`); a city is due on Thursday from 18:30 to 20:30 in its own zone (`cities.timezone`), which covers missed ticks and zones off the IST half hour. Members of due cities are paged by id (`UsersService.activeInCity`, 200 at a time, served by `users_city_idx`); members who switched both channels off are not claimed; the rest are claimed in `reminder_log` before any work, so re-runs and replicas skip them. `reminder_log.ref_id` is a uuid, so the ref is a name-based (v5 layout) uuid of the ISO week key (`weekRefId`), with no migration. Members with no picks are claimed and hear nothing. Quiet hours apply through `NotificationsService.notify` (the push is held, the inbox item is written).
- **Picks** (`WeekendPicksService`, discovery): Friday 17:00 to Monday 00:00 in the member's city zone, candidates from `EventSearchService.candidates` within 30 km of their neighbourhood (or the city centre), each re-checked with `canViewEvent` and `rsvpEligibility`. Left out: full, cancelled, held, mystery plans (their details stay hidden until reveal, so we don't push them blind), plans outside the window, plans they host and plans they're already in (going, checked in, waitlisted, mid-checkout; "interested" still counts as a pick), gender-only plans they don't match and private plans needing approval. Ranked by shared interests (a point each, up to three) plus under a point for closeness (only when their neighbourhood is known), ties to the earlier plan; top three.
- **Copy and screen.** "This weekend: 3 picks for you" (the count is a per-language param since templates have no plural rules), body lists the titles. The link is `weekend?ids=<a,b,c>`: the new `/weekend` screen calls `GET /v1/discover/weekend?ids=…`, which serializes exactly those plans through `EventViewService` after re-checking access (without `ids` it computes fresh picks). Picked over Explore filtered to the weekend because Explore's weekend chip is Saturday–Sunday and wouldn't show "those 3".
- **Notification links may carry a simple query** (`key=value` with letters, digits, `_`, `-`, `,`); the mobile `pushPath` and the shared template test allow exactly that, nothing else.
- **Starts-soon reminder with the place.** When the spot is visible to seat holders (`isLocationRevealed` for a seat holder: always for normal plans, after the reveal for mystery plans), the two-hour reminder is `reminder_soon_place`: "Starts at 7:00 pm at Lamakaan. Tap for directions." (time of day via the new `{ at, tz, clock: true }` param, in the plan's city zone), linking to `events/<id>?directions=1`. Otherwise it stays `reminder_soon` with no place. Both are claimed under `reminder_soon`, so nobody gets two. The place name comes from `EventViewService.seatHolderPlaceNames` (venue name, else the first part of the address), the only place that reads the exact spot. Only seat holders get it, as before.
- **Directions button.** The plan screen shows "Directions" (accessibility label "Directions to <place>") whenever the API sent an exact location, so never for a mystery plan before its reveal. It opens `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`; on iOS, Apple Maps (`maps.apple.com/?daddr=…&q=<place>`) only when `canOpenURL('comgooglemaps://')` says Google Maps isn't installed (`LSApplicationQueriesSchemes: ['comgooglemaps']` in `app.config.ts`, needs a new native build). Opened from the reminder (`directions=1`), a "Starts soon" line and a primary Directions button sit above the plan card.
- Limits: quiet hours are evaluated in IST like every other notification (the send window itself is per city zone); a member's digest failure is logged, not retried that week; the digest screen shows the named plans as they are now (one may have filled since).

## D-210 Going with friends, one-tap vibe and Top host

- **Friends going.** Feed items carry `preview.friends: { people (max 3), total }` and plan details carry `friendsGoing` (same shape, `FriendsGoing` in shared; both default to `{ people: [], total: 0 }` so older payloads still parse). Only squad members holding a seat (`going`/`checked_in`) count; the viewer, anyone blocked either way (`ViewerContext.blocked`) and anyone with `showInWhoIsGoing` off are neither shown nor counted, so the number cannot reveal a hidden friend. Private (`approval`) plans show no names, faces or friends to people the host has not let in (`guestListVisible`, the attendees-list rule from D-179); this now also applies to the general `preview.people`, which used to list seat holders of private plans. Mystery plans only hide the spot, so they follow the same rules as any plan. The pure rule is `friendsGoing()` in `events/friends-going.ts` (unit-tested); the feed computes it from the queries `previews()` already runs for the page (seat holders, privacy flags, one `people.cards` call), and the detail runs one squad-filtered seat query. The squad comes from `ViewerContext.squad` (built through `SocialGraphService`), never the friendships table.
- **On screen.** Cards and the Explore hero lead with up to three overlapped friend faces and "Meera is going" / "Meera and Ravi are going" / "Meera, Ravi and 2 friends are going" (`friendsGoingText`, `discover.friends*` with plurals); without friends the card keeps "Ananya & Kabir +4 more pulling up" and the counts. The plan screen shows the same line with faces (`FriendsGoingRow`, one accessible element) above "Who's pulling up".
- **Top host.** Rule (`isTopHost`, `feedback/top-host.policy.ts`): at least **5** host ratings first given in the last **90 days**, with an exact average of at least **4.5** (sum >= 4.5 x count, so 4.48 does not round in). Constants are `LIMITS.after.topHostMinRatings / topHostMinAverage / topHostWindowDays`. A rating counts from `created_at`; ratings can only change for 14 days after a plan anyway. `HostRatingReader.topHosts(ids, now)` answers for a whole page in one grouped replica query on the `(host_user_id)` index (no new index); `EventViewService.summaries` calls it once per page for plan creators and exposes `host: { topHost }` (default false) on every summary and detail, and public profiles get `topHost`. It is per-request batched rather than cached: top-host status changes slowly but one indexed query per page is cheaper than keeping a cache coherent with new ratings, and the API keeps no in-process state.
- **Badge.** `TopHostBadge`: the kit `Pill` with the star glyph in `categoryHues.amber`, by the host's name on the plan screen (`PersonRow topHost`), on plan cards and the hero, and next to the name on profiles with a line explaining the rule. Inside cards and rows it is decorative and the parent label says "Top host".
- **One-tap vibe.** The "How was it?" screen leads with "How was the vibe?"; a tap on a star saves the feedback at once (the API already upserts), and so does a host star once the vibe is set. "Saved. Add more below if you like." is announced politely and tags, comment and Send stay for extras. The persisted query cache buster moved to `p10-2` because cached event shapes changed.

## D-212 Story cards on any background; "Got home safe?" after late plans

**Story card backgrounds.** Testers found the plan story card had one colour. The share screen now has a background picker under the preview, and the captured image is the card with whatever is picked.

- Choices: the plan's cover photo (when it has one; the default then), the plan's category artwork (`PlanArt`, the default otherwise), "Your photo", six gradients and six solid colours. Gradients and solids are tokens (`storyGradients`, `storySolids` in `packages/shared/src/tokens.ts`) drawn from `categoryHues` (amber→coral, violet→sky, teal→green, rose→violet) and the brand (dark matcha, night, lime, forest, bone); each carries its text ink, and `tokens.test.ts` checks the ink against every stop at 4.5:1.
- Photos and artwork always get the `media` scrims (top `scrimTop`, bottom `scrim`) and white text with a shadow, so the words read over any picture. The card is laid out like a story: brand at the top, the plan at the bottom.
- "Your photo" uses `pickImage([9, 16])` (the library's own 9:16 crop) and stays on the phone: it is only drawn into the captured PNG, never uploaded.
- The card keeps the title, the time in the plan's zone, the place as the viewer may see it (mystery-safe `locationLabel`) and the link back. People on the plan (going, checked in, host) get their own invite link (`POST /v1/events/:id/invite-links`, the one "Share link" already mints) on the card, so joins count as their invites; anyone else, or if minting fails, gets the public plan link.
- Sharing is unchanged: `react-native-view-shot` captures 1080×1920 and `expo-sharing` opens the system sheet (Instagram Stories appears there). A direct Instagram Stories intent was not added. The recap card does not use `StoryCard`, so it did not get the picker.

**"Got home safe?"** A safety check after late plans, built for no SMS provider (D-165/D-166).

- A plan is late when it ends at or after 21:00 or before 05:00 in its own zone (`isLatePlan` in shared `time.ts`; `LIMITS.safety.gotHome`). Members can also ask for it on any plan they are going to ("Ask me if I got home after this plan" on the plan screen).
- Storage (migration 0027): `safety_settings` (one row per member, `got_home_check` default on; no row means on) and `got_home_checks` (member × plan: `requested_at`, `snoozes`, `ask_after`, `home_at`). Both are owned by the `safety` module, exported and erased through a second `AccountDataContributor` (`safety-got-home`), and old check rows are pruned after 90 days. `events_ends_at_idx` serves the job's "ended in a window" query.
- Rules are pure functions in `modules/safety/got-home.policy.ts`. Only members who checked in are asked; the late-plan ask needs the setting on, a plan the member marked is asked about regardless. The app shows the question as soon as the plan ends (plan screen and `/safety/got-home/[id]`); the push goes 30 minutes after the end. "Not yet" asks again after 30 minutes, three times at most. Nothing is asked once they said "I got home" (first answer kept) or 6 hours after the end.
- The job (`safety.got-home`, every 5 minutes, `GotHomeService.askDue`) lives in the safety module next to the data it reads, and reuses `RemindersService.claim` so `reminder_log` keeps each ask to once: kind `got_home_ask:<n>` for the first ask and each snooze. The reminders module itself is unchanged. The push is the new `got_home_ask` template (category safety, `urgent` because late plans end inside quiet hours) linking to `safety/got-home/{{eventId}}`; it names the plan only.
- "I got home" records `home_at` (`POST /v1/safety/got-home/:id/home`) and then opens the phone's Messages app with `expo-sms`, filled in for every trusted contact with "I got home safe from <plan>. — sent from TouchGrass" (i18n), falling back to the share sheet where SMS is unavailable, as SOS does. Without trusted contacts it offers "Add a trusted contact". We cannot know whether the text was actually sent; the answer is recorded either way, and "Text my contacts again" stays available.
- The Safety centre has "Ask me if I got home after late plans" (`GET/PATCH /v1/safety/settings`).

## D-214 Tour drawn in the controls' own window; plan chats always say when they close

- The first-launch tour is an overlay over the tabs (rendered by the tabs layout), not a Modal. On Android a Modal is a separate window that starts at the top of the screen while targets are measured from below the status bar, so the ring sat a status bar too high. The overlay measures its own window origin and subtracts it; Android Back skips the tour. The storage key moved to v3 so testers see the corrected tour once.
- Plan chats always show when they go away: a quiet note with the date ("This plan chat disappears <date>, 2 days after the plan.") from the start, an amber warning in the last 24 hours, and a "Closes soon" tag on the row in Chats during that last day.

## D-215 Find people by name in Squad; lists refresh while the app is open

- Squad has a "Find people" field: from two letters it searches people (the existing `/v1/discover/search?type=people`, same privacy rules) and the results take the place of the tabs and the suggestion strip. Each result carries `relationship` (squad / request_sent / request_received / none, default none) so the row offers the right Add / Requested / Accept button.
- Lists no longer wait for a restart: TanStack Query's focus manager follows AppState (stale queries refetch when the app returns to the foreground; polling pauses in the background); Explore, Plans, Chats and Squad refresh when you return to their tab (`useRefreshOnFocus`) and on pull-down (`Screen onRefresh`); the feed, story tray and who's free also refresh every minute while on screen. The feed snapshot cache already moves on when plans change (D-196), so a refetch shows new plans at once.

## D-216 The tour re-measures its targets when it opens and on every step

- A view's onLayout only fires when its box changes relative to its parent. On Explore the safe area inset and the header settle after the first layout and move the List/Map switch down without its own layout changing, so the tour kept its first, stale box (a status bar too high). Targets now register a "measure me now" with the tour, which re-measures every target and its own overlay when it opens, on each step, and again 0.3 s and 1 s later. Storage key v4, so testers see the corrected tour once.

## D-217 The app says when a new version is ready

- `UpdateBanner` (root layout, every screen) checks for a published update on launch, on returning to the app and every 30 minutes, downloads it quietly, and once it is ready shows a card: "A new version is ready" with Restart now (`Updates.reloadAsync`, applies it at once) or Later (hidden until the next update). Before, an update only applied on the second cold start and testers missed fixes. Off in development and e2e builds; `expo-updates` is mocked in jest.

## D-218 Lore: everyone in the plan adds, for 7 days; Save to phone vs Share

- **Who adds.** Everyone in the plan adds photos: anyone holding a seat (going or checked in) and the hosts. Hosts (and co-hosts) choose "Guests can add to Lore" (`lore_albums.guests_can_add`, default on, migration 0028; albums are still created lazily, so no row means on) from the Lore screen, through `PATCH /v1/events/:id/lore` (`{ visibility?, guestsCanAdd? }`; the old `PUT …/lore/visibility` stays for older apps). Off means only hosts add; guests still see the album, and an add is refused with `NOT_ELIGIBLE` / `LORE_HOSTS_ONLY`. The 30-per-person cap, moderation (only `ready` media, captions screened and held), blocks, reports and the visibility choice are unchanged. Plot has no Lore setting: the default is on, and hosts change it on the album once the plan starts.
- **Seven days, then deleted.** An album opens when the plan starts and closes `LIMITS.lore.availableDays` (7) days after the plan ends. **The photos are deleted then**: the hourly `lore.purge-closed` job deletes each closed album's photo rows and their files (through `MediaService.destroy`, never the media tables), at most `LIMITS.lore.purgeBatch` (500) photos per run, then removes the cover and marks the album `purged_at`. Migration 0028 makes sure every album with photos has a row, so albums of plans that ended more than 7 days ago close on deploy and drain over the first runs. After the close the album is neither viewable nor addable: people who could see it get `LORE_CLOSED` (410, `details.closedAt`), everyone else still gets 404; the plan page and the after-event card stop offering it; reports can no longer be filed. Reports already filed about a purged photo show as gone in the moderation queue and still resolve. Account export lists only photos that still exist; erasure is unchanged. The privacy policy says photos are deleted 7 days after the plan.
- **A day's notice.** The hourly `lore.remind-closing` job sends `lore_closing` ("Lore closes tomorrow" / "Lore for <plan> closes tomorrow. Save your photos.", category reminders, so quiet hours and preferences apply) to everyone holding a seat and the hosts, for albums with photos whose close falls within the next 24 hours. Each person hears it once per plan (`reminder_log`, kind `lore_closing`). The screen counts down ("Lore closes in 3 days. Save your photos.", "less than a day" in the last 24 hours), and so does a line under the plan page's Lore button.
- **Save vs Share.** "Save to phone" (one photo) and "Save all to phone" now put photos into the gallery with `expo-media-library` (legacy API: add-only permission via `requestPermissionsAsync(true)`, then `saveToLibraryAsync`; no TouchGrass album, because creating one needs full library access on iOS). A refused permission shows "Allow photo access in Settings…" with an Open Settings button. "Share" is a separate action on a single photo (system share sheet). Config: the `expo-media-library` plugin with an add-only purpose string; Android keeps `WRITE_EXTERNAL_STORAGE` (needed to save on Android 12 and older; ignored on 13+) and blocks every read permission the plugin would add (`READ_MEDIA_*`, `READ_MEDIA_VISUAL_USER_SELECTED`, `ACCESS_MEDIA_LOCATION`, `READ_EXTERNAL_STORAGE`).
- **Older APKs.** `runtimeVersion` follows the app version, so phones on the current APK get this JavaScript over the air without the native module. `src/features/after/media-library.ts` loads it lazily and only when `requireOptionalNativeModule('ExpoMediaLibrary')` finds it; without it the screen hides both Save buttons and offers Share only, labelled "Share". Gallery saving needs a new APK/IPA build.
- **First-open tour.** The first time someone opens a Lore album a four-card tour explains adding (who, the 30 limit, moderation), who can see it (the hosts' choice), Save vs Share (Share-only wording on older builds) and the 7-day close. It is a bottom card in a modal rather than rings on controls: the album scrolls and some controls are host-only, so pointing at them was fragile. Skip / Back / Next like the dock tour, Android Back skips, stored per install (`tg:lore-guide:v1`), reset by Settings → Replay tutorial, off in e2e builds.

## D-219 Swipe through a row of plans (District-style plan cards)

- **Browse context.** Every place that opens a plan from a list goes through `openPlan(router, id, siblings, { feed })` (`src/features/events/open-plan.ts`): Explore (carousel, themed rails and All plans, each with its own row), the map's card row, Search results, the Plans tab ("Next up" and Upcoming are one row; Hosting and Past are their own), the weekend digest, profile and crew session lists. With two or more plans it stores the row (ids in order, deduped, the tapped index, and for the ranked feed its request id and each plan's feed position) in a small Zustand store (`src/stores/browse-store.ts`) under a short key, and routes to `/events/[id]?browse=<key>`. Long id lists never go in the URL. The store keeps the last 8 rows (stacked plan screens), and is in-memory only. Deep links, notifications, share links, Plot, checkout and anything without a key (or with a stale one) open the single plan exactly as before.
- **The deck.** With a context the plan screen (`components/plan-pager/PlanPager.tsx`) is a horizontal `FlatList` of cards: card width = screen width minus 24 pt each side (neighbours peek about 16 pt past an 8 pt gap), `snapToInterval`, `decelerationRate="fast"`, `disableIntervalMomentum`, `getItemLayout` and `initialScrollIndex` at the tapped plan. Neighbours scale to 0.94 and dim to 0.7 as they move away, except under Reduce Motion (no scale or fade, and the buttons jump instead of animating). The stack header is hidden on the deck; each card has its own close (chevron-down, goes back) and Share over the photo.
- **Lazy, one live card.** Only the visible card mounts `EventDetailView` in full (its own `useEvent`); the cards one swipe away load ahead (`usePrefetchEvents`, 30 s stale time) and show the top of their card (cover, category, time, title), hidden from screen readers; anything further is a skeleton. So the visible plan is the only one exposing its buttons and test ids (Maestro and screen readers see one `pull-up`, one `event-detail`), and every feature of the detail view (RSVP, tickets, chat link, Lore, SOS, host tools, directions, got-home, friends going, Top host, mystery rules) works unchanged. Each card remembers where its sheet was scrolled and returns there.
- **Card layout.** `EventDetailView` takes an optional `card` render function: in card mode it doesn't draw its own cover (the card draws the cover or `PlanArt` full-bleed), the hero loses its frame, the plain Share button moves to the top bar, and the main action (Pull up / Join waitlist / Pay, with Maybe) is handed back to be pinned under the sheet. The sheet has a small handle and rounded top over the photo. Nothing else in the detail view was restyled. Without `card` it renders exactly as before.
- **Moving.** A settled swipe (`onMomentumScrollEnd`), the Previous / Next buttons or the adjustable position's increment / decrement move the visible plan. The screen is not remounted: `router.setParams({ id })` moves the route's id along, the move is announced ("Plan 3 of 7"), `screen_viewed` is tracked (`via: swipe`, position, no ids), and for feed rows a feed click is logged with the plan's real feed position (the tap that opened the deck logs its own click as before).
- **Gestures.** The vertical sheet inside each card is a nested `ScrollView` (`nestedScrollEnabled` for Android, `directionalLockEnabled` on both lists for iOS), so up/down scrolls the sheet and only sideways drags page. The 24 pt side inset keeps the first card clear of the iOS back-swipe edge. Following ui-ux-pro-max's gesture rules, swiping is never the only way: the buttons and the adjustable element do the same.
- **Limits.** The `notice` / `directions=1` hand-overs only exist for the single-plan screen (they come from routes that never carry a row). An RSVP error or notice shows in the sheet's body (live region), not next to the pinned button. Rows are what the list had loaded when tapped; the deck doesn't page in more of an infinite feed.

## D-220 Explore never shows a plan twice

- Rows used to filter the same plans independently, so a plan that was squad, solo and free sat in three rows and again in All plans (and with three plans or fewer, repeats were allowed on purpose). Now `buildSections` places each plan once: the carousel (only with 5+ plans) takes the top five, then the themes in priority order (squad, tonight, weekend, near, for you, solo, small groups, free, friends of friends, mystery, popular) each take the plans they fit that nothing above took; a row needs three plans of its own (otherwise its plans fall through), at most five rows; everything left is listed once, vertically, under "More plans", with "Show more plans" for the next page.
- Six plans or fewer: no carousel and no rows, one list "Plans near you". More than six: the carousel and rows (threshold changed from eight to seven at the product owner's request).
- What else makes a plan special shows as a short tag line on row tiles ("Solo-friendly · Free"), excluding the row's own theme; full cards already show their tags.

## D-221 Plan cards grow to full screen as you scroll them

District's behaviour on top of the plan deck (D-219): scrolling down inside the visible card grows it to full screen, and scrolling back to the top turns it into the inset card with its neighbours peeking again.

- **Layout that never changes.** Every page of the deck is a full screen wide and the list uses plain `pagingEnabled` (no `snapToInterval`), so swiping works the same whether the card is collapsed or full screen. A collapsed card is inset 24 pt each side (8 pt from the top) with `radius lg`. The peeks are drawn, not laid out: the pages either side are shifted towards the visible one by 40 pt (`PAGER_SIDE + PAGER_PEEK`), so 16 pt of each shows at the screen edges with an 8 pt gap. The shift follows the horizontal scroll, so nothing jumps when a swipe settles. `removeClippedSubviews` is off and pages don't clip, so Android draws the shifted neighbours.
- **Progress.** p = clamp(sheetScrollY / 120, 0, 1), from the visible card's sheet (`Animated.event` on its `Animated.ScrollView` into one shared value). The page padding is 24·(1−p) at the sides and 8·(1−p) on top, the corner radius is lg·(1−p), the neighbour shift is 40·(1−p), and the neighbours' shrink and dim (0.94 / 0.7) fade out with p as well. When p = 1 the card is full screen and the neighbours sit exactly off screen. Insets and corners are layout props, so the deck now uses the JS driver throughout, including the horizontal scroll, because one style can't mix drivers. The close / Share bar sits inside the card and stays, and so does the pinned Pull up.
- **Swiping between states.** When the visible plan changes, the shared value animates (220 ms) to the new card's remembered sheet scroll, which is 0 the first time. So the next plan opens as a card at its own top, and coming back to a plan you'd scrolled opens it full screen again. Per-card scroll memory, route-param updates, prefetching, analytics and feed clicks are unchanged.
- **Reduce Motion.** No in-between sizes and no shrink or fade: the deck snaps between card and full screen when the sheet passes half the distance (60 pt), still driven by scroll, and moves between plans jump without animating.
- **State for tests and assistive tech.** The deck frame carries `accessibilityState.expanded`. It flips at p ≥ 0.5 and is the same switch Reduce Motion snaps on.

## D-222 The keyboard never covers the field being typed in

- The app draws edge to edge, so Android no longer shrinks the window for the keyboard and fields (and pinned buttons such as Publish) ended up under it; only the chat screen and sheets handled the keyboard. The kit `Screen` now handles it for every screen: `useKeyboardLift` measures how far the keyboard overlaps the screen body in window coordinates (so stack headers and safe areas don't skew it) and pads the body by that much, which lifts the scroll area and the pinned footer above the keyboard; then it scrolls the focused field into view with 24 pt to spare. iOS reacts on keyboardWillShow, Android on keyboardDidShow.

## D-223 The plan card's comment box stays above the keyboard

- Plans opened from a row show in the swipe deck (D-219), whose card has its own scroll view rather than the kit `Screen`, so D-222 did not reach it and the keyboard covered the comment box. `PlanCard` now uses the same `useKeyboardLift`: the card pads by the keyboard's overlap (lifting the sheet and the pinned Pull up) and scrolls the focused field into view. Single-plan screens already used `Screen`.

## D-224 Plan votes read like chat polls, and the organiser picks the winner in one sheet

- The vote screen (F-ENG-03) had two chips per option ("Vote for …" and, for the organiser, "Selected"), votes as a line of text, a typed DD/MM/YYYY date and a hidden "Lock it in". It now follows the chat poll look: a header card (title, "Suggested by" with avatar, a status pill: Voting / Voting closed / Confirmed / Called off, the deadline, invitee avatars with "N of M have voted", and one sentence on how it works), then When / Where / What poll cards. Each option is one row (role checkbox, checked = your vote, label "<option>, <n> votes[, Leading]", vote/unvote hint) with a check circle, a bar filled by its share of that section's votes, the count, up to three voter avatars and a "Leading" pill on every option tied for the most votes. Approval voting (several options per section) is unchanged.
- "+ Suggest a time / place / activity" opens a bottom `Sheet` with Add in its footer: times use the shared `DateField` + `TimeField` pickers (default 7 pm, two hours), places the `VenuePicker`, activities a text field.
- The organiser gets one primary "Make it a plan" button, enabled once there is a time and a place (`canLock`). It opens "Pick the winner": radio rows per section preselected to the most-voted option (ties to the one suggested first, the auto-lock rule), the activity optional and preselected only when someone voted for one, with the counts beside each. While voting is still open the sheet says the organiser can decide now or wait. "Call it off" is a quiet danger-tone text button that expands an inline confirmation (Keep voting / Yes, call it off), never a system alert.
- After the deadline, invitees see "Waiting for <organiser> to pick the winner" and rows turn read-only; the organiser is prompted to pick. Confirmed shows a success card with the plan's time, place and title read from the plan itself (the proposal doesn't store which options won, and the plan is the source of truth), plus "Open the plan". Called off shows a calm card with the reason.
- The list is cards (title, organiser, status pill, deadline, suggestion count) with an accent "Your vote needed" pill when the viewer is an invitee who hasn't voted on an open vote, under an intro line and a primary "Start a vote". The create screen groups the idea, who votes and when voting closes into cards and ends with a sentence on what happens next; its deadline is chips, so there is no date to type.
- API, backward compatible: `ProposalSummary` gains `viewerIsCreator` and `viewerHasVoted` and `ProposalDetail` gains `voterCount` (distinct people with a vote; per-option `voters` is only a sample of five). All three default (false / 0) when an older server leaves them out; the client counts sampled voters as a floor. Covered by `engagement.int` and the shared schema test.
- testIDs: `option-<id>` is now the vote row itself (the `vote-<id>` chips are gone), `proposal-make-plan` opens the winner sheet whose confirm is `proposal-lock` (`pick-<id>`, `pick-no-activity` rows), `proposal-cancel` opens the confirmation (`proposal-cancel-confirm` / `proposal-cancel-keep`). Maestro 09 only taps the list card and checks the "Where" heading, so it is unchanged.

## D-225 The landing page shows the app in Hyderabad, light by default, and leads with the waitlist

- **Why.** The owner said the site "looked like AI": near-black with one acid-lime accent, a template order (hero, How it works, feature grid, "Safety comes first", forms, FAQ), identical bordered boxes, a tracked-caps eyebrow, 01–04 step cards, Inter everywhere, pills on everything, no product, nothing about Hyderabad, and "Check an invite code" as the primary action. Redesigned with the hallmark skill (redesign, full depth; brand kept), checked against the kill-ai-slop taxonomy and the antislop UI/copy skills.
- **Direction.** Brand palette, light by default: bone paper `#F4F5F0`, forest ink `#0B130E`, a forest band `#142017` for safety, moss `#3D5E0F` for links and focus. Lime `#E5FB46` is sticker material only: the caption stickers on screenshots, the current language and the primary button's label (lime on forest). A considered dark variant follows `prefers-color-scheme` (forest paper, lime primary with forest text). Every colour is a `--lp-*` token in `app/_landing/landing.css`; the page uses plain CSS classes (`lp-*`) instead of utilities.
- **Type.** Hepta Slab 800 for headings (a notice-board slab, not a catalogue default) with Inter, the app's face, for text; Anek Telugu and Anek Devanagari for te/hi, loaded only when those glyphs are used. All via `next/font/google`, self-hosted, so the CSP's `font-src 'self'` is unchanged. Three weights (400/600/800).
- **Shape.** Workbench: real Android captures from the Maestro runs (Explore, a Board games night card in Gachibowli, the Plans tab after pulling up, Chats, the neighbourhood step, Share live location), cropped to app pixels, WebP in `public/landing/`, rendered with `next/image` and translated alt text. Order: hero (tagline, one line, Join the waitlist + "Have an invite code? Check it", Explore capture) → Small plans, all over Hyderabad (Sunday run at KBR Park, chai in Madhapur, board games in Gachibowli, open mic at Lamakaan, Necklace Road, Ananthagiri) → How a plan comes together (three captures of different sizes with captions, a real `<ol>` with no numerals) → After the first plan (Lore, Squad, Crews as hairline rows) → the safety band with the live-location capture → visible answers ("Free, 18+, Hyderabad first") → the waitlist (two-column form beside the invite-only facts), then the invite check → a mast footer with the real logo.
- **Copy.** New `landing.heroLine`, `inviteLink`, `afterTitle`, `city.*`, `shots.*` (alt text and captions); new heads for how/safety/FAQ; removed `heroBody`, `checkCta`, `featuresTitle`, `features.plans`/`chat` (said by the tour), `inviteTitle`, `safety.mystery` (the FAQ's mystery answer says it once). Example plans are framed as plans "you could Plot", never as events that exist; no numbers, people or quotes were invented.
- **Kept.** Every form field, name, id, test id and server action; referral and `utm_source` handling; the store links; the language switcher; About, privacy and terms links.
- **Gates.** hallmark sloplint (static tier, run from its own folder against the page and `_landing`): 0 FAIL, 0 WARN, 1 answered (F3); the render tier needs puppeteer-core, so the render gates were walked by hand on Playwright screenshots at 320/390/768/1280/1440/1920, light and dark, en/te/hi (no horizontal scroll; headline, line and action inside 1280×800). Shared build and vitest (i18n parity and script), web `tsc`, `eslint`, vitest, prettier, and the Playwright landing + reflow specs on desktop and mobile (36 passed, axe clean) all pass.

## D-226 The landing page shows people and places: licensed stand-in photos, whole app screens in one phone frame, a shorter page

- **Why.** The owner said the live page "still looks off". A review found: no people or places on a page about meeting people; screenshots that looked fake (gradient blobs for avatars, a biryani icon on a board games plan, a 10:28 pm start, an address line invisible over the cover); screens cropped mid-content inside boxes of different shapes; a meaningless onboarding step; four "big heading left, hairline list right" blocks in a row; lime on many things; a long form; a ~9000 px page on phones.
- **Photos.** Six Pexels photos (Pexels License: free commercial use, no attribution required; we credit anyway in `apps/web/public/landing/photos/CREDITS.md`): board games (hero), a Sunday run, chai, an open mic, a sunset trek, Charminar. WebP q78 at 1600 and 800 px on the longest side, about 1 MB in all. Unsplash was not reachable from the build sandbox (bot check), so every photo is from Pexels. They are stand-ins: the owner will replace them with their own photos of real TouchGrass plans; keep the file names and update `CREDITS.md` and the alt text (`landing.city.*.alt`, `landing.heroPhotoAlt`) when that happens. Photos illustrate the activity; only Charminar is the named place.
- **App screens, retaken.** The app has no web target, so the capture runs it once in a browser: `apps/mobile/scripts/landing-shots/` holds a Metro override (`metro.capture.cjs`, loaded through `EXPO_OVERRIDE_METRO_CONFIG`) that adds react-native-web from a temporary install and swaps the native-only modules for small stubs; `fixture.mjs` turns a throwaway, freshly seeded database (`docker compose -p tgcapture`, refuses anything not on localhost) into a coherent demo: six plans rewritten into the ones the page names (titles, matching categories and covers, evening and weekend-morning times after the capture clock, small groups), face photos for seed members #1 to #8 (square crops of Pexels portraits, credited), one plan chat; `capture.mjs` signs in as member #2 with Playwright at 390 × 844 and device scale 3 with the browser clock on Friday 20 Nov 2026, 6:45 pm IST, and captures Explore, a plan (Chai after work), Plans with "You're pulling up", the board games plan chat and Share live location; `encode.mjs` writes 780 px WebPs to `public/landing/app/` (and the page photos). None of it ships in the app, the API or the seed; the seed and its tests are unchanged. The neighbourhood step and the old crops are gone.
- **App fix found on the way.** `EventCard`'s cover gradient ended in the surface colour, which is light, so the white title and place line on photos were near-invisible in the light theme. It now ends in `media.scrim`, like stories.
- **One phone frame.** `_landing/phone.tsx` draws a CSS bezel around a whole 390:844 screen, never cropped; every screen uses it at the same proportions, radius and border, sized by its container. Playwright checks every screen keeps the capture's shape and that the three steps are the same size.
- **Shape.** Nav: brand, small text links (About, languages; the current one underlined and semibold) and one primary "Join the waitlist" (scrolls to the form); on phones the brand and the button share the first row. Hero: tagline, line, actions beside the board games photo with the Explore phone overlapping it (nothing cut off at 1280, 1440, 1920). "Small plans, all over Hyderabad" is a full-bleed photo mosaic captioned with plan and area on a dark scrim. "How a plan comes together" is three equal steps (phone + title + one line; a swipe row on phones), then "After the first plan" (Lore, Squad, Crews) as one compact row. The dark safety band keeps the live-location screen. The FAQ is four visible answers and the page's one hairline list. A small founders strip (names, "Co-founder", the About page's line and a link; no photos exist and no stock faces stand in for real people). No Instagram link: the repo has no handle. Then the waitlist and the invite check.
- **Lime once per surface.** Buttons are forest on paper (paper on forest in dark mode); lime is the sticker on the hero phone and on the safety screen, and dark-mode links are pale sage.
- **Shorter form.** Name, one "Mobile number or email" field, city (Hyderabad by default) and one consent line with the privacy link inside it; the optional note is gone from the form (the API still accepts it). The server action routes the one field: anything with an @ is the email, anything else the phone (`lib/waitlist-contact.ts`, unit-tested against the shared schema), so the API contract and its validation are unchanged; a bad number says "Enter a valid Indian mobile number, or an email."
- **Copy.** New `landing.heroPhotoAlt`, `founders.*`, `city.heritage`, `city.*.alt`, `shots.plan/plans/chat`, `waitlist.contact/privacyLink`; shorter step and feature lines; removed `getApp`, `inviteBody`, `city.caption/games/walk`, `shots.planCard/pullingUp/chats/neighbourhood`, `faq.mystery*`, `waitlist.phone/email/note/noteHint/privacy`. All in en/te/hi.
- **Size.** About 5,300 px tall at 1440 and 6,250 px at 390 (was about 9,000 on phones).
- **Gates.** hallmark sloplint static tier on the page and `_landing`: 0 FAIL, 0 WARN, 1 answered (F3); kill-ai-slop scan: the remaining hits are the photo-caption scrim, link underlines, the invite code's mono face and Inter (all intentional). Shared build + vitest, web tsc/eslint/vitest, prettier, Playwright landing + reflow (desktop and mobile) pass.

## D-227 Check-in integrity: hidden spots for paid plans, rotating tickets, the venue door list and fake-headcount flags

- **Why.** The owner worries people skip paying: a paying member shares the venue, others walk in and pay the vendor directly, others read the pin off the map. Paid plans exist in code (switched off in production, D-165) and will be switched on later.
- **Hidden spots.** `spotHiddenBy(e)` (events policy) returns why a plan keeps its exact spot, strongest first: `mystery`, `approval`, `paid` (price > 0), `attendees` (new `events.spot_for_attendees`). `hidesSpot` is "any reason"; `isLocationRevealed` is unchanged in shape: hosts always, otherwise a seat (`going`/`checked_in`), plus the reveal time for mystery plans. On a paid plan a seat means paid: a checkout holds the seat as `held` and it only becomes `going` when the signed payment webhook is applied (credits and passes go through the same path). Plans that hide their spot publish a fuzzed `approx_center` (the mystery offset, 1–1.5 km, area radius 2 km), so feeds, map pins (now drawn as a circle with `hiddenBy`), share pages and OG images never carry the spot. `EventLocationView.hiddenBy` gains `paid` and `attendees`; `PublicEventView.spotHidden` tells the share page to say "Exact spot shows after you pay." Copy outside mystery plans says "Near <area>" (app, device calendar, ICS feed: `calendar.hiddenLocation`).
- **Attendees-only on free plans.** Hosts switch "Show the exact spot only to people who pulled up" in Plot. Left out, it defaults on for women-only, men-only, invite-only and private plans (`spotForAttendeesByDefault`, shared). Switching a plan to one of those types on edit turns it on unless the host says otherwise. Migration 0029 sets it for existing plans of those types and re-fuzzes the stored centre of every plan that now hides its spot (random offset stored once, so it cannot be averaged).
- **Leak audit.** Every path that reads `events.location`/`address`/`place_name` goes through `EventStore.exactLocation(s)` behind `isLocationRevealed` (event view, reminders' place names) or computes in PostGIS without returning the spot (`within`, new `distanceTo`). Perks name their venue, so `perks.forEvent` and perk passes now require the spot to be revealed. Calendar exports, safety live links and reminders already read the serialized view. Outbox payloads never carried locations. Map pins use the public centre only. Chat headers carry no location.
- **Rotating tickets.** The ticket QR is `tg2.<event>.<user>.<step>.<hmac>` with `step = floor(now / 30 s)` and a six-digit HOTP-style code from the same inputs, both signed with `SIGNED_URL_SECRET` (no new env var). The current step and the one before scan (a code shown as it rotates still works; one step of slack ahead covers clock drift); older ones fail with the new error code `TICKET_EXPIRED` (reason `TICKET_EXPIRED`), forged ones with `CHECK_IN_UNAVAILABLE`/`INVALID_TICKET`, another plan's with `WRONG_EVENT`, an unknown or colliding code with `CODE_UNKNOWN`. Static `tg1` tickets are refused as expired. Tickets only scan inside the check-in window; a ticket checks in once (the rsvp update is conditional on `going`; a second scan reports the first check-in, `already: true` at the door). Hosts send `{ qr }` or `{ code }` (+ optional `point`), and `rsvps.check_in_method` gains `code`. The app fetches a new ticket at `rotatesAt` (never persisted offline), shows "Show code instead" and sends its coarse location only when location access was already granted.
- **Venue door list.** Partner-venue staff open `/door/<venueId>` (admins see the link on the venue card), sign in with the venue staff PIN (`POST /v1/door/sessions`; wrong PINs share the perks' per-venue budget of 10 an hour) and get a 12-hour HMAC-signed session in an httpOnly cookie scoped to that page, sent as `x-door-token`. `GET /v1/door/list` shows today's published plans at the venue (the venue city's day) with each confirmed person's first name, small photo, checked-in state and time, and counts (confirmed or paid, checked in). `POST /v1/door/check-in` takes a scanned QR (handheld scanners type into the field) or a typed code, only for that venue's plans today. No phone numbers or profiles. Every check-in lands in `check_in_log` with `actor` (`self`, `host`, `venue_staff`), the venue and the method: that is the staff audit trail (the admin audit log needs an admin user, staff have none).
- **Fake-headcount flags.** Each check-in logs a peppered hash of the attendee's app install (from the session that fetched the ticket, or that self-checked-in; `SessionDeviceReader`, a DB-only reader in auth) and a coarse location (ticket fetch within 2 minutes of the scan, or the host's scanning phone, rounded to ~110 m) with its distance from the spot (PostGIS). `headcountFlags`: three or more different people from one phone flag `shared_device`; two or more check-ins over 1 km from the spot flag `far_from_spot`. Flags live in `event_check_in_flags` (count, flagged/reviewed); a flag that grows after review opens again. The admin events list shows a badge and a "Check-in flags only" filter; the detail shows the checked-in count, each flag and "Mark reviewed" (`POST /v1/admin/events/:id/check-in-flags/review`, `ADMIN_SECTIONS.events`, curators only in their cities via `requireStaff`, audited in the same transaction).
- **Read API for payouts.** `CheckInReaderModule` / `CheckInReader` (DB only, no module dependencies): `checkedInCount(eventId)`, `flags(eventId)`, `hasOpenFlags(eventId)`, `openFlagKinds(eventIds)`. Payout logic is the payments module's to decide (for example, hold a payout while `hasOpenFlags`).
- **Personal data.** `check_in_log` is exported (`events.checkIns`) and erased with the account (rows as the attendee deleted; as host, `actor_user_id` cleared).
- **Not done.** No in-browser camera scanner on the door page (it takes a handheld scanner or the typed code); the mobile host scanner is unchanged apart from accepting codes. A plan's free-text description can still mention an address the host typed; hosts are told the spot is hidden, not the description.

## D-228 Money stays on TouchGrass: payment asks are held, "asked to pay" strikes cost hosting, referrals pay out on attendance

- **Why.** The owner wants no money going around the platform and no abuse of free or paid plans: hosts collecting UPI or cash for "free" plans, paid hosts moving buyers off the app (no buyer protection, no refunds), and referral passes or credits farmed with throwaway accounts.
- **Detector (`packages/shared/src/payment-screen.ts`).** Pure, shared by API and tests. Signals: UPI IDs (`name@handle` with no dot after the handle, so emails pass; known PSP handles such as `@okaxis @okhdfcbank @oksbi @ybl @ibl @axl @paytm @upi` always, unfamiliar handles only next to money words), UPI links (`upi://`), IFSC codes and account numbers next to "a/c", "account no", "khata", payment apps and rails (GPay, PhonePe, Paytm, BHIM, UPI, NEFT/IMPS/RTGS, bank transfer, in all three scripts), and asks ("pay me", "send money", "cash at the door", "transfer to my", "pay via GPay"; Hinglish "paise bhej do", "gpay kar do"; Devanagari "पैसे भेजो"; Tenglish "dabbulu pampandi", "gpay cheyyi"; Telugu "డబ్బులు పంపండి"). Asks are skipped when negated just before ("no cash at the door", "never pay the host directly"). Hindi and Telugu digits count as digits. Deliberately not caught: prices ("₹200 per person"), times, dates, pincodes, flat numbers, emails, @mentions, "split the bill at the cafe", "pay at the venue" (buying your own food is fine), "scan the QR" (check-in). A paid plan may name payment apps ("pay in the app with UPI") because its checkout takes them; asks, IDs, links and bank details are still caught there.
- **Where it applies.** Plan title/description on create and edit (`screenPlan`, also holds phone numbers: Indian mobiles with or without +91/0, and any `+` international number) and plan group chats (`screenPlanChat`, phone numbers allowed). Crew chats and direct messages keep only the abuse filter: friends settle up however they like. Chat polls, comments, stories and Lore are unchanged.
- **Payment QR codes.** The media pipeline already screens images, so it now also decodes QR codes (jsQR 1.4.0, Apache-2.0, on a 1024 px copy) in plan covers and chat photos. A UPI/bank QR is labelled `payment_qr` on the asset, not rejected: a plan that uses it as cover, or a plan-chat message that posts it, is held with reason payment; the same photo in a direct message is not.
- **Hold model.** Unchanged: the content is saved with `held_at`, an `auto_text` queue item records `matches` and the new `reasons` (`content`, `payment`, `contact`); nothing is rejected. The author sees why: `EventDetail.heldReason` and `Message.heldReason` (`content | payment | contact`, null when not held), derived at read time from the same pure screen (plus the cover's QR label), so no column is added. App copy (`moderation.heldReasons.*`): "Payments go through TouchGrass so buyers are protected" / "plan details can't include phone numbers". The admin queue shows the reason labels and the report reason in words.
- **Reports.** New categories `asked_to_pay` ("Asked me to pay", offered on free plans) and `asked_to_pay_outside` ("Asked to pay outside the app", paid plans); people, messages and comments offer both; stories and Lore offer neither (the API refuses them there with `VALIDATION_FAILED`). Severity medium, like scam.
- **Strikes.** A moderator taking content down after an "asked to pay" report (`outcome: remove`, report item, payment category) records a strike in the same transaction: a `warn` row in `user_sanctions` with `code = 'off_platform_payment'` (audited as `users.payment_strike`), plus an outbox event `moderation.payment_strike`. Dismissed reports and automatic flags are never strikes; staff accounts are skipped. Strikes can be lifted from the admin user page (coded warnings are liftable).
- **Thresholds.** `HOST_PAYMENT_STRIKES`: strikes in the last **365 days** that are not lifted count. **1 strike**: warning push ("Another one pauses hosting"). **2 strikes**: hosting removed, free and paid: `host_standing.hosting_revoked_at` is set, a pending or approved host application is turned down (reusing the host approval status, so selling tickets has to be earned again), `HostStatus.canHostFree/canHostPaid` go false, plotting fails with the new error `HOSTING_REVOKED` (403, `details.reason = PAYMENT_STRIKES`) through an `EventHooks.assertCanHost` hook (crew sessions are exempt: they are the crew's), and a push says so. An admin or moderator gives hosting back with a note (`POST /v1/admin/hosting/:userId/reinstate`, audited); strikes stay on record, so a further one removes it again.
- **Rule acknowledgement.** Before a first plan the app shows "One rule before you host: No payments outside TouchGrass", stored once per user (`host_standing.rules_acknowledged_at`, `POST /v1/host/rules/ack`, `GET /v1/host/conduct`). It is a client gate, not a server one: older app versions in the field would otherwise be unable to plot; the strike rules apply either way.
- **Referrals pay out on attendance.** Rewards were already granted on the friend's first check-in (never at sign-up); now that check-in must be at a plan neither the referrer nor the friend hosts (a referrer checking their friend in at their own plan leaves the referral pending). The check-in arrives as the existing `rsvp.checked_in` domain event via the outbox; hosts are read through `EventStore.hosts`, never the events tables. Rewards granted before this change are untouched (the migration only adds columns). App copy: "You get your reward when your friend shows up to their first plan."
- **Farming by re-creating accounts.** One account per phone was already enforced (`users.phone_e164` and `phone_hash` unique; signing in again reaches the same account); an integration test proves both. The reward ledger is keyed by phone: a referee's number earns once ever (`referrals_rewarded_phone_idx` on `referee_phone_hash`, rows kept unlinked after erasure), and now the referrer's lifetime limit counts rewarded referrals by `referrer_phone_hash` too, so deleting and re-creating the referrer's account does not reset it. A referral whose friend has the referrer's own number is rejected as `SELF_REFERRAL`; the same device is still `SAME_DEVICE`. Priority passes ("waitlist passes") and credits only ever come from these rewarded referrals, so they cannot be farmed either. Not keyed by phone: the hosting removal (erasing an account erases `host_standing` as personal data; a returning number starts with a clean standing but its strikes' moderation items stay in the queue history).
- **Migration 0030.** `user_sanctions.code` (+ partial index), `host_standing`, `referrals.referrer_phone_hash` backfilled from live referrers (+ partial index). Indexes recorded in the ARCHITECTURE index register.
- **Not done.** Spelled-out or split phone numbers ("nine eight seven…", "98765 then 43210") and text inside images other than QR codes (a screenshot of a UPI ID) are not detected; reviewers still see reports for those.

## D-229 Paid seats after the sale: escrow payouts from check-ins, refund rules, transfers, paid +1s, deposits

- **Escrow.** A payout is still frozen once a paid plan has completed and the payout delay has passed, but it now pays only the host share of **checked-in** paid seats (fee and GST are reported on what is paid out). Paid seats nobody checked in to are kept back (`payouts.withheld_paise`); an admin can adjust the payout up to the host share of every paid seat (`max_net_paise`), e.g. when the door scanner failed. A payment counts as checked in when whoever **holds** the seat it backs checked in (`payments.holder_user_id`), so transfers and claimed +1s are paid out like any other seat. Pure rules in `modules/payments/payment.policy.ts` (`escrowLedger`, `allocateTransfers`, `payoutHold`, `releaseBlock`, `adjustBlock`), each unit-tested.
- **Holds.** In order: open fake-headcount flags (`HEADCOUNT_FLAG`), open disputes (`DISPUTE_OPEN`), paid seats but no check-ins at all (`NO_CHECK_INS`; a broken scanner looks like a plan that never happened), then KYC (`KYC_REQUIRED`). Only the KYC hold clears itself on account activation; the others wait for an admin. A dispute opened after the payout was frozen puts an unsent payout back on hold; a dispute refund rebuilds an unsent payout.
- **Check-in reader port.** `CheckInSignals` (payments) reads check-ins through `EventSearchService.checkIns` (primary DB) and open headcount flags from D-227's `CheckInReader` (`CheckInReaderModule`, no dependencies): unreviewed flags hold new payouts as `HEADCOUNT_FLAG`. Tests can `register` another `HeadcountFlagSource`. Reviewing a flag (D-227) clears `HEADCOUNT_FLAG` for new payouts; an already held payout still needs an admin's release. The door list needs no change: it lists RSVPs, and transfers and +1 claims move the RSVP to the holder.
- **Admin review.** `/admin/payments` shows disputes (with the holder's check-in time and method against the plan's start, end and check-in opening) and held payouts (reason, checked-in vs paid seats, kept back, maximum, flags). Reading follows `ADMIN_SECTIONS.payments`; releasing, adjusting and answering disputes move money, so they need the new `ADMIN_SECTIONS.payoutReview` (admin only). Payments has no city content, so no city scope applies. Each action writes its audit entry in the change's transaction (`payout.release`, `payout.adjust`, `dispute.refund` / `dispute.reject`).
- **Refund rules.** `memberCancelRefund`: nothing back once the seat was checked in (`RefundQuote.reason = CHECKED_IN`), otherwise the plan's window; a credit comes back whole or not at all. `hostCancelRefund`: everything left, whatever the policy. When a plan's **own host** cancels a plan people still held paid tickets for, payments emits `payments.host_cancelled_paid` (outbox); the reliability module records `host_cancel` (weighs like a no-show, starts no cooldown). Staff take-downs and account deletion cost the host nothing. Disputes: a buyer may report a problem until 7 days after the plan; a checked-in seat is never refunded.
- **Transfers.** A holder offers their paid seat to another active member (squad or search) for free or for at most what the seat cost; a seat someone bought for you can only be given away; an unclaimed +1 riding on your RSVP must be claimed first. Offers close when check-in opens (`transferClosesAt`, start minus the check-in window). Free: accepting swaps the RSVPs under the event lock (`RsvpService.transferSeat`) and moves the ticket's payments to the new holder in the same transaction. Resale: the recipient pays a `resale` payment; on the verified webhook the seat swaps under the lock, the seller's original payment is released and refunded by the resale price (`RESOLD`), so the host is paid the same. If the offer is gone by then, the buyer is refunded (`TRANSFER_VOID`). The swap emits `rsvp.cancelled` with `transferred: true` (no refund, no late cancel) and `rsvp.going` with `via: 'transfer'`. History lives in `ticket_transfers` (the audit trail for members; admin actions go to the admin audit log); notifications `ticket_transfer_offer/done/declined`.
- **Paid +1.** A member going to a paid plan buys one more seat at the same price: the guest seat is reserved on their RSVP while they pay, and gets its claim link (`/claim/<token>`, the existing guest +1 flow, so non-members join through it) once the payment is verified. Claiming moves the ticket into the claimer's name inside the claim transaction (`PlusOneClaimService.onRedeem` hook), so the name on the ticket and on the door list is the holder's. If the buyer drops out before it is claimed, it is refunded with their own ticket per the policy. `plus_one_ticket_claimed` tells the buyer.
- **Deposits.** Behind `refundable_deposits` (default off). A host sets a deposit (₹20 to ₹500, `event_deposits`) on a free plan; it is asked only once the plan is popular (`isPopularPlan`), through checkout (`kind = 'deposit'`, no platform fee). It comes back in full at check-in, on a cancel more than 3 hours before, or when the plan is called off; a no-show or late cancel forfeits it **to the platform**, never the host: free-plan hosts have no payout accounts, and paying hosts for no-shows would reward overbooking. Deposits are never tickets (no payout, no disputes). The app opens checkout in deposit mode when a pull-up is refused with `DEPOSIT_REQUIRED`; the host-side setting is API only for now (`PUT /v1/events/:id/deposit`).
- **Gateway-neutral.** The port stays the only way to the gateway; it now names its webhook headers (`webhookHeaders`), and `/v1/webhooks/payments` reads whichever the configured gateway uses (`/v1/webhooks/razorpay` stays). Razorpay (Orders, Refunds, Route) or PayU (payments, refunds, split settlements) fit the same port; PayU is not implemented and `PAYMENTS_PROVIDER` is unchanged (`fake | razorpay | disabled`), so a misconfiguration cannot select a gateway that does not exist. The fake gateway covers every flow (orders, refunds, transfers, KYC through signed webhooks; the web checkout's test buttons work for every payment kind).
- **Data.** Migration `0031_paid_seats`: payments `kind`, `holder_user_id`, `claim_token_hash`, `transfer_id`, deposit outcome; refund reasons `RESOLD`, `TRANSFER_VOID`, `DEPOSIT_RETURNED`, `DISPUTE`; payout escrow columns; `ticket_transfers`, `payment_disputes`, `event_deposits`; reliability kind `host_cancel`. Transfers and disputes are exported and anonymised on erasure. New error code `TRANSFER_UNAVAILABLE` (409). Seed: "Pottery masterclass" (`seedhold001`), a finished paid plan whose payout waits on a no-show's dispute.

## D-230 Invite-only means invite-only, gender plans show to everyone, hosts invite right after saving, Crews on the Squad tab

- **What leaked (owner: "I set it as invite only, but everyone can see it and just join it").** Strangers, the host's squad and friends of friends never saw a plan created invite-only. A plan **switched** to invite-only did leak to two groups: (1) anyone who had said **Maybe** or joined the **waitlist** while it was open: `canViewEvent` treated any non-cancelled RSVP as an invite, so they kept it on Explore, the map, search, their calendar feed (as tentative), comments and the plan screen, and `rsvpEligibility` let them **pull up**; (2) anyone opening a **share link made by an attendee** (allowed while the plan was public) or by a co-host who was later removed: the link still recorded them as invited. The feed epoch was also not bumped on a visibility-only edit (no material change), so ranked feeds re-ranked up to 5 minutes later (pages were always re-checked, so nothing was served), and phones kept the plan in persisted Explore lists until they refetched. Production data shows neither leak was used; the owner most likely saw a phone with the plan still cached, or tested from the co-host's or an attendee's phone, which keep it by design.
- **Rule.** On an invite-only plan only an invite, a host role, or a seat (`going`/`checked_in`, or `held` while its payment completes; `keepsInviteOnlySeat`) opens the plan. Switching to invite-only keeps everyone already going (they still cannot invite more people), drops uninvited Maybes and waitlist places (`rsvps` set to `cancelled`, open offers withdrawn), expires share links made by anyone who is not a host at that moment, and emits `event.visibility_changed` (payload: `eventId`, `from`, `to`, `byUserId`, `dropped`; never a location), which bumps the feed epoch like `event.created`. Plot says so when a live plan is switched ("People already going keep their spot…"). +1s and ticket transfers from someone going still count as an invite from them, as before.
- **Removed co-hosts.** They lose host rights at once and keep their seat; share links they made stop working; nothing records them as invited, so if they drop out the plan disappears for them like for anyone else. Personal invites they already sent stand (those people were told).
- **Gender plans.** Women-only and men-only plans show to everyone like public ones: Explore, map, search, the plan screen and the full share page (`publicView`). Joining is unchanged: `rsvpEligibility` answers `WOMEN_ONLY` / `MEN_ONLY` / `VERIFICATION_REQUIRED` before anything else, so pull up, Maybe, the waitlist and offers refuse them; member +1s (`PLUS_ONE_INELIGIBLE`), guest +1s, ticket transfers, co-hosting and +1 claims check `matchesGenderOnly`; join requests are private-plan only. People a gender plan is not for may read its comments but not post (`canComment(…, isFor)`), never see who is going (`guestListVisible`: attendee list, friends going, feed previews) and are not nudged by "3 of your squad are pulling up". The exact spot stays with people going (D-227). The "Women only" filter still narrows Explore. The plan screen shows a "Men only" / "Women only" pill and, instead of Pull up, a disabled "Men only: not open to you" with the reason; an unverified member of that gender also gets "Get verified to join" (`/verification`).
- **Invite right after saving.** Publishing an invite-only or private plan, or switching a live plan to one, opens the invite screen over the plan with `intro` (`invite_only`: "Only people you invite can see and join this plan. Invite them now."; `approval`: anyone can ask, people invited now pull up straight away). "Later" or Back skips it. Flow 04 plots a public plan and is unaffected.
- **App caches.** A plan the API answers 404 for (`useEvent`, prefetches) is pruned from every cached list under `discover`, `events`, `crews` and `proposals` (`forgetPlan`, also the offline-persisted ones), and Explore refetches; saving an edit refreshes Explore too.
- **Squad tab.** The tab row is Squad / Requests / Suggested / Crews; Crews lists your crews inline (the shared `CrewsList`, also used by `/crews`, with Start a crew and Find a crew; scope tabs `crews-scope-*`). Activity moved to the header button (`open-activity`, selected while shown). Flow 09 taps `tab-crews` instead of `open-crews`.
- **Tests.** `plan-visibility.int.test.ts` (Testcontainers) checks a stranger, a squad member of the host and a friend of a friend against an invite-only plan and a plan switched from public (feed, map, search, squad activity and notifications after the worker fan-out, plan and slug links, share page, comments, chat, attendees, calendar feed and `.ics`, pull up / Maybe / guest +1 / join request / waitlist claim / invite links), the kept seats, dropped Maybes and waitlist, expired links and the removed co-host; and a men-only plan for a woman and an unverified man on every surface and join path. No migration.
- **Follow-ups.** The share page names men-only and women-only plans (`PublicEventView.onlyFor`, "Anyone can see this plan. Only verified men can pull up."). Plans the API says are gone for the viewer are remembered in the browse store (`forget`), and an open swipe deck drops them, keeping the card on screen and its position.

## D-231 Real photos, one accent, a shape hierarchy: Explore, Filters, plan cards and buttons stop looking generated

- **Why.** Users said the app "looks like AI slop", Explore and Filters most of all. The tells (checked against the vendored `ui-ux-pro-max` skill and the kill-ai-slop / anti-slop / hallmark references): generated plan art (gradient, a giant outline icon in a glowing circle, bokeh rings, a random lime dot), lime on everything (selected chips, metadata like "Tonight · Free", the bell badge, story +), every control a full pill, a stack of identical sideways carousels, switch rows and bare kilometres in Filters, walls of identical pale-green buttons on the plan screen, and an icon tile on every Plot row. The owner approved fixing all of it.
- **Cover photos.** Thirty licensed Pexels photos (Pexels License, credited in `apps/web/public/covers/CREDITS.md`; Indian settings where possible: biryani, pani puri, cricket in Maharashtra, yoga on an Indian lawn, a photographer on an Indian street, Charminar) are served by the web app at `/covers/<name>.webp` (800 × 600, about 1.2 MB in all; `apps/mobile/scripts/landing-shots/covers.mjs` rebuilds them). The app loads them by URL from `webUrl` (`src/features/events/cover.ts`), never bundled. `packages/shared/src/covers.ts` maps every seeded interest (all 79) to a photo and admin-added ones by kind; `other` has none.
- **API (migration 0032).** `events.cover_photo` (nullable text) holds a host's stock pick. `EventSummary.coverPhoto` is the stock photo to show when there is no upload (the pick, else the category's; none for mystery plans so the photo cannot give the activity away; `stockCover` in `events/cover-photo.ts`, unit-tested), `coverPhotoPicked` says whether the host chose it, `PublicEventView.coverPhoto` feeds the web share page and its JSON-LD image. Create/update take `coverPhoto` (validated against the names); an upload clears it. The dev seed no longer draws covers for plans and crews (they show their category's photo, as real plans do) and seed plan titles now carry the interest they are about.
- **Fallback.** `PlanCover` draws the upload, else the stock photo, else (no photo, or it fails to load) a flat `categoryHues.soft` panel, optionally with the title set in type: no gradient, icon, glow or dots. `PlanArt` and the seed `coverSvg` are gone. Icons' inner dot is now drawn in the icon's own colour app-wide (no lime decoration).
- **Plot cover.** Without an upload the cover step shows the category's photo, preselected ("Suggested for this category"); "Choose another" opens a 3-column grid of nine (own photo first, then the same kind), "Upload your own" keeps the old upload path. Before a category is picked it is a quiet (not dashed) "Add a cover photo" panel.
- **Tokens.** New `selected` / `onSelected` (neutral ink: bone on dark, forest on light) for selected chips, segments, radios and the story +; `badge` / `onBadge` (coral / red) for unread counts. Lime `primary` is kept for one primary action per surface. Radii by role: `chip` 10, `md` 12 (inputs, search, buttons), `lg` 16 (cards, photos), `xl` 22 (sheets, the plan pager frame); `pill` only for avatars, counters and the dock's Plot button. AA pairs are checked in `tokens.test.ts`. Web gets the new colours as CSS variables automatically.
- **Kit.** `Chip`: a 34 pt visible chip with a 10 pt corner inside a 44/48 pt target, one line, optional glyph, neutral selected. `Button`: 12 pt corners, optional `icon`, a `quiet` (text) variant, `ghost` outlined in `inputBorder`, and disabled filled buttons go neutral instead of a murky faded lime. `SegmentedTabs`: 12 pt track, segments sized to their label (no more "Requ…"), neutral selection, badge colour. `TextField hideLabel`, `ListRow stacked` (address under the name), `EmptyState title={null}` (one sentence), `IconButton bare`, `PickList display="chips"` and per-option icons. The dock's active tab is ink; the bell badge, chat unread counts and notification dots use `badge`; the stack header back arrow is ink with no divider, and `BackButton` is the same bare arrow.
- **Explore.** Header: brand and one quiet line with the date and weather (no tagline). Search field and Map are 12 pt rectangles. One chip row: Filters (with a sliders glyph and count) then Anytime / Tonight / Tomorrow / This weekend; the time is set only here. The sheet's filters show under it as removable chips with one "Clear". Content is one vertical list of photo cards; at most two short rows above it (`buildSections`: "Your squad is going", then "Tonight", each needs three plans of its own, at most eight, dropped when the Squad going filter or a time chip already covers it), each with "See all" (turns on that filter) and tiles sized so two fit with a clear peek. The hero carousel and the solo / small / free / near / … rows are gone (their facts stay as muted tags). Empty: one sentence plus "Clear filters" (or Plot when nothing is filtered).
- **Filters.** One chip sheet: Quick filters (Free, Small group, Solo-friendly, Squad going, Women only, Indoors, Step-free), Category (the first twelve with their D-204 glyph, "More" opens the searchable list with glyphs), Distance in words ("Walkable (2 km)", "Nearby (5 km)", "Across town (15 km)", "Whole city", the default), Sort by as chips ("Best match", "Soonest", "Nearest"), and Mood folded behind a disclosure (most people never use it; open when any is set). The primary button counts live: "Show 23 plans" from the feed's own `total` (new `Feed.total`: the snapshot's entries, every one already past `canViewEvent`; null from older servers), "No plans match" at zero. "Clear" resets the sheet and keeps the time chip.
- **Plan cards.** `EventCard`: real photo with title and place on the `media` scrim, one tag (category, or mystery / women-only / curated) and the distance on top; when (ink), going count (muted), friends line; no lime anywhere and no per-card "Pull up" pill. Rail tiles, Plans tiles, search results (now a vertical list), the map preview cards (stock photo thumbnail, ink selection ring) and the plan pager/plan screen all use `PlanCover`. Metadata in muted/ink, never lime.
- **Plan screen buttons.** One primary per state: Pull up (+ Maybe secondary), then "Your check-in code" once you're going (Open chat is secondary). "You're pulling up" is ink heading text. Share / Share as a story / Invite and Icebreakers / Find your group / Newcomers are rows of small icon tiles (`ActionTiles`; a single action becomes one secondary button). Directions and Add to calendar are outlined with icons; "Can't make it", Cancel plan (it opens its own confirmation) and Report are quiet text buttons; Scan and Edit sit side by side.
- **Other screens.** Search: no second "Search" label, type filters are radio chips ("All", not "Anytime"), place rows put the address under the name. Plot: rows lose their icon tiles, the name field is title-size, quick picks wrap (no cut-off "This wee"), date picker selection is ink. Plans tab: a light header (title, "Up for a vote", a + icon) instead of two stacked full-width buttons duplicating the dock. Chats: neutral segments, muted kind tag, red unread counts, ink initials. Squad: "Add" (compact) instead of a two-line "Add to squad" pill, Activity no longer turns lime, "Find friends from contacts" is a quiet link. Profile: photos 4:3 instead of a tall 4:5 block; reliability tiers say "Mostly shows up" / "Still building up" instead of "Hit or miss" / "Flaky" (data unchanged). Notifications: an unread dot instead of a "●" text bullet. Safety: emergency numbers are a plain list with a call glyph. Onboarding interests: grouped chips (same component as Filters), search and testIDs kept. Plan votes: "Tied" when options tie, ink check, neutral bars with the leader in ink.
- **Glyphs (D-146).** New `sliders` and `phone`.
- **Maestro.** `05-discover` no longer asserts the removed carousel and taps `radius-15` (was `radius-25`); every other testID used by the flows is kept (`more-filters`, `toggle-*`, `clear-filters`, `filters-apply`, `when-*`, `discover-chips`, `plot-cta`, `open-proposals`, `tab-crews`, `interest-search`).
- **Not done here.** The light web theme was not restyled beyond the shared tokens; crew detail and the plan-vote screen keep their layout (stacked buttons are now 12 pt rectangles); map pins keep the lime ring for the selected pin (tested map convention).

## D-232 Finishing D-231: Explore's map and dock, a glyph per interest, the crew page, seeds that agree, Indian photos, the light web theme

- **Why.** D-231 left loose ends (its "Not done here"), and the owner added two Explore bugs: Android back on the map closed the app, and the Explore dock button did nothing from the map.
- **Explore back and dock.** While the map shows, a `BackHandler` listener switches to the list and swallows the press; on the list back is the app's own again (it exits from the home tab as before). Every dock press now reaches the tab's screen through a tiny bus (`src/lib/tab-press.ts`: `notifyTabPress` from `DockTabBar`, `useTabPress` in the screen) before React Navigation's `tabPress`: Explore switches the map back to the list, and when the list was already showing it scrolls to the top (the usual re-press). Tabs have no nested stacks (pushed screens cover the dock), so there is nothing to pop.
- **Map.** The selected pin takes the neutral `selected` ring and pointer (ink on light, bone on dark) instead of the lime; it still grows to 44 pt. The preview cards' `PlanCover` thumbnails carry `pin-<slug>-cover` test IDs and Jest proves the category photo (and no photo for mystery plans).
- **Glyphs (D-146).** 29 new single-stroke 24 px glyphs in the house style (1.75 stroke, round caps): chai glass, coffee mug, biryani handi, chaat cone, pan, ice cream, running shoe, bicycle, mountain, racquet, cricket bat and ball, football, yoga pose, dumbbell, game controller, quiz, mic, mic stand, clapperboard, palette, vase, dancer, camera, paw, heart-in-hand, potted plant, theatre mask, monument (two minarets and an arch), laptop. `INTEREST_GLYPHS` in `components/category.ts` maps every seeded interest (all 79, `SEEDED_INTEREST_SLUGS` from shared) to one; `categoryGlyph` falls back to the kind's glyph (D-204) for interests admins add later. Filters chips and the "More" list, `CategoryPill`, map pins and every interest pick list (Plot category, onboarding, profile edit, plan votes; via `interestOptions`) use it. Tests: every seeded slug resolves, the thirty main ones are distinct, unknown slugs fall back.
- **Crew page.** Rebuilt like a plan: a 196 pt photo header (`PlanCover`: the crew's upload, else its category's stock photo, else the flat tint), category pill (or its free-text activity, muted), the name, a two-line description, members and policy as one muted line, the schedule as one compact row with a quiet Edit for admins, one primary action per state (Ask to join for request crews; invite-only crews say "Invite only: a member can add you." with no button; Join crew + quiet Decline for invitees; Crew chat for members) with Share and Invite as small icon tiles beside it, members as an avatar stack with "See all" (the full list with admin role buttons), upcoming and past sessions as rows with the crew's photo, and Leave crew as a quiet text button. `crew-schedule`, `crew-chat`, `crew-join`, `crew-requested`, `crew-leave`, `crew-set-schedule`, `share-crew`, `session-<id>` are kept (Maestro 09 unchanged). Maestro 05 now presses back on the map and asserts the list (`view-switch` reads "Map"), then opens the map again and returns with `dock-discover`. The public crew view gains `coverPhoto` (shared schema, optional; `CrewsService.shareView` reads the interest through `InterestsService`) and the web crew share page shows it.
- **Seeds.** Plan titles, categories and venues now agree: `PLAN_TITLES` carries a venue kind (no karaoke on a football turf), the hood spread is unchanged, the "Pickleball Courts" venue kind is now "Badminton Courts" (the taxonomy has no pickleball), "Sunset frisbee" (no matching interest) became "Old City heritage walk", "Open mic warm-up" "Stand-up open mic", "Startup founders chai" "Startup founders coffee". Paid plans (`PAID_PLANS`) name their interest and a partner venue of the right kind (pottery and stand-up on a rooftop studio, the coffee tasting and board games at the coffee shop, the badminton clinic on the courts; "Sunrise trek to Ananthagiri" and "Biryani trail walk" were replaced because no partner venue fits them), the escrow-review "Pottery masterclass" is pottery (it was chai). Crews and plan votes pick their interest by slug (`seedInterestId`) and crews meet at a fitting venue. `seed.int` checks the pairs. Production bootstrap data is untouched.
- **Photos.** Nine covers swapped for Pexels photos taken in India: chai (clay-cup toast, Agra), café (friends laughing), board games (carrom in a café, cropped to the board with a fixed `south` position), cycling (a misty Indian country road), dance (an Indian wedding party), football (a match on an Indian ground), music jam (a band by a lake, Bhopal), pets (a street dog, Puducherry), running (two friends on a mountain road, MP). All 800 × 600 WebP at quality 72, 23–74 KB; `CREDITS.md` and `covers.mjs` updated (the script gained a per-photo crop position). Kept, for want of a good Indian photo that compresses under ~60 KB or exists on Pexels: trek (Indian group hikes are dense foliage, 130–170 KB), art, badminton, books, climbing, cooking, gaming, live music, meetup, movies, plants, pottery, stand-up, theatre, volunteering.
- **Light web theme.** Tailwind gains `selected` / `on-selected` / `badge` / `on-badge` colours and radius roles (`rounded-chip` 10, `rounded-control` 12, `rounded-card` 16, `rounded-sheet` 22). Every button is a 12 px rectangle (no pills); lime stays only on primary buttons; selected tabs, filter chips, the admin sidebar's current item, sort and status tabs are ink (`bg-selected`); wordmarks, links, status lines and the admin title are ink or muted, never lime text; tags (curated, men/women only, going, spots, price, door status) are 10 px neutral chips; the About page's vision card is ink instead of a lime slab, its labels sentence case, founders' initials neutral; admin cards, tables and notices 16 px, inputs 12 px. Share pages show the photo at 4:3. The landing page has its own stylesheet and is unchanged.

## D-233 "Night Out": the premium pass (neutral near-black, one lime, Inter Tight, real faces, calm motion)

- **Why.** The owner wants the app to feel premium, "like District", not AI-made. A design brief (District, Spotify, CRED, Apple Invites, Airbnb, Luma, Timeleft studied from store screenshots; practitioner "AI slop" lists; Apple HIG / Material dark guidance) proposed three directions; the owner approved Direction A "Night Out": neutral near-black surfaces, photos carry the colour, the lime is a rare brand moment. It also names 30 testable rules (colour, type, imagery, shape, layout, motion, states) that this decision follows.
- **Tokens (`packages/shared/src/tokens.ts`).** Dark surfaces step `#0E0F0E` / `#161816` / `#1F211F` / `#2A2C29` (new `surfaceRaised`, `surfaceHigh`; `surfaceAlt` = raised), edges are a translucent `hairline` (`rgba(255,255,255,0.08)`, 1 px) instead of shadows; text `#ECECE6`, muted `#A4A79F`, new `textFaint` `#878A83` (placeholders and timestamps; the brief's `#7C7F78` failed 4.5:1 on surfaces), `inputBorder` `#6E716A`. New `secondaryFill` / `onSecondary` (chalk with ink on dark, a quiet grey on light), `warning`, and `chrome` (the dock tint: 86 % of the page on dark, 90 % on light, so labels keep AA over a white or black photo). The pink accent is gone (`accent` = info, sky on dark, cyan on light); status colours are softened (mint, amber, coral, sky). The light theme follows the same neutral scale (no lime-tinted surfaces). `tokens.test.ts` adds every new pair, the dock over white/black, surfaces stepping up and staying neutral (no channel more than 3 levels apart), exactly one lime, and the type scale. Story fills are dark photo-adjacent gradients from the category art and three deep solids (names kept, so posted stories keep a background); a test keeps every gradient stop dark.
- **Type.** Scale 34 / 24 / 18 / 15 / 13 / 12 (`display`, `title`, `heading`, `body` and `label`, `overline`, `caption`): screen titles at least twice the body, display tracking -2 %. `display` and `title` are Inter Tight 600/700 (`@expo-google-fonts/inter-tight` 0.4.2), the rest Inter. Telugu and Hindi use Anek Telugu / Anek Devanagari (0.4.1), loaded lazily when that language is in use (`useScriptFonts`, a tiny store re-renders the kit `Text` once loaded), at 1.5x line height and no negative tracking; Anek carries Latin, so names inside a Telugu sentence match. Tab screens, the plan, crew, vote and profile titles are `display`; stack header titles Inter Tight 18. `Text tone="primary"` is ink at 600, never lime running text.
- **Depth and motion.** Flat surfaces with hairlines; no drop shadows on dark (the update banner lost its shadow), no glow (the dock's lime glow is gone). Kit `Pressable` dims to 0.88 and scales to 0.97 over 110 ms (ease-out, no bounce; `usePressScale` matches, `Pop` barely overshoots); Reduce Motion keeps only the dimming. `FadeIn` is opacity-only at 240 ms (no fade-up). Skeletons are layout-matched (the Explore feed skeleton is a 4:5 frame and a line) in `surfaceRaised` with a slow breath; spinners only in buttons and uploads. Looping pulses outside loading are gone (Free now). Haptics (`src/lib/haptics.ts`, `expo-haptics` ~58.0.7): a light tap when Pull up confirms a seat, success on check-in, warning when "Can't make it" is confirmed, and a light tap at the pull-to-refresh threshold; nothing else buzzes.
- **Buttons.** `primary` lime is the one main action per screen, never two side by side; `secondary` is the chalk fill with ink (one per screen: Open chat in the plan's group chat block, Start a crew, Mark all as read, empty-state actions); new `tertiary` (raised surface, hairline) for the rest, and `ghost` now draws the same. Maybe, Directions, Load more, the vote list, Activity and most stacked buttons became tertiary. Disabled buttons use the faint text colour. Chips sit on the raised surface with a hairline; selected chips are chalk. The language picker's current language is chalk (it was a second lime next to Get started).
- **Lime audit.** Lime is left on: the primary button, the dock's Plot button and active-tab bar, the chat Send button, the logo. Removed from: chat bubbles (mine are chalk with ink), poll and challenge bars (ink), badge medals and earned icons (ink on the high surface), star ratings (amber), the streak flame (amber), the recap card (a dark card), the update banner icon, story picker selection, the tour ring, ticket tick (success), switches (success track), refresh spinners and loading indicators (muted), saved-venue and like states (ink, coral heart), host pill in comments, admin progress meters on the web (ink).
- **Photos.** Explore plan cards are 4:5 photos full-bleed in a 16 pt frame (no border), one tag top-left (category glyph and name in its hue on the dark media chip, never a hue fill), the title (Inter Tight 24), when and where on a scrim from clear to 65 % black over the lower 45 %; under the photo, on the page, the friends line, then the count and at most one status. The two rows above the list are 4:5 posters with the title on the photo. After the first two posters the main list switches to a calmer, shorter card so scrolling is not a wall of tall posters. Both options were built and compared side by side: a 16:10 photo card with the title on the scrim (`EventCard layout="wide"`) and a row with a 96 pt square photo beside when, title, place and count (`layout="row"`). The row won: the posters above stay the visual moment, the list below scans like a feed, and twice as many plans fit on a screen. A mystery plan's thumbnail is the slate art with a lock. Photos load over the raised surface. The plan screen's cover is 4:5 without a fake drag handle.
- **Typographic covers.** A plan without a photo (or whose photo fails) shows its category's dark `art` gradient with the title in Inter Tight 700. Mystery plans are the slate art with a small lock, "Mystery plan" at title size, and where and when the spot is revealed (on Explore cards) or the general line (plan screen). The optional film grain was not added: the gradient reads well without it.
- **Dock.** A floating bar 16 pt from the edges, 22 pt corners, over an `expo-blur` (~58.0.5) BlurView under the 86 % `chrome` tint and a hairline (Android blurs on 12+, otherwise the tint alone). Sentence-case 11 pt labels, the active tab in ink with a short lime bar, a 48 pt lime Plot circle inside the bar (no lift, no glow). Tab screens leave room for it through `DockInsetContext` (`src/theme/dock.ts`): `Screen` pads its bottom and drops its bottom safe-area edge, and the map's plan cards sit above it.
- **Layout.** Page gutter 16 (`SCREEN_GUTTER`, rows that run edge to edge use it), section gap 24.
- **Avatars and seeds.** Without a photo, `Avatar` shows two initials (first and last word) in a category hue's light tint on its dark tint, a steady colour per name. The dev seed no longer draws gradient-orb profile pictures (`seed/art.ts` is gone): members #1 to #8 get real portraits (square crops of the Pexels portraits already used for the landing captures, credited in `apps/api/src/seed/faces/CREDITS.md`, 480 px WebP, rebuilt by `apps/api/scripts/seed-faces.mjs`), everyone else shows initials, as a real member without a photo does. `seed.int` checks exactly members #1 to #8 have a photo. Seeded stories use the web app's stock cover photos instead of flat colour fields with a circle.
- **States.** `EmptyState` leads with a 64 pt line glyph (a sprout by default, `icon` to choose), one sentence and one chalk action; error and offline states use the plug and leaf glyphs.
- **Plan screen.** The plan's name at display size, then when (heading), place, count, a tertiary Directions button; the pinned footer is lime Pull up with a tertiary Maybe; once going, "Your check-in code" is the one lime action and Open chat the chalk one inside the Group chat card. The SOS block ("Feeling unsafe?") is its own card; the got-home switch uses the success track.
- **Share card (OG image, `apps/web/lib/og-card.tsx`).** The plan's cover (its upload, else its stock photo; none for mystery plans) full-bleed under a scrim, the title, the date and area, and a small lime wordmark bottom left; without a photo the category's art gradient. Images are passed as JPEG bytes: the renderer refuses local addresses and cannot decode WebP (what uploads and stock covers are), so the web app converts with `sharp` (now a web dependency, pinned to the API's 0.35.5). The site card is the dark page with chalk type and the lime only in the wordmark.
- **Web.** Tailwind gains `surface-raised`, `surface-high`, `hairline`, `faint`, `secondary`, `on-secondary`, `success`, `warning`, `danger`; primary buttons are semibold; admin table headers and sidebar group titles are sentence case (no tracked caps). The landing page's tokens move to the same neutral ink (no forest cast) in light and dark, and its headings to Inter Tight 700 (was Hepta Slab); the lime stays its one sticker per surface.
- **Emails (`apps/api/src/common/email/branded.ts`).** Colours come from the shared palette: near-black header and footer, chalk wordmark, a white card, the lime only on the one button (12 px corners, no pill) and the wordmark's dot; the code block is chalk on ink, its label sentence case.
- **Maestro.** No test ID changed; flows are unchanged.
- **Not done here.** The glossy-3D and photo-object category tiles District uses were not attempted (the brief advises against a half-done 3D set). Shared-element cover transitions from card to plan were not built. The web app's own pages beyond tokens, buttons and labels (admin layout, share pages) keep their D-232 layout.

## D-234 Night Out, part two: the dock's blur back (safely), card-to-plan motion, share cards in our type, Next 16.4.6, the web pages relaid

- **Why.** D-233 left four things open (its "Not done here", plus the blur it had to pull in c62cbbd because over-the-air updates reach store builds without expo-blur), the share cards set their titles in Satori's default font with very wide word spacing, and `next build` warned that Next 16.4.3 had a known vulnerability.
- **Dock blur, over-the-air safe.** `hasNativeView(module, view)` (`src/lib/native-modules.ts`) asks the native view registry (`globalThis.expo.getViewConfig`, what `requireNativeView` itself reads) whether this build ships a view, and falls back to `hasNativeModule` when that API is missing. expo-blur 58 registers the module `ExpoBlur` with the view `ExpoBlurView` (iOS `BlurViewModule.swift`, Android `BlurModule.kt`, JS `requireNativeView('ExpoBlur', 'ExpoBlurView')`). The dock's `DockBackdrop` renders the BlurView (intensity 40, dark or light tint) under the 86 % `chrome` tint only on iOS builds that have the view, and loads `expo-blur` lazily (`require` on first use) so an older build never touches it. Android keeps the tint alone: expo-blur 58 only blurs there with a `blurTarget` wrapping the content behind, which the tab navigator doesn't give us, and without one it falls back to no blur. Jest: the blur under the tint when the view is there, the tint alone (dock still works) when it isn't, and `hasNativeView` against a stub registry (yes, no, throws). No native module was added.
- **Card-to-plan transition.** Reanimated 4.7.1 keeps shared element transitions behind the static `ENABLE_SHARED_ELEMENT_TRANSITIONS` flag (experimental, off), so they were not used. Instead: tapping a plan card anywhere (`openPlan`: Explore posters, rows and rails, Plans tiles, search results, crews, weekend picks, profile) arms `coverEntrance` for that plan; the plan screen pushes with a 240 ms native cross-fade (`animation: 'fade'`, `animationDuration: motion.normal`), and the plan's cover (pager card or single plan) takes the arming once and settles from 0.94 scale and 40 % opacity to full over 240 ms with the press ease (no overshoot) (`CoverEnter`, kit motion). Deep links, notifications and swiping to the next plan show the cover at once; a tap whose screen never showed the cover expires after 4 s. Reduce Motion keeps the cross-fade only (no scale). Jest: arming once per tap, other plans and stale taps not animating, the start values, Reduce Motion, and the plan screen consuming it.
- **Share card type.** `ogCard` (and the site card) pass `fonts` to `ImageResponse`: Inter Tight 700 for the title and wordmark, Inter 400/600 for the rest, Latin and Latin Extended WOFF files from `@fontsource/inter` and `@fontsource/inter-tight` 5.3.0 (OFL, pinned exactly, licences in the packages; 5.3.1 was a day old). They are web runtime dependencies, so `pnpm deploy --prod` puts them in the production image's `node_modules`, and `cardFonts()` reads them with `fs` through `createRequire(...).resolve` at request time (like `sharp`, never bundled under a hashed name), once per process; a missing file only drops that face. Titles track -2 % of their size. `ogCard` is async now. Checked on a `pnpm deploy --prod --legacy` output with `.next` and `public` copied in (as the Dockerfile does): plan cards stay JPEG (36-89 KB), the rest PNG (61-73 KB).
- **Next.js.** 16.4.3 → 16.4.6 (and `@next/eslint-plugin-next` with it), the latest patch of the pinned minor, outside every advisory range (all `>=16.x <=16.4.4`, fixed in 16.4.5): GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385, GHSA-rhh4-g77r-r9qj, GHSA-vvgp-ww4w-46vf (all moderate; npm bulk advisory IDs 1247486, 1247712, 1248078, 1248080, 1248083, 1248084, 1248085). 16.5.x was not taken: a new minor, 16.5.1 published the same day. `next build` no longer prints the notice. No other dependency changed.
- **Web type.** The root layout loads Inter and Inter Tight through the landing page's `next/font` faces (self-hosted, so the CSP holds); Tailwind gets `font-sans` (Inter) and `font-display` (Inter Tight).
- **Public pages.** One shell (`components/public/PublicShell.tsx`): the ink wordmark, a 16 px-gutter column, 24 px between sections. Plan and crew share pages open with the cover as a hero (`CoverHero`): the photo full-bleed in a 16 px frame, a scrim from clear to 85 % black over the lower 70 %, the title on it in Inter Tight 700 (34/44 px, -2 %); without a photo (mystery, invite-only teaser) the slate art gradient. The title block sits in normal flow, so with 200 % text the hero grows instead of clipping. Then calm meta rows (When, Where; muted label, ink value, hairlines) in one card, "Hosted by" and the facts as neutral chips, the description, and one lime "Open in TouchGrass" with the stores as quiet buttons under it. Profiles are a centred card with the photo or two initials. The +1 claim, checkout (the amount in display type in its own card; test-bank buttons: success lime, failure quiet) and door list (hairline cards, a mono code field, ink "In" chips) use the same shell, as does the 404. About: display type for the title and section heads, 16 px cards with hairlines, tabular goal numbers, quiet language chips.
- **Admin console.** Page titles Inter Tight 28 px, section titles 18 px; tables 14 px with compact rows, sentence-case 12 px headers, hairline row rules, a quiet hover, and cells that wrap between words (the site-wide `overflow-wrap: anywhere` was splitting "Hyderabad" and "Published" mid-word); cards on hairlines; big numbers in display type, tabular. The sidebar is narrower and denser (36 px rows on desktop, 44 on phones), the current section ink. `filterButton` (ink) submits filters, so the lime `primaryButton` is the one main action ("Create a curated plan", Save); `secondaryButton` is the raised quiet button. Chart bars and meters are ink and faint grey instead of lime and sky (dashboard, waitlist, analytics), the network graph's team nodes ink. The sign-in form sits in a card.
- **Kept.** Every e2e test ID and assertion; the share page's h1 is still the plan title (the og:title test). Axe (WCAG 2.1 AA) stays clean on every page the specs audit.
- **Not done here.** Android blur (needs a `BlurTargetView` around tab content); a true shared-element transition (waiting for Reanimated to make it stable); Telugu and Devanagari faces on the share cards (Latin subsets only, as before); admin pages beyond the shared CSS, shell and charts keep their markup.

## D-235 Android dock blur, Telugu and Devanagari on share cards, shared elements checked

- **Why.** D-234 left three things open: Android drew the dock with the tint alone, share cards had only Latin faces (a Telugu or Hindi plan, crew or member name came out in Satori's fallback or as boxes), and the shared-element transition was waiting on Reanimated.
- **Android dock blur (`components/DockGlass.tsx`).** expo-blur 58 (58.0.6 installed) blurs on Android only what a `BlurTargetView` wraps, through `<BlurView blurTarget={ref} blurMethod=…>` (`BlurViewProps.blurTarget: RefObject<ComponentRef<typeof View> | null>`, Android only; native module `ExpoBlur` with the views `ExpoBlurView` and `ExpoBlurTargetView`, `BlurModule.kt`). The target must not contain the BlurView (Dimezis BlurView 3.1 draws the target into the blur), and the tab navigator renders the dock beside the scenes, so the tabs layout passes `screenLayout` (supported by expo-router 58's `Tabs`) that wraps each tab scene in its own `DockBlurTarget` (page-coloured, `flex: 1`); each target registers its node by route key in a tiny store, and the dock points its BlurView at the focused tab's node (a new ref object per node, which is what makes expo-blur's `componentDidUpdate` re-point the native blur). `dockBlurMode()` decides once: `'ios'` when the build has `ExpoBlurView` (iOS unchanged: no wrapper, no target), `'android'` only when it has both `ExpoBlurView` and `ExpoBlurTargetView` (`hasNativeView`), otherwise null: no wrapper at all (scenes render exactly as before) and the tint alone. expo-blur is still `require`d lazily after the check. Until the focused tab's target has mounted, the dock shows the tint alone (no flash of an unconfigured blur).
- **blurMethod: `dimezisBlurViewSdk31Plus`.** It blurs on Android 12+ (API 31) with `RenderEffect` on the GPU and falls back to the tint below; `dimezisBlurView` would also blur on Android 8–11 but through the slow software path, re-blurring a full-width strip on every scroll frame, and `none` is the old tint. Cost on 12+: the target is recorded once more per frame it changes and a 64 pt strip is blurred (radius 40/4 = 10 px), the same as any system blur; only the focused tab's target is blurred, inactive tabs are detached by react-native-screens as before. The 86 % `chrome` tint stays on top, so label contrast does not depend on the blur.
- **What the wrapper does not break.** Gestures: expo-blur 57.0.1 fixed gesture-handler treating views under a `BlurTargetView` as detached (`indexOfChild` proxy). Screen transitions: 58.0.0 fixed content inside a target vanishing during react-native-screens exit animations (`startViewTransition` proxy). Keyboard: `useKeyboardLift` measures in the window (`measureInWindow`), which the full-size wrapper at the scene's origin does not change. The first-launch tour (`DockGuide`) sits outside the navigator and measures the dock's buttons, which are outside the targets. iOS never gets the wrapper.
- **Jest (`__tests__/dock-blur.test.tsx`).** The tabs layout under a navigator double that renders the focused scene through `screenLayout`: on Android with both views the scene sits inside `dock-blur-target` and the dock's BlurView gets `blurTarget.current` equal to that node and `blurMethod` `dimezisBlurViewSdk31Plus`; without the views no wrapper and the tint alone (dock and Plot still there); with only `ExpoBlurView` the same; iOS keeps the blur without a target or wrapper; targets unregister on unmount. The `expo-blur` mock gains `BlurTargetView`. No native module was added.
- **Telugu and Devanagari on share cards (`apps/web/lib/og-card.tsx`, `lib/card-scripts.ts`).** Anek Telugu and Anek Devanagari (the app's Indian faces, D-233) from `@fontsource/anek-telugu` and `@fontsource/anek-devanagari` 5.3.0 (pinned exactly, OFL, licences in the packages; 5.3.1 is four days old), 400 and 700, each script's subset plus Anek's Latin and Latin Extended so a Latin word in a Telugu title matches it. Only loaded when the title or subtitle has a character in U+0C00–U+0C7F or U+0900–U+097F (`scriptsIn`); all-Latin cards are unchanged. **Satori does not shape text**: with the fonts passed to `ImageResponse` it falls back per glyph, but Telugu conjuncts come apart (ద్ + ద) and Devanagari vowel signs land after their consonant (क्षत्रयि for क्षत्रिय), checked on a render. So a line with either script is set by libvips' text engine inside `sharp` (Pango with HarfBuzz and FriBidi, already in sharp 0.35.5's prebuilt libvips; no new native dependency) and placed on the card as an image at its pixel size, wrapped at word boundaries to the 1056 px text column, same colours and sizes (title 60/76 px Bold, subtitle 32 px Regular), no negative tracking. The FreeType in that libvips does not read WOFF, so each needed WOFF is read from node_modules at request time (as before) and unwrapped to TTF (`woffToSfnt`, the W3C WOFF 1.0 table layout, tested) into `$TMPDIR/touchgrass-card-fonts`, then registered once per process through a one-character render (libvips keeps every `fontfile` it has loaded). The Anek faces are also passed to `ImageResponse`, so if sharp or a font is missing the line still draws (unshaped) instead of boxes. Text is clipped by grapheme (`Intl.Segmenter`), not code unit, so a syllable is never cut from its vowel sign; Pango markup is escaped.
- **Checked** on a `pnpm --filter @touchgrass/web deploy --prod --legacy` output with `.next` and `public` copied in, `NODE_ENV=production next start`, against the e2e API with Telugu and Hindi titles set: plan cards (Telugu, Hindi, Latin+Telugu+Hindi mixed, a long Telugu title wrapping to three lines) stay JPEG at 60-129 KB, the Telugu crew and Hindi profile cards PNG at 66-70 KB; conjuncts and vowel signs correct (క్లబ్, పార్కులో, क्षत्रिय, बोल्डरिंग). Warm render cost over a Latin card about 60-140 ms (fonts registered once; a first Indian card in a process adds the TTF writes). Also run with no system fonts (`FONTCONFIG_FILE` pointing nowhere, as in the bookworm-slim image, which has no fontconfig setup): byte-identical card; fontconfig prints "Cannot load default config file" once to stderr, harmless. Vitest `card-scripts.test.ts`: block edges and neighbours (Bengali, Kannada), shaping decision, grapheme clipping, markup escaping, WOFF unwrapping.
- **Shared-element transitions: not enabled.** Reanimated 4.7.1 gates them behind the static feature flag `ENABLE_SHARED_ELEMENT_TRANSITIONS` (default `false` in `src/featureFlags/staticFlags.json`). Static flags are compiled into the native library: Gradle (`getReanimatedStaticFeatureFlags` in `android/build.gradle.kts`) and CocoaPods (`reanimated_utils.rb`, `-DREANIMATED_FEATURE_FLAGS`) read `"reanimated": { "staticFeatureFlags": { … } }` from the app's `package.json` at build time; the C++ side (`ReanimatedModuleProxy.cpp`, `SharedTransitions.cpp`) checks it with `if constexpr`, and the JS side (`AnimatedComponent._configureSharedTransition`) reads it back from the native module. So an over-the-air update cannot turn it on, and a JS-only change would silently do nothing on store builds. The flag is still experimental (off by default; it cannot be combined with `USE_LEGACY_LAYOUT_ANIMATIONS_PROXY`), and it drives the transition from react-native-screens' native-stack `onTransitionProgress`, so the plan screen's current `animation: 'fade'` push (D-234) would need re-checking with it. To try it with the next native build: add `"reanimated": { "staticFeatureFlags": { "ENABLE_SHARED_ELEMENT_TRANSITIONS": true } }` to `apps/mobile/package.json`, put `sharedTransitionTag={`cover-${id}`}` on the card cover and the plan cover, keep `CoverEnter` as the fallback for builds without it (the JS can read the flag through Reanimated's `getStaticFeatureFlag`), and test pushes, back swipes, the plan pager, Reduce Motion and Android predictive back on both platforms before shipping. Risk until then: experimental native code in every layout animation's commit path, on a store build.
- **Not done here.** Shared elements (above). The Android blur was verified by tests and against expo-blur's sources, not on a device: the next Android build should be checked on Android 12+ (blur), 11 (tint) and with the tour, keyboard and a pushed plan.

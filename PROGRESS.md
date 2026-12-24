# Senzo — progress

Updated after every task. Status: ✅ done · 🟡 in progress · ⬜ not started · ⛔ blocked

Last updated: 25 Dec 2026

## Phases

| Phase | Weeks | Status |
| --- | --- | --- |
| 0 · Setup and decisions | 0–1 | 🟡 |
| 1 · Foundation (monorepo, schemas, API skeleton, DB, CI) | 1–3 | 🟡 |
| 2 · Core domain (quotes, booking state machine, ledger, Razorpay, timers) | 3–6 | 🟡 |
| 3 · One booking end to end (guest + chef happy path) | 5–10 | ⬜ |
| 4 · Breadth (chat, calls, menu requests, cancel, reports, notifications, earnings) | 10–13 | ⬜ |
| 5 · Web + admin | 11–14 | ⬜ |
| 6 · Beta hardening | 15–18 | ⬜ |

## Phase 0 · Setup and decisions

- ✅ Repo created at `D:\Project\senzo`, starter pack copied, `git init`
- ✅ First commit `9768640` (author `Maharshsoni7`, repo-local git config)
- ✅ Pushed to GitHub: https://github.com/Maharshsoni7/senzo (`main`)
- ✅ Cloudflare: `wrangler login` done; D1 `senzo-dev` (APAC) created, both migrations + demo seed applied; Worker `senzo-api` deployed with secrets → https://senzo-api.senzo-api.workers.dev (health, quotes, availability, OTP login checked live)
- ⬜ Expo sign-in (EAS)
- ⬜ Decide open questions Q1–Q7 (`docs/business-rules.md`) — Q2, Q3 needed before Phase 2
- ⬜ Decide payout model: Razorpay Route only vs RazorpayX Payouts (P1; blocks chef payouts only, guest payment is built)
- 🟡 Razorpay test keys: set as dev Worker secrets on 25 Dec, but Razorpay rejects the pair (401 on `/orders`); needs a fresh matching test pair. Webhook in the Razorpay dashboard (`https://senzo-api.senzo-api.workers.dev/webhooks/razorpay`, events payment.captured/failed, refund.processed/failed) not yet confirmed. Keys never go in `.dev.vars.example` (committed); local values go in `.dev.vars`
- ⬜ Paperwork: Razorpay Route approval, MSG91 DLT, KYC provider, Exotel, trademark, domains

## Phase 1 · Foundation

- ✅ Scaffold monorepo (pnpm 12 + Turborepo, hoisted node_modules): `apps/{api,guest,chef}`, `packages/{config,schemas,ui}`
- ✅ Guest (Senzo) and chef (Senzo Partner) Expo SDK 58 shells: Expo Router, brand icons, theme from `design/tokens.json`; Android bundle builds
- ✅ `packages/schemas`: money helpers (`percentOf`, `formatINR`), error codes + Problem schema, all enums (`enums.ts`)
- ✅ API skeleton: Hono + zod-openapi, problem+json errors, `/v1/health`, `/openapi.json` · redacting logger (`src/lib/log.ts`) · idempotency middleware (`src/middleware/idempotency.ts`)
- ✅ `packages/api-client`: OpenAPI exported from route code → orval typed fetch client (`requestOtp`, `verifyOtp`…) + `configureApiClient` / `ApiError` with stable codes; CI fails if it's stale
- ✅ API tests run in workerd via `@cloudflare/vitest-plugin` (renamed from vitest-pool-workers) with local D1 + migrations
- ✅ Drizzle schema for all 63 tables in `docs/data-model.md` (`apps/api/src/db/schema/`) + migration `0000_init`; enum CHECKs, `one_booking_per_slot` partial index, ledger non-zero check — tested
- ✅ Seed data from the mockups in `apps/api/seed/`: 8 live chefs (Ananya Mehta with 3 menus + full Gujarati Classic courses/options/add-ons), guests Rahul Desai & Krupa Shah, bookings SZ-1042 (paid out, ₹200 tip) and SZ-1048 (requested), FIRSTFEAST promo, platform ledger accounts. `pnpm --filter api db:seed:local`
- ⬜ `chef_search` FTS5 table (hand-written migration, with the search module)
- ✅ Auth (`apps/api/src/modules/auth`): `POST /v1/auth/otp/request|verify|refresh|logout`, Turnstile check, 30 s cooldown + 4 sends/hour per phone, 5 tries then lock, HMAC-hashed codes, 15-min JWT + 30-day rotating refresh, reuse ⇒ all sessions revoked, `requireAuth` middleware. Smoke-tested on `wrangler dev`
- ⬜ MSG91 sender (needs auth key + DLT templates); until then non-prod uses `DEV_FIXED_OTP`, prod refuses to send
- ⬜ Per-IP / per-device OTP limits (Durable Object rate limiter)
- ⬜ Consent + 18+ confirmation (`PATCH /v1/me`, E1)
- ✅ CI (GitHub Actions `.github/workflows/ci.yml`): typecheck, lint, test, migration drift, API-client drift — first run green
- ⬜ Bundle IDs / EAS project (needs domain decision)
- ⬜ `apps/web`, `apps/admin` (Phase 5)
- ✅ `CLAUDE.md` → Commands updated to real scripts

## Phase 2 · Core domain

- ✅ Price engine `apps/api/src/modules/quotes/engine.ts` (bands, upgrades, add-ons, grocery saving, Jain auto-swap, no-oven alternative, induction, chef minimum, promo, fees) + `POST /v1/quotes`; fee constants in `apps/api/src/config/fees.ts`
- ✅ `bookings.platform_fee_gst_paise` (migration 0001) — Q2 default deducts 18% GST on the fee from the chef
- ✅ Cancellation policy `modules/bookings/policy.ts` (48 h / 24 h windows, Q3 fee rule, Q4 chef-cancel credit, promo never refunded as cash, card/wallet split, one free reschedule ≥ 48 h); rates in `src/config/policy.ts`; slot times in `src/lib/time.ts`
- ✅ Ledger `modules/ledger`: pure line builders (capture, cancellation, tip, payout) that must sum to zero + `ledgerTxn()` returning inserts for the caller's batch; tested across promo/wallet/window combinations. Partial-refund GST treatment → CA (Q6)
- ✅ Booking state machine: `modules/bookings/machine.ts` (pure transition table + guards: allergy ack, on-my-way ≤ 4 h, no-show after 30 min, done before finish) and `transition()` — booking update + booking_events + outbox + caller's ledger rows in one batch; a changes() guard rolls back racing writes (STATE_CONFLICT); slot clash → SLOT_TAKEN
- ✅ Checkout soft lock: `SlotLock` Durable Object per chef + date + slot (`src/durable/slot-lock.ts`), 10 min, holder can extend/release, alarm clears it
- ✅ Timers: `BookingTimers` Workflow per booking (`src/workflows/booking-timers.ts`), steps in `modules/bookings/timers.ts`: checkout expiry 10 min (+ lock release) → accept deadline 2 h → reminders 24 h / 2 h (outbox `booking.reminder`; skipped if > 15 min overdue) → possible no-show 30 min after arrival → auto-complete 2 h after "done" → payout release 24 h after completion. Every step re-reads the booking and no-ops if it moved on
- ✅ Fees (D24): ₹10 platform fee per side, GST included; guest pays Razorpay's charge as "Payment processing" (grossed up, whole rupees)
- ✅ Create booking + Razorpay order + signature verify + `/webhooks/razorpay` (`modules/payments`, `src/vendors/razorpay.ts`); paid = signature **and** captured webhook; capture + gateway-fee ledger lines; starts and signals the timer Workflow; fake Razorpay on the dev API until keys exist
- ✅ Late capture after checkout expiry → automatic refund
- ✅ Refunds through Razorpay for guest cancel, chef decline and the 2 h accept timeout (ledger + `refunds` row in the transition batch, idempotent send, cron retry)
- ⬜ Refunds for no-show, chef cancel after accepting (no route yet), disputes; chef transfers and payouts (P1)
- ✅ Availability (G08): `GET /v1/chefs/:chefId/availability?month=` — weekly `cooking_days` + one-off `availability` overrides + active bookings and in-progress checkouts; past slots and non-live chefs off. `POST /v1/quotes` with date+slot returns SLOT_TAKEN / SLOT_UNAVAILABLE. Seed: Ananya Thu–Sun (C10)

## Phase 3 · Guest app (API first)

- ✅ Discovery API: `GET /v1/chefs` (rail + search: area radius, text + synonyms, Jain/NOG, cuisine, group size, date+slot; ranked by distance, rating, acceptance, reply time), `/v1/chefs/:slug` (verified proofs only), `/:id/menus`, `/:id/reviews` (paged, "Rahul D.")
- ⬜ FTS5 search index, `addressId` filter (ChefFig look from the API: done, ef736b5)
- ✅ Guest app slice 1–4: UI kit (`packages/ui`: theme + Archivo/Plex Mono, Text, Button, Chip, Card, states, icons, ChefFig), session in SecureStore with shared refresh, TanStack Query cache (MMKV; memory in Expo Go), i18n en (+ gu/hi copies listed in `_todo`), screens G01–G08 + G22 on the live API, booking draft shared G22 → G08; Android bundle builds; 14 jest-expo tests
- ✅ G11 + G12: `GET /v1/bookings?scope=upcoming|past` and `GET /v1/bookings/:id` (`modules/bookings/{routes,service,repo,otp}.ts`), guest-only; start/finish codes derived from `OTP_PEPPER` so they can be shown while `job_otps` keeps only a hash. App: My bookings (FlashList, coming up + past) and Live booking (progress, ETA, OTP, details, price), polling every 30 s while live. Seed: Rahul gets SZ-1051 (confirmed, 19 Dec) and SZ-1050 (declined, 13 Dec)
- ⬜ `/ws/bookings/:id` live socket (replaces polling)
- ✅ Chef job API (`modules/partner-bookings`, `requireChef`): requests / upcoming / past, detail with address unlock window, accept (allergy tick, live chef), decline, on my way, start (code + one location read, distance stored), done (finish code + Workflow signal), finish. Wrong codes count immediately, 5th locks. Start-code window provisional (1 h before arrival → 1 h after serving). Seed: SZ-1052 request from Krupa to Ananya (20 Dec lunch)
- ✅ Chef app (Senzo Partner) slice 1: same setup as guest (session, query cache, API client, i18n, jest), screens C11 login, C04 home, C05 request + allergy tick, C13 on my way (ETA, Open in Maps, no map), C06 start code keypad + one location read (`expo-location`), C07 cooking timer, C08 finish code + receipt; job screens open from cache offline; 9 jest tests. G11/G12 restyled to their mockups; `Ticket` added to `packages/ui`
- ✅ Door log + no-show (C14)
- ⬜ Chef earnings summary on C04
- ⬜ Turnstile widget in the app (dev API accepts any token)
- ✅ KitchenBg (full + header strip) and DishArt ported from the mockups into `packages/ui` (`useKitchenScale()` maps mockup y-coordinates to the screen); applied to G02, G03, G04, G07, G11, G12, G22 and C04–C08. `dishArtFor()` picks plate + colour from the dish name until the API has artwork
- ✅ Chef look: `chefs.figure` (migration 0002, expand only), seeded from the mockups with a back-fill for existing rows, returned on cards, profile and guest bookings; apps use `lookOf()`
- ⬜ Chef preview sheet (G04) — tried and removed at the founder's request (22 Nov 2026); "View & book" opens the profile
- ⬜ Gujarati and Hindi translations (`apps/guest/src/i18n/{gu,hi}.json` → `_todo`; run `node src/i18n/sync-locales.mjs` after adding English keys)

## Screens (all 46 mockup screens + web)

API: ✅ ready · 🟡 partly · ⬜ not built. 💳 = needs payments (built last). Last column tracks the app UI.

### Guest app — Senzo (24)

| ID | Screen | Phase | API | UI |
| --- | --- | --- | --- | --- |
| G01 | Welcome | 3 | — | ✅ |
| G02 | Login (phone) | 3 | ✅ otp/request | ✅ |
| G03 | Verify OTP | 3 | ✅ otp/verify | ✅ |
| G04 | Home · chef rail | 3 | ✅ GET /chefs | ✅ |
| G05 | Search | 3 | ✅ GET /chefs?q= | ✅ |
| G06 | Filters | 3 | ✅ GET /chefs (rule, cuisine, guests, date+slot) | ✅ |
| G07 | Chef profile | 3 | ✅ /chefs/:slug, /menus, /reviews | ✅ |
| G22 | Menu detail · Jain, add-ons, groceries | 3 | ✅ POST /quotes | ✅ |
| G08 | Check availability | 3 | ✅ /availability, /quotes | ✅ |
| G09 | Checkout & pay | last | ✅ POST /bookings, payment/verify, webhook | ✅ (Razorpay SDK needs a dev build; Expo Go pays through the dev endpoint) |
| G10 | Booked + start OTP | last | ✅ GET /bookings/:id/payment | ✅ waiting-for-chef timeline (start code shows on G12 once accepted) |
| G11 | My bookings | 3 | ✅ GET /bookings | ✅ Rate link on unrated finished jobs (chat, change, report, invoice links wait for those screens) |
| G12 | Live booking + finish OTP | 3 | ✅ GET /bookings/:id · WS ⬜ (polls 30 s) | ✅ (report, chat, call, rate & tip links wait) |
| G13 | Rate & tip (tip 💳) | 4 | ✅ review · tip ⬜ 💳 | ✅ rating (tip row waits for payments) |
| G14 | Account + allergies | 4 | ✅ /me, food-profile (wallet entries ⬜) | ✅ (payments, favourites, invoices, help, chef mode wait) |
| G15 | Chat + proposed menu | 4 | ✅ /threads (polling; WS, photos, menu cards ⬜) | ✅ guest + chef (shared ChatView) |
| G16 | Cancel / reschedule | 4 | ✅ cancellation-quote, cancel (Razorpay refund), reschedule + chef accept/decline | ✅ both tabs; chef card on C13, "New time asked" on C04 |
| G17 | Chef declined · refunded | 4 | ✅ decline + timeout refund in full; similar-chefs suggestion ⬜ | ⬜ |
| G18 | Add address (no map) | 4 | ✅ /places, /me/addresses (dev stand-in until a Places key) | ✅ |
| G19 | Report a problem + SOS | 4 | ✅ reports (SR- ticket → disputed), sos | ✅ (photos, "Call support", emergency contact ⬜) |
| G20 | Notifications | 4 | ✅ /me/notifications (cron from the outbox; push ⬜) | ✅ bell + dot on G04 |
| G21 | Invoice 💳 | last | ⬜ | ⬜ |
| G23 | Plan my event · get menus | 4 | ✅ POST / GET /menu-requests | ✅ (free-text occasion; weekly meal prep ⬜) |
| G24 | Menus from 3 chefs | 4 | ✅ /menu-requests/:id · book 💳 | ✅ (book waits for payments, chat for G15) |

### Chef app — Senzo Partner (22)

| ID | Screen | Phase | API | UI |
| --- | --- | --- | --- | --- |
| C11 | Chef login | 3 | ✅ otp/* | ✅ |
| C01 | Onboarding · profile | 3 | ✅ /partner/onboarding, /partner/profile | ✅ |
| C02 | KYC & bank (bank 💳) | 3 | ⬜ /partner/kyc, bank | ⬜ |
| C03 | Specialties & price | 3 | ✅ /partner/dishes (+ photos), price, cooking-days, go-live | ✅ |
| C04 | Chef home | 3 | ✅ /partner/bookings?scope= (earnings summary ⬜) | ✅ |
| C05 | Booking request + allergy check | 3 | ✅ /partner/bookings/:id, accept, decline | ✅ |
| C13 | I'm on my way (no map) | 3 | ✅ on-my-way | ✅ |
| C06 | Arrive · start OTP | 3 | ✅ start (code + one location read) | ✅ |
| C07 | Cooking in progress | 3 | ✅ done | ✅ |
| C08 | Finish OTP · payout | 3 | ✅ finish (payout release: timers) | ✅ |
| C09 | Earnings & withdraw 💳 | last | 🟡 ledger built | ⬜ |
| C10 | Availability calendar | 4 | ✅ GET / PUT /partner/availability | ✅ |
| C12 | Edit profile + bank (bank 💳) | 4 | ⬜ | ⬜ |
| C14 | Guest not responding | 4 | ✅ door-log, no-show (refund 💳) | ✅ (calls wait for Exotel) |
| C15 | Rate the guest | 4 | ✅ rate-guest | ✅ |
| C16 | Past jobs | 4 | ✅ /partner/bookings?scope=past&outcome=, /partner/me | ✅ |
| C17 | Payout failed 💳 | last | ⬜ | ⬜ |
| C18 | Tax statements 💳 | last | ⬜ | ⬜ |
| C19 | Pause / delete account | 4 | ✅ pause, resume, deletion check, delete | ✅ Settings (from C04) |
| C20 | Set menus | 4 | ✅ GET / POST / PUT /partner/menus | ✅ list + editor (per-option extras and oven need ⬜) |
| C21 | Reply to menu request | 4 | ✅ /partner/menu-requests, earnings, proposals | ✅ list + reply |
| C22 | Experience & proof | 4 | ⬜ | ⬜ |

### Web and admin (Phase 5)

| Screen | API | UI |
| --- | --- | --- |
| Main · browse & book chefs (web) | ✅ discovery; booking 💳 | ⬜ |
| ChefSignup (web) | ⬜ uploads | ⬜ |
| Admin panel (no mockup yet) | ⬜ | ⬜ |

## Open decisions

| # | Question | Status |
| --- | --- | --- |
| Q1–Q7 | See `docs/business-rules.md` | 🟡 defaults in use (D21), final answers pending; Q2/Q6 need a CA |
| Q8 | GST on ₹149 fee: ₹27 (mockups, rounded) vs ₹26.82 (exact) | 🟡 default: round to rupee, as mockups; confirm with CA |
| Q10 | GST on the guest's payment-processing line (D24) | 🟡 default: GST-inclusive pass-through; confirm with CA |
| Q9 | Guest cancels a request the chef has not accepted yet: same 48 h / 24 h windows (built), or always a full refund? | 🟡 built with the same windows as everything else; founder to confirm |
| P1 | Payouts: Route settlement vs RazorpayX ("Withdraw now", 11 AM daily) | ⬜ open: guest payment built without it (24 Dec 2026); blocks transfers, payouts, C09/C17 |
| P2 | Workers Paid plan ($5/mo) from staging on (10 ms CPU limit on free) | ⬜ open |
| P3 | Admin panel design (no mockup) | ⬜ open |
| P4 | **Photo storage: R2 is planned but not in use** (D22). Photos are in Workers KV until a card is added to the Cloudflare account. To switch: (1) add a card, enable R2; (2) `wrangler r2 bucket create senzo-media-dev`; (3) run a one-off copy of every KV key to R2 (same keys) **before** binding, or old photos go missing; (4) add `r2_buckets: [{ binding: "MEDIA", bucket_name: "senzo-media-dev" }]` and deploy; (5) remove `MEDIA_KV` once checked. Do it before KV nears 1 GB or 1k uploads a day, and before staging/production | ⏸ waiting on a card |

## Log

- **21 Nov 2026** — Read starter pack; plan agreed; repo created at `D:\Project\senzo`; progress file added.
- **21 Nov 2026** — Monorepo scaffolded. Versions: Expo 58.0.26, RN 0.88.1, React 19.3, TypeScript 6.0 (Expo's pin, used repo-wide), Hono 4.13, zod 4.6, Vitest 4.1 (pool-workers needs ^4.1), Wrangler 4.166. Checks: typecheck, lint, 10 tests pass; `wrangler dev` serves `/v1/health`; guest Android bundle exports.
- **21 Nov 2026** — Q1–Q7 defaults adopted provisionally (D21). Database schema (63 tables, migration `0000_init`, applied locally), redacting logger, Idempotency-Key middleware. Vitest moved to 5.1 now that `@cloudflare/vitest-plugin` supports it. Schema changes vs `docs/data-model.md` recorded there: `idempotency_keys` gained request_hash/status_code/content_type; `ledger_accounts.owner_id` is `''` for platform accounts. 25 tests pass.
- **21 Nov 2026** — Seed data from mockups (GST rounding logged as Q8). Phone OTP auth with rotating refresh tokens; `.dev.vars.example` added. 59 tests pass.
- **21 Nov 2026** — CI on GitHub Actions (green). Typed API client generated from OpenAPI with orval. 61 tests pass. Phase 1 foundation done except the items still open above.
- **22 Nov 2026** — Payments deferred to the end (founder). Checkout soft lock (Durable Object) + per-booking timer Workflow; G08 availability. Cloudflare connected: cloud D1 `senzo-dev` migrated and seeded, API live on workers.dev.
- **22 Nov 2026** — G11 My bookings + G12 Live booking: guest bookings list/detail API with derived job OTPs (documented in `docs/api.md`), two screens, demo bookings for Rahul in the seed. The mockup's "arrived" step is folded into "on the way" (no server signal); copy for the finish code says the chef is paid 24 h later (G13 gap).
- **22 Nov 2026** — Chef job API (C04–C08, C13, C16 data). Workflow signal helpers moved to `modules/bookings/signals.ts` so routes don't import `cloudflare:workers`. 363 API tests pass.
- **22 Nov 2026** — Senzo Partner job screens (C11, C04, C05, C13, C06, C07, C08) on the chef API; partner summary gained `menuTotalPaise` and `feesPaise` for the receipts. G11/G12 rebuilt against their mockups. Mockup parts left out until their APIs exist: online toggle, earnings, menu requests (C04), guest rating (C05), call and "running late" (C13), checklist (C07), tip, bank and rate guest (C08).
- **22 Nov 2026** — Design pass against the rendered mockups (the `.dc.html` runtime isn't in the repo, so they were rendered with a throwaway script): kitchen backdrop and dish art ported, G04/G07/G12 staged on the mockup's coordinates (chefs stand on the counter line), header strips on list and job screens, G22 dish cards. Still off-mockup: chef looks (need `figure` from the API), G04 notifications badge and booking pill, G07 favourites and bottom "Check availability" bar.
- **5 Dec 2026** — Seed ids are fresh ULIDs on every run (`seed/ids.ts` `makeIds()`), no more name ids like `chef_ananya`. The seed now wipes every table first (FKs deferred), so `db:seed:local` and the `db:seed:sql` file reset the database. Tests read ids from `seed()`'s result. 364 API tests pass.
- **6 Dec 2026** — Cloud `senzo-dev`: migration 0002 (chef figure) applied and the DB re-seeded with ULID ids. Worker redeployed, so the API now returns chef `figure`.
- **6 Dec 2026** — C16 Past jobs (Senzo Partner), opened from a "Past jobs" button on C04. API: list items gained `tipPaise`, `guestStars` and `outcome`; `outcome=` filter on past jobs; `earningsPaise` now follows the outcome (cancellation policy for guest cancels, 50% for a guest no-show, 0 for declines and chef cancels) via `chefEarningsPaise()`; new `GET /partner/me` for the chef's name, look and stats. Left out of the mockup notes: "waited 30 min" and "cancelled N days before" (need C14 and a cancel-lead field). 375 API and 12 chef tests pass.
- **6 Dec 2026** — C04 header shows the chef's first name and own look from `GET /partner/me`; falls back to "Chef" and a generic look while it loads or fails. Calendar button, online toggle and earnings strip still wait for C10, C19 and C09.
- **6 Dec 2026** — Chef onboarding in Senzo Partner: C01 (name + ChefFig look; first save creates a `draft` chef) and C03 (up to 6 signature dishes, price per guest kept as a "Signature" set menu with one band, cooking days, Go live). A number with no chef profile now lands on C01 instead of "not a partner". Go-live needs a look, 3 dishes, a price and a day; it sends the chef to ops review (`in_review`), straight to `live` on the dev API. Steps read "1 of 2", "2 of 2" until C02 (KYC + bank) exists. Not yet: dish photos (uploads), C20 set-menu link, admin approval screen. Dish sheet is a plain Modal and forms use state + shared zod schemas (react-hook-form and bottom-sheet aren't installed in the chef app).
- **6 Dec 2026** — G14 Account (name, phone, wallet, allergies & food rules, saved addresses, log out) with a food-profile editor, a saved-addresses list and G18 Add address (no map: Places search or one location read, then flat, floor, building, gate, landmark, label). API: `/me`, `/me/food-profile`, `/me/addresses`, `/places/*`. Flat/floor and gate notes are AES-GCM encrypted under `FIELD_ENC_KEY`; chefs see them decrypted only while the address is unlocked (C13 shows gate notes). Places runs on a fixed dev list until `GOOGLE_PLACES_KEY` is set. Outside the service area shows "not in <city> yet" with no Notify button (no waitlist yet).
- **6 Dec 2026** — C10 availability calendar in Senzo Partner, opened from a calendar button on C04: month grid (this month + 2), tap a day to switch it off or on, booked and past days locked, this month's bookings listed below. API: `GET\/PUT \/partner\/availability`; switching a usual day off on opens lunch and dinner. Per-slot editing (e.g. only lunch off) isn't in the mockup and isn't built.
- **6 Dec 2026** — Photo uploads: `POST /v1/uploads` streams a checked JPEG/PNG/WebP (≤ 2 MB) into R2 (`senzo-media-dev`, binding `MEDIA`) through the Worker, `GET /v1/media/…` serves public kinds. C03 dish sheet picks a photo, shrinks it to a 1600 px JPEG on the phone and uploads it; dish cards and G07 show it (DishArt as fallback). Replacing or removing a photo deletes the old file. On the dev API new and edited dishes are approved at once (no admin yet); production keeps them `pending`. R2 must be enabled on the Cloudflare account before deploy.
- **6 Dec 2026** — R2 needs a card on the Cloudflare account, so photos now go to **Workers KV** (`MEDIA_KV`, namespace `senzo-media-dev`) behind `src/lib/media.ts`, which uses R2 instead as soon as a `MEDIA` bucket is bound (D22). Same upload API, limits and app code. KV free-plan limits: 1 GB, 100k reads and 1k writes (uploads + deletes) a day; a new photo can take up to ~60 s to appear in other regions. Switch plan: P4 under Open decisions.
- **6 Dec 2026** — Rate & review: G13 (guest rates the chef from G12 once the job is finished; review shows on G07 and moves the chef's average) and C15 (chef rates the guest privately from C08: stars, 7 tags, private note, "don't match me again"). Migration 0003 adds a unique index so each booking gets one review per side. Shared `StarRating` in `packages/ui`. Not yet: the G13 tip row (payments), a "Rate" chip on G11 past items (summary has no review flag), and enforcing `doNotMatch` (needs G23 matching and checkout).
- **9 Dec 2026** — G11 past bookings show "Rate" instead of "Book again" until the guest rates the job; booking summaries gained `reviewed` (the guest's own review only). The detail query aliases the flag because D1 keys `db.batch()` columns by name and a bare `reviews.id` shifted the address fields. Senzo Partner login/verify use a fixed `partnerLook` instead of hashing the old `chef_ananya` id.
- **9 Dec 2026** — C14 Guest not responding (Senzo Partner), opened from "Guest not answering?" on C06. API: `POST /partner/bookings/:id/door-log` records the first "I'm at the door" with one location read (start-code window only; repeats keep the first time); `POST /…/no-show` needs that log and 30 min since the later of the arrival time and the door log, then goes through `transition()`. The detail carries `atDoorAt` and `noShowFrom` so the countdown matches the server. Chef sees the 50% no-show fee via `chefEarningsPaise()`. Not yet: the guest refund and ledger lines (payments), calls and "Call support" (Exotel), the system no-show flag opening C14, and guest disputes within 24 h.
- **9 Dec 2026** — G20 Notifications. A cron trigger every minute (`* * * * *`, founder's choice over a Queue for now) turns new `outbox_events` into `in_app` notifications and marks the events published in the same batch; inserts go 8 rows per statement because D1 allows 100 bound parameters. Guest: confirmed, declined, cancelled by the chef, on the way, finish code ready, rate prompt, no-show, 24 h / 2 h reminders. Chef rows (new request, guest cancelled, reminders) are written too but have no screen yet. API `GET /me/notifications` + `POST /me/notifications/read`; G20 lists today/earlier with unread dots and "Mark all read"; G04 gets a bell with an unread dot (polls every minute). Not yet: push (FCM/APNs via a Queue), SMS fallback, Gujarati/Hindi server copy (`users.lang`), a chef inbox.
- **9 Dec 2026** — G16 cancel (guest). API: `GET /bookings/:id/cancellation-quote` and `POST /bookings/:id/cancel` (first route using the Idempotency-Key middleware); both use the one `cancellationOutcome()` policy. App: "Cancel booking" link on G12 while waiting or booked → G16 with the policy rows ("you are here"), paid / fee / you get back, reason chips, and a done state. The key is the booking id + a per-visit timestamp, so a retry after a lost response replays. Not yet: reschedule (needs the chef to accept the new time), the refund and ledger lines (payments), Q9 (cancelling an unaccepted request). Cloud cron checked: the waiting outbox event became a "Booking confirmed" notification.
- **9 Dec 2026** — G16 reschedule. Migration 0004 adds `reschedule_requests` (expand only; founder chose a request table on the same booking). Guest asks for one of the chef's open days/slots; the chef has 2 h to accept or keep the original (a late answer is refused and the request reads `expired`). Accepting is a new `rescheduled` event (confirmed → confirmed, chef only) through `transition()`: date, slot, `rescheduled_from` and the start-code window change in one batch, and the slot index still catches a clash. Chef sees a card on C13 and "New time asked" on C04 (no chef push yet). Notifications: request to the chef, accepted/declined to the guest. Not yet: chef push for the request, Workflow timers following the new date (they aren't started at checkout yet either).
- **9 Dec 2026** — G19 Report a problem + SOS (guest). API `POST /bookings/:id/reports` (category + details → `SR-` ticket, booking → `disputed` via `transition()`, open while the job runs and 24 h after) and `POST /bookings/:id/sos` (location optional). App: "Report a problem" link on G12 while cooking and after; G19 with the hold warning, categories, details and the ticket screen; an SOS button (Call 112 / Alert Senzo support, location only if allowed) on G12 while the chef is on the way or cooking, and on G19. The chef gets a "reported a problem, payment on hold" notification. The mockup's "Chef late / no-show" category isn't in the `reports.category` CHECK, so it's left out. Not yet: photos (`report` upload kind), "Call support" (needs a support line), emergency contact, the admin side to resolve reports and act on `sos.raised`.
- **9 Dec 2026** — C20 Set menus (Senzo Partner), from a "Set menus" button on C04. API `GET/POST/PUT /partner/menus`: the whole menu is saved at once, existing course/option/add-on ids are kept (a guest's G22 picks and quotes keep working after an edit, tested), band/minimum/grocery/Jain rules live in the shared `MenuBody` schema so the app and API agree. App: menu list (LIVE/HIDDEN, dishes, "from" price) and an editor: name, courses with dishes picked from the chef's own list and a Jain flag per dish, price bands with steppers and "you earn" from the server, minimum (₹500 steps), grocery saving, add-ons, Jain/NOG and "show on my profile". Not yet: per-option extra price and oven needs in the app (kept as saved), menu order, deleting a menu, meal-prep menus.
- **9 Dec 2026** — Menu requests (G23, G24, C21). Guest describes the event (occasion is free text, founder's call: no fixed list), guests, date and slot, cuisines, food rule, budget tier, must-haves, groceries and address; up to 20 chefs that discovery would show for that address are invited, chefs see only the area. The chef starts from a set menu, adds specialties, sets a price with gross/fee/earnings from the server and a budget-fit hint, adds a helper and a note; proposals hold 24 h, the request closes at 3 or after 6 h (Q5 default). G24 lists the menus with price, total and hold; "Book this menu" waits for payments. Entry points: "Ask chefs to make it" on G04's empty state and "Plan an event" on G14; chef: "Menu requests" on C04. Notifications: invited chefs and the guest. Not yet: booking a proposal (payments), chat about a proposal (G15), weekly meal prep, proposal withdraw.
- **10 Dec 2026** — G15 chat, polling first (founder's choice; Durable Object sockets later). API `/threads`: one thread per booking (open once accepted, until 24 h after the job) and one per menu proposal (migration 0005, unique indexes). Phone numbers are masked before saving; UPI ids and cash talk return warnings shown to the sender. Paging and polling go by `rowid`: a full-suite run caught that two messages in the same millisecond get ULIDs in random order, which would have made polling skip messages. Apps: shared `ChatView` in `packages/ui` (FlashList); guest opens chat from G12 (booked through finished) and from each G24 proposal, chef from C13 and from a sent proposal on C21; the open chat refreshes every 5 s. Not yet: Durable Object socket, photos, proposed-menu cards (accepting changes the price → payments), unread chat badges, chat push.
- **10 Dec 2026** — C19 Settings (Senzo Partner), from a "Settings" button on C04: take a break (1 week, 2 weeks, until turned on; hidden from guests, accepted jobs stay; the cron ends timed breaks) and delete account (blocked by upcoming jobs or unpaid earnings, needs DELETE typed; erases name, email and phone, takes menus offline, removes photos, signs out every device; bookings and ledger stay). Not yet: edit profile & bank (C12), tax statements (C18), guest-side DPDP export/delete (`/me/data-export`, `DELETE /me`).
- **24 Dec 2026** — Fees switched to D24: ₹10 per booking from the guest and ₹10 per accepted booking from the chef, both GST included, replacing ₹149 + GST and 15% + GST; the guest also pays Razorpay's ~2.36% as "Payment processing", computed on the server and rounded up to the rupee (6 × ₹1,800 → guest ₹11,072, chef ₹10,790). Full refunds return the processing fee, half refunds keep it (Q3). Migration 0006 (expand only): `bookings.processing_fee_paise`, `payments.signature_verified_at`, `payments.gateway_fee_paise`. Seeded bookings keep the old amounts.
- **24 Dec 2026** — Guest payment: `POST /bookings` (re-prices, soft lock, Razorpay order, booking + items + payment in one batch, starts the timer Workflow), `payment/verify`, `GET /bookings/:id/payment`, `/webhooks/razorpay` (signature, once per event id, trimmed copy without phone/email, handled inline: no Queue yet). Paid needs both halves in either order; the second runs `transition(payment_captured)` with capture + gateway-fee ledger lines. Late captures are refunded. No keys yet, so the dev API fakes Razorpay and `POST /dev/razorpay/orders/:id/pay` stands in for the SDK. Guest app: G08 Continue → G09 checkout (address, promo, server price, Pay) → G10 timeline; `react-native-razorpay` installed (dev build only, loaded lazily). Also fixed a date-bound test (SZ-1052 address unlock). Local smoke run blocked: the local `.dev.vars` Turnstile secret is rejected by Cloudflare (`invalid-input-secret`). 513 API, 48 guest and 40 chef tests pass.
- **24 Dec 2026** — Cloud `senzo-dev`: migration 0006 applied and the Worker redeployed (fake Razorpay, no keys yet). Smoke run on the live dev API: quote ₹11,072 (₹10,800 + ₹10 + ₹262), checkout SZ-1053 for Rahul with Ananya on 9 Jan dinner, idempotent replay, webhook alone left it unpaid, verify moved it to `requested`, Ananya sees it with ₹10,790 earnings. SZ-1053 stays in the dev DB until the next re-seed.
- **25 Dec 2026** — Refunds: guest cancel, chef decline and the accept timeout now refund paid bookings. `refundStatements()` builds the policy's ledger lines, a pending `refunds` row and wallet entries for the same batch as the transition; `sendRefund()` calls Razorpay with the row id as `X-Refund-Idempotency`, and the minute cron retries rows Razorpay hasn't taken. Late-capture refunds use the same path. `refund.failed` webhook marks the row failed and logs it (an admin view is still needed). Policy fix: a decline or timeout after the slot start still refunds in full (only guest cancels close then). Unpaid seeded bookings cancel with no money moves. Not yet: no-show refund, chef cancel route, G17 screen.
- **25 Dec 2026** — Refunds deployed to the dev Worker (version `5540cb86`, no migration). Smoke on the live dev API: SZ-1054 paid ₹11,072, cancelled more than 48 h ahead, full refund row with a Razorpay id, payment `refunded`, 10 ledger rows summing to 0. SZ-1055 was then booked and paid from the guest app in simulated mode (stays `requested`). SZ-1053, SZ-1054 and SZ-1055 stay in the dev DB until the next re-seed.
- **25 Dec 2026** — Leak: Razorpay test key id and secret typed into `apps/api/.dev.vars.example` were pushed to the public repo in the refunds commit; the commit was amended and force-pushed (`9e798e4` → `f8b3457`), no branch contains them. The founder is to regenerate the test keys. From now on every commit and push is confirmed with the founder first.
- **25 Dec 2026** — Razorpay test keys set as dev Worker secrets, so the dev API now creates real Razorpay orders and the simulated pay endpoint is off (Expo Go and the web preview can't complete a payment). Every Pay since gets 401 from Razorpay → 502 in the app: the key id and secret don't match as a pair. Next: (1) regenerate a test pair and set both again with `npx wrangler secret put` (no spaces); (2) confirm the webhook in the dashboard; (3) web checkout via Razorpay `checkout.js` for the web preview, or a dev build on a phone (`npx expo run:android`); (4) show "Payments are unavailable right now" instead of "Check your connection" for provider errors; (5) a test card payment + refund visible in the Razorpay dashboard. Open: `.dev.vars.example` was added to `.gitignore`, which has no effect on a tracked file; choose between resetting it to placeholders (keys only in `.dev.vars`) or untracking it.

# Senzo — API list (Hono on Cloudflare Workers)

All routes are under `/v1`, JSON, defined with zod via `@hono/zod-openapi`. The OpenAPI spec is generated from the code and the typed client (`packages/api-client`, orval) from the spec — **the code is the contract**; this file is the plan. Screen IDs show who calls each route.

## Conventions

- **Auth:** `Authorization: Bearer <access token>` (15 min). Refresh with the rotating refresh token. Partner routes need a user with a chef profile; admin routes sit behind Cloudflare Access and check the admin role.
- **Idempotency:** `Idempotency-Key: <uuid>` is required on every POST that creates money movement or a booking (`/bookings`, `/bookings/:id/cancel`, `/tips`, `/partner/payouts/withdraw`, admin refunds). Same key + same body ⇒ same response for 24 h.
- **Errors:** `application/problem+json` — `{ "type", "title", "status", "code", "detail", "fields"? }`. `code` is a stable string such as `SLOT_TAKEN`, `BELOW_CHEF_MINIMUM`, `OTP_INVALID`, `OTP_LOCKED`, `OUTSIDE_SERVICE_AREA`, `POLICY_WINDOW_CLOSED`.
- **Lists:** cursor pagination — `?cursor=&limit=` (max 50) → `{ items, nextCursor }`.
- **Money:** integers in paise; the client formats ₹. Times: ISO 8601 UTC strings.
- **Rate limits:** OTP routes per phone, device and IP; Turnstile token required on `/auth/otp/request`.
- **Never trust the app for prices:** clients send selections; the server computes every amount.

## Auth (G02, G03, C11)

| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| POST | `/auth/otp/request` | phone, turnstileToken, channel (`sms`,`voice`) | `{ retryAfterSec }` |
| POST | `/auth/otp/verify` | phone, code, device {platform, app, pushToken?} | tokens + `{ isNewUser, roles }` |
| POST | `/auth/refresh` | refreshToken | new token pair (old one revoked) |
| POST | `/auth/logout` | — | 204 |

Built (`apps/api/src/modules/auth`). Errors: `TURNSTILE_FAILED` 403 · `RATE_LIMITED` 429 with `Retry-After` (30 s between sends, first send + 3 resends per rolling hour per phone) · `OTP_INVALID` 422 (wrong or expired; `detail` says tries left) · `OTP_LOCKED` 423 after 5 wrong tries · `SESSION_REVOKED` 401 when an already-rotated refresh token is used (every session of that user is revoked). Access token: HS256 JWT, 15 min, claims `sub` (user id) and `sid` (session id). A new partner-app user gets no role until chef onboarding. Per-IP and per-device limits wait for the Durable Object rate limiter.

## Me (G14, G18, G20)

| Method | Path | Notes |
| --- | --- | --- |
| GET / PATCH | `/me` | GET: name, phone, wallet balance, address count, food profile; PATCH: name (G14). **Built** (email, language, age confirmation later) |
| PUT | `/me/food-profile` | allergies (≤ 10, lower-cased), Jain count, no onion-garlic, notes; read it from `GET /me`. **Built** |
| GET / POST / DELETE | `/me/addresses[/:id]` | POST takes a Places `placeId` (+ `session`) or `lat`/`lng`, plus flat, floor, building, gate, landmark, label. `line1` = building + landmark; flat+floor and gate are AES-GCM encrypted (`FIELD_ENC_KEY`). Outside every live area → `OUTSIDE_SERVICE_AREA` 422. First address is the default. DELETE is 409 while an open booking uses it. **Built** (PATCH later) |
| GET | `/places/autocomplete?q=&session=` | Proxy to Google Places (key never in the app); without `GOOGLE_PLACES_KEY` non-production uses a fixed list of Ahmedabad places (+ Sanand, Gandhinagar outside). **Built** |
| GET | `/places/reverse?lat=&lng=` | Address at a point, for "use my current location". **Built** |
| GET | `/places/:placeId?session=` | Area, city, pincode, coordinates and `serviceArea` (null when we don't cook there). **Built** |
| GET | `/me/wallet` | balance + entries |
| GET / PUT | `/me/favourites` | |
| POST | `/me/devices` | push token |
| GET | `/me/notifications` · POST `/me/notifications/read` | G20 |
| POST | `/me/data-export` · DELETE `/me` | DPDP access and erasure |

`/me/notifications` is built (`modules/notifications`): newest first, cursor = last id, `limit` ≤ 50, and every page carries the `unread` count; `POST /me/notifications/read` with `ids` marks those (another user's ids are ignored), with no ids marks all, and returns `{ unread }`. Rows come from a cron trigger every minute (`scheduled` in `src/index.ts`) that reads up to 50 unpublished `outbox_events`, writes `in_app` notifications for the guest or chef (copy in `notifications/copy.ts`, English only for now, never containing a code) and marks the events published in the same batch. Push and SMS will go out through a Queue.

## Discovery (G04, G07, G08, G22)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/chefs` | `lat,lng` or `addressId`, `date?`, `slot?`, `guests?`, `q?`, `rule?` (jain, nog), `cuisine?`, cursor → rail cards (name, cuisine, from-price, rating, distance, figure) |
| GET | `/chefs/:slug` | Profile, proofs (verified only), cuisines, occasions, capacity, reviews summary |
| GET | `/chefs/:id/menus` | Set menus with bands, courses, options, add-ons, flags |
| GET | `/chefs/:id/reviews` | cursor |
| GET | `/chefs/:id/availability?month=YYYY-MM` | per day: lunch/dinner/late = open/booked/off |

All five are **built** (`modules/discovery`, `modules/availability`). Cards, the profile and guest bookings carry `figure` (the ChefFig look, or `null`; apps fall back to a look derived from the chef id). Not yet: `addressId` (needs saved addresses) and the FTS5 search index — search is a substring match over name, headline, cuisines and approved dish names plus `search_synonyms`, fine at beta scale. `rule` takes `jain` or `no_onion_garlic`. Ranking weights live in `src/config/ranking.ts`.
| POST | `/quotes` | `{ menuId, guests, foodRule, options[], addons[], groceriesBy, kitchen{gas,oven,…}, date, slot, promo? }` → full price breakdown, warnings (no oven, below minimum) — used by G22, G08, G09. **Built**: public; `bookable: false` below the chef minimum (still 200); warnings `JAIN_SWAPPED`, `NO_OVEN_ALTERNATIVE`, `INDUCTION_ADDED`, `BELOW_CHEF_MINIMUM`; errors `GUESTS_OUT_OF_RANGE`, `FOOD_RULE_UNAVAILABLE`, `PROMO_INVALID`. Chef earnings aren't returned. Availability (date/slot) isn't checked yet |

## Bookings — guest (G09–G13, G16, G17, G19, G21)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/bookings` | quote input + date + slot + addressId; **Idempotency-Key**; takes the soft lock; creates Razorpay order → `{ bookingId, code, razorpayOrderId, amountPaise, keyId, fake, expiresAt }`. **Built** (below) |
| POST | `/bookings/:id/payment/verify` | `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature` from the SDK; final state still waits for the webhook. **Built** |
| GET | `/bookings/:id/payment` | `{ bookingId, state, paid }`; G10 polls it (the booking list and detail hide checkouts). **Built** |
| POST | `/dev/razorpay/orders/:orderId/pay` | Development API without Razorpay keys only (404 otherwise): returns what the SDK would and sends the signed `payment.captured` webhook through the real handler |
| GET | `/bookings?scope=upcoming\|past` | G11. **Built** (below) |
| GET | `/bookings/:id` | Full booking incl. start/finish OTP for the guest when due. **Built** (below) |
| GET | `/bookings/:id/cancellation-quote` | Refund amount by policy for "now" |
| POST | `/bookings/:id/cancel` | reason; **Idempotency-Key** |
| POST | `/bookings/:id/reschedule` | new date + slot (once, ≥ 48 h before) |

Checkout is built (`modules/payments`, vendor `src/vendors/razorpay.ts`). `POST /bookings` re-prices with the quote engine (any amount in the body is ignored), checks the address is the guest's, the promo is live and unused by this guest, the group meets the chef minimum (422 `BELOW_CHEF_MINIMUM`) and the slot is open (`SLOT_TAKEN` / `SLOT_UNAVAILABLE`), takes the 10-min `SlotLock` (409 `SLOT_LOCKED` if another checkout holds it), creates the Razorpay order for `totalPaise`, then writes the booking (`payment_pending`, price snapshot, next `SZ-` code), items, `payments` row, first booking event and promo redemption in one batch, and starts the timer Workflow. The booking becomes `requested` only when both halves are in, in either order: `payment/verify` checks the SDK signature (HMAC of `order_id|payment_id`, 400 `PAYMENT_SIGNATURE_INVALID`) and the captured webhook sets the payment `captured` with Razorpay's fee. The second half runs `transition(payment_captured)` with the capture + gateway-fee ledger lines in the same batch, signals the Workflow and releases the lock. Chef transfers wait for P1. Without `RAZORPAY_KEY_ID` / `_SECRET` / `_WEBHOOK_SECRET`, non-production runs a fake Razorpay (`order_fake_…`, test secrets in `FAKE_KEYS`); production refuses to take payments.

`cancellation-quote` and `cancel` are built (guest-only, `requested` or `confirmed`). Both call `cancellationOutcome()` in `bookings/policy.ts`, so the quote shown is the refund given; the quote also returns `fullRefundUntil` and `halfRefundUntil` for the G16 policy rows. `cancel` needs `Idempotency-Key` (same key + body replays the response for 24 h, a different body is 422), goes through `transition()` and returns `{ booking, refund }`. After the slot has started both return 409 `POLICY_WINDOW_CLOSED`. For a paid booking the same batch writes the policy's ledger lines (`cancellationLines`), a `refunds` row for the card part and any wallet entries, then the refund goes to Razorpay with the row id as `X-Refund-Idempotency`; if Razorpay is down the cancel still succeeds and the minute cron resends rows without a Razorpay id. Chef decline and the 2 h accept timeout refund in full the same way (`modules/payments/refunds.ts`); `refund.processed` / `refund.failed` webhooks set the row's status. `reschedule` (body `{ date, slot }`) is built: only `confirmed` bookings, free once (`rescheduled_from` is null) and at least 48 h before the current slot, a different future slot the chef is free for (`assertSlotOpen`), and no other request waiting. It stores a `reschedule_requests` row that the chef must answer within 2 h; the booking keeps its time until then. The detail carries `canReschedule` and `reschedule: { date, slot, status, expiresAt } | null`, where status is `pending`, `accepted`, `declined` or `expired` (2 h passed).
| POST | `/bookings/:id/reports` | category, details, photo upload keys → `SR-` ticket; freezes payout |
| POST | `/bookings/:id/sos` | lat, lng |

`reports` and `sos` are built (`modules/reports`, guest-only for now). A report needs `category` (`food`, `hygiene`, `damage`, `cash_request`, `safety`, `other`) and optional `details`; it is allowed while the job runs and up to 24 h after completion or a no-show, goes through `transition()` to `disputed` (which stops auto-complete and payout release) and stores a `reports` row with the next `SR-` number (from SR-2001) in the same batch. Returns `201 { code, booking }`; a second report on the same booking is 409. SOS takes an optional `lat`/`lng` (it must work without location), is allowed while `confirmed`, `in_progress`, `completed` or `disputed`, writes `sos_events` and an outbox `sos.raised` row. Not yet: photo keys (needs a `report` upload kind), chef-side reports, the support/admin side, the emergency contact.
| POST | `/bookings/:id/review` | G13: `{ stars, text? }` from the booking's guest once it's `completed`/`paid_out`; one per booking (409). Public; updates the chef's `rating_avg`/`rating_count` in the same batch. Booking detail carries `myReview`. **Built** |
| POST | `/bookings/:id/tip` | amount → Razorpay order for the tip; **Idempotency-Key** |
| GET | `/bookings/:id/invoices` | signed links (G21) |
| POST | `/uploads?kind=dish` | Raw JPEG / PNG / WebP body (≤ 2 MB, magic bytes checked) stored through the Worker (R2 target; Workers KV for now, D22), with no presigned URLs and no storage keys in the app. Returns `{ key }` (`dish/<userId>/<ulid>.jpg`). Hidden from OpenAPI; apps call `uploadPhoto` in `@senzo/api-client`. **Built** (report, chat, proof kinds later) |
| GET | `/media/<key>` | Public kinds only (`dish/…`), `Cache-Control: immutable`; private kinds will live in a separate bucket. **Built** |

`GET /bookings` and `GET /bookings/:id` are built (`modules/bookings/{routes,service,repo}.ts`), guest-only: another guest's booking is 404, and checkouts (`payment_pending`, `expired`) are hidden. `upcoming` = `requested`, `confirmed`, `in_progress`, plus `declined`/`cancelled` until their slot time passes (G11 shows "not accepted · refunded"), soonest first; `past` = the rest, most recent first. `otp: { kind, code } | null` is the start code while `confirmed` and the finish code while `in_progress` + `awaiting_finish`. Job codes are `HMAC(OTP_PEPPER, bookingId + kind)` → 4 digits, so the guest can see them while `job_otps` stores only a hash; the start/finish routes verify by re-deriving. The detail adds the guest's own address (label, line1, area), dishes, price breakdown, and ETA + `onTheWayAt` while the chef is on the way. Until `/ws/bookings/:id` exists the app polls.

## Menu requests (G23, G24)

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/menu-requests` | occasion, guests or visits/week, date, slot, cuisines, rule, budget tier, must-haves, groceries, addressId → `{ code, matchedChefs }` |
| GET | `/menu-requests/:id` | request + proposals (max 3) with hold times |
| POST | `/proposals/:id/book` | Turns a proposal into a booking (same flow as `POST /bookings`) |

`/menu-requests` (create, list, get) and `/partner/menu-requests` (list, get, `earnings`, `proposals`) are built (`modules/menu-requests`). Create checks the address is the guest's and the date is from tomorrow, invites up to 20 chefs that discovery would show for that address, food rule, group size and slot (`request_invites`), gives the next `REQ-` number (from REQ-201) and sets the reply deadline to 6 h (Q5 default); `occasion` is free text. Chefs see the area and the guest's short name, never the address or number; `earnings?pricePerGuestPaise=` returns gross, fee and earnings so the app never computes money. A chef sends one proposal (name + their own dish ids → snapshot, price per guest, helper, note), held 24 h; the request closes at 3 proposals, and reads `expired` after the window with none. Notifications: invited chefs on `request.created`, the guest on `proposal.sent`. `POST /proposals/:id/book` waits for payments; weekly meal prep is not built.

## Chat and calls (G15, G12)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/threads/:id/messages` | cursor |
| POST | `/threads/:id/messages` | text / photo key; server scans for phone, UPI, "cash" |
| POST | `/threads/:id/menu-cards/:msgId/accept` | Guest accepts a proposed menu → locks it on the booking |
| WS | `/ws/threads/:id` · `/ws/bookings/:id` | Durable Object sockets (chat; live booking status, ETA) |

`POST /threads` (open or reopen by `bookingId` or `proposalId`), `GET /threads/:id/messages[?after=]` and `POST /threads/:id/messages` are built (`modules/chat`; migration 0005 makes one thread per booking and per proposal). A booking chat opens once the chef has accepted and takes messages until 24 h after the job; a proposal chat until the requested slot. Only the guest and the chef can read it (404 otherwise). Phone numbers are masked before saving; UPI ids and cash talk are saved as is and returned as `warnings`. Messages page and poll in insert order (`rowid`, since ULIDs made in the same millisecond can sort out of order); reading marks the other side's messages read. The apps poll while a chat is open; the Durable Object socket, photos and menu cards (accept → lock the menu, which changes the price) come later.
| POST | `/bookings/:id/calls` | Starts an Exotel masked call (24 h before → 24 h after) |

## Partner app — chefs (`/partner`, C01–C22)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/partner/onboarding` | C01, C03: chef (null before C01), signature dishes, price, earn per guest, cooking days, `missing` steps. **Built** |
| PUT | `/partner/profile` | C01: `{ displayName, figure }`; first save creates the `draft` chef. **Built** (C12 fields later) |
| POST | `/partner/kyc/:kind` | `aadhaar` → provider session URL (DigiLocker), `pan`, `liveness`, `background` (C02) |
| POST | `/partner/bank` | holder, IFSC, account → penny-drop; pauses payouts 24 h on change (C12) |
| POST / PATCH / DELETE | `/partner/dishes[/:id]` | C03 signature dishes: up to 6, `pending` review. **Built** |
| PUT | `/partner/price` | C03 price per guest → the chef's "Signature" set menu, one band 2..max guests; returns `earnPerGuestPaise`. **Built** |
| PUT | `/partner/cooking-days` | C03 `{ weekdays }` (0 = Sunday), lunch + dinner. **Built** |
| GET / POST / PUT | `/partner/menus[/:id]` | bands, courses, options, add-ons, minimum, grocery saving, Jain toggle, live (C20) · **built** |

`/partner/menus` is built (`modules/partner-menus`, event menus only). `PUT` takes the whole menu (`MenuBody` in `packages/schemas/src/menus.ts`): bands, courses with options (dish from the chef's own list, `extraPaise`, `jainFlag`, oven need), add-ons, minimum (₹500 steps), grocery saving, Jain/NOG, live. It replaces the children in one batch but keeps every id the menu already had, so option and add-on ids a guest picked on G22 still match. Rules from business rules §1: bands follow on and never get dearer per guest, the grocery saving is below the cheapest band, a live menu needs dishes, and a Jain menu needs a Jain-safe dish in every course. Each band returns `earnPerGuestPaise` (price − 15% fee − 18% GST on it) from the fee config.
| PUT | `/partner/experience` | years, kitchens, certificates, rules, occasions, max guests, helper (C22) |
| POST | `/partner/proofs` | upload proof → review |
| GET / PUT | `/partner/availability?month=` | C10. GET: the chef's own month, shown as if live. PUT `{ date, open }`: off = every slot off that date; on = back to the weekly pattern, or lunch + dinner on a usual day off. Today to 90 days ahead; a day with a booking or checkout is `SLOT_TAKEN` 409. **Built** |
| POST | `/partner/go-live` | Needs a look, 3+ signature dishes, a price and a cooking day (422 `ONBOARDING_INCOMPLETE`, `fields.missing`); `draft` → `in_review`, or `live` on the dev API. **Built** |
| POST | `/partner/pause` | `1w` / `2w` / `until_resumed` (C19) |
| GET | `/partner/me` | name, look, status, rating, jobs done (C04, C16) |
| GET | `/partner/bookings?scope=requests\|upcoming\|past[&outcome=completed\|cancelled\|no_show]` | C04, C16 |
| GET | `/partner/bookings/:id` | Address unlocked only after accept |
| POST | `/partner/bookings/:id/accept` | `{ allergiesAck: true }` (C05) |
| POST | `/partner/bookings/:id/decline` | reason |
| POST | `/partner/bookings/:id/on-my-way` | `{ etaMinutes: 15\|30\|45 }` (C13) |
| POST | `/partner/bookings/:id/start` | `{ otp, lat, lng }` (C06) |
| POST | `/partner/bookings/:id/done` | creates the finish OTP (C07) |
| POST | `/partner/bookings/:id/finish` | `{ otp }` (C08) |
| POST | `/partner/bookings/:id/door-log` | arrival, rang, called (C14) |
| POST | `/partner/bookings/:id/no-show` | after 30 min (C14) |
| POST | `/partner/bookings/:id/reschedule/accept` · `/decline` | answer the guest's new time within 2 h (G16). Accept moves the booking and the start-code window in one batch; list items carry `rescheduleAsked` |
| POST | `/partner/bookings/:id/rate-guest` | C15: `{ stars, tags (GuestTag), note?, doNotMatch }`, same rules; always private (never in public reviews or guest responses). Partner detail carries `guestRated`. `doNotMatch` is stored; matching/checkout will honour it when built. **Built** |
| GET | `/partner/menu-requests` · GET `/partner/menu-requests/:id` | C21 |
| POST | `/partner/menu-requests/:id/proposals` | menu snapshot, price per guest, helper, note |
| GET | `/partner/earnings?month=` | balance, released, on hold, history (C09) |
| POST | `/partner/payouts/withdraw` | **Idempotency-Key** |
| GET | `/partner/payouts/:id` | failure reason, retry (C17) |
| GET | `/partner/tax-documents?fy=` | C18 |
| DELETE | `/partner/account` | only with no upcoming jobs or pending payout (C19) · **built** with `POST /partner/pause`, `/partner/resume`, `GET /partner/account/deletion` |

C19 (`modules/partner-account`): `pause` takes `1w`, `2w` or `until_resumed`, sets `chefs.status = paused` and `paused_until`; discovery and menu-request invites only show `live` chefs, accepted jobs carry on, and the cron sets a 1- or 2-week pause back to `live` when it ends. `GET /partner/me` returns `pausedUntil`. `account/deletion` lists upcoming jobs (`requested`, `confirmed`, `in_progress`) and the chef share of `completed`, `disputed` and `no_show` bookings not yet paid out; `DELETE /partner/account` needs `{ confirm: "DELETE" }` and none of those, then suspends the chef, takes menus offline, deletes dish photos, revokes every session and marks the user deleted with name, email and phone erased (the phone becomes `deleted:<userId>`, so the number can sign up again). Bookings, invoices and ledger rows stay.

`/partner/bookings` list, detail, `accept`, `decline`, `on-my-way`, `start`, `done` and `finish` are built (`modules/partner-bookings`). They need a signed-in user with a chef row (`requireChef`; 403 otherwise); another chef's booking is 404. Accepting also needs the chef to be `live`, but a paused chef can still run jobs already accepted. Scopes: `requests` (by answer deadline, `acceptBy` = requested + 2 h), `upcoming` (`confirmed`, `in_progress`), `past` (the rest; checkouts hidden). Every action returns the updated detail. Before accepting, the chef sees the area, city, dishes, the guest's food profile and kitchen check. After accepting, and until 24 h after the job (`completedAt`, or serving time if it never completed), the chef also sees street, pincode and coordinates, so C13 can open the phone's Maps app. The unlocked address also carries the decrypted `flat` and `gateNotes`. Accept creates the start-code row; `done` creates the finish-code row and signals the timer Workflow. `start`/`finish` check the code against its stored hash: a wrong code counts at once and the 5th locks it (`OTP_LOCKED` 423); an early or expired code is `OTP_INVALID` without using a try. `start` stores one `job_checks` arrival row with the distance; over 300 m is logged for ops, not blocked. `door-log` (C14) records the first "I'm at the door" with one location read (a repeat keeps the first time) and is allowed in the start-code window; `no-show` is allowed once a door log exists and 30 min have passed since the later of the arrival time and the door log, and the detail carries `atDoorAt` and `noShowFrom` so the app shows the same countdown. The refund and the chef's 50% fee wait for payments.

Each list item also carries `tipPaise`, `guestStars` (the guest's review, if any) and, for past jobs, `outcome`: `completed` (completed, paid_out, disputed), `cancelled` (cancelled, declined, refunded) or `no_show`. `outcome=` filters past jobs before paging. `earningsPaise` is what the chef keeps: the share while the job goes ahead or after it ran; for a guest cancellation, the payout from the cancellation policy at the time of the `cancelled` event; half the share for a guest no-show (business rules §5, proposed); 0 when the chef or system cancelled, or the booking was declined or refunded. Tips are separate. `GET /partner/me` is built (`modules/partner-profile`).

## Webhooks (`/webhooks`, no auth, signature-checked)

| Path | Source | Handled |
| --- | --- | --- |
| `/webhooks/razorpay` | payment.captured, payment.failed, refund.processed (built); transfer.*, payout.* (P1) | Signature checked (`X-Razorpay-Signature`), a trimmed copy saved once per `X-Razorpay-Event-Id` (no phone or email), then handled **inline** in the same request until there is a Queue; a replay of a processed event is a no-op. A capture after the checkout expired is refunded in full (Razorpay keeps its fee) |
| `/webhooks/msg91` | SMS delivery reports | Delivery stats |
| `/webhooks/exotel` | Call status | `call_sessions` |
| `/webhooks/kyc` | Verification results | `kyc_checks`, chef status |

## Admin (`/admin`, Cloudflare Access + role)

| Method | Path | Role |
| --- | --- | --- |
| GET | `/admin/chefs?status=in_review` · POST `/admin/chefs/:id/approve\|reject\|suspend` | Operations |
| POST | `/admin/proofs/:id/review` · `/admin/dishes/:id/review` | Operations |
| GET | `/admin/bookings?q=` · GET `/admin/bookings/:id` (with events, chat, calls) | Support |
| POST | `/admin/bookings/:id/refund` (amount, reason) | Support (small refunds, limit to be set) / Finance |
| GET / POST | `/admin/reports[/:id/resolve]` | Support |
| POST | `/admin/payouts/:id/hold\|release\|retry` | Finance |
| CRUD | `/admin/promo-codes` · `/admin/service-areas` | Operations |
| GET | `/admin/audit-logs` | Admin |
| GET | `/admin/reconciliation?date=` | Finance — ledger vs Razorpay settlement |

## Events on the queue (outbox → Queues)

`booking.requested`, `booking.confirmed`, `booking.declined`, `booking.cancelled`, `booking.on_the_way`, `booking.started`, `booking.done`, `booking.completed`, `booking.paid_out`, `booking.disputed`, `booking.no_show`, `request.created`, `proposal.sent`, `proposal.expired`, `payout.sent`, `payout.failed`, `chef.approved`, `chef.paused`, `message.created`, `review.created`.

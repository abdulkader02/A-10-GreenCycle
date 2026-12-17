# Software Requirements Specification (SRS)

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Assignment:** Assignment 10 (CAT_0014)
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT)
**Version:** 1.1 (2026-12-17)

This SRS specifies *how the system must behave* in precise, testable terms. Product scope and requirement IDs are in `docs/PRD.md`; this document elaborates those requirements into behavioral rules, validations, interfaces, and acceptance criteria.

---

## 1. Introduction

### 1.1 Purpose
Define the functional and non-functional behavior of the GreenCycle platform across its three role surfaces (Customer, Operator, Admin) and its supporting services (authentication, Stripe payments, ImgBB uploads, Gemini AI assistant, notifications).

### 1.2 Scope
GreenCycle is a web application delivered as:
- `apps/web` — Next.js (App Router) frontend + Better Auth host.
- `apps/api` — Express.js REST API that owns all domain data and business logic.
- `packages/shared` — shared constants, enums, and validation DTO contracts.
- MongoDB (shared database: Better Auth collections + domain collections).

### 1.3 Definitions

| Term | Meaning |
|---|---|
| Request | A `collectionrequests` document created by a Customer. |
| Item | One waste category entry inside a request (estimated weight, snapshot price, actual weight, recycling info). |
| Snapshot | A copy of mutable catalogue/user fields saved at the moment of a business event so historical records do not change. |
| Estimated weight | Weight declared by Customer at request time; used for planning/initial estimate only. |
| Actual weight | Weight recorded by Operator after collecting waste; used for final fee. |
| Final fee | `Σ round(actualWeightKg × saved unitPricePerKgMinor)` computed server-side after collection. |
| JWT | Better Auth JWT (EdDSA) retrieved from `/api/auth/token`, sent as `Authorization: Bearer <token>` to Express. |
| Active user | Better Auth `user` with `banned !== true`. |
| Used category/area | Referenced by at least one collection request (any status). |
| Used operator | Assigned to at least one collection request (any status). |
| Payment attempt | One `payments` document representing one Stripe Checkout Session. |
| Minor units | Integer monetary amount in the currency's smallest unit. Platform currency is BDT (OD-03 resolved 2026-12-17): the minor unit is poisha, **100 poisha = 1 BDT** (e.g., 1 BDT = `100`). All money fields carry `Minor` suffix. |

### 1.4 Document conventions
- MUST / MUST NOT = mandatory system behavior.
- SHOULD = recommended; deviation must be recorded in `DECISIONS.md`.
- Requirement references (e.g., FR-CUST-02) map to `PRD.md`.

---

## 2. Overall Description

### 2.1 Product perspective
GreenCycle is a new greenfield application. Its core value is the coordinated lifecycle of a waste collection request spanning three independent dashboards and an external payment gateway.

### 2.2 Actors

| Actor | Authentication | Responsibilities |
|---|---|---|
| Guest | None | View public pages, register, login. |
| Customer | Better Auth (email/password or Google), role `customer` | Request pickup, track requests, cancel pre-collection, pay final fee, view payment history, use AI assistant, manage own profile. |
| Operator | Better Auth (email/password), role `operator`, created by Admin | View assigned requests only, confirm schedules, record collection weights, confirm final fee (computed by backend), record recycling, mark completed. |
| Admin | Better Auth (email/password), role `admin`, created via secure bootstrap | Manage categories, areas, operators, and recycling centers; approve, reject (`REQUESTED` only), reassign, and cancel (`REQUESTED`/`APPROVED`/`SCHEDULED`) requests; view all stats. |
| Stripe | Webhook signature (`Stripe-Signature`) | Send payment lifecycle events to Express webhook. |
| Google Gemini | API key (server-side) | Generate recycling-assistant replies. |
| ImgBB | API key (`IMGBB_API_KEY`, server-side) | Store and serve images. |
| System | Internal | Fee calculation, request numbers, notifications, status history, aggregations, scheduled status enforcement. |

### 2.3 Assumptions and dependencies
See PRD §10. All external integrations require valid credentials configured in environment variables; the app must boot with validated configuration and fail fast on missing required variables.

---

## 3. System Features & Functional Specifications

Each feature lists: behavior, inputs, validations, errors, and side effects. Endpoint contracts are in `docs/API.md`; data shapes in `docs/DATABASE.md`.

### 3.1 Authentication & Registration (FR-AUTH)

#### SR-AUTH-01 Email/password registration
- **Inputs:** `name` (full name), `email`, `password`, `phone`.
- **Behavior:** Creates a Better Auth `user` (role forced to `customer`) + credential `account` with hashed password (Better Auth scrypt). Public registration cannot set `role`, `banned`, or other server-owned fields.
- **Validation:** all fields required; valid email format; unique email (case-insensitive, Better Auth index); password meets policy (min 8 chars, max 128 — Better Auth default bounds); `phone` matches phone pattern (min 7 max 20 digits, allowed `+`, spaces, `-`, `()`; normalized stored string); name 2–100 chars.
- **Errors:** duplicate email → user-facing error; validation errors displayed per field; unexpected errors show generic message.
- **Side effects:** none beyond user/account creation.

#### SR-AUTH-02 Google sign-in
- **Behavior:** Better Auth social provider `google`; new Google users get role `customer` (default), with `phone` absent. They may sign in and use the account, but must complete a valid phone number in their profile before submitting a pickup request (OD-04 resolved 2026-12-17; SR-CUST-02/SR-CUST-07).
- **Validation/security:** OAuth callback is handled by Better Auth; redirect origin must be in `trustedOrigins`; account linking behavior verified in Phase 03 (only verified provider emails may link; otherwise prevent account takeover).
- **Errors:** provider denial/callback error shown on login page.

#### SR-AUTH-03 Login / Logout
- **Behavior:** email/password login; Google login; logout clears Better Auth session cookie and returns to public site.
- **Route guards:** authenticated user visiting `/login` or `/register` is redirected to role dashboard (`/dashboard`, `/operator/dashboard`, `/admin/dashboard`). Unauthenticated user visiting any protected route is redirected to `/login`. Wrong role → Access Denied page (or own dashboard) without exposing data.

#### SR-AUTH-04 Role restrictions
- Public sign-up MUST always produce role `customer`; attempts to submit `role` in signup payload MUST NOT change stored role.
- Only `admin` may create an Operator account. There is no public API to create admin/operator users.
- Users cannot change their own role; profile update APIs never accept `role`, `email`, `password`, `banned`.
- Initial Admin account is created only by a server-side bootstrap script using env credentials; no HTTP bootstrap endpoint exists.

#### SR-AUTH-05 Token issuance & API authentication
- Browser obtains Better Auth session (cookie, web origin). For Express calls, frontend retrieves a JWT from Better Auth (`authClient.token()`), caches it in memory until shortly before expiry, and sends `Authorization: Bearer <jwt>`.
- JWT: EdDSA (Ed25519) signed, EdDSA default in Better Auth JWT plugin; claims include `sub` (user id), `id`, `role`, `name`, `email`, `iss`, `aud`, `iat`, `exp`. `iss = aud = BETTER_AUTH_URL`; expiry 15 minutes.
- Express MUST verify signature against Better Auth JWKS, verify issuer, audience, and expiry, then load the authoritative user document from `user` and reject if user is missing or banned. Effective role is taken from the database, not trusted from the token alone.
- Public endpoints (see API doc) require no token. All other endpoints require valid auth; failures return 401 (`UNAUTHORIZED`). Banned/inactive users return 403 (`ACCOUNT_DISABLED`). Wrong role or ownership returns 403 (`FORBIDDEN`).

### 3.2 Public Website (FR-NAV, FR-FOOT, FR-HOME, FR-SERV, FR-CAT)

- **SR-PUB-01** Public pages are accessible without login and fetch catalogue data from Express public endpoints (no hardcoded categories/prices).
- **SR-PUB-02** Home sections: Hero (heading, description, banner image, Request Waste Pickup button → `/dashboard/request-pickup` if logged-in Customer, else `/login`/`/register`; Explore Services button → `/services`); Dynamic active waste categories (image, name, description, Learn More → details on `/waste-categories`); Why Choose Us; How It Works (5 steps); Recycling Awareness; two additional original sections (e.g., impact stats/CTA, accepted waste tips).
- **SR-PUB-03** Services page shows service cards derived from active categories (description, image/icon, Request Pickup button). No separate service collection/CRUD.
- **SR-PUB-04** Waste Categories page lists active categories with name, image, description, examples of accepted waste, price/kg where available; details modal/section; Request Pickup button. Inactive categories never appear.
- **SR-PUB-05** Navbar and Footer behavior exactly per FR-NAV-01..04, FR-FOOT-01. Footer category links are dynamic active categories; contact email/phone/social links come from site configuration (env/build config).
- **SR-PUB-06** Error pages exist: 404, 500, Unauthorized, Access Denied, with navigation recovery actions.

### 3.3 Customer Dashboard (FR-CUST)

#### SR-CUST-01 Overview
- Computes from the logged-in Customer's records only:
  - `totalRequests` = count(all own requests)
  - `pendingRequests` = count(status in {REQUESTED, APPROVED}) (OD-06)
  - `scheduledPickups` = count(status == SCHEDULED)
  - `completedCollections` = count(status == COMPLETED)
  - `totalWasteCollectedKg` = sum of `actualWeightKg` over own requests where actual weights exist
  - `totalAmountPaidMinor` = sum of `payments.amountMinor` where customerId = user and status = PAID
- Shows recent requests (latest 5) and status overview counts by status.

#### SR-CUST-02 Create collection request (5-step form)
- Steps: (1) select active categories (multi-select, ≥1); (2) per selected category: estimated weight kg (required > 0, ≤ 100,000), optional description (≤500 chars), optional waste image (uploaded via ImgBB upload endpoint); (3) pickup info: active service area, address (10–300 chars), preferred date (today or later), preferred time slot (fixed enum), optional instructions (≤500 chars); (4) review showing categories, estimated quantities, unit prices, computed estimated fee (display estimate; backend recomputes), address, date/time; (5) submit.
- **Precondition (OD-04):** the authenticated Customer's authoritative profile `user.phone` must be present and valid. Email/password registration always supplies it; Google-created accounts without a phone must add one at `/dashboard/profile` before submitting. `/dashboard/request-pickup` checks the profile and blocks the form with a completion prompt/link to `/dashboard/profile` while phone is missing; the backend check is authoritative.
- Backend re-validates all inputs; rejects inactive categories/areas; ignores any client-provided prices/fees/status; snapshots current category name, unit price, area name/city, customer name/email/phone; generates unique `requestNumber`; computes `estimatedFeeMinor`; stores `status=REQUESTED`, `paymentStatus=UNPAID`, `currency`, and initial `statusHistory`.
- Success returns created request and shows confirmation message. Request appears immediately in Admin requests list and creates `NEW_REQUEST` notifications for all admins.
- Failure cases: validation errors (400), missing/invalid profile phone (400 `VALIDATION_ERROR`, `details: [{ path: "profile.phone", message: "Complete your phone number in your profile before submitting a pickup request" }]`), inactive/missing category or area (400/404 → message specifying item), duplicate category in items (400), unauthenticated (401).

#### SR-CUST-03 Request list
- Own requests only. Search by request number (partial, case-insensitive, escaped); filter by status; sort by request date (createdAt/preferredDate), default newest first; pagination (`page`, `limit` ≤ 100). Response includes summary fields and status badges.

#### SR-CUST-04 Request detail
- Own request only (else 403/404). Displays request number, categories, estimated weight, actual collected weight, pickup address, scheduled pickup date/time, assigned operator info (name, phone), estimated fee, final fee, payment status, collection status, collection notes, recycling summary, status timeline derived from `statusHistory`.
- Actions available by status: Pay Now when `status=AWAITING_PAYMENT` and not paid; Cancel when `status ∈ {REQUESTED, APPROVED, SCHEDULED}`; AI chatbot accessible from dashboard (link to `/dashboard/ai-assistant`).

#### SR-CUST-05 Cancel request
- Allowed only when status ∈ {REQUESTED, APPROVED, SCHEDULED} (OD-05 resolved 2026-12-17); optional reason (≤300 chars).
- Atomic transition to `CANCELLED`; records cancellation `{reason?, at, by, byRole:"customer"}` + history; notifies assigned operator (if any) and admins; notifies customer confirmation.
- After collection recorded (`COLLECTED` and later), cancel returns 409 `INVALID_STATE`.
- Cancelling an already `CANCELLED` request returns 409. Concurrent cancel/approve/collect handled atomically (only one transition succeeds).

#### SR-CUST-06 Payment history & details
- Own payments only; list fields: requestNumber, transaction ID (Stripe PaymentIntent ID if available else Checkout Session ID), amount (formatted), method, date, status. Search/filter/sort/pagination per Challenge 1. Details: amounts, currency, failure reason if FAILED, paid timestamp.

#### SR-CUST-07 Profile
- View own profile (name, email, phone, image, role). Update `name`, `phone`, `image` (ImgBB URL) only; email read-only (email changes not required). Profile image upload optional.
- On Google-created accounts with missing phone, the profile page prompts completion; the Customer cannot submit a pickup request until a valid phone is saved on the profile (OD-04 resolved 2026-12-17; backend enforced in SR-CUST-02).

### 3.4 Operator Dashboard (FR-OPER)

- **SR-OPER-01 Scope:** every operator query and mutation is restricted to requests where `operatorId == authenticated user id`; other requests return 403 (existence) / 404 (missing). Operators cannot access admin endpoints or other operators' data.
- **SR-OPER-02 Overview cards (own assigned only):**
  - `totalAssigned` = count(operatorId == me)
  - `newAssigned` = count(status == APPROVED) (assigned but not yet scheduled) (OD-06)
  - `scheduledPickups` = count(status == SCHEDULED)
  - `collectedRequests` = count(status ∈ {COLLECTED, AWAITING_PAYMENT, PAID, COMPLETED}) (collection recorded)
  - `completedRequests` = count(status == COMPLETED)
  - Charts: collection statistics (monthly requests/collected weight), waste category distribution (actual weight by category), total collected waste weight.
- **SR-OPER-03 Assigned requests list:** own assigned only; fields: request number, customer name, pickup address, preferred pickup date, waste categories, estimated weight, current status. Advanced search (request number, customer name), status filter, sort whitelist, pagination.
- **SR-OPER-04 Request management (own assigned):**
  - View customer info (snapshot name/email/phone), pickup address, categories, estimated quantities, customer instructions, preferred date, status timeline.
  - **Schedule:** input `scheduledDate` (not in past) + `timeSlot` enum. Allowed when status `APPROVED` (first) or `SCHEDULED` (update) (OD-08). Sets `schedule` and status `SCHEDULED`; records history; notifies customer `PICKUP_SCHEDULED`.
  - **Record collection:** allowed when status `SCHEDULED`. Inputs: `collectedAt` (date not in future), `notes?` (≤500), `proofImageUrl?` (ImgBB URL), `items[]` with exactly one entry per request item: `{itemId, actualWeightKg}`. Validates all items present exactly once, weights finite > 0 and ≤ 100,000. Saves actual weights, `collection`, `actualWeightKg` total; computes draft `finalFeeMinor` server-side; sets status `COLLECTED`; history; notifies customer `WASTE_COLLECTED`.
  - **Confirm final fee:** allowed when status `COLLECTED`. Recomputes final fee from actual weights × saved unit prices; saves `finalFeeMinor`, `finalFeeConfirmedAt`; sets status `AWAITING_PAYMENT`; history; notifies customer `PAYMENT_DUE`. Request body must not carry amount/price; any such field is rejected/ignored (strict schema rejects unknown keys → 400).
- **SR-OPER-05 Recycling:** list shows own assigned requests with status `PAID` (and completed for history) plus recycling progress. Recording allowed only when request status `PAID`. Per item: `recyclableWeightKg`, `nonRecyclableWeightKg`, optional active `recyclingCenterId`, optional notes. Validation in SR-RECYC-01. Sets item `recycling.status=PROCESSED`, fields + `processedAt/processedBy`; snapshots center name; updates request `recyclingTotals`; allows recording remaining items in later request (OD-11). Once request `COMPLETED`, recycling records are immutable (409).
- **SR-OPER-06 Complete request:** allowed when status `PAID` and every item `recycling.status == PROCESSED`. Sets status `COMPLETED`, `completedAt`; history; notifies customer with `RECYCLING_COMPLETED` and `REQUEST_COMPLETED` (two notifications) per WORKFLOW §8. Cannot complete while any item PENDING.
- **SR-OPER-07 Profile:** view own profile; update name/phone/image via shared profile endpoints; operator profile image supported.

### 3.5 Admin Dashboard (FR-ADM)

#### SR-ADM-01 Overview & analytics
Defined metrics and aggregations are in `WORKFLOW.md §Dashboard metrics`. All values come from live aggregation pipelines over MongoDB domain collections (plus read-only count of Better Auth `user` by role). No static/demo numbers. Monthly series cover the last 12 months and zero-fill empty months.

#### SR-ADM-02 Waste categories CRUD
- Fields: `name` (required 2–80), `description` (required 10–1000), `acceptedExamples` (required array 1–20 non-empty strings ≤80; derived requirement), `imageUrl` (required, must be an ImgBB URL from our upload endpoint), `pricePerKgMinor` (required integer > 0, ≤ 100,000,000), `isActive` (default true).
- Create/update/read/list with search, active filter, sort, pagination. Name unique case-insensitively; duplicate → 409.
- Image replacement allowed; old image deletion optional.
- Delete: only if not referenced by any request (`items.categoryId`); else 409 `CATEGORY_IN_USE` (deactivate instead).
- Deactivate (`isActive=false`): excluded from public endpoints and new request creation; historical requests keep their snapshots. Reactivation allowed.
- Price changes affect only requests created after the change.

#### SR-ADM-03 Service areas CRUD
- Fields: `name` (2–80), `city` (2–80), `description` (≤500), `isActive` default true. Unique `(name, city)` case-insensitively.
- Delete only if unreferenced by any request (`pickup.areaId`); else 409 `AREA_IN_USE`.
- Inactive areas excluded from Customer pickup options; existing requests unaffected.

#### SR-ADM-04 Operator management
- Create: `name`, `email`, `phone`, `password` (temporary; length 8–128; Better Auth's built-in common-password checks apply; no custom strength meter). Calls internal identity bridge to create Better Auth user with role `operator`; duplicate email → 409 `EMAIL_TAKEN`; creates `ACCOUNT_CREATED` notification for the operator; never public.
- List: search by name/email, filter active/inactive (derived from `banned`), sort, pagination; includes per-operator stats: total assigned requests, completed requests, in-progress count.
- Detail: profile info, active status, stats, recent assigned requests + paginated assigned-requests endpoint.
- Update: `name`, `phone`, `image` only. Email/role not editable here.
- Deactivate: sets `banned=true`, `banReason`, clears `banExpires`, deletes all sessions/accounts sessions (revoke); operator blocked from login and existing JWTs blocked by Express user check. Activate: reverses ban. Historical requests preserved.
- Delete: only when no request references the operator (`operatorId`). Else 409 `OPERATOR_IN_USE` with hint to deactivate. Deletion removes Better Auth user + sessions + credential accounts via internal bridge.

#### SR-ADM-05 Collection request management
- List all requests; search by request number; search by customer name (partial, escaped); filters status, paymentStatus, operatorId; sort whitelist; pagination.
- Detail: full request incl. customer snapshot, items (estimated/actual/recycling), operator info, collection info, payments list summary, rejection/cancellation, status timeline, recycling summary.
- **Approve & assign:** allowed status `REQUESTED`; body `operatorId`; operator must exist, role `operator`, active (not banned). Atomically sets status `APPROVED`, operatorId, operatorName, history; notifies customer (`REQUEST_APPROVED`) and operator (`OPERATOR_ASSIGNED`).
- **Reject (OD-05 resolved):** allowed status **`REQUESTED` only**; if current status is `APPROVED`, `SCHEDULED`, or any later status → 409 `INVALID_STATE`; `reason` required 3–500 chars; sets `REJECTED`, rejection info, history; notifies customer `REQUEST_REJECTED`. No operator is assigned in `REQUESTED`, so there is no operator notification. Approve and reject both target `REQUESTED`; atomic conditional updates ensure only one succeeds on concurrency.
- **Reassign operator:** allowed statuses {APPROVED, SCHEDULED}; new `operatorId` must be active role operator and different from current; updates operatorId/name, history; notifies customer and old operator (`REQUEST_REASSIGNED`) and new operator (`OPERATOR_ASSIGNED`) per WORKFLOW notification matrix.
- **Cancel (OD-05 resolved):** allowed statuses {REQUESTED, APPROVED, SCHEDULED}; optional reason (≤500); sets `CANCELLED`; notifies customer + assigned operator + active admins per WORKFLOW notification matrix.
- **Delete:** rejected 409 `REQUEST_HAS_RECORDS` if any collection record (`collection.collectedAt` or actual weights) or any payment document exists for the request; otherwise allowed (204). Admin UI confirms via dialog.
- Terminal/no-op conflicts: any action on a request in a non-allowed status returns 409 `INVALID_STATE`.

#### SR-ADM-06 Recycling centers (OD-01 resolved)
CRUD fields: `name` (2–80 unique), `city?`, `address?`, `description?`, `isActive` default true. Delete only if unreferenced by processed recycling items; else deactivate. Active list endpoint available to operators.

### 3.6 Payments (FR-PAY, CH-04)

**Provider/currency status (OD-03):** Platform currency is resolved as **BDT (Bangladeshi taka)** — lowercase ISO-4217 `"bdt"`, stored as integer minor units with **100 poisha = 1 BDT** (OD-03 resolved 2026-12-17; see `DECISIONS.md §2.2`). `STRIPE_CURRENCY=bdt` is required from env with no fallback/default in code; request/payment snapshots record `"bdt"`. Stripe remains the confirmed stack, but Stripe does not support merchant accounts for Bangladesh-based businesses; Stripe test/live operations still require a supported-country entity/account. The contracts below remain Stripe-based; unit tests with mocked Stripe use BDT values and are unaffected by account eligibility.

- **SR-PAY-01 Checkout creation:** Customer calls `POST /api/payments/checkout {requestId}` for own request. Preconditions: `status=AWAITING_PAYMENT`, `paymentStatus != PAID`, `finalFeeMinor > 0`, no PAID payment exists. If an open unexpired Stripe Checkout Session exists for the latest PENDING attempt (same amount/currency), reuse and return its URL. Otherwise mark expired attempt FAILED and create a new Stripe Checkout Session (`mode=payment`, single line item, amount `finalFeeMinor`, currency, metadata.requestId, client_reference_id=requestId, success_url/cancel_url to request detail with `session_id={CHECKOUT_SESSION_ID}`). Persist `payments` PENDING attempt + set request `paymentStatus=PENDING`; return `{checkoutUrl, sessionId}`. Never accept amount from client.
- **SR-PAY-02 Customer redirect:** frontend redirects browser to `checkoutUrl`. Success/cancel URLs only display UI state; they never determine payment state.
- **SR-PAY-03 Verification endpoint:** `POST /api/payments/verify {sessionId}` (owner only) retrieves the session from Stripe server-side, verifies `metadata.requestId`, `amount_total == payment.amountMinor`, currency match, and payment status; if paid, reconciles success; if expired, reconciles failure; returns current request/payment status.
- **SR-PAY-04 Webhook:** `POST /api/payments/webhook` receives raw JSON with `Stripe-Signature`; Express verifies signature with `STRIPE_WEBHOOK_SECRET` using raw body; invalid signature → 400, no state change. Handles `checkout.session.completed` (when `payment_status=paid`), `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. Duplicate events are deduplicated via `stripewebhookevents` unique `eventId` and idempotent reconciliation. Handler failures return 5xx so Stripe retries.
- **SR-PAY-05 Reconcile success (idempotent):**
  1. Locate attempt by session id; verify amount/currency/requestId and gateway status (session `payment_status=paid`; payment intent `succeeded` when available).
  2. If attempt not already PAID: conditionally update to PAID with `stripePaymentIntentId`, method, `paidAt`. Partial unique index `(requestId)` where `status=PAID` guarantees at most one successful payment per request. If duplicate violation → do not create second PAID payment; record anomaly (event outcome) for manual refund; leave request unchanged if already PAID.
  3. Atomically claim request: `findOneAndUpdate({_id, status:"AWAITING_PAYMENT", paymentStatus:{$ne:"PAID"}}, {$set:{status:"PAID", paymentStatus:"PAID"}, push history, ...})`. On success notify customer `PAYMENT_COMPLETED`. If no modification: if request already PAID/COMPLETED and paymentStatus PAID → idempotent no-op; else log anomaly.
  4. Steps are retry-safe; any crash between steps is repaired by webhook retry or verify call.
- **SR-PAY-06 Reconcile failure (idempotent):** for failed/expired async payment or expired session: if attempt is PAID do nothing; else set attempt `FAILED` with `failureReason`; if request `paymentStatus=PENDING` and still `AWAITING_PAYMENT` and no PAID payment, set request `paymentStatus=FAILED`; request status remains `AWAITING_PAYMENT`; notify customer `PAYMENT_FAILED`. Customer may retry (new checkout).
- **SR-PAY-07 Transaction records:** one document per checkout attempt; history lists all attempts; transaction ID = PI ID if available else session ID. Multiple attempts allowed; only one PAID.

### 3.7 Recycling & Completion (FR-OPER-08..10, CH-04)

#### SR-RECYC-01 Recycling validation
- Request must be owned by operator, assigned to operator, and status `PAID` (409 otherwise; not found/other operator → 403/404).
- Payload `items[]` (1..N, unique itemIds belonging to request). Per item:
  - `recyclableWeightKg ≥ 0`, `nonRecyclableWeightKg ≥ 0`, finite, ≤ 100,000, rounded to max 3 decimals;
  - `|recyclableWeightKg + nonRecyclableWeightKg − item.actualWeightKg| ≤ 0.001`;
  - optional `recyclingCenterId` must reference an active center; snapshot `recyclingCenterName`;
  - `notes` ≤ 500 chars.
- Marks submitted items `recycling.status=PROCESSED` with `processedAt`, `processedBy`; recomputes `recyclingTotals`. Unsubmitted items remain PENDING. Updating already-PROCESSED items while request is PAID is allowed (correction); after COMPLETED rejected (409).
- Response includes request recycling summary and `allProcessed` boolean.

#### SR-RECYC-02 Completion
- Allowed only when request is `PAID`, assigned to operator, and all items `PROCESSED`; sets `COMPLETED`, `completedAt`, history; notifications; recycling summary visible to Customer and Admin.

### 3.8 AI Assistant (FR-AI)

- **SR-AI-01 Endpoint:** `POST /api/ai/chat` (role `customer` — OD-10). Body `{ messages: [{role:"user"|"assistant", content: string}] }`, 1–12 messages, last role user, each 1–2000 chars, total ≤ 8000 chars. Strict schema.
- **SR-AI-02 Behavior:** backend prepends a fixed system instruction (see `ARCHITECTURE.md §AI`), maps validated messages to Gemini request, sends with timeout (e.g., 20s) and output token cap; returns `{reply}`.
- **SR-AI-03 Safety:** Gemini key only in backend env; no tools/function calling/database access; system instruction forbids inventing requests, payments, or stats and instructs AI to direct account-specific questions to dashboard/support; no conversation persistence required (client keeps history in memory).
- **SR-AI-04 Errors:** validation 400; rate limited 429; upstream error 502 `AI_UPSTREAM_ERROR`; timeout 504 `AI_TIMEOUT`; unconfigured 503. UI shows error + retry and loading indicator; supports multiple messages.

### 3.9 Uploads (FR-SYS-04)

- **SR-UP-01** `POST /api/uploads/image` multipart `file` + `purpose` ∈ {`category-image`, `profile-image`, `waste-image`, `collection-proof`}. Role mapping: category-image → admin only; waste-image → customer only; collection-proof → operator only; profile-image → any authenticated role.
- **SR-UP-02 Validation:** single file; max 5 MB (configurable, ≤10 MB); MIME and magic bytes in {jpeg, png, webp}; SVG/GIF rejected; randomized image name per purpose; uploaded to ImgBB from Express using `IMGBB_API_KEY`; return `{url, imageId, format, width, height, bytes, purpose}` (never expose `delete_url`).
- **SR-UP-03** Downstream URLs accepted by other endpoints (category image, waste image, proof image, profile image) must start with the allowed ImgBB CDN prefix (`https://i.ibb.co/`); otherwise 400 `INVALID_IMAGE_URL`.
- **SR-UP-04** Uploads are optional for waste image, proof image, profile image; category image is required (enforced in category create/update).

### 3.10 Notifications (FR-SYS-03)

- Created server-side on workflow events (matrix in `WORKFLOW.md`), stored with recipientId, type, title, message, optional requestId, `isRead=false`.
- Endpoints: own list (paginated, unread filter), unread count, mark one read, mark all read. Users only see/modify their own; other user's notification → 403/404.
- Creation is best-effort (failure to create notification is logged and does not roll back the primary business transition on standalone MongoDB).
- No WebSockets; UI fetches on load and after actions/interval refresh.

### 3.11 Profile (all roles)

- `GET /api/profile` returns own identity fields from authoritative DB; `PATCH /api/profile` accepts `{name?, phone?, image?}` at least one; validates same rules as registration; updates Better Auth `user` fields via internal identity bridge; never accepts role/email/password/banned.

---

## 4. Business Rules (Normative Summary)

Detailed transitions and examples are in `docs/WORKFLOW.md`. Rules below are binding on implementation and tests.

| ID | Rule |
|---|---|
| BR-01 | Request items snapshot `categoryId`, `categoryName`, `unitPricePerKgMinor`; request snapshots customer info, pickup area name/city, currency. Later catalogue/profile edits do not change past requests. |
| BR-02 | Customer may submit a request only with active categories, an active service area, and a valid phone number on their profile (OD-04; Google-created accounts must complete phone in profile first). |
| BR-03 | Backend computes all fees/amounts. Client-sent fee/price/status/operator/payment fields are rejected by strict schemas or ignored where appropriate; never trusted. |
| BR-04 | Request status transitions follow the state machine in WORKFLOW.md; every transition uses an atomic conditional update on the expected current status; conflicts return 409 `INVALID_STATE`. |
| BR-05 | All status changes append a `statusHistory` entry. |
| BR-06 | Customer cancel allowed only in `REQUESTED`, `APPROVED`, `SCHEDULED`. |
| BR-07 | Admin reject requires reason and is allowed only in `REQUESTED` (OD-05; `APPROVED`/`SCHEDULED`/later → 409 `INVALID_STATE`; after approval Admin cancels instead). |
| BR-08 | Admin approve requires an active Operator; approve + assignment is one transition. Reassign allowed only `APPROVED`, `SCHEDULED` and requires a different active Operator. |
| BR-09 | Operator actions require `operatorId == current user`; admin actions require role admin; customer actions require `customerId == current user`. |
| BR-10 | Schedule allowed in `APPROVED` (→ `SCHEDULED`) and `SCHEDULED` (reschedule, status unchanged). No scheduling after collection. |
| BR-11 | Collection recording allowed only in `SCHEDULED`; requires every request item actual weight > 0; sets `COLLECTED` and computes draft final fee. |
| BR-12 | Final fee confirmation allowed only in `COLLECTED`; recomputes final fee from actual weight × saved unit price; sets `AWAITING_PAYMENT`; amount immutable afterwards. |
| BR-13 | Payment checkout allowed only in `AWAITING_PAYMENT`; amount always equals stored `finalFeeMinor`; currency equals request currency. |
| BR-14 | Only server-verified Stripe success sets request `PAID` and payment `PAID`; at most one PAID payment per request (DB partial unique index + atomic claim). |
| BR-15 | Failed/cancelled/expired attempts are `FAILED`; request remains `AWAITING_PAYMENT` with paymentStatus `FAILED`; retry allowed; retry never reuses a paid request. |
| BR-16 | Recycling recording allowed only in `PAID` for an own assigned request; every processed item must satisfy recyclable + non-recyclable = actual weight (±0.001 kg); center optional but active if provided. |
| BR-17 | Completion allowed only in `PAID` with all items `PROCESSED`. |
| BR-18 | Delete rules: category/area/recycling-center only if unreferenced; operator only if no request references them; request only if no collection and no payment records. |
| BR-19 | Deactivated category/area/center unavailable for new requests; deactivated operator cannot log in or use API; historical records remain readable by Admin. |
| BR-20 | Notifications are associated to the correct recipient(s) per WORKFLOW notification matrix. |
| BR-21 | Payment status field values are strictly `UNPAID`, `PENDING`, `PAID`, `FAILED`; request status field values are strictly the nine request statuses. Never merge the two fields. |
| BR-22 | Recycling processing status values are strictly `PENDING`, `PROCESSED`. |

---

## 5. Validation Requirements (Frontend + Backend)

Every form/endpoint is validated both client-side (React Hook Form + shared Zod where practical) and server-side (Zod middleware). Server validation is authoritative.

| Domain | Field | Rule |
|---|---|---|
| Registration | name | 2–100 chars, trimmed |
| | email | valid email, ≤254, normalized lowercase |
| | password | 8–128 chars (Better Auth policy) |
| | phone | 7–20 chars matching phone pattern |
| Login | email/password | required; generic invalid-credentials message |
| Category | name | 2–80, unique (case-insensitive) |
| | description | 10–1000 |
| | acceptedExamples | 1–20 strings, each 1–80 (derived) |
| | imageUrl | required, ImgBB URL (`https://i.ibb.co/...`) |
| | pricePerKgMinor | integer > 0, ≤ 100,000,000 |
| | isActive | boolean |
| Area | name; city | 2–80 each, trimmed; unique name+city case-insensitive |
| | description | ≤500 |
| | isActive | boolean |
| Recycling center | name | 2–80, unique (case-insensitive), trimmed |
| | city; address; description | optional; ≤300; ≤300; ≤500 |
| | isActive | boolean |
| Operator create | name; email; phone; password | name 2–100 trimmed; email valid unique ≤254 normalized; phone 7–20 matching pattern; password 8–128 |
| Request create | items | 1–20; unique categoryIds; referenced categories active |
| | estimatedWeightKg | finite >0 ≤100,000 per item |
| | description | ≤500 |
| | wasteImageUrl | optional ImgBB URL (`https://i.ibb.co/...`) |
| | areaId | valid ObjectId; active area |
| | address | 10–300 |
| | preferredDate | valid `YYYY-MM-DD` ≥ today (UTC) |
| | preferredTimeSlot | in `TIME_SLOTS` enum (`MORNING_09_12`, `AFTERNOON_12_15`, `EVENING_15_18`) |
| | instructions | ≤500 |
| | profile phone (authenticated customer) | authoritative `user.phone` present & valid (OD-04; else 400 `VALIDATION_ERROR`, details path `profile.phone`) |
| Schedule | scheduledDate; timeSlot | scheduledDate valid date ≥ today; timeSlot in enum |
| Collection | collectedAt; notes; proofImageUrl | collectedAt valid date ≤ today; notes ≤500; proofImageUrl optional ImgBB URL |
| | items | cover every request item exactly once; actualWeightKg finite >0 ≤100,000 |
| Recycling | items | unique & belonging to request; recyclable/nonRecyclable finite ≥0 ≤100,000, ≤3 decimals; sum equals actual (±0.001) |
| | recyclingCenterId; notes | center active if provided; notes ≤500 |
| Payment checkout | requestId | valid ObjectId; request owned, `AWAITING_PAYMENT`, not paid |
| Payment verify | sessionId | string matching `cs_...`; payment belongs to caller |
| AI chat | messages | 1–12; roles user/assistant; last user; content 1–2000; total ≤8000 |
| Query params | page; limit; sort; search | page ≥1; limit 1–100 default 10; sortBy/sortOrder whitelisted; search ≤100 escaped regex |
| Profile update | name/phone/image | at least one present; same validation rules; image ImgBB URL; unknown fields rejected |
| Upload | purpose; file | purpose enum + role mapping; single file; MIME + magic bytes jpeg/png/webp; ≤ configured max |

Unknown/extra JSON fields are rejected in mutation bodies (`strict` schemas) to prevent mass assignment.

---

## 6. Non-Functional Requirements (Testable)

### 6.1 Security
- All protected endpoints reject missing/invalid/expired/tampered tokens with 401 and wrong role/owner with 403.
- JWT signature/issuer/audience/expiry are verified on every request; user status (banned) checked against DB.
- Payment cannot become PAID via any request body/query parameter; only verified gateway reconciliation changes it.
- Duplicate webhook delivery produces one payment effect.
- Cross-user requests (another's request/payment/notification) are denied and covered by automated tests.
- A Google-created account without a phone can authenticate, but submitting a pickup request is rejected with 400 `VALIDATION_ERROR` (details `profile.phone`) until a valid phone is saved via profile; the pickup form gates submission with a link to profile (OD-04).
- Secrets never present in frontend bundles or repository.

### 6.2 Usability / UI
- Skeleton/loading indicators for initial load, dashboard data, tables, form submits, image upload, payment processing, AI responses.
- Clear field-level validation messages; success toasts/messages for mutations; confirmation dialogs for destructive actions (delete, cancel, reject, deactivate).
- Responsive at 360 px (mobile), 768 px (tablet), 1280 px+ (desktop) without horizontal scrolling on public pages and dashboards.
- Consistent theme, equal-height/equal-sized cards, uniform image aspect ratios, accessible labels/focus states.

### 6.3 Reliability & Error Handling
- API error envelope consistent; unexpected errors never leak stack traces in production.
- Stripe/ImgBB/Gemini failures return 502/503/504 with clear messages and leave domain data consistent.
- External calls have timeouts.

### 6.4 Performance (recommended targets, no assignment SLA)
- List endpoints paginated and index-backed; dashboard aggregations use indexed match fields.
- Avoid N+1 queries in core detail/aggregation paths.

### 6.5 Maintainability
- TypeScript strict; shared enums/status constants; modular services; no duplicated auth/fee/status logic.

---

## 7. External Interface Requirements

| System | Interface | Direction | Details |
|---|---|---|---|
| Better Auth | `/api/auth/*` (Next.js) | Browser ↔ Web; Express → Web internal | email/password, Google OAuth, session cookie, JWT token, JWKS. Admin plugin enabled for default role + createUser API called server-side. |
| Identity internal bridge | Next.js `/api/internal/identity/*` | Express → Web (server-to-server) | `x-internal-secret`; create/update/deactivate/activate/delete Better Auth users; never exposed to browser. |
| Stripe | REST/SDK + webhook | Express ↔ Stripe | Checkout Session create/retrieve; webhook signature verification; amounts in minor units; metadata.requestId. |
| Gemini | Google GenAI API | Express → Google | Chat generation with system instruction; key server-side; timeout; no tools. |
| ImgBB | REST API (`fetch`) | Express → ImgBB | Image upload from memory buffer (base64); returns secure URL + imageId. |
| MongoDB | Mongoose / MongoClient | API + Web → MongoDB | Shared DB; separate collection ownership (see DATABASE.md). |
| Frontend → API | HTTPS JSON + multipart | Browser → Express | Base `NEXT_PUBLIC_API_URL`; `Authorization: Bearer <jwt>`; CORS allowlist web origin. |
| Web → API | HTTPS JSON | Next server → Express | Public page/server fetches use same REST API (no shared DB writes). |

---

## 8. Constraints

- Do not duplicate authentication responsibilities: Better Auth hashes passwords and manages sessions; Express verifies tokens and authorizes using authoritative role/status.
- Business logic (fees, transitions, validation, aggregations) lives in Express services; frontend never computes authoritative values.
- No WebSockets/queues/background workers; no batch management; no external recycling center integration.
- No additional storage/database engines (e.g., Redis) — not required; Better Auth default memory rate limiting acceptable at this scale.
- Avoid unnecessary dependencies beyond the confirmed stack + minimal libraries (jose, stripe, gemini SDK, multer, helmet/rate-limit as recommended, test tooling as dev-only).

---

## 9. Acceptance / Verification Criteria

| Area | Verification |
|---|---|
| Auth | Register (customer only), login email/password + Google, role escalation attempts blocked, redirects by role, expired/tampered/wrong-issuer JWT rejected, banned user blocked with valid JWT. |
| RBAC/ownership | Role matrix tested for every endpoint group; Customer A cannot read/mutate Customer B data; Operator A cannot read/mutate Operator B requests. |
| Request lifecycle | Happy path + reject + cancel (customer/admin) + reassignment + invalid transitions all behave per WORKFLOW.md; attempts to skip steps fail 409. |
| Fees | Unit tests for estimated and final fee rounding, price snapshot immunity, operator cannot override prices/amounts. |
| Payments | Tests: checkout amount from DB only; signature verification; paid webhook → PAID; failed/expired/cancelled → FAILED + retry; duplicate webhook idempotent; duplicate PAID prevented by index/guard; verify endpoint retrieves from Stripe not query params. |
| Recycling | Sum validation exact/tolerance boundary; center active check; partial processing; completion only when all PROCESSED; immutable after completion. |
| Uploads | Type/spoofed MIME/size/purpose-role tests; ImgBB mocked. |
| Notifications | Correct recipients created per trigger matrix; ownership on read/mark-read. |
| Aggregations | Seed deterministic dataset and assert all dashboard metrics/charts match computed expectations, including zero-fill months. |
| AI | Validation limits; system instruction contains no platform data; upstream error/timeout mapped; loading/error UI; API key not in client. |
| UI | Manual responsive checklist across all pages; loading/skeleton and error pages verified. |
| Submission | Live URLs, GitHub repo, three demo credentials verified against deployed environment. |

<!-- END -->

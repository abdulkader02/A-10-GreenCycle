# Architecture & Product Decisions

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT); Stripe test/live requires a supported-country account
**Version:** 1.1 (2026-12-17)

This file records (1) accepted architecture decisions (ADRs) that bind implementation and (2) open product/engineering decisions (ODs) that require user confirmation before the phase that depends on them. References such as `AD-04`, `OD-01` in other documents resolve here.

**Rules for changing decisions**
- An accepted ADR may only be changed by adding a new ADR that supersedes it (never silently editing history); update affected docs and tests in the same change.
- Resolve each OD before its gate phase by recording `Resolved: <date> — <outcome>` in §2 and updating affected contracts. Any deviation from the assignment or confirmed stack requires an ADR.
- Planning references to Better Auth behavior are based on docs/source verification at planning time and **MUST be re-verified against the pinned version in Phase 03** (`ARCHITECTURE.md §6`, `DATABASE.md §2`). Any mismatch triggers a new ADR before feature work depends on it.

---

## 1. Architecture Decisions (Accepted for Planning)

| ID | Decision | Status |
|---|---|---|
| AD-01 | npm workspaces monorepo (`apps/web`, `apps/api`, `packages/shared`) | Accepted |
| AD-02 | Next.js renders UI/auth; Express owns domain API and is the only writer of domain collections | Accepted |
| AD-03 | Better Auth in Next.js is sole identity authority; Express verifies short-lived EdDSA JWTs via JWKS | Accepted |
| AD-04 | Admin/operator identity operations go through a secret-protected Next.js Internal Identity Bridge called by Express | Accepted |
| AD-05 | Admin account is created only by an idempotent server-side bootstrap script; no HTTP bootstrap endpoint | Accepted |
| AD-06 | Single shared MongoDB database with explicit collection ownership and naming | Accepted |
| AD-07 | Better Auth MongoDB adapter ObjectId user IDs (24-hex strings) are the canonical ids across services | Accepted |
| AD-08 | Money as integer minor units, weights in kg, server-authoritative fees with snapshots | Accepted |
| AD-09 | Payment transaction status vocabulary is `PENDING`/`PAID`/`FAILED`; cancelled/expired attempts stored `FAILED` with reason | Accepted |
| AD-10 | Two-step collection finalization: record collection → `COLLECTED`; confirm fee → `AWAITING_PAYMENT` | Accepted |
| AD-11 | Stripe Checkout hosted session with server-derived amount; success redirect is display-only | Accepted |
| AD-12 | Payment reconciliation via signed webhook + server-side verify endpoint, idempotent with partial unique indexes | Accepted |
| AD-13 | Request transitions use atomic conditional updates; no multi-document transactions required | Accepted |
| AD-14 | No Framer Motion/Motion dependency; use CSS/Tailwind transitions | Accepted |
| AD-15 | Out of scope: WebSockets, queues/Redis, batch management, external recycling-center integration | Accepted |
| AD-16 | Add `acceptedExamples: string[]` to WasteCategory and Admin category form | Accepted |
| AD-17 | "Used" means referenced by any request regardless of status; delete blocked, deactivate offered | Accepted |
| AD-18 | In-app notifications only (no email/SMS/push; no email verification/password reset/2FA) | Accepted |
| AD-19 | Notifications are best-effort after the primary transition; no queue or transaction coupling | Accepted |
| AD-20 | No API version prefix (`/api/...`) | Accepted |

### AD-01 — npm workspaces monorepo
- **Context:** Assignment requires Next.js frontend, Express backend with TypeScript, and shared validation/contracts; a single repository is submitted.
- **Decision:** Use npm workspaces with `apps/web` (Next.js App Router, Tailwind, shadcn/ui, Better Auth), `apps/api` (Express, Mongoose, Stripe, ImgBB, Gemini), and `packages/shared` (framework-agnostic enums, constants, Zod schemas, DTO types). Root scripts orchestrate dev/build/lint/typecheck/test.
- **Consequences:** Shared schemas stay in sync; no second package manager; `packages/shared` must contain no server-only code or secrets and must be importable by both Next.js and Node/Express builds. Avoids Nx/Turborepo overhead for this size.

### AD-02 — Next.js for UI/auth, Express as the single domain API
- **Context:** Better Auth has a documented Next.js integration; assignment also requires Node/Express and business logic separation.
- **Decision:** Next.js owns pages, route handlers for `/api/auth/*`, `/api/internal/identity/*`, and UI/server-side public page reads via Express REST. Express owns all domain endpoints under `/api/*` and is the only writer of domain MongoDB collections. Next.js never reads/writes domain collections directly with Mongoose/MongoDB.
- **Consequences:** Single authoritative business layer; browser talks to two origins (web for auth/page, API for data) with CORS allowlist; server components fetch public data through Express; slight extra network hop for server-rendered public data is acceptable.

### AD-03 — Better Auth is the sole authentication authority; Express verifies JWTs via JWKS
- **Context:** Requirement asks Better Auth + JWT with role restrictions; duplicating auth logic in Express is forbidden.
- **Decision:** Better Auth runs in Next.js with MongoDB adapter, email/password, Google OAuth, admin plugin (`defaultRole: "customer"`), and JWT plugin (EdDSA, 15-minute expiry, issuer/audience = `BETTER_AUTH_URL`). Browser obtains JWTs from `/api/auth/token` and sends `Authorization: Bearer` to Express. Express verifies signature/claims via remote JWKS (`jose`) and then loads the user from DB for authoritative role/banned checks. Express never hashes/verifies passwords or manages sessions.
- **Consequences:** No shared symmetric JWT secret between apps; key rotation via JWKS; JWKS network dependency (cached, fail closed); logout leaves outstanding JWT valid ≤15 min but DB role/ban checks still apply (`SECURITY.md §2.2`); Better Auth behavior must be re-verified in P03.

### AD-04 — Internal Identity Bridge for identity mutations initiated by Admin/Profile flows
- **Context:** Admin creates/updates/deactivates/deletes operators and users update profiles through Express-authorized endpoints, but Better Auth (the only password/user store) lives in Next.js. Letting the browser call Better Auth admin APIs directly would split admin UX across two APIs and skip domain guards.
- **Decision:** Next.js exposes secret-protected `/api/internal/identity/*` routes called only by Express server-to-server using `x-internal-secret` (timing-safe compare, fail closed). Express authenticates/authorizes the original user and enforces domain guards (e.g., operator unused); bridge calls Better Auth trusted server APIs (`auth.api.createUser`) or tightly scoped Better Auth collection helpers for profile/deactivate/activate/delete. HTTP bridge allows creating only `operator` accounts; admin creation is in-process bootstrap only.
- **Consequences:** Single admin API and consistent validation; requires shared secret and reachable web→API network path; bridge must be tightly restricted (`SECURITY.md §4`); partial failures handled by idempotent bridge actions and 502 mapping.

### AD-05 — Admin bootstrap script, no public admin creation endpoint
- **Context:** Assignment requires an Admin role; public admin signup would be an escalation hole. Seeding a password hash manually duplicates password handling.
- **Decision:** `apps/web/scripts/bootstrap-admin.ts` uses `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (optional phone) and Better Auth's trusted server-side `createUser` with `role:"admin"`, idempotent (does nothing if an admin already exists). Never exposed over HTTP. Operators are created only by Admins via the normal admin API.
- **Consequences:** Deployment requires a one-time script run; credentials come from env/secrets and are not logged; re-running safely does nothing.

### AD-06 — Shared MongoDB database with explicit ownership and naming
- **Context:** Better Auth MongoDB adapter and domain collections must share user ids; multiple databases/engines add complexity without assignment need.
- **Decision:** One MongoDB database (`MONGODB_URI` + `MONGODB_DB`) containing Better Auth collections (`user`, `session`, `account`, `verification`, `jwks` — singular, as created by the adapter) and domain collections (`wastecategories`, `serviceareas`, `recyclingcenters`, `collectionrequests`, `payments`, `stripewebhookevents`, `notifications` — explicit plural names in Mongoose). Ownership/write paths per `DATABASE.md`.
- **Consequences:** No duplicate user data; references use user `_id`; migrations/index creation must respect adapter behavior; domain code never writes auth collections directly (except bridge helpers owned by web).

### AD-07 — ObjectId user ids (24-hex strings) across services
- **Context:** Better Auth MongoDB adapter defaults to ObjectId ids; JWT `sub` and domain references need a consistent type.
- **Decision:** Canonical user id is Better Auth's ObjectId string (24 hex). Express validates JWT `sub` as 24-hex and casts references to `ObjectId` in domain schemas. Domain docs generated by Mongoose use ObjectId ids serialized as strings.
- **Consequences:** Matches adapter defaults with no custom ID generation; invalid ids rejected as 400; must re-verify adapter id behavior in P03.

### AD-08 — Integer minor units, kg weights, server-authoritative fee snapshots
- **Context:** Floating-point money errors are common; assignment requires fee calculation, receipt/final amount, and snapshot integrity.
- **Decision:** Store money as integer minor units (e.g., cents) in `*Minor` fields; weights in kilograms (number, ≤3 decimals). Fee math (`Math.round(weight × unitPricePerKgMinor)`) runs only in Express. Request creation snapshots category name, unit price, customer info, area name/city, and currency; collection/confirmation uses saved unit price; final fee frozen before `AWAITING_PAYMENT`.
- **Consequences:** Frontend previews are display-only; currency single platform-wide (OD-03); tests pin rounding examples; historical request amounts immune to catalogue changes.

### AD-09 — Payment transaction statuses are PENDING/PAID/FAILED
- **Context:** Request-level payment state includes `UNPAID` (no attempt yet), but individual payment transactions always originate as an attempt. Cancelled-by-user/expired checkout sessions need a stored outcome.
- **Decision:** `payments.status` ∈ `{PENDING, PAID, FAILED}`; `UNPAID` is never stored on a transaction. Cancelled/expired/superseded sessions are stored `FAILED` with descriptive `failureReason`. Request-level `paymentStatus` remains `UNPAID/PENDING/PAID/FAILED`.
- **Consequences:** Simpler payment history; UI maps `FAILED` + reason for display; no separate CANCELLED/EXPIRED statuses.

### AD-10 — Two-step collection and fee confirmation
- **Context:** Assignment text for Step 5 says status becomes `AWAITING_PAYMENT` after collection in one place and after the operator confirms the final amount in another (GAP-05).
- **Decision:** Recording collection (actual weights per item) sets status `COLLECTED` and saves actual item fees plus a computed draft `finalFeeMinor`. A separate operator action "Confirm Final Fee" recomputes/freezes `finalFeeMinor` and sets `AWAITING_PAYMENT`, which notifies the customer to pay. Payment is possible only in `AWAITING_PAYMENT`.
- **Consequences:** Matches both statements and prevents charging before the operator confirms final weights; adds one state/endpoint/UI confirmation; amount immutable after confirmation.

### AD-11 — Stripe Checkout hosted session; amount derived from DB
- **Context:** Assignment requires Stripe payment; PCI scope and server authority must be preserved.
- **Decision:** Server creates a Stripe Checkout Session (`mode=payment`, single line item) with amount/currency taken solely from the stored `finalFeeMinor`/currency; redirects customer to hosted Checkout. Success/cancel URLs only route back to the detail page with `session_id`; frontend calls `POST /api/payments/verify`, which retrieves the session/PaymentIntent from Stripe server-side. Client-submitted amounts/status are never accepted.
- **Consequences:** No card data touches GreenCycle; requires public API webhook endpoint and server-side verification; success page must not show "paid" until API confirms.

### AD-12 — Idempotent reconciliation with webhook, verify endpoint, and partial unique indexes
- **Context:** Webhooks can arrive out of order, duplicate, be delayed, or fail; customers may abandon/retry payments; concurrent verify/webhook can race.
- **Decision:** Use both a signature-verified webhook (event dedupe via unique `stripewebhookevents.eventId`) and the owner-scoped verify endpoint as reconciliation triggers. Reconcile functions are conditional/idempotent. Partial unique indexes enforce at most one `PENDING` and one `PAID` payment per request; request transition uses an atomic filter on `AWAITING_PAYMENT` + `paymentStatus != PAID`. Duplicate paid attempts are anomalies, never overwritten; no refund automation.
- **Consequences:** Works on standalone MongoDB without multi-document transactions; requires careful tests for concurrency and crash ordering; manual refunds outside system.

### AD-13 — Atomic conditional updates for state transitions
- **Context:** Concurrent actor actions (e.g., cancel vs approve, payment vs reject) must not leave inconsistent state; MongoDB may be standalone without transactions in local dev.
- **Decision:** Every request transition is a single-document conditional `findOneAndUpdate` filtered by `_id`, expected current status, and (for operator actions) `operatorId`; on no-match return 409 `INVALID_STATE` (or 403/404 per ownership flow). Append `statusHistory` via the same update. Cross-document steps (notification, payment attempt/request update) are ordered and retry-safe rather than transaction-dependent.
- **Consequences:** Safe on replica set or standalone; services must be designed carefully around multi-document payment reconcile ordering (`WORKFLOW.md §6`); no long-lived locks.

### AD-14 — No Framer Motion/Motion dependency
- **Context:** Assignment stack lists Framer Motion as optional; user confirmed Tailwind + shadcn/ui.
- **Decision:** Use CSS/Tailwind transitions (hover/fade) and shadcn/ui defaults; do not install Motion/Framer Motion. Subtle animations only.
- **Consequences:** Fewer dependencies/bundle size; no complex animation features; remains compliant with optional stack.

### AD-15 — Explicit non-goals (no real-time, queues, batch management, external recycling integration)
- **Context:** Assignment excludes features that add infrastructure complexity; task says avoid overengineering.
- **Decision:** No WebSockets, SSE, background queues/workers, Redis, batch pickup management, transportation routing, or external recycling-center API integration. Notifications are fetched via REST on load/actions (and optional simple refresh interval); payments reconcile only via webhook/verify.
- **Consequences:** Simpler deployment; status changes require reload/navigation/refetch; expired session cleanup is lazy on next checkout/verify; no message broker.

### AD-16 — `acceptedExamples` on waste categories
- **Context:** Public categories page must show "Examples of accepted waste", while Admin category requirements omit such a field (GAP-01).
- **Decision:** Add `acceptedExamples: string[]` (1–20 strings, each 1–80 chars) as a required category/admin-form field displayed on the public categories page. It is stored on the category (and updated with it); requests snapshot only category name and unit price, not `acceptedExamples`.
- **Consequences:** Slight extension beyond listed admin fields, necessary to satisfy mandatory public page content; existing docs/tests/forms include it.

### AD-17 — "Used" means referenced by any request; delete blocked, deactivate offered
- **Context:** Assignment says categories already used in collection records must not be deleted, only deactivated; "used" is ambiguous (GAP-14), and same delete-guard pattern is applied to areas, recycling centers, operators.
- **Decision:** "Used" = referenced by **any** collection request document regardless of status (including rejected/cancelled/requested), and for recycling centers by processed item recycling records; operators by `operatorId`. Deleting referenced entities returns 409 `*_IN_USE` (or `OPERATOR_IN_USE`); UI suggests deactivation instead. Operators/centers/categories/areas referenced indirectly by historical snapshots remain protected.
- **Consequences:** Maximum historical integrity; slightly stricter deletion than "has actual collection records" only; matches audit/report snapshots.

### AD-18 — In-app notifications only; no email/reset infrastructure
- **Context:** Assignment requires in-app notifications with unread handling; stack has no email provider. Password reset/email verification are not listed requirements.
- **Decision:** Notifications are stored in `notifications` and accessed via REST with unread count/mark read/mark all read; no email/SMS/push, no email verification, no password reset, no 2FA. Operators receive temporary passwords out-of-band from Admin.
- **Consequences:** Less infrastructure and scope; users cannot self-recover passwords; documented as accepted scope limits (`SECURITY.md §11`).

### AD-19 — Best-effort notifications after primary transition
- **Context:** Notification failure should not undo a collection/payment/recycling transition, and standalone MongoDB lacks multi-doc transactions.
- **Decision:** Create notifications after the authoritative DB mutation succeeds, in a try/catch (log failure, do not rollback or fail the business action). Admin recipient lookup is done at notification time (active admins); missing recipients skipped.
- **Consequences:** At-least-zero delivery for notifications in rare failure cases; business state remains consistent; notification tests use mocked/real DB creation after transition.

### AD-20 — No API version prefix
- **Context:** Single deployed frontend and backend in one submission; versioned URLs add ceremony without benefit.
- **Decision:** Express routes are mounted at `/api/...` (e.g., `/api/customer/requests`), no `/v1` prefix. Contract changes are handled by updating docs/code together.
- **Consequences:** Simpler frontend config and tests; future breaking changes would require adding versioning via a new ADR.

---

## 2. Product & Engineering Decisions (OD-01..OD-12)

**Status (2026-12-17):** OD-01, OD-02, OD-04, OD-05, OD-06, OD-07, OD-08, OD-09, OD-10, OD-11 and OD-12 are **Resolved** by user review on 2026-12-17. **OD-03 currency resolved 2026-12-17: platform currency is BDT** (integer minor units, 100 poisha = 1 BDT); the Stripe supported-country entity/account requirement remains an operational prerequisite for Stripe test/live keys. Design contracts in the other planning documents reflect every resolved decision (including the OD-04 and OD-05 revisions and the OD-03 BDT currency decision).

### 2.1 Resolved decisions (2026-12-17)

> **OD-01 — Resolved (2026-12-17):** Accepted proposed default — minimal Admin CRUD for recycling centers (`/admin/recycling-centers`, `recyclingcenters` collection, endpoints #41–45) so Operators can select an active center. Contracts unchanged; phases affected: P07 (center CRUD), P13 (center selection/usage).

> **OD-02 — Resolved (2026-12-17):** Accepted proposed default — short static `/about`, `/privacy-policy`, and `/terms` pages with clearly standard/placeholder platform and legal text (no fabricated claims), linked in navbar/footer; content may be replaced later. Contracts unchanged; phase affected: P06.

> **OD-04 — Resolved (2026-12-17):** **Modified default** — Email/password registration still requires `phone`. Google-created accounts may omit `phone` at sign-up, but Customers must complete a valid phone number in their profile before submitting a pickup request: `/dashboard/profile` prompts completion; `/dashboard/request-pickup` checks the profile and blocks the form with a prompt/link to `/dashboard/profile`; Express rejects `POST /api/customer/requests` while authoritative `user.phone` is missing/invalid with **400 `VALIDATION_ERROR`** (`details: [{ path: "profile.phone", message: "Complete your phone number in your profile before submitting a pickup request" }]`). Rationale: Google OAuth is not guaranteed to return a phone, while Operators need a contact phone for pickup. Docs updated: SRS SR-AUTH-02/SR-CUST-02/SR-CUST-07/BR-02, WORKFLOW T1, API #14, DATABASE §2.2/§3.6, ARCHITECTURE §6/§10.1, SECURITY §2.1/§2.3/§3.2, PRD FR-CUST-02/GAP-07/BR-13/assumptions, ROADMAP P03/P05/P08. Phases affected: P03, P05, P08.

> **OD-05 — Resolved (2026-12-17):** **Modified default** — Customer cancel (own request) and Admin cancel are allowed only in `{REQUESTED, APPROVED, SCHEDULED}`. Admin reject is allowed only in `{REQUESTED}`; reject attempts in `APPROVED`, `SCHEDULED`, or any later status return 409 `INVALID_STATE` (after approval, Admin cancels instead). Because no Operator is assigned in `REQUESTED`, rejection notifies the Customer (`REQUEST_REJECTED`) and no operator notification applies. Rationale: user decision; restricts rejection to the pre-assignment review stage while preserving pre-collection cancellation. Docs updated: WORKFLOW §1/§2.1/§3/§3.1/§4/§8, SRS SR-ADM-05/BR-07, API #17/#57/#59, PRD FR-ADM-08/FR-ADM-11/GAP-11/BR-05, ARCHITECTURE §5, SECURITY §3.2, ROADMAP P10, AGENTS §6. Phase affected: P10.

> **OD-06 — Resolved (2026-12-17):** Accepted proposed default — dashboard card and chart definitions exactly as specified in `WORKFLOW.md §9`: pending = statuses `{REQUESTED, APPROVED}`; scheduled = `SCHEDULED`; completed = `COMPLETED`; operator new assigned = `APPROVED`; operator collected = `{COLLECTED, AWAITING_PAYMENT, PAID, COMPLETED}`; admin/customer revenue = Σ PAID payments; monthly series = last 12 UTC months zero-filled. Contracts unchanged; phase affected: P15.

> **OD-07 — Resolved (2026-12-17):** Accepted proposed default — pickup time slots `MORNING_09_12` (9:00 AM–12:00 PM), `AFTERNOON_12_15` (12:00–3:00 PM), `EVENING_15_18` (3:00–6:00 PM) as a shared fixed enum. Contracts unchanged; phases affected: P08, P11.

> **OD-08 — Resolved (2026-12-17):** Accepted proposed default — first schedule allowed in `APPROVED` (→ `SCHEDULED`); reschedule allowed in `SCHEDULED` (date ≥ today, valid slot, replaces schedule, status unchanged, history note, notifies customer); no scheduling after collection. Contracts unchanged; phase affected: P11.

> **OD-09 — Resolved (2026-12-17):** Accepted proposed default — shared profile page for all roles: `/dashboard/profile` (customer layout), `/operator/profile`, `/admin/profile`; users view/edit own `name`, `phone`, `image` via `/api/profile`; no role/email/password editing. Contracts unchanged; phases affected: P05, P06.

> **OD-10 — Resolved (2026-12-17):** Accepted proposed default — AI assistant is Customer-only: `POST /api/ai/chat` requires role `customer`; chat UI at `/dashboard/ai-assistant` under customer layout. Contracts unchanged; phase affected: P14.

> **OD-11 — Resolved (2026-12-17):** Accepted proposed default — partial recycling processing allowed: `POST /api/operator/requests/:id/recycling` may process one or more items while request is `PAID`; unsubmitted items remain `PENDING`; completion requires every item `PROCESSED`. Contracts unchanged; phase affected: P13.

> **OD-12 — Resolved (2026-12-17):** Accepted proposed default — deploy web on Vercel, API on Render/Railway, MongoDB Atlas, with managed Stripe, ImgBB, and Google AI Studio Gemini credentials; URLs via provider defaults (live Stripe subject to OD-03). Contracts unchanged; phase affected: P16.

> **OD-03 — Currency resolved (2026-12-17):** Platform currency is **BDT (Bangladeshi taka)**, stored as integer minor units with **100 poisha = 1 BDT** (two-decimal minor unit). Use lowercase ISO-4217 `"bdt"` in stored snapshots/JSON/env (`STRIPE_CURRENCY=bdt`, required from env with no fallback/default in code). All monetary fields remain integer `*Minor` (e.g., 1 BDT = 100 minor units; `pricePerKgMinor`, `finalFeeMinor`, `amountMinor`). Stripe remains the confirmed payment provider: live/test Stripe operations still require a Stripe-supported-country entity/account because Stripe does not support Bangladesh-registered merchant accounts (`§2.2`); BDT charges on such an account convert to its settlement currency. No local-provider substitution is approved (would require a new ADR). Docs updated: SRS §1.3/§3.6, WORKFLOW §5–§6, API §1.5/§2 examples, DATABASE §1/§4/§5.1, ARCHITECTURE §10.1/§11, SECURITY §5/§9, PRD GAP-10/GAP-15/assumptions, ROADMAP OD-03/P12/P16, AGENTS/README/.env.example. Phases affected: P12, P16.

### 2.2 OD-03 — Payment provider viability & platform currency (currency resolved: BDT)

| ID | Decision | Status | Affected docs | Gate |
|---|---|---|---|---|
| OD-03 | Payment-provider availability for a Bangladesh-based business and the platform currency | **Currency resolved (2026-12-17): BDT (`bdt`), integer minor units, 100 poisha = 1 BDT.** Stripe remains the confirmed stack; a supported-country entity/account is still required for Stripe test/live operations. | SRS §3.6, WORKFLOW §5–§6, API §1.5/§5, DATABASE §1/§4/§5.1, ARCHITECTURE §10.1, SECURITY §5/§9, PRD GAP-10/GAP-15/assumptions, ROADMAP P12/P16 | P12 (checkout/webhook/verify implementation; mocked Stripe tests use BDT), P16 (live/test-mode Stripe keys require a supported-country account) |

**Verified findings (2026-12-17; public Stripe documentation):**

- **Bangladesh is not a supported Stripe account country.** Stripe's global availability page (https://stripe.com/global) lists the countries/regions where Stripe is currently supported (including "Extended network" and "Preview" entries); Bangladesh is not listed. A business registered in Bangladesh cannot open a standard Stripe merchant account in Bangladesh.
- **Connect cross-border payouts is not a substitute.** Stripe's payouts documentation (https://docs.stripe.com/payouts) states Bangladesh bank accounts are "only available for Connect cross-border payouts accounts". That feature lets platforms in supported regions pay out to connected accounts; it is not a merchant account for a Bangladesh-based business accepting payments. GreenCycle also has no multi-party marketplace/seller model.
- **Stripe Atlas is a possible route to a supported-country entity, not a Bangladesh account.** Stripe's Atlas pages (https://stripe.com/atlas, https://docs.stripe.com/atlas/signup) state founders can apply from anywhere in the world to form a US (Delaware) company (no US citizenship/residency required), with paid incorporation and ongoing US tax/registered-agent/compliance obligations; approval for Stripe payments is not guaranteed and restricted-business checks apply. The Stripe account would belong to the supported-country entity (e.g., account country US), not to a Bangladesh entity.
- **Currency support.**
  - **BDT (Bangladeshi taka):** Stripe's Supported currencies page (https://docs.stripe.com/currencies) lists BDT among supported presentment currencies (two-decimal; minor unit paisa), and its per-country presentment table included `bdt` for every listed supported account country (including US) when retrieved on 2026-12-17. A supported-country Stripe account can therefore present/charge in BDT; this does **not** create a Bangladesh merchant account or BDT settlement to a Bangladesh bank. By default Stripe converts BDT charges into the account's settlement currency (e.g., USD); charge minimums/limits and account eligibility must be verified in Stripe docs/dashboard before enabling.
  - **USD:** supported as presentment and settlement currency for a US account; simplest and matches the account's settlement currency.
- **Bottom line (verified 2026-12-17):** keeping the assignment-mandated Stripe integration requires a Stripe-supported-country business entity/account. Live Stripe operations remain blocked for a Bangladesh-registered business without such an account. The currency portion was resolved on 2026-12-17 as **BDT (`bdt`)**, stored in integer minor units with 100 poisha = 1 BDT; the supported-country account requirement remains an operational prerequisite for Stripe test/live keys. Unit tests with mocked Stripe are unaffected.

**Options for user decision:**

| Option | What it means | Currency implications | Code/contract impact |
|---|---|---|---|
| **A. Stripe via a supported-country entity** (e.g., US company via Stripe Atlas or an existing non-Bangladesh entity) — only path that keeps Stripe | Apply for a supported-country entity + Stripe account (approval, cost, and US tax/filing obligations apply) | Choose **USD** (simplest; US account settlement; customers may incur card issuer FX/cross-border fees) or **BDT presentment** (local prices; Stripe converts BDT→settlement currency with FX; verify BDT minimum/eligibility). Still one platform currency via env `STRIPE_CURRENCY`, no hardcoded default | None to the API/DB contract (currency is an env-provided snapshot); set `STRIPE_CURRENCY` after decision; all amounts remain integer minor units |
| **B. Bangladesh-registered business + local provider** (e.g., SSLCOMMERZ/bKash/Nagad/aamarPay/ShurjoPay — to be evaluated) | Opens a local BDT merchant account, but **drops the assignment-mandated Stripe integration** unless the instructor approves the substitution in writing | Likely BDT; same minor-unit model | High: requires a new ADR; rewrite `WORKFLOW §6`, `API #20–22`, `DATABASE §5`, `SECURITY §5`, `ARCHITECTURE §10.1`, payment UI/flows and tests |
| **C. Stripe test mode only for the assignment demo** (test account tied to a supported-country entity, e.g., provided by team/instructor/Atlas) | Demonstrates the Stripe integration for grading only; does not give a Bangladesh business live payment acceptance | Test-mode USD or BDT presentment | None; document the limitation in README/submission |

**Resolution (2026-12-17):** User decided the platform currency is **BDT (Bangladeshi taka)**, stored as integer minor units with **100 poisha = 1 BDT** (`bdt` lowercase ISO-4217; `STRIPE_CURRENCY=bdt`, required from env with no default). Stripe remains the confirmed stack; no local-provider substitution is approved. Options A/B/C above remain historical context for the supported-country account/entity prerequisite: Stripe test-mode/live credentials still require a supported-country Stripe account (e.g., option A or C). Automated P12 tests use mocked Stripe with BDT values; no code may assume USD or any other currency.

---

## 3. Better Auth Verification Notes (`better-auth@1.7.30`)

**Verified 2026-12-17 during Stage 2 implementation** against the pinned `better-auth@1.7.30` package, using memory-adapter tests plus `apps/web/scripts/verify-auth-mongo.ts` on an isolated real-MongoDB database (temp DB dropped afterward):

1. **Adapter/collections/ids:** `mongodbAdapter(client.db(MONGODB_DB), { client })` keeps ObjectId ids (24-hex strings) and model-named collections (`user`, `session`, `account`, `verification`, plus `jwks` from the JWT plugin). Adapter auto-creates the unique email index on `user` (verified name `user_email_uidx`); raw duplicate email insert fails with E11000 and duplicate signup returns `422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` case-insensitively.
2. **Admin plugin field protection (verified deviation in detail):** `role`, `banned`, `banReason`, `banExpires` are `input: false`.
   - Public create/signup supplying `role`, `banReason`, or `banExpires` fails with `400 FIELD_NOT_ALLOWED`.
   - `banned` has a schema default (`false`), so supplying `banned: true` on public create is **ignored and stored as `false`** (it does not error).
   - `update-user` supplying `role`, `banned: true`, or other admin-plugin fields fails with `400 FIELD_NOT_ALLOWED`; stored values are unchanged.
   - Application defense in depth: `databaseHooks.user.create.before` forces `role: "customer"`, `banned: false`, `banReason: null`, `banExpires: null`, and trims `name` for public email signup (`/sign-up/email`) and OAuth callback creation (`/callback/*`). Trusted server-side `createUser` bypasses this hook.
3. **`phone` additional field:** `user.additionalFields.phone = { type: "string", required: false, input: true, validator: { input: phoneSchema } }` works for signup, `update-user`, and trusted `createUser`.
   - A `hooks.before` check on `/sign-up/email` validates the registration with shared `registerSchema`: missing/empty phone returns `400 PHONE_REQUIRED`; invalid values return `400 VALIDATION_ERROR`.
   - `update-user` updates `phone` when valid and rejects invalid phone with `400 VALIDATION_ERROR`; Omitting `phone` remains valid for Google/trusted accounts (stored `null`), and customers complete it later via `/complete-profile` (OD-04).
4. **Trusted user creation:** `auth.api.createUser` called server-side without request headers runs trusted. Better Auth's admin-plugin TypeScript narrows `role` to `"user" | "admin"`, but runtime accepts arbitrary role strings; `identity-admin.ts` wraps it with strict Zod validation (`operator`/`admin` only) and maps duplicate-email errors to `IdentityEmailTakenError` (`EMAIL_TAKEN`). `operator`/`admin` roles persist correctly and created users can sign in.
5. **Account linking (deviation/hardening):** `account.accountLinking` is set to `{ enabled: true, disableImplicitLinking: true }` so OAuth sign-in never implicitly merges/link-takes-over an existing account by email. Returning Google users match their linked `account` provider id; a new Google user creates its own `user` row (forced customer, phone optional). Explicit linking is not exposed.
6. **JWT/JWKS plugin:** `/api/auth/token` requires a session and returns `{ token }`; `/api/auth/jwks` returns public keys only (`alg: EdDSA`, `kty: OKP`, `crv: Ed25519`, no private `d`). Issuer and audience are `BETTER_AUTH_URL`; expiry is 15 minutes (900 s). `definePayload` adds `id`, `role`, `name`, `email` claims alongside `sub`/`iat`/`exp`/`iss`/`aud`; wrong-audience verification fails; `jwks` private keys are stored encrypted/managed in the `jwks` collection.
7. **Plugin typing:** plugins are passed through a `tuple(...)` helper to preserve Better Auth inference (needed so `session.user.role` and `admin.createUser` typecheck without weakening `any`); `nextCookies()` remains last. Route handler uses `toNextJsHandler(auth)` at `apps/web/src/app/api/auth/[...all]/route.ts`.
8. **Next route handlers / scripts:** server-only `auth.ts` is never imported by scripts; `createMongoAuth` reuses the same options builder with a script-owned `MongoClient`. Scripts validate env via `parseAuthEnv` and use `ADMIN_*` only in the bootstrap script.

Any future Better Auth upgrade must re-run `npm --workspace=@greencycle/web run test` and `npm --workspace=@greencycle/web run verify:auth`, and update this section if behavior changes.

---

## 4. Decision Log Format (for future updates)

When resolving an OD, replace the row status with:

> **OD-XX — Resolved (YYYY-MM-DD):** chosen option, short rationale, docs/contracts updated, phase affected.

When adding an ADR, append `AD-21`, `AD-22`, … in the table and body with Context / Decision / Consequences, and mark any superseded ADR as `Superseded by AD-XX`.

---

## 5. Stage 7 Implementation Notes (2026-12-17)

- **Request estimate fee rule (Stage 7):** customer request `estimatedWeightKg` is normalized to **2 decimal places** (kg) on the server; each item estimated fee is computed as `Math.round(normalizedEstimatedWeightKg * unitPricePerKgMinor)` (one rounding per item, integer BDT poisha); request `estimatedFeeMinor` is the sum of those integer item fees. The client review step shows a **preliminary** estimate only (display, same formula) and the saved server estimate is shown after submit/detail.
- **Upload purpose:** request waste item images use the existing shared `UPLOAD_PURPOSES` value `waste-image` (exact value) via `POST /api/uploads/image`.
- **Notifications:** Stage 7 creates best-effort in-app `NEW_REQUEST` notifications for active admins (read-only Better Auth `user` collection lookup: `role: "admin", banned: { $ne: true }`, projection `{ _id: 1 }`, no writes) and `REQUEST_CANCELLED` notifications for active admins plus assigned operator when present. Notification failures are logged and do not fail the primary request mutation.

---

## 6. Stage 9 Implementation Notes (2026-12-17)

- **Collection actual weights (Stage 9):** operator-recorded `actualWeightKg` is normalized to **2 decimal places** (kg) on the server; max **500 kg per item** (also <= global weight limit). `collectedAt` must be today or earlier (UTC date compare) and cannot be in the future.
- **Fee calculation (collection/confirm-fee):** per item `actualFeeMinor = Math.round(actualWeightKg * unitPricePerKgMinor)` (one rounding per item, integer BDT poisha), `finalFeeMinor` is the sum of item integer fees. Confirm-fee (T8) recomputes server-side from saved actual weights and saved unit prices.
- **Proof upload purpose:** collection proof images use existing shared `UPLOAD_PURPOSES` value **`"collection-proof"`** (exact value) via `POST /api/uploads/image`.


---

## 7. Stage 10 Implementation Notes (2026-12-18)

- **Stripe package/version:** `stripe@23.2.0` (exact). Pinned API version constant `STRIPE_API_VERSION = "2026-11-18.endive"` in `apps/api/src/modules/payments/stripe.ts`; all Stripe clients are created through this wrapper.
- **Webhook endpoint:** `POST /api/payments/webhook` (raw body via `express.raw`, mounted before `express.json()`). Signature verified with `STRIPE_WEBHOOK_SECRET` before any processing. Handled events only: `checkout.session.completed` (reconcile success only when `payment_status === "paid"`), `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.
- **Dedupe/idempotency:** Stripe event IDs are stored in `stripewebhookevents` before processing; already-`PROCESSED` events are skipped. Payment/request reconciliation is idempotent and conditional (no double PAID). Unique partial indexes enforce at most one `PAID` and one `PENDING` payment per request.
- **Expire-before-FAILED rule:** before marking a PENDING payment FAILED as cancelled/superseded (open session cannot be reused), the server expires the Stripe Checkout Session first. If expiry fails, the payment remains `PENDING` and the API returns an error (no silent state corruption). A declined/non-open session is not expired; retry creates a new session after marking the old attempt FAILED.
- **Verification source of truth:** verify endpoint retrieves session/PI from Stripe and never trusts success/cancel redirect URLs. Only verified Stripe data can mark payment/request PAID.
- **Amounts/currency:** checkout amount comes only from stored request `finalFeeMinor`; currency from env `STRIPE_CURRENCY=bdt` (required). Client-supplied amount/currency fields are rejected.
- **Notifications:** verified PAID reconciliation creates best-effort `PAYMENT_COMPLETED` in-app notification for the customer.
- **USD Stripe charge (2026-12-18, approved):** Stripe checkout charges in USD (`STRIPE_CURRENCY=usd`). `BDT_TO_USD_RATE` is a fixed owner-set env config (required, finite > 0; startup fails if missing/invalid). Conversion (one rounding per request total): `usdCents = Math.round(finalFeeMinor * BDT_TO_USD_RATE)` where `finalFeeMinor` is BDT poisha. Example (rate 0.00801925 USD/BDT): 100 poisha (1 BDT) -> 1 cent; 10000 poisha (100 BDT) -> 80 cents; 100000 poisha (1000 BDT) -> 802 cents.
- **Saved per payment:** `bdtAmountMinor`, `usdAmountMinor`, `exchangeRateBdtToUsd`, `currency` (usd). No ambiguous `amountMinor`. Existing payments are never recomputed from current config.
- **Min/max:** `usdAmountMinor < 50` => 422 `AMOUNT_BELOW_MINIMUM` (no Stripe call, request stays AWAITING_PAYMENT). `usdAmountMinor > 99999999` => 422 `AMOUNT_ABOVE_MAXIMUM`. Formula boundary at rate 0.00801925: 6172 poisha rounds to 49 (blocked), 6173 poisha rounds to 50 (allowed).
- **Reuse/verify:** open session reuse requires matching saved `requestId` + saved `usdAmountMinor` + saved `currency` (and open session). Verify/webhook compare Stripe amount/currency to saved `usdAmountMinor`/saved currency only.
- **Display:** customer request detail exposes read-only `paymentQuote` (server-computed, display-only, never accepted as input) showing BDT amount, rate, USD amount before Pay Now; card charge is USD. Admin/operator screens remain BDT.
- **Rate change note:** quote and checkout use the current `BDT_TO_USD_RATE`; a rate change between viewing and paying changes the charged amount, so rate changes should be rare and announced.


## 8. Stage 11 Implementation Notes (2026-12-18)

- **Recycling endpoints:** `POST /api/operator/requests/:id/recycling` (partial allowed, PAID+assigned only) and `POST /api/operator/requests/:id/complete` (all items PROCESSED required). Weight sum validation normalizes to 2 decimals and compares integer hundredths (e.g. 1.20+0.03==1.23 passes; 1.20+0.04==1.23 fails). Already-processed items return 409 and are not overwritten.
- **Notification type:** used existing `RECYCLING_COMPLETED` for recycling record saves (including partial saves) and `REQUEST_COMPLETED` for completion. No dedicated partial-recycling notification type exists in shared constants; kept `RECYCLING_COMPLETED` as closest existing value.
- **UI location:** operator recycling form is kept on `/operator/requests/[id]` (existing detail page) with recycling record + Mark completed actions; `/operator/recycling` is the list page (PAID/COMPLETED, search/filter/pagination) linking to that form.


## 9. Stage 12 Implementation Notes (2026-12-18)

- **Dashboard endpoints (new, role-scoped):** `GET /api/customer/dashboard` (own data), `GET /api/operator/dashboard` (own assigned requests), `GET /api/admin/dashboard` (global). Live MongoDB aggregation pipelines; UTC `YYYY-MM` month buckets; last 12 months zero-filled.
- **Revenue rule (paidAt-only):** revenue totals/monthly revenue/counts include only payments where `status="PAID"` and `paidAt` is a valid date. PAID payments missing `paidAt` are excluded (no `updatedAt` fallback) and treated as data anomalies for investigation. `docs/WORKFLOW.md §9` updated to match.
- **No seed scripts / no isSeed markers in this stage:** per approval, no dev seed scripts and no `isSeed`/`seedBatchId` model/auth changes. Dashboards show real zero/empty states when data is absent.
- **Charts:** `recharts@3.11.3` (exact) added to web after dry-run/approval; peer-compatible with React 19.
- **Verification status:** aggregation correctness verified by mocked API tests (shape, role scoping, 12-month zero-fill, paidAt-only revenue, empty zeros). Real-data correctness is unverified until real flows run against real data. Pending: real Stripe checkout/webhook/verify E2E (supported-country account), deployed-host smoke/E2E (Vercel+API+Atlas), real-data dashboard check.


## 10. Stage 14 Polish Notes (2026-12-18)

- **Admin request delete UI intentionally not added.** Delete remains backend-guarded (requests with collection/payment records must not be deleted). Spec requires delete UI only for categories, areas, centers, and operators; admin request actions are approve/reject/reassign/cancel. No API change.
- **Confirm dialogs (UI):** explicit confirm dialogs added for customer cancel/payment-continue (USD+BDT shown, checkout unchanged), operator confirm-fee/mark-completed, and admin approve/reject/reassign/cancel.

## 11. Stage 15 Deployment Notes (2026-12-18, planned/implemented in repo)

- **Vercel Hobby (API serverless):** `apps/api/vercel.json` sets `functions.api/index.ts.maxDuration = 300` (Hobby max/default 300s per Vercel docs). This covers the Gemini app timeout (15,000ms) plus DB/Stripe/network overhead.
- **Serverless entry:** `apps/api/api/index.ts` exports a Node handler with `config.api.bodyParser = false` and caches the Express app/DB connection across warm invocations. It copies the `server.ts` bootstrap pattern (`createApp`, `connectDb`/`getDbStatus`, `loadApiEnv`/`resolveJwksUrl`, `createStripeClient`).
- **Stripe webhook raw body:** Vercel body parsing is disabled for the API function; Express mounts `POST /api/payments/webhook` with `express.raw({ type: "application/json" })` before `express.json()` (`apps/api/src/app.ts`, `apps/api/src/modules/payments/payments.routes.ts`). Signature is verified with `STRIPE_WEBHOOK_SECRET` before processing.
- **Rewrite/path:** planned rewrite `/(.*) -> /api` routes requests to the API function. Path-preservation for Express is unverified until Preview smoke check confirms `GET /api/customer/requests` without token returns 401 (not 404).
- **Rate limit limitation:** existing in-memory per-IP rate limiting (including AI 10 req/10 min) remains as-is. In serverless deployments this state resets per instance/cold start and is not globally consistent; acceptable for assignment scope.
- **Cross-service URLs (deployment decision):** `BETTER_AUTH_URL`, `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WEB_URL`, and `BETTER_AUTH_JWKS_URL` are set for Production only. Preview smoke is limited to `/api/health` (200), `/api/customer/requests` without token (401), and `/api/payments/webhook` bad signature (400).
- **Public contact/social deployment values:** `NEXT_PUBLIC_CONTACT_EMAIL=green@cycle.com`, `NEXT_PUBLIC_CONTACT_PHONE=01700000000`, `NEXT_PUBLIC_SOCIAL_FACEBOOK_URL=https://www.facebook.com/`, `NEXT_PUBLIC_SOCIAL_X_URL=https://x.com/`, `NEXT_PUBLIC_SOCIAL_INSTAGRAM_URL=https://www.instagram.com/` (official homepages).

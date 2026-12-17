# Implementation Roadmap

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT); Stripe test/live requires a supported-country account
**Version:** 1.1 (2026-12-17)

This roadmap decomposes GreenCycle into 16 small, sequential, independently testable implementation phases (P01–P16) after planning (P00). Each phase produces a working, verifiable increment; no phase starts until its dependencies' exit criteria are met. Phase 01 begins **only after explicit user approval**.

---

## 1. Working Rules

1. **One phase at a time.** Implement only the current phase's scope. Report at each phase boundary (what changed, tests run, verification evidence, remaining issues) and wait for confirmation before beginning the next phase unless the user explicitly pre-approves a range.
2. **Vertical slices where practical.** Prefer a complete backend+frontend slice for a feature over building all backends first. Backend contracts are authoritative; UI is built against `API.md`.
3. **Contract-first discipline.** `docs/API.md`, `docs/DATABASE.md`, `docs/WORKFLOW.md`, and `docs/SRS.md` are normative. If implementation requires a contract change, update the relevant doc and `DECISIONS.md` first, and report the deviation.
4. **No fake data in app code.** Dashboards and lists use real API/MongoDB data. Test fixtures/seed scripts are test-only and never enabled in production routes.
5. **No scope creep.** Do not add packages, infrastructure, or features outside the assignment/confirmed stack (see `AGENTS.md`). Mandatory vs recommended scope is defined in `PRD.md`.
6. **Security is built in, not deferred.** Every phase applies validation, authentication/authorization, ownership, and error handling for its endpoints; security tests are written with the feature.
7. **Definition of Done for every phase:**
   - All listed deliverables implemented; acceptance criteria pass.
   - `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass (once tooling exists in P01).
   - New unit/integration tests pass; external services mocked in automated tests where real credentials are unavailable.
   - No secrets committed; `.env.example` updated for new env vars.
   - No unrelated files changed; docs updated if behavior/contracts changed.
   - Manual smoke check of the affected pages at mobile/tablet/desktop widths for UI phases.

---

## 2. Phase Overview

| Phase | Name | Depends on | Primary outcome |
|---|---|---|---|
| P00 | Requirement Analysis & Planning | — | Approved planning docs + `AGENTS.md` |
| P01 | Workspace, Tooling & Shared Foundation | P00 | Monorepo, strict TS, lint/test/build, env validation, `/api/health` |
| P02 | Database Models, Indexes & Shared Contracts | P01 | Mongoose models/indexes, Zod schemas, enums/constants, DB connection |
| P03 | Authentication & Identity (Better Auth) | P01, P02 | Register/login/Google/logout, JWT/JWKS, bootstrap admin, identity bridge |
| P04 | API Foundation, Security Middleware & Bridge Client | P02, P03 | Express pipeline, JWT verify, RBAC/ownership helpers, security middleware, bridge client |
| P05 | Shared Services: Profile, Notifications & Uploads | P03, P04 | Profile API, in-app notifications API, ImgBB upload + URL validation, profile pages |
| P06 | Public Website & App Shell | P02, P05 | Layout/theme/nav/footer, Home, Services, Categories (live), About/legal, public APIs |
| P07 | Admin Catalogue Management | P04, P05, P06 | Categories, service areas, recycling centers (OD-01) CRUD + Admin pages + guards |
| P08 | Customer Request Submission & Management | P05, P07 | 5-step request form, create/list/detail/cancel, waste images, request APIs |
| P09 | Admin Operator Management | P04, P07 | Operator create/list/detail/requests/update/deactivate/activate/delete + Admin UI |
| P10 | Admin Collection Request Management | P08, P09 | All requests list/search/filter/detail, approve/assign, reassign, reject, cancel, delete |
| P11 | Operator Collection Workflow | P10 | Operator layout, assigned lists/detail, schedule/reschedule, collection recording, confirm fee |
| P12 | Payments (Stripe) | P11, OD-03 | Checkout, verify, webhook, reconciliation, Pay Now UI, payment history/details |
| P13 | Recycling Processing & Completion | P12 | Recycling recording/validation, completion, summaries (Customer/Admin visible) |
| P14 | AI Assistant (Gemini) | P04, P06, P08 (customer shell) | `/api/ai/chat`, system instruction, safety/errors/rate limit, chat UI |
| P15 | Dashboards & Analytics (All Roles) | P08–P13 | All live dashboard metrics/charts (Recharts) per `WORKFLOW.md §9` + aggregation tests |
| P16 | Hardening, E2E QA, Deployment & Submission | All | Responsive/a11y/security verification, E2E, deploy, live demo accounts, submission |

### 2.1 Decision gates (OD-01..OD-12)

Status as of 2026-12-17 (full resolutions in `DECISIONS.md §2`). Resolved decisions are fixed; changing one requires updating `DECISIONS.md` and affected contracts before its phase. **OD-03 currency resolved: BDT (`bdt`), integer minor units with 100 poisha = 1 BDT**; a supported-country Stripe account remains required for Stripe test-mode/live operations (P16 deployment).

| Decision | Status (2026-12-17) | Needed by | Outcome / pending note |
|---|---|---|---|
| OD-01 Recycling center management | Resolved | P07 | Admin CRUD `/admin/recycling-centers` + `recyclingcenters` collection + endpoints #41–45 |
| OD-02 About/Privacy/Terms content | Resolved | P06 | Short static pages with clearly labeled placeholder/standard text |
| OD-03 Payment provider viability (Bangladesh-based business) & platform currency | Currency resolved (2026-12-17) | P12 / P16 | **Platform currency: BDT (`bdt`), integer minor units, 100 poisha = 1 BDT**; `STRIPE_CURRENCY=bdt` required from env, no code default. Stripe remains the confirmed provider; because Stripe does not support Bangladesh-registered merchant accounts, Stripe test/live keys still require a supported-country entity/account (e.g., US company via Stripe Atlas; approval/cost/tax obligations; BDT charges convert to settlement currency). No local-provider substitution without instructor approval + ADR. |
| OD-04 Google accounts missing phone | Resolved (modified) | P03/P05/P08 | `phone` optional at Google sign-up (email/password still requires it); must complete valid profile phone before submitting a pickup request — UI gate/link to profile + API 400 `VALIDATION_ERROR` details `profile.phone` |
| OD-05 Reject/cancel allowed statuses | Resolved (modified) | P10 | Customer cancel & Admin cancel: `{REQUESTED, APPROVED, SCHEDULED}`; Admin reject: `{REQUESTED}` only (APPROVED/SCHEDULED/later → 409 `INVALID_STATE`); reject notifies customer only |
| OD-06 Dashboard card definitions | Resolved | P15 | As specified in `WORKFLOW.md §9` |
| OD-07 Pickup time slots | Resolved | P08/P11 | `MORNING_09_12`, `AFTERNOON_12_15`, `EVENING_15_18` |
| OD-08 Reschedule rules | Resolved | P11 | First schedule in `APPROVED`; reschedule in `SCHEDULED` (date ≥ today, status unchanged, notify) |
| OD-09 Operator/Admin profile pages | Resolved | P05/P06 | Shared profile page for all roles (view/edit `name`, `phone`, `image`) |
| OD-10 AI assistant roles | Resolved | P14 | Customer-only |
| OD-11 Partial recycling processing | Resolved | P13 | Process a subset of items while `PAID`; complete when all `PROCESSED` |
| OD-12 Deployment providers | Resolved | P16 | Vercel (web) + Render/Railway (API) + MongoDB Atlas + managed Stripe/ImgBB/Gemini (Stripe test/live keys require a supported-country account; OD-03 currency resolved BDT) |

Resolve any remaining decision before its gate phase; record the outcome in `DECISIONS.md` and update affected docs/contracts.

---

## 3. Phase Details

### P00 — Requirement Analysis & Engineering Planning (this phase)
- **Deliverables:** `docs/PRD.md`, `docs/SRS.md`, `docs/WORKFLOW.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/SECURITY.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `AGENTS.md`.
- **Exit criteria (historical P00):** All ten files exist and are consistent; resolved decisions are recorded and OD-03 (payment provider/entity + currency) was listed open with verified findings/options in `DECISIONS.md §2.2` (currency later resolved 2026-12-17 as BDT); final planning report delivered; **explicit user approval of revised baseline received**. No application code or packages installed.

### P01 — Workspace, Tooling & Shared Foundation
- **Dependencies:** P00 approval.
- **Deliverables:**
  - npm workspaces monorepo: root `package.json`, `apps/web` (Next.js App Router + TypeScript + Tailwind + shadcn/ui initialized), `apps/api` (Express + TypeScript), `packages/shared`.
  - Root scripts: `dev`, `build`, `lint`, `typecheck`, `test`; shared TypeScript strict config; ESLint/Prettier config; `.gitignore`; `.env.example` files; concise README setup steps.
  - Test tooling: Vitest, Supertest (API), Playwright (E2E, configured for P06+); `server-only` guard for server modules.
  - Env validation skeletons (Zod `env.ts`) for web and API (fail fast listing variable names, never values). Do **not** define or default a platform currency in code; `STRIPE_CURRENCY` is required from env with no default (OD-03 currency finalized as BDT, `bdt`). Payment env validation is completed in P12.
  - Shared base enums/constants (roles, request statuses, payment statuses, recycling statuses, upload purposes, time slots per OD-07 resolved, limits).
  - API skeleton with `GET /api/health` and standard response/error envelope helpers.
- **Acceptance criteria:** `npm install` succeeds; `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` pass; web dev server renders a minimal page; API dev server responds 200 `{ success: true, data: { status: "ok" } }` at `/api/health`; missing required env vars produce clear startup errors naming variables only; no hardcoded/default platform currency exists in code/constants/env (currency is env-provided; OD-03 resolved BDT).
- **Tests:** health endpoint smoke test; env validation unit tests; shared constant tests.
- **Traceability:** PRD §3 (confirmed stack), Tech Stack challenge, P01.

### P02 — Database Models, Indexes & Shared Contracts
- **Dependencies:** P01.
- **Deliverables:**
  - MongoDB connection module (Mongoose) for API, plus read/write notes for Better Auth shared DB as per `DATABASE.md`.
  - Mongoose models with explicit collection names and indexes: `WasteCategory`, `ServiceArea`, `RecyclingCenter`, `CollectionRequest`, `Payment`, `StripeWebhookEvent`, `Notification` (including partial unique indexes for `payments` PENDING/PAID and unique `stripewebhookevents.eventId`, unique request number, name uniqueness strategy documented in `DATABASE.md`).
  - Model-level validation/enums matching `DATABASE.md`; timestamps; subdocument shapes (pickup, items, recycling, collection, statusHistory).
  - Shared Zod schemas/contracts for all request/update payloads and query params (`packages/shared`), with strict mutation schemas and shared DTO types.
  - Unit/integration tests for model defaults, indexes, snapshot fields, fee helper boundary examples (from `WORKFLOW.md §5`).
- **Acceptance criteria:** indexes exist as specified on a fresh test database (verified via `listIndexes`); partial unique indexes reject second PENDING/PAID payments for the same request; duplicate request number retries/unique constraint works; shared schemas accept valid samples and reject listed invalid/mass-assignment fields; fee math helper passes all worked examples; currency schema fields accept any valid ISO-4217 lowercase code snapshot with tests using an explicit test/config currency (platform currency is now BDT/`bdt` per OD-03, still env-provided with no hardcoded code default); request snapshot `customer.phone` is required non-null (OD-04).
- **Tests:** model/index tests against a test MongoDB database; Zod schema matrix tests; fee calculation unit tests.
- **Traceability:** FR-WF-01..04, FR-PAY-01..07 (persistence/contract support), CH-04 (payment invariants & indexes); `DATABASE.md`; `WORKFLOW.md §5`.

### P03 — Authentication & Identity (Better Auth)
- **Dependencies:** P01, P02, OD-04.
- **Deliverables:**
  - Better Auth instance in `apps/web` with MongoDB adapter, email/password, Google provider, admin plugin (`defaultRole: "customer"`), JWT plugin (15 m, issuer/audience = `BETTER_AUTH_URL`), `nextCookies()`, `phone` additional field; **re-verify all config behavior against pinned Better Auth version** and record any deviation in `DECISIONS.md`.
  - Route handlers `/api/auth/[...all]`; client auth utilities (`auth-client.ts`); register, login (email/password + Google), logout pages with validation and error states; role-based post-login redirects; Next middleware/session helpers for UX guards.
  - Server-side identity service (`IdentityAdminService`) and internal routes `/api/internal/identity/users...` protected by `x-internal-secret` (create operator, update profile, deactivate, activate, delete) per `API.md §8` and `SECURITY.md §4`.
  - Idempotent `apps/web/scripts/bootstrap-admin.ts` (in-process trusted `createUser` for admin; env credentials; no HTTP endpoint).
  - `GET/PATCH /api/profile` are intentionally implemented in P05 on top of the identity service created here; P03 verifies `/api/auth/token` + `/api/auth/jwks` are reachable and covered by tests.
- **Acceptance criteria:** Customer can register with email/password (phone required; role automatically `customer`), login, logout; Google sign-in works when credentials configured (otherwise documented manual test) and a Google-created account may have no phone at sign-up (role `customer`); JWT returned by `/api/auth/token` verifies via JWKS with EdDSA/iss/aud; tests confirm setting `role` at signup fails/ignored; bootstrap creates exactly one admin even if run twice; bridge requires secret and refuses admin creation/role escalation; unauthenticated dashboard routes redirect to `/login`.
- **Tests:** auth route integration tests; JWT claims/signature tests; bootstrap idempotency test; bridge secret/role restriction tests.
- **Traceability:** FR-AUTH-01..07, FR-AUTH-09, FR-AUTH-10 (JWT issuance); AD-03..07; OD-04.

### P04 — API Foundation, Security Middleware & Bridge Client
- **Dependencies:** P02, P03.
- **Deliverables:**
  - Express app structure: CORS allowlist, `helmet`, JSON body limits, raw-body mount reserved for webhook path, rate limiters, request logging without secrets, 404 handler, centralized error handler mapping AppError/Zod/Mongoose/duplicate key/upstream errors to the standard envelope.
  - Middleware: `validate` (params/query/body with strict Zod schemas), `requireAuth` (JWKS EdDSA verification + authoritative DB user/banned lookup), `requireRole`, ownership helper pattern; `env.ts` full validation.
  - Internal identity bridge client in API (timeout, error mapping, secret header) with tests against a mocked bridge server.
  - Core module/route scaffolding under `/api` following `ARCHITECTURE.md §5.4`; health endpoint retained; test-only protected probe routes may be used in tests but not shipped as public features.
- **Acceptance criteria:** integration tests prove missing/invalid/expired/tampered/wrong-issuer/algorithm tokens → 401; banned user with valid JWT → 403 `ACCOUNT_DISABLED`; wrong role → 403 `FORBIDDEN`; strict unknown-field rejection; error envelope consistent; no stack traces in production mode; CORS rejects non-allowlisted origin; bridge timeout/failure maps to 502.
- **Tests:** middleware unit/integration suite with test JWKS/key pair or mocked `jose` remote JWKS; CORS/helmet/limit tests; error mapping tests.
- **Traceability:** FR-AUTH-08, FR-AUTH-10..11, CH-02, NFR-02, NFR-09; `SECURITY.md §2–§4, §6, §10`.

### P05 — Shared Services: Profile, Notifications & Uploads
- **Dependencies:** P03, P04, OD-04, OD-09.
- **Deliverables:**
  - Profile endpoints (`GET/PATCH /api/profile`) through identity bridge; shared profile UI pages `/dashboard/profile` (customer layout), `/operator/profile`, `/admin/profile` (view + edit name/phone/image; phone completion prompt for Google users; role/email/password not editable).
  - Notifications module: model + helper `notify(recipientIds, type, title, message, requestId?)` (best-effort), endpoints #8–#11 (list with unread filter/pagination, unread count, mark one read, mark all read) with ownership; notification bell/dropdown integration in app shell (may complete in P06 when layout exists).
  - Uploads module: `POST /api/uploads/image` with multer memory storage, MIME + magic-byte validation, size limit, purpose→role map, ImgBB upload (`IMGBB_API_KEY` server-only), response DTO; reusable ImgBB URL validator; frontend `ImageUpload` component (preview, loading, error, replace/remove).
  - Tests for profile authorization, notification ownership, upload type/size/purpose mapping and URL allowlist.
- **Acceptance criteria:** all roles read/update own profile and upload profile image; Google user without phone can add one via `/dashboard/profile` (completion prompt visible), enabling later pickup request submission (OD-04); notification endpoints only affect own records; uploads accept valid jpeg/png/webp and reject SVG/GIF/spoofed/oversize with correct status/code; no `IMGBB_API_KEY` secret in client bundle.
- **Tests:** unit/integration with ImgBB mocked; ownership cross-user tests; component check for ImageUpload states.
- **Traceability:** FR-SYS-03, FR-SYS-04, FR-CUST-10, UI-02 (profile/notification areas); AD-18, AD-19; OD-09.

### P06 — Public Website & App Shell
- **Dependencies:** P02, P05, OD-02, OD-07.
- **Deliverables:**
  - Global app shell: theme (green palette, typography), responsive navbar (role-aware; Login/Register for guests; dashboard/logout for logged-in users), footer (links to About, Privacy, Terms, social/contact config), shadcn/ui components, loading skeletons and error/not-found pages, subtle CSS/Tailwind transitions (no Motion).
  - Public pages: `/` Home (hero with tagline + CTA, about/services overview, how-it-works, waste categories preview, challenges/testimonials content as appropriate — no fabricated statistics), `/services` (collection + recycling education sections), `/waste-categories` (live active categories from API with images, descriptions, `acceptedExamples`, price per kg where available; category details section/modal; Request Pickup button), `/about`, `/privacy-policy`, `/terms` (OD-02 content).
  - Public API endpoints: #1 health, #2/#3 active categories, #4 active service areas (auth), #5 active recycling centers (auth) — public catalogue reads live.
  - Auth pages styled consistently (from P03) and integrated into shell.
- **Acceptance criteria:** all public routes render live data (empty-state if no categories), navbar/footer links work, responsive 360/768/1280 without horizontal scroll, keyboard-accessible menus/dialogs, loading/error/empty states present, `acceptedExamples` visibly shown on categories page, no dead links, Lighthouse-style sanity check for semantics/contrast.
- **Tests:** Playwright smoke tests for public pages (mocked/real API), API tests for public endpoints returning only active records, responsive screenshot review.
- **Traceability:** FR-NAV-01..04, FR-FOOT-01, FR-HOME-01..06, FR-SERV-01..02, FR-CAT-01..03, FR-SYS-01/02/06, UI-01/02; AD-14, AD-16.

### P07 — Admin Catalogue Management
- **Dependencies:** P04, P05, P06, OD-01.
- **Deliverables:**
  - Express modules/routes: Admin categories CRUD (#31–#35) with category image upload validation, unique name check, delete guard, activate/deactivate; service areas CRUD (#36–#40) with unique (name, city) and delete guard; recycling centers CRUD (#41–#45) per OD-01 resolved.
  - Admin layout + route guard (`/admin/*`) with admin navigation; Admin pages: `/admin/categories` (list/search/filter/sort/pagination, create/edit dialogs or pages, delete confirm, activate/deactivate), `/admin/areas`, and `/admin/recycling-centers`.
  - Shared UI patterns: responsive data tables/cards, form validation (React Hook Form + Zod), image upload, loading/empty/error states, toast feedback, delete confirmation dialogs.
- **Acceptance criteria:** Admin can CRUD categories (incl. `acceptedExamples`, image required), areas, and centers; category/area/center in use cannot be deleted (409 with guidance to deactivate); deactivation hides from public/new-request options while history remains; duplicate names return 409; non-admin blocked; public catalogue reflects changes immediately.
- **Tests:** API integration tests for CRUD, duplicates, delete guards, inactive filtering, image URL validation; UI smoke tests for admin forms and guards.
- **Traceability:** FR-CAT-01..03, FR-ADM-03, FR-ADM-05, FR-SYS-04, SR-ADM-06 / OD-01 (centers); CH-01 (admin lists); AD-16, AD-17.

### P08 — Customer Request Submission & Management
- **Dependencies:** P05, P07, OD-04, OD-07.
- **Deliverables:**
  - Express customer module: `POST /api/customer/requests` (requires valid authoritative profile phone — OD-04, else 400 `VALIDATION_ERROR` details path `profile.phone`; validation, active references, snapshots incl. non-null `customer.phone`, fee computation, request number generation, `REQUESTED` status, history, `NEW_REQUEST` notification to admins), `GET /api/customer/requests` (search/status/sort/pagination, own only), `GET /api/customer/requests/:id` (own detail), `POST /api/customer/requests/:id/cancel` (allowed statuses per OD-05 — `REQUESTED`/`APPROVED`/`SCHEDULED`; optional reason, notifications).
  - Customer layout + route guard (customer route group serving `/dashboard/*`) with navigation to dashboard, request pickup, my requests, payments, profile, and notifications (AI assistant link/route added in P14).
  - `/dashboard/request-pickup`: profile-phone gate on load (fetch `/api/profile`; if phone missing/invalid show completion prompt + link to `/dashboard/profile` and block form progress/submit — backend re-checks, OD-04); 5-step form with progress indicator, per-category item rows (active categories, estimated weight, description, optional waste image upload), pickup area/address/preferred date/time slot (OD-07)/instructions, review step with estimated fee preview (display-only; backend value authoritative), validation at each step, submit loading/error states.
  - `/dashboard/requests` list (filters/search/pagination/status badges) and `/dashboard/requests/[id]` detail (items, fees, schedule, collection, payment summary, recycling summary area, timeline, cancel action with confirmation); `/dashboard` route/layout shell with navigation and quick actions (dashboard cards/charts completed in P15; show loading/empty states until the endpoint exists; no fake values).
  - Shared request helpers: fee calc tests, requestNumber generator tests, snapshots tested.
- **Acceptance criteria:** Customer with valid profile phone can submit a request end-to-end with multiple items/categories/images and see it in list/detail; Customer lacking profile phone (e.g., Google sign-up without phone) sees the pickup form gated with a profile-completion prompt/link and direct API submission returns 400 `VALIDATION_ERROR` details path `profile.phone` with no request created; after saving a valid phone in `/dashboard/profile`, submission succeeds; backend rejects inactive category/area, invalid weights/dates/slots, unknown fields, and any client-provided amount/status; cancel works only pre-collection per rules (OD-05); other customers' requests inaccessible (403/404); admin notification created; request survives category/price changes unchanged (snapshot).
- **Tests:** API integration tests for create/list/detail/cancel/permissions/snapshot/fee incl. missing/invalid profile phone → 400 and success after profile update; UI form validation/gating and happy path; duplicate/edge cases.
- **Traceability:** FR-CUST-02..08, FR-WF-01..02, FR-SYS-05, NFR-02; OD-04, OD-05, OD-07.

### P09 — Admin Operator Management
- **Dependencies:** P04, P07.
- **Deliverables:**
  - Express operators module: `GET /api/admin/operators` (search/status/sort/pagination, stats), `POST /api/admin/operators` (validation → bridge createUser role operator), `GET /api/admin/operators/:id`, `GET /api/admin/operators/:id/requests`, `PATCH /api/admin/operators/:id` (name/phone/image), `POST .../deactivate`, `POST .../activate`, `DELETE /api/admin/operators/:id` (unused guard → bridge delete).
  - Admin page `/admin/operators`: list/search/filter, create operator dialog (temporary password with show/hide + copy optionally), detail view with profile/stats/recent requests/assigned requests link, edit, deactivate/activate confirmations, delete only when unused (disabled/explained otherwise).
  - Operator inactive status derived from `banned`; deactivation revokes sessions and blocks existing JWT via P04 user check.
- **Acceptance criteria:** Admin creates operator → can log in with temporary password and lands on operator dashboard; duplicate email → 409; non-admin blocked; update cannot change role/email/banned; deactivate immediately blocks login/API; activate restores; delete unused works, delete referenced → 409 `OPERATOR_IN_USE`; operator detail stats correct on seeded data.
- **Tests:** API integration tests incl. bridge mock for deactivate/delete, guard tests; UI smoke tests.
- **Traceability:** FR-ADM-04 (operator management), FR-AUTH-07, SR-ADM-04; AD-04; CH-01 (pagination/search).

### P10 — Admin Collection Request Management
- **Dependencies:** P08, P09, OD-05.
- **Deliverables:**
  - Express admin requests module: `GET /api/admin/requests` (request number/customer name search, status/paymentStatus/operatorId filters, sort whitelist, pagination), `GET /api/admin/requests/:id` (full detail incl. payments summary), `POST .../approve` (active operator required, sets APPROVED + operator snapshot, notifications), `POST .../reassign` (APPROVED/SCHEDULED, different active operator, notifications), `POST .../reject` (reason required, **`REQUESTED` only** — other statuses 409 `INVALID_STATE`, customer notification only, OD-05), `POST .../cancel` (optional reason, `REQUESTED`/`APPROVED`/`SCHEDULED`, notifications), `DELETE .../:id` (guards: no collection record/no payments → 204 else 409).
  - Admin pages: `/admin/requests` (list with search/filters/payment status/operator filter, pagination, status badges), `/admin/requests/[id]` (detail sections, approve dialog with active operator selector, reassign dialog, reject dialog with reason, cancel dialog, delete with guard messaging, timeline, payments/recycling sections).
  - Notification recipients per `WORKFLOW.md §8` (best-effort).
- **Acceptance criteria:** Full Admin workflow on a submitted request works: approve+assign → operator sees it; reject with reason from `REQUESTED` → customer sees reason and no operator notification occurs; reject attempted in `APPROVED`, `SCHEDULED`, or later → 409 `INVALID_STATE` with no state change; reassign updates operator and notifies; cancel allowed for Customer and Admin only in `REQUESTED`/`APPROVED`/`SCHEDULED` and blocked after COLLECTED; concurrent approve/reject atomically yields exactly one transition; delete blocked when any payment or collection exists; state conflicts → 409 `INVALID_STATE`; all lists searchable/filterable/sortable with pagination.
- **Tests:** transition matrix integration tests (allowed/forbidden states and actors incl. reject only from REQUESTED, cancel in three pre-collection statuses, approve/reject concurrency), notification recipient tests, delete guard tests, UI smoke tests.
- **Traceability:** FR-ADM-06..11, FR-WF-01..04, CH-01 (advanced search/filter/sort/pagination); OD-05; AD-13.

### P11 — Operator Collection Workflow
- **Dependencies:** P10, OD-07, OD-08.
- **Deliverables:**
  - Express operator module: `GET /api/operator/requests` (own-assigned; search requestNumber/customer name, status filter, sort whitelist, pagination), `GET /api/operator/requests/:id` (own-assigned), `POST .../schedule` (APPROVED→SCHEDULED or reschedule SCHEDULED per OD-08, date≥today, valid slot, history, notify customer), `POST .../collection` (SCHEDULED only; every item exactly once; actual weight >0; optional collectedAt≤today/notes/proof image; computes actual fees + draft final fee; sets COLLECTED; notify customer), `POST .../confirm-fee` (COLLECTED only; empty body; recomputes and freezes final fee; sets AWAITING_PAYMENT; notify customer).
  - Operator layout + guard (`/operator/*`); `/operator/requests` list; `/operator/requests/[id]` detail with schedule dialog, collection recording form (per-item actual weights, collection date, notes, proof image upload), draft fee preview from backend, confirm-fee confirmation dialog showing final amount to charge; timeline; status actions disabled unless allowed.
  - Notifications: pickup scheduled/rescheduled, waste collected, payment due.
- **Acceptance criteria:** Assigned operator can schedule/reschedule, record collection, confirm fee; only own-assigned requests accessible (403/404 for others); invalid states rejected 409; collection requires every item; fee uses saved unit prices; after confirm fee, amount immutable and visible to customer; timeline/notifications correct.
- **Tests:** transition and ownership integration tests; fee recomputation/snapshot tests; UI smoke tests.
- **Traceability:** FR-OPER-01..07, FR-WF-01..03, FR-SYS-05, CH-01 (operator list search/filter/pagination), CH-04 (actual quantity validation); AD-10; OD-07, OD-08.

### P12 — Payments (Stripe)
- **Dependencies:** P11, OD-03 (currency resolved: BDT).
- **Deliverables:**
  - **Prerequisite gate (OD-03):** platform currency is finalized as **BDT (`bdt`), integer minor units with 100 poisha = 1 BDT** (recorded 2026-12-17). `STRIPE_CURRENCY=bdt` is required from env with no fallback/default; all payment amounts/currency snapshots use `bdt`. Stripe remains the confirmed stack; because Stripe does not support Bangladesh-registered merchant accounts, real Stripe test-mode/live calls still require a supported-country business entity/account (Bangladesh is not supported). Automated P12 tests use mocked Stripe with BDT values; manual test-mode requires a supported-country account.
  - Express payments module: `POST /api/payments/checkout` (own request, AWAITING_PAYMENT, reuse open session or create Stripe Checkout Session from DB final fee, persist PENDING attempt, request paymentStatus PENDING), `POST /api/payments/verify` (own; retrieve session/PI from Stripe; verify metadata/amount/currency; reconcile success/failure idempotently), `POST /api/payments/webhook` (raw body signature verification, event dedupe, supported events, idempotent reconcile; 5xx on processing failure), `GET /api/customer/payments`, `GET /api/customer/payments/:id`; reconciliation helpers/tests per `WORKFLOW.md §6`; partial unique indexes active.
  - Frontend: Pay Now button on `/dashboard/requests/[id]` when AWAITING_PAYMENT and not PAID (and payment status handling), checkout redirect flow, `/dashboard/payments` history with filters/pagination, `/dashboard/payments/[id]` detail, Stripe return handling on `/dashboard/requests/[id]` that calls `/api/payments/verify` and shows verified state only from API response (never query params); loading/error/retry states; hide/disable pay when PAID with 409 handling on double pay.
  - Notifications: PAYMENT_COMPLETED, PAYMENT_FAILED.
  - Test setup: Stripe test-mode manual procedure + automated mocks for checkout/verify/webhook; use Stripe CLI for local webhook forwarding documented in README.
- **Acceptance criteria:** platform currency BDT (`bdt`, 100 poisha = 1 BDT) is applied consistently (OD-03 recorded); full payment flow works in Stripe test mode under a supported-country account: checkout amount equals `finalFeeMinor` and request-currency snapshot `"bdt"` from the required `STRIPE_CURRENCY` env (no hardcoded USD or other currency); success (webhook and/or verify) transitions payment PAID + request PAID atomically/idempotently; failed/expired/cancelled attempt → FAILED, request stays AWAITING_PAYMENT with retry allowed; duplicate events/replays don't duplicate effects; second PAID payment blocked; amount/currency mismatch → 409 `PAYMENT_MISMATCH`; tampered/invalid webhook signature → 400 no state change; clients cannot influence amount/status; history lists attempts.
- **Tests:** unit/integration tests with mocked Stripe for checkout, verify, webhook signature, dedupe, concurrency/idempotency, failure/retry, mismatch, ownership; manual test-mode E2E.
- **Traceability:** FR-PAY-01..07, FR-CUST-09, FR-WF-03..04, CH-04; AD-11, AD-12; `SECURITY.md §5`; OD-03.

### P13 — Recycling Processing & Completion
- **Dependencies:** P12, OD-11.
- **Deliverables:**
  - Express recycling module: `POST /api/operator/requests/:id/recycling` (PAID only; own-assigned; items subset per OD-11; +recyclable/non-recyclable = actual ±0.001 kg; optional active center with name snapshot; notes; marks items PROCESSED; recomputes `recyclingTotals`; rejects after COMPLETED), `POST /api/operator/requests/:id/complete` (PAID only; all items PROCESSED; sets COMPLETED, completedAt; notifications).
  - Operator pages: `/operator/recycling` list (assigned PAID and completed history with progress), `/operator/recycling/[id]` recording form per item with actual weight, recyclable/non-recyclable inputs, active center dropdown, notes; validation feedback for sum; partial progress; "Mark Completed" enabled only when all processed; completed view read-only.
  - Customer/Admin request detail sections showing per-item recycling (actual, recyclable, non-recyclable, center snapshot, notes, processed metadata) and totals; summaries/notifications on completion.
- **Acceptance criteria:** Recycling cannot be recorded before PAID or after COMPLETED (409); sum tolerance boundary correct (accept within ±0.001, reject beyond); inactive center rejected; partial processing recorded and persists; complete rejected while any item PENDING (409 listing pending categories); complete succeeds when all PROCESSED; customer sees final recycling summary and receives notifications; ownership enforced.
- **Tests:** validation boundary tests, transition/ownership tests, partial/completion tests, UI smoke tests.
- **Traceability:** FR-OPER-08..09, FR-CUST-07, CH-04; AD-17; OD-11.

### P14 — AI Assistant (Gemini)
- **Dependencies:** P04, P06, P08 (customer shell), OD-10.
- **Deliverables:**
  - Express AI module: `POST /api/ai/chat` with strict message validation (1–12 messages, roles user/assistant, last user, 1–2000 chars each, total ≤8000), fixed system instruction (`ARCHITECTURE.md §10.2`), Gemini SDK call with server-only key/model, 20 s timeout, bounded output tokens, no tools/DB, per-user rate limit, mapped errors (`AI_UPSTREAM_ERROR`, `AI_TIMEOUT`, `AI_NOT_CONFIGURED`).
  - Customer UI at `/dashboard/ai-assistant` (linked from customer dashboard header/navigation): chat interface with user/assistant bubbles, text input, send button, loading/typing indicator, error with retry, multi-message in-memory history, enter-to-send/keyboard accessibility, mobile responsive, disclaimers that it cannot access account data; AI replies rendered as plain text.
  - Tests: validation, auth/role, mocked Gemini success/error/timeout/missing-key, rate limit, system instruction presence/no tool config, no key in client bundle.
- **Acceptance criteria:** Customer can hold multi-turn conversation; role restriction per OD-10; invalid payloads 400; missing key 503; upstream/timeout mapped 502/504 with UI retry; rate limit 429; no platform/account data sent to Gemini; API key absent from browser bundle; UI loading/error states verified.
- **Tests:** API integration tests with mocked Gemini client; UI smoke test with mocked API; bundle/env check.
- **Traceability:** FR-AI-01..05, FR-SYS-01/02; `SECURITY.md §8`.

### P15 — Dashboards & Analytics (All Roles)
- **Dependencies:** P08–P13, OD-06.
- **Deliverables:**
  - Express dashboard module: `GET /api/customer/dashboard`, `GET /api/operator/dashboard`, `GET /api/admin/dashboard` using MongoDB aggregation pipelines per `WORKFLOW.md §9` and DTO shapes in `API.md §2.10` (cards, monthly series with 12-month UTC zero-fill, category distribution, status distribution, area-wise, recycling center performance, recycled vs non-recycled, revenue, waste statistics).
  - Frontend dashboards using shadcn/ui cards + Recharts (responsive containers, tooltips, empty states, loading skeletons, error retry): Customer dashboard (stat cards, status overview/chart, recent requests table); Operator dashboard (cards, collection statistics chart, category distribution); Admin dashboard (cards, monthly requests/revenue, category distribution, recycled vs non-recycled, status distribution, area-wise, recycling center performance, monthly waste statistics).
  - Deterministic aggregation test dataset + tests asserting every metric/chart array against expected values (including zero-fill months and consistent revenue = Σ PAID payments).
  - Dashboard nav links and quick actions (e.g., New Request, View Requests).
- **Acceptance criteria:** All three dashboards show live DB data only (no hardcoded/demo numbers), values match `WORKFLOW.md §9` definitions on fixture data, operator dashboard scoped to own assigned requests, customer scoped to own requests/payments, admin global; empty DB shows zeros/empty states gracefully; charts responsive and accessible; endpoint role guards enforced.
- **Tests:** aggregation integration tests with seeded deterministic dataset; API role/scope tests; UI rendering/smoke tests for loading/empty/data states.
- **Traceability:** FR-CUST-01, FR-OPER-02, FR-ADM-01..02, CH-03 (aggregation analytics); OD-06.

### P16 — Hardening, QA, Deployment & Submission
- **Dependencies:** All phases; OD-12; OD-03 currency resolved BDT (Stripe test/live keys require a supported-country account).
- **Deliverables:**
  - End-to-end Playwright coverage of the full journey: customer register/login → submit request → admin approve+assign → operator schedule → operator record collection → confirm fee → customer pay (Stripe test mode or mocked provider in CI; real test-mode manual verification on deployed env) → operator record recycling → complete → recycling summaries visible; plus negative paths (wrong-role redirects, cross-user access, invalid recycling sum, payment retry/failure, delete guards).
  - Responsive/accessibility/loading/error audit across all pages (360/768/1280+), keyboard navigation, labels, focus states; fix issues.
  - Security verification checklist from `SECURITY.md §13`: JWT negative tests, RBAC/ownership matrix, webhook signature/dedupe, upload restrictions, AI key/errors, bridge secret, secrets-in-bundle scan, `npm audit`.
  - Deployment to chosen providers (OD-12 resolved): MongoDB Atlas production DB, web (Vercel or chosen Node host), API host, env vars configured for both services, Stripe keys/webhook signing secret + `STRIPE_CURRENCY=bdt` (OD-03 currency BDT; supported-country Stripe account; test-mode keys minimum if live payments aren't approved), Google OAuth redirect URI, ImgBB (`IMGBB_API_KEY`), Gemini; HTTPS and CORS origins verified; `BETTER_AUTH_URL` matches deployed web URL; JWKS URL reachable from API host; bridge URL reachable from API.
  - Run bootstrap admin on deployed env with secure credentials; create/prepare demo customer, operator, and admin accounts; populate initial categories/areas/centers (and minimal live demo data as appropriate) through Admin UI; verify three demo logins.
  - Documentation: final README (setup, env vars, scripts, architecture summary, demo credentials, live URLs), submission links, note on scope decisions/OD outcomes; ensure no secrets committed.
  - Final regression: `lint`, `typecheck`, `test`, `build`, E2E; verify every **M**/**C** requirement in `PRD.md` is demonstrable on deployed app.
- **Acceptance criteria:** OD-03 currency BDT (100 poisha = 1 BDT) is recorded and applied; Stripe test/live keys use a supported-country account; all automated checks pass; deployed end-to-end journey works with real external services (Stripe test-mode payment at minimum under the chosen supported-country account; document any remaining live-provider limitation); three role credentials work on live URLs; all pages responsive with loading/error states; no critical security checklist failures; submission artifacts complete (live URLs, repo link, demo credentials, docs); final report delivered.
- **Testing:** Full E2E suite, regression, deployment smoke tests on live URLs, manual cross-browser check (Chrome/Edge, optionally Firefox), Stripe test card payment, real webhook delivery verification.
- **Traceability:** SUB-01..04, all FR/NFR verification, Challenges 1–4; OD-03, OD-12.

---

## 4. Test Strategy Summary

| Level | Tools | Scope |
|---|---|---|
| Unit | Vitest | Fee math, validation schemas, status/transition helpers, request number, formatting, utility guards |
| API integration | Vitest + Supertest + test MongoDB | Routes, auth/RBAC/ownership, state transitions, payment reconcile (Stripe mocked), uploads (ImgBB mocked), AI (Gemini mocked), bridge client (mock server), aggregations on deterministic data |
| UI/component | Playwright / React Testing Library where useful | Forms, validation messages, loading/empty/error states, role guards, responsive smoke |
| End-to-end | Playwright | Full role journeys and negative paths; external payment in test mode or mocked for CI |
| Manual/live | Deployed environment | Real OAuth optional, Stripe test-mode payment + webhook, ImgBB upload, Gemini chat, responsive/accessibility check, demo accounts |

- External services (Stripe, ImgBB, Gemini, Google) are mocked in automated tests; real credentials are used for manual/deployed verification. Never commit test secrets or live keys.
- Test data is created per test/isolated database or cleaned between tests; deterministic fixtures for aggregation tests.
- Test-only seed helpers are excluded from production routes/bundles.

---

## 5. Deployment & Submission Checklist (P16)

- [ ] OD-01..OD-12 recorded; OD-01, OD-02 and OD-04..OD-12 resolved, and OD-03 currency resolved (2026-12-17: BDT, 100 poisha = 1 BDT); docs updated. (Stripe test/live keys still require a supported-country Stripe account.)
- [ ] Production env vars set on web and API hosts (no secrets in repo; `NEXT_PUBLIC_*` only public URLs).
- [ ] MongoDB Atlas database reachable from both services; indexes created (autoIndex/model sync or documented index script) on production DB.
- [ ] Better Auth URL/trusted origins match deployed web origin; Google OAuth redirect URI configured.
- [ ] Express CORS origin = deployed web origin; `BETTER_AUTH_JWKS_URL` resolves to deployed web; internal bridge URL + secret match between API and web.
- [ ] Stripe webhook endpoint registered at `${API_URL}/api/payments/webhook` with `checkout.session.*` events and signing secret; Stripe keys active; smoke test payment succeeds and updates request to PAID.
- [ ] ImgBB upload works from deployed API; Gemini chat works with deployed key (or clean 503 handled if intentionally disabled, but assignment requires Gemini configured).
- [ ] Bootstrap admin executed; three demo accounts (customer, operator, admin) exist and log in on live URLs; credentials included in submission.
- [ ] Initial categories (with images + acceptedExamples), service areas, and recycling centers present.
- [ ] Full live journey verified with real browser: request → approve/assign → schedule → collect → confirm fee → pay → recycle → complete → summaries.
- [ ] Responsive (mobile/tablet/desktop) and loading/error states checked on deployed app.
- [ ] README + docs + demo credentials + live URLs + repo link ready for submission; final report delivered.

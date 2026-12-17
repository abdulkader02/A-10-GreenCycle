# AGENTS.md — GreenCycle Development Rules

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform (Assignment 10)
**Status:** Stage 2 implemented — workspace/tooling (P01), models/indexes (P02), Better Auth + bootstrap (P03 auth core); remaining P03 bridge HTTP routes/admin operator CRUD pending. **OD-03 currency resolved: BDT (`bdt`), 100 poisha = 1 BDT**; Stripe test/live requires a supported-country account.
**Last updated:** 2026-12-17

This file is the permanent operating contract for every future session/agent working on this repository. Read it first, then read the planning documents relevant to your task. Rules here are binding; do not weaken them without explicit user approval and an updated decision record.

---

## 1. Current State & Immediate Gate

- **Implemented so far (Stage 2):** npm workspaces scaffold (`apps/web`, `apps/api`, `packages/shared`), shared schemas/constants, Express health API, Mongoose models/indexes, Better Auth in `apps/web` (MongoDB adapter, email/password + Google, admin plugin, JWT/JWKS, phone field + complete-profile flow), guarded role placeholder dashboards, idempotent `bootstrap:admin` script, and real-Mongo verification scripts (`verify:db`, `verify:auth`).
- **Still pending:** Stage 6 operator CRUD (Next.js server actions/route handlers protected by Better Auth admin session; no internal bridge secret). P05 profile API, P12 payments (platform currency BDT; Stripe test/live needs supported-country account), and later phases remain to be built. Do not start later phases before their dependencies are met.
- Implementation proceeds phase-by-phase per `docs/ROADMAP.md` (P01–P16). Finish the current phase, verify it, report, and **stop** before starting the next phase unless the user explicitly pre-approved a range.
- Decisions `OD-01..OD-12` are recorded in `docs/DECISIONS.md`. As of 2026-12-17, OD-01, OD-02 and OD-04..OD-12 are resolved (OD-04 and OD-05 modified), and the **OD-03 currency decision is resolved: platform currency is BDT (100 poisha = 1 BDT)**, while Stripe test/live operations still require a supported-country entity/account because Stripe does not support Bangladesh-based merchant accounts (`DECISIONS.md §2.2`). Do not hardcode `usd`/USD or any other currency; use `STRIPE_CURRENCY=bdt` required from env. Architecture decisions are `AD-01..AD-20` in the same file.
- Planning docs may reference the assignment PDF `Assignment-10_CAT_0014.pdf` (source of truth for requirements). Do not invent requirements; if something is not in the assignment or approved docs, treat it as out of scope or ask.

---

## 2. Source-of-Truth Priority

When documents disagree or something is unclear, use this order and stop to ask if the conflict affects behavior:

1. Explicit user instructions in the current conversation.
2. Assignment specification `Assignment-10_CAT_0014.pdf` (mandatory requirements never dropped).
3. `docs/PRD.md` (scope, roles, requirement IDs, gaps/assumptions) and `docs/SECURITY.md` (security requirements).
4. `docs/SRS.md` (behavior, validation, acceptance criteria).
5. `docs/WORKFLOW.md` (state machines, fees, payment algorithms, recycling, notifications, dashboard metrics).
6. `docs/API.md` (endpoint contracts, DTOs, errors, internal bridge).
7. `docs/DATABASE.md` (schemas, indexes, ownership, delete guards).
8. `docs/ARCHITECTURE.md` (components, auth flow, integrations, deployment).
9. `docs/DECISIONS.md` (ADRs and open decisions).
10. `docs/ROADMAP.md` (phase scope and sequencing).

If implementation needs to deviate from a contract: update the affected docs (and `DECISIONS.md` for architectural/behavioral decisions) in the same task, then report the change. Never leave code and docs contradicting each other.

---

## 3. Required Reading by Task

| Task | Read first |
|---|---|
| Any new session / planning a phase | `AGENTS.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, relevant PRD/SRS sections |
| Auth/JWT/RBAC/identity bridge | `ARCHITECTURE.md §5–§6`, `SECURITY.md §2–§4`, `API.md §1.3, §8–§9`, `DATABASE.md §2` |
| Data model/indexes | `DATABASE.md`, `WORKFLOW.md §2, §5`, `SRS.md §4–§5` |
| API/endpoint work | `API.md`, `SRS.md §3–§5`, `WORKFLOW.md`, `SECURITY.md §6` |
| Payments/Stripe | `WORKFLOW.md §6`, `SECURITY.md §5`, `API.md §5 (#20–22)`, `DATABASE.md §3.6`, `DECISIONS.md` AD-09/11/12 and OD-03 §2.2 |
| Requests/recycling/notifications | `WORKFLOW.md §3–§9`, `SRS.md §3–§4`, `API.md §5–§7`, `DATABASE.md §3–§4` |
| UI/frontend | `PRD.md §4–§5`, `SRS.md §5–§6`, `ARCHITECTURE.md §4`, `SECURITY.md §6–§8`, `ROADMAP.md` phase |
| Dashboards/analytics | `WORKFLOW.md §9`, `API.md §2.10`, `SRS.md SR-ADM-01`, `SECURITY.md §6` |
| Deployment/submission | `ROADMAP.md §5`, `ARCHITECTURE.md §11`, `SECURITY.md §9–§10`, `DECISIONS.md OD-12` |

---

## 4. Confirmed Stack & Technology Constraints

**Confirmed stack (use these; do not substitute):**
- Frontend: Next.js App Router + TypeScript; Tailwind CSS + shadcn/ui; React Hook Form; Zod; Recharts for dashboard charts.
- Backend: Node.js + Express.js + TypeScript; MongoDB.
- Auth: Better Auth (email/password, Google OAuth, admin plugin, JWT plugin) + JWT verified by Express via JWKS (`jose`).
- Payments: Stripe (Checkout + webhooks); platform currency **BDT** (`bdt`, integer minor units, 100 poisha = 1 BDT; OD-03 resolved), while Stripe test/live keys require a supported-country entity/account (Stripe does not support Bangladesh-based merchant accounts). AI: Google Gemini API. Uploads: ImgBB.

**Allowed supporting libraries (minimal):** `jose`, `stripe`, Gemini SDK (`@google/genai`) or REST via fetch (also used for ImgBB upload), `multer`, `file-type`, `helmet`, `cors`, `express-rate-limit`, `cookie-parser` only if needed, logging helper/wrapper, dev/test tooling (Vitest, Supertest, Playwright, ESLint, Prettier). Any new runtime dependency requires justification and, if architecturally significant, an ADR.

**Explicit non-goals / do not add:**
- No Framer Motion/Motion (use CSS/Tailwind transitions, AD-14).
- No WebSockets/SSE, queues/workers, Redis, cron, microservices, GraphQL/tRPC, Elasticsearch, alternate databases/ORMs.
- No batch pickup management, route optimization, external recycling-center APIs, refund automation, multi-tenancy, organization plugin, 2FA, passkeys, magic links, email verification or password-reset infrastructure, email/SMS/push notifications (AD-15, AD-18).
- No payment card data handling; Stripe Checkout hosted page only.
- Do not add a global client state library; server state via fetch/hooks. Do not add Docker unless actually needed for deployment.
- Optional assignment stack items (e.g., Motion) are not required; adding them without approval is scope creep.

---

## 5. Architecture Boundaries (Non-Negotiable)

1. **Monorepo:** npm workspaces: `apps/web`, `apps/api`, `packages/shared` (AD-01).
2. **Next.js (`apps/web`):** pages, UI, `/api/auth/*` Better Auth handlers, admin-only server actions/route handlers for operator identity operations (Better Auth admin session checked), server-side public page reads via Express REST. **Never directly read/write domain collections** (`wastecategories`, `serviceareas`, `recyclingcenters`, `collectionrequests`, `payments`, `stripewebhookevents`, `notifications`) with Mongoose/MongoDB. Those belong to Express (AD-02, AD-06).
3. **Express (`apps/api`):** sole domain API and business-logic layer. Controllers are thin; services enforce rules/ownership/transitions/aggregations; models in Mongoose. Express may read Better Auth `user` with explicit safe projections (never password/account fields); it never writes auth collections directly (AD-04, AD-06).
4. **Shared (`packages/shared`):** enums/status constants, validation limits, Zod schemas, DTO types. Must be framework-agnostic and contain **no secrets or server-only code**. Business-critical fee math stays in Express and is unit-tested; UI previews are display-only.
5. **Internal Identity Bridge:** Admin/operator/profile identity mutations initiated through Express go through Next.js `/api/internal/identity/*` with `x-internal-secret` (timing-safe compare, fail closed if unset), strict schemas, no browser access, operator role/field restrictions. No public admin/operator signup. Admin only via bootstrap script (AD-04, AD-05; `SECURITY.md §4`).
6. **Better Auth is the sole identity authority.** Never hash/verify passwords or build custom session/JWT issuance. Express verifies Better Auth JWTs using JWKS (`EdDSA` only, issuer/audience/expiry checks) and then loads the DB user for authoritative role/banned checks (AD-03).
7. **No auth duplication:** Token refresh goes through `/api/auth/token`; route guards in Next.js are UX only. Never store JWTs in localStorage/sessionStorage; keep tokens in memory.
8. **No API version prefix:** routes under `/api/...` (AD-20). Follow response/error envelopes, status codes, and error codes in `API.md`. Do not invent conflicting error shapes.
9. **Money/weights:** integer minor units (`*Minor`); platform currency is **BDT (Bangladeshi taka)** (OD-03 resolved 2026-12-17) stored with **100 poisha = 1 BDT** and lowercase ISO-4217 code `bdt`; `STRIPE_CURRENCY=bdt` is required from env with no fallback/default in code. Weights in kilograms (≤3 decimals), timestamps UTC (ISO strings/`YYYY-MM-DD` date-only fields). Never hardcode `usd`/USD or another currency in code, seed data, or shared constants (AD-08, OD-03).
10. **No background jobs:** notifications are in-app best-effort after the primary DB transition; payments reconcile only via webhook/verify; expired sessions are cleaned lazily (AD-12, AD-15, AD-19).

---

## 6. Backend Business-Logic Rules

- **Never trust frontend data for authority.** Client cannot set fees, prices, currency, totals, statuses, payment status, role, owner/operator, snapshots, timestamps, or computed metrics. Strict Zod schemas reject unknown fields; services whitelist fields explicitly and never spread `req.body` into updates.
- **Request lifecycle** follows `WORKFLOW.md §3` exactly: `REQUESTED → APPROVED → SCHEDULED → COLLECTED → AWAITING_PAYMENT → PAID → COMPLETED`; terminal `REJECTED`, `CANCELLED`. Every transition is an atomic conditional `findOneAndUpdate` on expected status/owner and appends `statusHistory`; conflicts → 409 `INVALID_STATE`. Use 403 for wrong owner/role on existing resources, 404 when missing. **OD-05 resolved:** Admin reject is allowed only from `REQUESTED` (no operator assigned, so notify customer only; `APPROVED`/`SCHEDULED`/later → 409 `INVALID_STATE`); Customer/Admin cancel is allowed only in `REQUESTED`, `APPROVED`, `SCHEDULED`. After approval, Admin cancels instead of rejecting.
- **Request creation phone prerequisite (OD-04 resolved):** email/password registration requires `phone`; Google-created accounts may omit `phone` at sign-up but must save a valid phone in `/dashboard/profile` before submitting a pickup request. `/dashboard/request-pickup` gates the form with a completion prompt/link to profile (UX only); Express `POST /api/customer/requests` checks authoritative `user.phone` and returns 400 `VALIDATION_ERROR` (`details: [{ path: "profile.phone", ... }]`) while missing/invalid. Request `customer.phone` snapshot is therefore non-null.
- **Status fields stay separate:** request `status` (9 values) vs `paymentStatus` (`UNPAID|PENDING|PAID|FAILED`) vs payment transaction `status` (`PENDING|PAID|FAILED`) vs recycling item `status` (`PENDING|PROCESSED`). Never overload or merge them.
- **Fees:** computed server-side as `Math.round(weightKg × unitPricePerKgMinor)` per item, summed. Request creation snapshots category name, unit price, customer info, area name/city, currency. Collection computes actual item fees + draft `finalFeeMinor` using **saved** unit prices. Confirm-fee recomputes/freezes `finalFeeMinor` and moves `COLLECTED → AWAITING_PAYMENT`; amount immutable afterwards (AD-08, AD-10).
- **Payments (Stripe):**
  - **OD-03 currency resolved (BDT):** Platform currency is BDT (`bdt`, 100 poisha = 1 BDT); `STRIPE_CURRENCY=bdt` required from env with no default/fallback in code (DB/API snapshots use `"bdt"`). Stripe remains the confirmed provider, but Stripe does not support merchant accounts for Bangladesh-based businesses: Stripe test/live keys and manual test-mode deployments still require a supported-country entity/account (`DECISIONS.md §2.2`). Automated tests use mocked Stripe with BDT values; do not hardcode USD or another currency.
  - Checkout accepts only `requestId`; amount/currency always from stored `finalFeeMinor`/request; redirect success/cancel URLs are display-only.
  - Only verified Stripe webhook (raw body signature verification) or server-side verification (`verify` retrieves session/PaymentIntent from Stripe) can mark payment/request PAID.
  - Reconcile success/failure idempotently; dedupe webhooks by unique `eventId`; enforce at most one PENDING and one PAID payment per request via partial unique indexes + atomic request claim; handle anomaly conflicts without creating a second PAID record.
  - Failed/cancelled/expired attempt → `FAILED` with reason; request stays `AWAITING_PAYMENT` with `paymentStatus=FAILED` when no other open/paid attempt; retry allowed; paid request returns 409 `ALREADY_PAID`.
  - No refunds, no card data, no Stripe customer objects/subscriptions unless explicitly approved.
  - Webhook route must be mounted with raw-body parsing **before** global JSON middleware and must return 5xx on processing failure for Stripe retry.
- **Recycling/completion:** only assigned Operator on `PAID` request; per processed item `recyclableWeightKg + nonRecyclableWeightKg == actualWeightKg` within ±0.001 kg, both ≥0, optional active `recyclingCenterId` snapshot; partial processing allowed per OD-11; complete only when all items `PROCESSED`; immutable after `COMPLETED`; only Operator assigned to the request (`operatorId == auth.userId`).
- **Ownership/RBAC:** enforce in Express services and scope queries (Customer → own records; Operator → own assigned requests only; Admin → admin endpoints). Admin cannot call customer/operator endpoints and vice versa, except shared profile/notifications/upload role-mapped routes. Check role + ownership on every route; never rely on UI guards.
- **Delete guards:** categories/areas/recycling centers/operators only if unreferenced by any request (any status; centers also by processed recycling references); requests only if no collection record and no payment documents of any status → 409 `*_IN_USE` / `REQUEST_HAS_RECORDS`; else 204. "Used" is defined in AD-17. Deactivation hides entities from new requests/public reads while preserving history.
- **Notifications:** create after successful primary mutation using the recipient matrix in `WORKFLOW.md §8`; best-effort try/catch (failure logged, does not undo the transition); ownership checks on read/mark-read.
- **Dashboards/analytics:** live MongoDB aggregations only (`WORKFLOW.md §9`), scoped by role; 12-month UTC series zero-filled; no hardcoded/stub numbers in production.
- **AI:** Gemini called only from Express; fixed system instruction; no tools/function calling/DB access; never send account/request/payment data; strict message limits; timeout/token cap/rate limit; map errors (`AI_UPSTREAM_ERROR`, `AI_TIMEOUT`, `AI_NOT_CONFIGURED`, `RATE_LIMITED`); render replies as plain text.
- **Uploads:** authenticated, role↔purpose mapped; single file, size limit, MIME + magic-byte allowlist (jpeg/png/webp only); ImgBB server-side upload via Express using `IMGBB_API_KEY`; verify downstream image URLs belong to the allowed ImgBB CDN host (`https://i.ibb.co/`, `INVALID_IMAGE_URL`); never write uploads to local disk/DB or expose `IMGBB_API_KEY` to the client.

---

## 7. Security Rules (Summary — Full Detail in `docs/SECURITY.md`)

- Validate all params/query/body/files with Zod on the server; strict mutation objects; reject unknown keys; validate/cast ObjectIds; escape search regex; whitelist sort fields; cap pagination/search lengths.
- Rate-limit API/AI/upload; apply CORS allowlist (`WEB_ORIGIN`, no credentials), helmet headers, body limits, timeouts; centralized error handler with safe messages in production (no stack traces/secrets).
- Never log Authorization headers, cookies, tokens, passwords, secrets, webhook payloads with PII, or full prompts. Environment variables validated at boot; only non-sensitive values may use `NEXT_PUBLIC_`; `.env*` (except `.env.example`) ignored; never commit secrets.
- No `dangerouslySetInnerHTML` with user/stored/AI content; avoid raw HTML; validate URLs; security headers.
- If a security requirement conflicts with delivery speed, surface it to the user — do not silently skip it.

---

## 8. Scope Discipline: Mandatory vs Recommended

- Implement every **M** (mandatory) and **C** (challenge) requirement in `PRD.md`; these are release-blocking.
- **Recommended** items (e.g., subtle transitions, extended profile pages, optional polish) are implemented only if they do not delay mandatory/challenge scope and stay within stack rules.
- **Resolved planning additions** (Admin recycling-center CRUD OD-01, static legal pages OD-02, shared profile pages OD-09, recycling center collection `recyclingcenters` and endpoints #41–45) are recorded as resolved in `DECISIONS.md` and implemented in their roadmap phases. **OD-03 currency resolved: BDT (100 poisha = 1 BDT)**; Stripe test/live operations still require a supported-country account. Use `STRIPE_CURRENCY=bdt`; do not hardcode USD or another currency.
- `GAP-01` (`acceptedExamples`) and `GAP-05` (two-step final fee) are mandatory resolutions captured in AD-16/AD-10 — implement them as specified.
- Never silently drop an assignment requirement or replace a required library/feature with a shortcut. If a requirement is ambiguous, record it as an open question/OD and ask rather than inventing.
- No fake/mock data in production UI/API. Test fixtures/seed scripts are test-only; demo data is created through real flows/Admin UI.

---

## 9. Coding & UI Conventions

- TypeScript strict mode everywhere. Avoid `any`; if truly necessary use a narrow local escape and comment. Shared DTO/input types come from `packages/shared` where practical.
- Follow the existing folder/module structure once P01 creates it: Express modules (`modules/<name>/<name>.routes.ts|controller.ts|service.ts|model.ts` plus cross-cutting `middleware/`, `lib/`, `config/`); Next.js App Router route groups/layouts per role; shadcn/ui components in `components/ui`, feature components nearby. Do not restructure established patterns mid-project.
- Use `AppError(status, code, message, details?)` and centralized error/response helpers; services return domain data, controllers send envelopes.
- Frontend forms use React Hook Form + Zod resolver; display field-level errors from both client and server; disable submit while pending; show success feedback; use confirmation dialogs for destructive/critical actions (delete, cancel, reject, deactivate, confirm fee, payment).
- Every data view must implement loading/skeleton states, empty states, and error states with retry where appropriate; image upload shows progress/errors; mutations show loading/disabled states.
- Responsive design: mobile 360px, tablet 768px, desktop 1280px+; no horizontal overflow on public pages/dashboards; consistent cards/images; accessible labels, keyboard navigation, visible focus, semantic HTML, contrast.
- Styling: Tailwind + shadcn/ui, consistent green/recycling theme, subtle CSS transitions only (AD-14). No inline hardcoded fake stats.
- Dates: store UTC; display formatted for user; date-only fields remain `YYYY-MM-DD`. Money: format with `Intl.NumberFormat` from minor units; never do business math in the UI as authority.
- Comments only where they clarify non-obvious business rules; keep code clean and consistent with surrounding style. Do not modify unrelated files/formatting.

---

## 10. Testing & Quality Gates

- Add tests with every feature. Minimum expected: unit tests for fee/validation/state helpers; Supertest integration tests for API routes, RBAC/ownership, transitions, guards, reconciliation (mocked Stripe), uploads (mocked ImgBB), AI (mocked Gemini), dashboard aggregations (deterministic fixtures); Playwright E2E for key journeys in P16 (and smoke earlier).
- External services (Stripe, ImgBB, Gemini, Google) must be mocked in automated tests; no real secrets/test keys in commits. Use isolated test database or clean between tests. Never run destructive tests against production/demo data.
- Before reporting a phase complete, run and report results for: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (once P01 defines them) plus any phase-specific checks/manual verification. Do not claim passing tests you did not run.
- Definition of Done per phase: deliverables complete, acceptance criteria met, tests added/passing, docs updated if contracts changed, no unrelated files changed, no secrets committed, security considerations implemented, and a concise phase report delivered.
- Do not advance to the next phase while tests/builds fail or mandatory exit criteria are unmet. If blocked, report the blocker and options instead of bypassing checks.

---

## 11. Documentation & Decision Discipline

- Keep these files current when behavior changes: `docs/PRD.md` (scope/gaps), `docs/SRS.md` (requirements/validation), `docs/WORKFLOW.md` (transitions/metrics), `docs/API.md` (contracts), `docs/DATABASE.md` (schemas/indexes), `docs/ARCHITECTURE.md` (structure/integrations), `docs/SECURITY.md` (controls), `docs/ROADMAP.md` (phase status if needed), `docs/DECISIONS.md` (ADRs/OD resolution), and README (setup/deployment/demo info).
- Do not rewrite history of accepted ADRs; supersede them with a new ADR.
- Update `.env.example` whenever adding env vars; document setup/deploy changes in README.
- Planning docs are part of the deliverable and must remain accurate; do not leave stale docs/contracts.

---

## 12. Workspace Discipline & Safety

- Only touch files relevant to the approved task/phase. Never delete or overwrite unrelated or user-provided files. Check existing state before creating/modifying.
- Do not run destructive shell commands (e.g., deleting directories, force-pushing, resetting databases) without explicit permission. There is currently no Git repository initialized; do not assume Git exists or run Git history rewriting. If Git setup is needed for submission, confirm with the user.
- Keep dependencies minimal and justified; prefer dedicated tools over shell when editing files. Respect `.gitignore` (do not commit `node_modules`, `.next`, `dist`, `.env*` except `.env.example`, test artifacts).
- If you discover a bug/inconsistency in existing code or docs, fix it only if in scope or report it; do not silently expand scope.

---

## 13. Phase Workflow & Reporting

For every phase (P01–P16):

1. Re-read `AGENTS.md`, the phase entry in `docs/ROADMAP.md`, and relevant contracts. Confirm dependencies and OD decisions are resolved.
2. Implement only the phase scope, following all rules above; update docs/decisions as needed.
3. Run quality gates and manual checks (for UI phases, include responsive/loading/error checks).
4. Report concisely: what was built, files changed/added, tests/checks run with results, docs/decisions updated, known limitations/blockers, and the proposed next step.
5. **Stop and wait for user confirmation** before starting the next phase unless explicitly authorized to continue through a specified range.

**Immediate next step:** Complete the remaining P03 bridge HTTP routes/admin operator CRUD or proceed to P04 per explicit user direction, using **BDT** (`bdt`, 100 poisha = 1 BDT) as the finalized platform currency and `STRIPE_CURRENCY=bdt` (required, no code default). **OD-03** currency is resolved; Stripe test/live keys/deployment still require a supported-country Stripe entity/account.

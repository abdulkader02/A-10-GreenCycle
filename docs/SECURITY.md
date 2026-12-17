# Security Specification

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT)
**Version:** 1.1 (2026-12-17)

This document defines the security requirements, trust boundaries, controls, and verification obligations for GreenCycle. It complements `ARCHITECTURE.md` (where components live), `API.md` (contracts), `DATABASE.md` (ownership), and `WORKFLOW.md` (payment/recycling invariants). All controls marked **MUST** are release-blocking for Phase 16.

---

## 1. Security Principles & Trust Boundaries

1. **Zero trust in the browser.** Every route guard, role check, hidden button, calculated fee, payment status, or upload validation in the frontend is UX only. Express re-validates and re-authorizes every protected operation.
2. **Backend owns business logic and money.** Fees, final fees, request state transitions, recycling validation, dashboard metrics, and payment reconciliation are computed only in Express services. No client-supplied amount, price, currency, status, role, or owner field is accepted.
3. **Better Auth is the sole authentication authority.** Better Auth hashes and verifies passwords, manages sessions, Google OAuth, JWT issuance, and JWKS. Neither Express nor domain code hashes, compares, or stores passwords.
4. **Single write path per collection.** Domain collections are written only by Express. Better Auth collections are written only by Better Auth (via its HTTP handlers, trusted server API, or the Internal Identity Bridge / bootstrap script). No cross-writes.
5. **Secrets stay server-side.** Stripe, Gemini, ImgBB, MongoDB, Better Auth, internal bridge, and bootstrap secrets exist only in server environment variables; none may appear in browser bundles, repository files, logs, or API responses.
6. **Verify with the source of truth.** Payment state comes only from Stripe server-side verification (webhook signature or session/PaymentIntent retrieval). Never from query params, redirect URLs, localStorage, or client requests.

### 1.1 Trust boundaries

| Boundary | Caller | Callee | Authentication | Authorization | Input trust |
|---|---|---|---|---|---|
| B1 | Browser | Next.js pages + `/api/auth/*` | Better Auth session cookie (HttpOnly, Secure, SameSite) or public | Better Auth + UI guards | Untrusted |
| B2 | Browser | Express `/api/*` | `Authorization: Bearer <Better Auth JWT>` verified via JWKS | Express RBAC + ownership + authoritative user lookup | Untrusted |
| B3 | Browser | Express `/api/uploads/image` | Bearer JWT + purpose/role map | Express | Untrusted file |
| B4 | Stripe | Express `/api/payments/webhook` | Stripe signature (`Stripe-Signature`) with raw body | Event allowlist + idempotent reconciliation | Untrusted until verified |
| B5 | Express | Next.js `/api/internal/identity/*` | `x-internal-secret` (timing-safe) over HTTPS | Route-level field/role restrictions | Trusted caller, strict schema |
| B6 | Express | MongoDB / Stripe / ImgBB / Gemini | Server credentials from env | Least privilege | Trusted infra |
| B7 | Browser | Stripe Checkout (external origin) | Stripe-hosted page | Stripe | Card data never touches GreenCycle servers |

### 1.2 Out-of-scope security features (assignment-driven)

Explicitly **not implemented** because the assignment does not require them and scope discipline applies: email verification, password-reset flows, MFA/2FA, passkeys, magic links, email/SMS notifications, customer account deletion, admin user management beyond operators, audit log beyond `statusHistory`, WAF, paid fraud tools, refund workflows. Risks of omitted features are accepted and noted in §11; they must not be added without an approved decision in `DECISIONS.md`.

---

## 2. Authentication Security

### 2.1 Better Auth configuration (Next.js)

- Better Auth instance lives in `apps/web/src/lib/auth.ts`, mounted at `/api/auth/[...all]`; configuration facts and version caveats are in `ARCHITECTURE.md §6` and `DATABASE.md §2`. **Phase 03 MUST re-verify** these behaviors against the pinned Better Auth version.
- `emailAndPassword.enabled = true`, `minPasswordLength = 8`; API schemas enforce max 128 chars. Passwords are hashed only by Better Auth's configured hasher; hashes are never returned by any endpoint, projection, or log.
- Public sign-up (`/api/auth/sign-up/email`) creates role `customer` only. The admin plugin marks `role`, `banned`, `banReason`, `banExpires` as `input:false`, so browser sign-up payloads cannot set them. A server-side hook additionally asserts default role `customer` for any non-trusted sign-up.
- Google OAuth: `socialProviders.google` with env credentials; redirect URI `${BETTER_AUTH_URL}/api/auth/callback/google`. Account linking must only occur on provider-verified emails; verify Better Auth defaults in Phase 03. Google-created users receive the default `customer` role; `phone` may be absent at sign-up (OD-04 resolved 2026-12-17), but a valid phone must exist on the profile before request creation (enforced in `POST /api/customer/requests`).
- Session cookies: Better Auth defaults; production MUST use HTTPS and secure cookies. Cookie scope is the web origin only. Express never reads Better Auth cookies.
- `trustedOrigins` limited to `BETTER_AUTH_URL` (and explicit local dev origin). Required for Better Auth's CSRF/origin checks on auth mutations.
- Admin plugin enabled for role defaults and trusted server-side `createUser`; admin plugin HTTP endpoints are not used by the browser (see §4).
- No password-reset or email-verification endpoints are exposed/enabled. Operators created by Admin receive a temporary password out-of-band; they can change it only through Better Auth's default capabilities if exposed (none required by assignment). Do not build custom password storage or reset tokens.

### 2.2 JWT issuance and verification

- Better Auth JWT plugin signs EdDSA tokens (15-minute expiration, `iss` and `aud` = `BETTER_AUTH_URL`) with claims including `sub` (user id), `id`, `role`, `name`, `email`. Keys are exposed at `/api/auth/jwks`; private keys stay inside Better Auth's `jwks` collection.
- The browser obtains a token from `authClient.token()` (`/api/auth/token`, same-origin session required) and keeps it **in memory only** — never in `localStorage`/`sessionStorage`/URLs. The API client refreshes when <60 s remain or once on 401.
- Express `requireAuth` MUST:
  1. Parse exactly one `Authorization: Bearer <token>` header; missing/malformed → 401 `UNAUTHORIZED`.
  2. Verify signature via `jose.jwtVerify` against remote JWKS (`BETTER_AUTH_JWKS_URL`, default `${BETTER_AUTH_URL}/api/auth/jwks`), restricting `algorithms: ["EdDSA"]`, validating `issuer` and `audience` equal to `BETTER_AUTH_URL`, `exp`/`nbf` with ≤5 s clock tolerance, and requiring a 24-hex `sub`.
  3. Load the user from MongoDB `user` by `_id` with projection `{_id, name, email, role, phone, image, banned, banExpires}` (never password/account fields). Missing user → 401 `UNAUTHORIZED`.
  4. Reject if `banned === true` and (`banExpires == null` or `banExpires > now`) → 403 `ACCOUNT_DISABLED`.
  5. Use only the **database-loaded** `role`, `name`, `email`, `phone`, `image` for authorization and response data; do not trust token `role` for access decisions.
- JWKS is cached by `jose` (`createRemoteJWKSet`) with cooldown/retry; JWKS fetch failure → 503/500 without granting access (fail closed). Express MUST NOT fetch keys from user-controlled URLs.
- Role changes, deactivations, and bans take effect immediately via the DB user check even while an outstanding JWT is unexpired.
- **Residual risk (accepted):** logout revokes the Better Auth session but an already-issued JWT remains cryptographically valid until `exp` (≤15 min). It cannot be used to bypass role/banned checks; it only allows the same user's own authorized operations. Frontend clears the in-memory token on logout. No session-table check is added in Express to keep JWT verification stateless and avoid duplicating session management.
- If Better Auth returns tokens in a different format than planned, Phase 03 stops and records an ADR before proceeding.

### 2.3 Registration, login, and redirects

- Registration fields: `name` (2–100 trimmed), `email` (valid, ≤254, normalized lowercase), `password` (8–128), `phone` (7–20 matching shared pattern), sent to Better Auth sign-up; role is never accepted from the client. Email/password registration requires `phone`; Google OAuth accounts may omit it at sign-up but must add a valid phone via profile before submitting a pickup request (OD-04; backend enforces at `POST /api/customer/requests`).
- Login errors are generic ("Invalid email or password"); Better Auth rate limiting applies (in-memory default is acceptable for this scale; if a shared limiter is needed, re-verify Better Auth options rather than adding Redis).
- Route protection: Next.js middleware/layouts check the Better Auth session for page redirects (`/login`, `/register` when authenticated; role dashboards when unauthenticated/wrong role). These redirects are UX only; Express enforces authorization on every API call.
- After login, each role lands on its own dashboard: customer `/dashboard`, operator `/operator/dashboard`, admin `/admin/dashboard`.

### 2.4 Admin bootstrap and operator creation

- **Admin bootstrap:** server-side, idempotent script `apps/web/scripts/bootstrap-admin.ts` using `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (optional `ADMIN_PHONE`). It invokes Better Auth's trusted `createUser` path in-process with `role:"admin"` only when no admin exists. It MUST NOT be exposed as an HTTP route, must not log the password, and must refuse weak/missing env configuration.
- **Operators:** created only by an authenticated Admin through `POST /api/admin/operators` → Express validation/authorization → secret-protected Internal Identity Bridge → Better Auth `createUser` with `role:"operator"`. No public signup path can create operator/admin roles.
- No endpoint allows a user to change their own role, ban state, email (for operators via admin route), or another user's password. Public admin/operator registration is blocked.

---

## 3. Authorization & Data Isolation

### 3.1 Enforcement layers

1. Next.js route guards (UX redirects only).
2. Express authentication middleware (JWT + DB user/banned check).
3. Express role middleware per route group (`requireRole("customer" | "operator" | "admin")`).
4. Service-level ownership/assignment checks using the authenticated DB user id.
5. Query-level scoping so lists and aggregations only include authorized records (e.g., `{ customerId: me }`, `{ operatorId: me }`).

A failure at any UI layer must still be blocked by Express. No endpoint relies solely on the frontend hiding controls.

### 3.2 Role and ownership rules

| Area | Rule |
|---|---|
| Customer data | Customer reads/mutates only requests, payments, and notifications where `customerId == me` / `recipientId == me`; payment verification only for own request. Other users' existing resources → 403 `FORBIDDEN`; missing/invalid → 404. |
| Operator data | Operator reads/mutates only requests where `operatorId == me`. Requests assigned to another operator or unassigned → 403 (existing) / 404 (missing). Operators cannot call any `/api/admin/*` or `/api/customer/*` endpoint. |
| Admin data | Admin-only endpoints require effective role `admin` from DB. Admin cannot use customer/operator endpoints (role separation), except shared profile/notification/upload routes where allowed by role mapping. |
| Catalogue/area/center admin | Only Admin can create/update/deactivate/delete categories, areas, recycling centers; public reads return active records only. |
| Operator lifecycle | Only Admin can create/update/deactivate/activate/delete operators. Delete is allowed only when unreferenced; otherwise deactivate. |
| Request submission | Customer may call `POST /api/customer/requests` only when authoritative `user.phone` is present and valid (OD-04 resolved); otherwise 400 `VALIDATION_ERROR` (details `profile.phone`). The pickup form gates submission with a profile link as UX only. |
| Request transitions | Admin reject is allowed only from `REQUESTED`; Customer/Admin cancel only from `REQUESTED`, `APPROVED`, `SCHEDULED` (OD-05 resolved); other statuses → 409 `INVALID_STATE`. Atomic conditional updates resolve concurrent approve/reject attempts. |
| AI assistant | Customer only (OD-10 resolved 2026-12-17); any role change requires contract update and tests. |
| Internal bridge | Not reachable by any browser role; internal secret only. |

- Unknown/malformed ObjectIds → 400 `VALIDATION_ERROR`; valid-but-missing → 404 `NOT_FOUND`.
- Ownership checks occur before business-state checks so another user's resource never reveals state or existence details (use 403 for existing resources owned by someone else per `API.md §1.3`; lists/queries are always scoped).
- Operator ownership is always verified against the DB record (`request.operatorId.equals(auth.userId)`), never against a submitted `operatorId`.

### 3.3 Mass assignment and field protection

- All mutation schemas are Zod `.strict()` objects; unknown keys are rejected with 400. Services whitelist fields explicitly and never pass `req.body` directly to Mongoose updates.
- Client-rejected/ignored server-owned fields include: `_id`, `requestNumber`, `status`, `paymentStatus`, `paymentStatus` on requests, `customerId`, `customer` snapshot, `operatorId`/`operatorName` (except Admin approve/reassign bodies), `items[].categoryName`, `unitPricePerKgMinor`, fees, totals, `currency`, `finalFeeMinor`, `paidAt`, `payment`, `recyclingTotals`, `statusHistory`, `schedule` on customer create, `createdAt`, `updatedAt`.
- Profile updates accept only `{ name?, phone?, image? }`; operator admin updates accept only `{ name?, phone?, image? }`; role/email/password/banned are never accepted.
- Payment endpoints never accept `amount`, `amountMinor`, `currency`, `paymentStatus`, or `successUrl` from the client; checkout accepts only `requestId`; verify accepts only `sessionId`.

---

## 4. Internal Identity Bridge Security

The bridge exists because Better Auth lives in Next.js while Admin/Profile mutations are authorized in Express (AD-04). It is a high-value target and MUST be locked down:

- **Routes:** `/api/internal/identity/*` handled only by Next.js route handlers; method+path allowlist; `runtime = "nodejs"`; JSON only; strict Zod schemas. Not linked from any UI; no CORS headers granted; no browser cookies or sessions consulted.
- **Authentication:** header `x-internal-secret` MUST equal `INTERNAL_API_SECRET` using `crypto.timingSafeEqual` on equal-length buffers (hash both sides to fixed length before compare to avoid length leaks). Missing/mismatched header → 401 `UNAUTHORIZED` with no detail. If `INTERNAL_API_SECRET` is unset/empty or too short (<32 chars) the route MUST fail closed (503/500) — never allow empty-secret matching.
- **Network posture:** production bridge MUST be reachable only over HTTPS from the Express service; do not advertise it. In serverless deployment, both services share the same secret and the route refuses direct browser use because the secret is server-only; optionally add an `Origin` rejection guard (reject requests carrying browser `Origin`/`Referer` with 403) as defense in depth. Local development uses localhost.
- **Authorization inside bridge:** create route accepts `role: "operator"` ONLY; `role: "admin"` or any other role is rejected 409/400 `ROLE_NOT_ALLOWED`. Deactivate/activate/delete routes MUST verify target user's current role is `operator` (refuse admin/customer targets). Profile update route is limited to whitelisted fields and cannot alter role/email/password/ban fields. Admin creation is available only in-process through the bootstrap script, never via the HTTP bridge.
- **Data minimization:** bridge responses return only `BridgeUser` fields (no password hashes, account tokens, sessions list).
- **Express client:** sends secret only to configured `INTERNAL_API_URL` over HTTPS (localhost HTTP in dev); 10 s timeout; never logs the secret or full request headers; maps network/timeout to 502 `UPSTREAM_ERROR`; passes through only expected 400/404/409 errors.
- **Consistency of delete/deactivate:** Express checks prerequisites (e.g., operator unused) before calling the bridge; a failure after partial success is handled by retry/idempotency (see `ARCHITECTURE.md §14`). Deactivate/activate are idempotent.
- **Direct DB writes avoided:** bridge uses Better Auth APIs (`auth.api.createUser`) or tightly scoped helpers on Better Auth's `user`/`session`/`account` collections for the operations above; it never touches domain collections. Better Auth remains the sole password/session implementation.

---

## 5. Payment Security

Payments are the highest-risk business area. Controls are mandatory and testable.

**Provider/currency status (OD-03):** Platform currency is resolved as **BDT (`bdt`)** (2026-12-17), stored in integer minor units with **100 poisha = 1 BDT**; `STRIPE_CURRENCY=bdt` is required from env with no default/fallback in code (`DECISIONS.md §2.2`). Stripe remains the confirmed stack, but Stripe does not support merchant accounts for Bangladesh-based businesses; Stripe test/live keys still require a supported-country entity/account. All controls below are mandatory; automated tests use mocked Stripe or test-mode keys under such an account.

### 5.1 Checkout

- `POST /api/payments/checkout` accepts only `{ requestId }`. Server verifies ownership, status `AWAITING_PAYMENT`, `paymentStatus != PAID`, `finalFeeMinor > 0`, and no existing PAID payment.
- Checkout Session amount/currency are taken exclusively from the stored `finalFeeMinor` and request `currency`. Line item name/description come from server data. `metadata.requestId` and `client_reference_id` identify the request; no customer-controlled redirect URLs beyond server-configured success/cancel URLs with `{CHECKOUT_SESSION_ID}` template.
- Stripe secret key exists only in Express env. Amount is recomputed/validated before each session creation.
- Open session reuse only for the latest `PENDING` attempt when session is unexpired and amount/currency match; otherwise old attempt is marked `FAILED` before creating a new one. At most one `PENDING` and one `PAID` payment per request enforced by partial unique indexes (`DATABASE.md §4`).
- If Stripe is unavailable/misconfigured → 502 `UPSTREAM_ERROR`; request remains `AWAITING_PAYMENT` with unchanged `paymentStatus` (or previous state), never PAID.

### 5.2 Redirect and verification

- Stripe success/cancel URLs are display-only. On return, the frontend calls `POST /api/payments/verify { sessionId }`; query parameters (`?session_id=`, `?success=`) never change state and are never trusted.
- Verify endpoint requires Customer ownership of the payment/request; retrieves the Checkout Session from Stripe server-side; verifies `metadata.requestId`, `amount_total === payment.amountMinor`, currency match, and status (`payment_status=paid`, and retrieves/checks PaymentIntent when needed); reconciles success/failure using idempotent routines (`WORKFLOW.md §6`).
- Inconsistent gateway data (wrong amount/currency/request) → 409 `PAYMENT_MISMATCH`; no PAID transition. Unknown session → 404; malformed → 400 `INVALID_SESSION_ID`.

### 5.3 Webhook

- Route `POST /api/payments/webhook` is mounted with raw body parsing **before** any JSON parser; it uses the raw bytes and the `Stripe-Signature` header with `STRIPE_WEBHOOK_SECRET` via Stripe SDK `constructEvent`/`webhooks.constructEvent`. Missing/invalid signature → 400 `WEBHOOK_SIGNATURE_INVALID`, no DB changes.
- Accept only supported event types: `checkout.session.completed` (reconcile only when `payment_status === "paid"`), `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. Other verified event types are acknowledged 200 and ignored (no state change).
- Event dedupe: insert `stripewebhookevents` with unique `eventId`; duplicate delivery → 200 without reprocessing. Processing failures return 5xx so Stripe retries; handler logic must be idempotent/retry-safe.
- Webhook never trusts arbitrary event metadata to determine amount: it matches the session to the stored payment attempt, verifies amount/currency/request metadata, and conditionally transitions. Unknown session/attempt is logged as anomaly and acknowledged without state change (or retried per design) — never creates payment/PAID state from an unmatched event.
- Webhook endpoint has no user auth and is not CORS-exposed; it is protected by signature verification, raw-body limits (e.g., 256 KB), and rate limiting that does not block Stripe retries unreasonably.

### 5.4 Reconciliation invariants

- Only server-verified Stripe success sets `payments.status = PAID` and `collectionrequests.status = PAID`, `paymentStatus = PAID`; both updates use conditional/atomic operations and are retry-safe.
- At most one PAID payment per request (partial unique index) and one atomic claim of the request (`status: "AWAITING_PAYMENT", paymentStatus: {$ne: "PAID"}`). Duplicate paid attempts are prevented by index; conflicts are logged as anomalies for manual refund outside the system and never create a second PAID record or overwrite the request.
- Failed/cancelled/expired attempts are `FAILED` with `failureReason`; request stays `AWAITING_PAYMENT` with `paymentStatus=FAILED` (only when no other open/paid attempt) and can retry. A failed attempt never marks the request paid and never allows direct "Pay Now" for an already paid request (409 `ALREADY_PAID`).
- No card data (PAN/CVC) is received, processed, or stored; Stripe Checkout hosted page collects card details. Do not log full Stripe event payloads containing customer PII/payment details; log event id/type/outcome only.
- Use Stripe test keys/test cards in non-production; production keys only in deployment secrets.

### 5.5 Money integrity

- Amounts are integer minor units (`finalFeeMinor`, `payment.amountMinor`), computed server-side from snapshotted unit prices × actual weight (draft at collection, frozen at confirmation). Client cannot send amounts.
- Final fee is immutable after `AWAITING_PAYMENT`; checkout always uses the frozen value. Request currency is snapshotted as `bdt` from required `STRIPE_CURRENCY=bdt` env (no fallback/default in code; 100 poisha = 1 BDT); mismatches → 409 `PAYMENT_MISMATCH`.

---

## 6. Input Validation, Query Safety & Output Encoding

- **Validation library:** Zod schemas in `packages/shared` for forms/shared DTO inputs; Express uses strict server schemas for params, query, and body. Validation runs before service logic on every endpoint.
- **ObjectIds:** validate 24-hex strings and cast to `Types.ObjectId`; invalid → 400. Never interpolate user strings into `$where` or raw Mongo operators. Strip/reject keys starting with `$` or containing `.` in schemas; never pass user objects directly as query filters.
- **Search:** cap length ≤100, escape regex metacharacters before building case-insensitive `$regex` (or use escaped literal), and restrict searchable fields per endpoint (e.g., request number, customer name snapshot). Reject/ignore unexpected query keys via strict query schemas.
- **Pagination/sort:** whitelist `sortBy` fields per endpoint and allow `sortOrder` only `asc|desc`; cap `limit` ≤100. Never pass arbitrary sort objects from clients.
- **Date/number validation:** ISO date-only format `YYYY-MM-DD` and valid calendar date; numeric ranges/finite checks and decimal precision limits per `SRS.md §5`.
- **XSS:** React escapes rendered text by default; do not use `dangerouslySetInnerHTML` with user/AI content. AI replies render as plain text. URLs displayed as links (`imageUrl`, `wasteImageUrl`, `proofImageUrl`, `recyclingCenter` etc.) must be validated as ImgBB CDN URLs (`https://i.ibb.co/`); avoid `javascript:`/`data:` schemes. Notes/reasons are stored/rendered as text.
- **CSRF:** Express API uses Bearer tokens, not cookies, so cross-site form posts cannot authenticate. Better Auth auth endpoints rely on Better Auth origin/CSRF checks and `trustedOrigins`; state-changing auth routes are same-origin. Internal bridge requires a custom secret header (not ambient cookies). Stripe webhook is signature-authenticated.
- **Clickjacking/headers:** Next.js and Express send security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, frame-ancestors/X-Frame-Options via Next config/helmet, HTTPS in production). Add a conservative Content-Security-Policy if compatible with Next.js/Stripe redirects; do not break OAuth or shadcn styles.

---

## 7. File Upload Security

- **Endpoint:** `POST /api/uploads/image` requires authentication; `purpose` must be one of `category-image | profile-image | waste-image | collection-proof` and mapped to allowed roles (Admin, any role, Customer, Operator respectively). Wrong role/purpose → 403/400.
- **Validation:** multipart single file; `multer` memory storage with size limit (default 5 MB, configurable up to 10 MB); reject missing/multiple files → 400; oversize → 413 `PAYLOAD_TOO_LARGE`. Validate both client MIME (`image/jpeg`, `image/png`, `image/webp`) and magic bytes via `file-type` (JPEG/PNG/WebP only). Reject SVG, GIF, HTML, PDF, executables and mismatched MIME/spoofed extensions → 415 `UNSUPPORTED_MEDIA_TYPE`/400.
- **Storage:** uploaded to ImgBB from Express via server-side REST request (`POST https://api.imgbb.com/1/upload`) using `IMGBB_API_KEY` and randomized `<purpose>-<uuid>` name. `IMGBB_API_KEY` is server-only and must never use `NEXT_PUBLIC_`; ImgBB `delete_url` is never returned to the client. Never write uploaded files to the web server filesystem or MongoDB.
- **Downstream references:** endpoints accepting image URLs (category image, waste image, collection proof, profile image) MUST verify the URL belongs to the allowed ImgBB CDN prefix (`https://i.ibb.co/`) and is a reasonable length; otherwise 400 `INVALID_IMAGE_URL`. This prevents external/untrusted URLs and `javascript:`/`data:` injection.
- **Content risk:** images are user-supplied; no server-side rendering or HTML embedding. Filename is never used as a path; no local file access. Log only upload purpose and resulting image id, not raw file bytes.
- **Cleanup:** replacing category/profile images does not require deletion of old assets. Upload orphan cleanup is out of scope.

---

## 8. AI (Gemini) Security

- **Key and call path:** `GEMINI_API_KEY` only in Express env; Gemini is called server-side only from `POST /api/ai/chat`. Never expose the key or direct Google API URLs to the browser. Missing key → 503 `AI_NOT_CONFIGURED`.
- **Authorization & limits:** Customer role only (OD-10 resolved 2026-12-17); per-user rate limit (proposed 20 requests / 5 min) → 429 `RATE_LIMITED`; request body caps (1–12 messages, ≤2000 chars each, ≤8000 total) before calling upstream; 20 s timeout; output token cap.
- **Prompt-injection posture:** client messages are untrusted input mapped to Gemini `user`/`model` roles; the fixed system instruction from `ARCHITECTURE.md §10.2` is always prepended server-side and cannot be overridden by client messages. No tools/function calling, no database access, no retrieval of user account/request/payment data, no external URL fetching based on model output. The assistant is instructed not to invent account/payment/statistics facts and to redirect account-specific questions to the dashboard/support.
- **Conversation privacy:** no server-side persistence of conversations; browser keeps messages in memory. Do not log message contents or full prompts; log failures with status/latency only.
- **Output handling:** return `{reply}` as text; UI renders as plain text (no HTML/markdown injection). Upstream errors/timeouts map to 502/504 with safe messages; never leak upstream response bodies/keys.
- **No platform data leakage:** only the system instruction and user-provided conversation are sent to Gemini. Do not include env vars, DB contents, other users' data, or tokens in prompts.

---

## 9. Secrets, Configuration & Environment

### 9.1 Environment variables by service

| Service | Variable | Secret? | Notes |
|---|---|---|---|
| Web (`apps/web`) | `MONGODB_URI`, `MONGODB_DB` | Yes | Shared DB; never exposed to browser |
| Web | `BETTER_AUTH_SECRET` | Yes | ≥32 random bytes |
| Web | `BETTER_AUTH_URL`, `NEXT_PUBLIC_WEB_URL` | No | Public origin used for issuer/audience/redirects |
| Web | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Secret | Google OAuth |
| Web | `INTERNAL_API_SECRET` | Yes | Must match API; ≥32 chars random |
| Web | `NEXT_PUBLIC_API_URL` | No | Express origin |
| Web | `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `ADMIN_PHONE` | Admin script only | Never bundled; not present at runtime if possible |
| API (`apps/api`) | `PORT`, `NODE_ENV` | No | Runtime config |
| API | `MONGODB_URI`, `MONGODB_DB` | Yes | Domain collections read/write; auth user read-only projection |
| API | `WEB_ORIGIN` | No | CORS allowlist (single origin) |
| API | `BETTER_AUTH_URL`, `BETTER_AUTH_JWKS_URL` | No | JWT issuer/audience + JWKS URL |
| API | `INTERNAL_API_URL`, `INTERNAL_API_SECRET` | Secret | Identity bridge base URL + shared secret |
| API | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CURRENCY` | Secret (keys); currency non-secret | Never log keys; `STRIPE_CURRENCY=bdt` required from env with no default (OD-03 currency resolved: BDT, 100 poisha = 1 BDT) |
| API | `GEMINI_API_KEY`, `GEMINI_MODEL` | Secret | Key never in client; model configurable |
| API | `IMGBB_API_KEY` | Secret | Server upload only (never `NEXT_PUBLIC_`) |
| API | `MAX_UPLOAD_BYTES`, rate-limit settings | No | Bounded defaults |

- `NEXT_PUBLIC_*` variables are inlined into browser bundles: only non-sensitive values (`API_URL`, `WEB_URL`) may use this prefix. **Never** prefix secrets with `NEXT_PUBLIC_`.
- Each app validates env at boot with Zod (`env.ts`) and fails fast listing missing/invalid variable names — never values. Server modules that read secrets must not be imported into client components (`server-only` import guard recommended).
- Provide `.env.example` with empty/placeholder values and documentation; `.env*` files (except `.env.example`) are git-ignored. No real credentials committed to the repository or planning docs.
- Rotate secrets immediately if exposed (Stripe keys, Gemini key, `IMGBB_API_KEY`, Better Auth secret, internal secret, DB credentials). Rotation of `BETTER_AUTH_SECRET` invalidates sessions/JWKS as expected.
- Logging must never include Authorization headers, cookies, tokens, passwords, `INTERNAL_API_SECRET`, Stripe payload secrets, Gemini keys, `IMGBB_API_KEY`, DB URIs, or unnecessary customer PII.

---

## 10. Transport, API Hardening & Operational Controls

- **HTTPS only in production** for web, API, bridge, Stripe webhook, MongoDB Atlas connections. HSTS at hosting layer if available. Secure cookies for Better Auth in production.
- **CORS (Express):** exact allowlist of `WEB_ORIGIN` (comma-separated only if multiple explicit origins configured); allow methods `GET,POST,PATCH,DELETE,OPTIONS`; allow headers `Authorization, Content-Type`; do **not** enable `credentials: true` (no cookies cross-origin); reject unknown origins. Bridge and Stripe webhook are not browser CORS surfaces.
- **Headers:** `helmet()` on Express (sensible defaults, adjust CSP for API not needed); Next.js security headers for pages. Disable `x-powered-by`.
- **Body limits & timeouts:** JSON body limit ~1 MB (webhook raw body limit ~256 KB; multer separate); server request/read timeouts; Stripe/ImgBB/Gemini/bridge/HTTP client timeouts (10–30 s as documented). Handle malformed JSON → 400 envelope, not stack trace.
- **Rate limiting:** global API limiter with reasonable ceilings; stricter limits on auth (Better Auth built-in or route-level), AI chat per authenticated user, upload per user, and sensitive mutations; do not rate-limit Stripe webhook into failure (separate/high limit). `express-rate-limit` default memory store is acceptable for single-instance assignment scope; if multi-instance production deployment is chosen, document limitation or use a shared store only if approved (no Redis by default).
- **Error handling:** centralized Express error handler maps known errors to safe envelopes; production omits stack traces and internal messages; unexpected errors logged server-side with request id (no secrets). Next.js error boundaries show generic error pages (403/404/500) and loading states.
- **Dependencies:** minimize packages; pin versions via lockfile; run `npm audit`/review at milestones; no experimental/unmaintained packages. shadcn/ui components copied into repo are reviewed like application code. Keep Node LTS.
- **Database access:** dedicated MongoDB user per environment with least privilege (readWrite on app database only); network access restricted to service egress where provider allows. Connection string includes TLS in production. Backups handled by Atlas/host; no public DB exposure.
- **Deployment hygiene:** production env vars set in host dashboards; no debug mode; Stripe production webhook endpoint registered with its signing secret; Google OAuth redirect URI restricted; `IMGBB_API_KEY` kept strictly in Express server env (never client-side); preview deployments use separate DB/webhook secrets.
- **Availability:** no background workers/queues; timeouts prevent hanging requests; Stripe webhook 5xx triggers retry; verify endpoint provides reconciliation fallback.

---

## 11. Privacy & Data Handling

- Collect only fields needed: name, email, phone, profile image, role; request pickup details, item descriptions/images; payment metadata from Stripe (status, amount, currency, method display, transaction ids); recycling weights/notes/center. No government IDs, card numbers, or precise geolocation beyond the customer-entered address.
- Password hashes and OAuth account tokens are managed by Better Auth in `account`/`user`; Express never selects or returns them. API responses use explicit whitelisted DTO fields (`API.md §2`).
- PII is visible only to the data owner, assigned operator (for assigned requests), and Admin per business need. Public endpoints expose only active catalogue/area data and no personal data.
- Logs minimize PII; never log request bodies containing passwords, profile data, or payment secrets. ImgBB hosts user images per its terms; URLs are treated as non-secret (randomized upload names).
- **Accepted risks of omitted features:** no email verification means a user could register an email they do not own (no email-based recovery exists); no password reset means forgotten passwords require admin/developer intervention outside the app; no email/SMS means notifications are in-app only; no MFA. These are documented scope limits per assignment and must be disclosed in README/final submission notes, not silently "fixed" with custom email infrastructure.

---

## 12. Threat & Control Matrix

| Threat | Control | Verification |
|---|---|---|
| Stolen/forged JWT | EdDSA verification via JWKS, issuer/audience/exp enforcement, DB user lookup, short 15 m lifetime | Unit/integration tests with tampered, expired, wrong-issuer, wrong-audience, alg=none tokens → 401 |
| Deactivated/operator still accesses API with old token | DB check of `banned`/`banExpires` + session deletion on deactivate | Test: deactivate → existing valid JWT returns 403 `ACCOUNT_DISABLED`; login blocked |
| Role escalation via signup/profile/operator update | Better Auth `input:false` on role/banned; strict Zod schemas; service whitelists; bridge role restrictions | Tests attempt `role:"admin"` in signup/profile/operator create → rejected/ignored as designed; DB role unchanged |
| IDOR (view/act on another's request/payment/notification/operator) | Ownership/assignment checks and scoped queries in services | Full cross-user/cross-operator matrix tests (403/404 expected) |
| Public admin signup or bootstrap endpoint | No bootstrap route; admin only via env script; operator creation admin-only | Route inventory check; unauthenticated/non-admin calls → 401/403 |
| Amount tampering / client-side fee | Server recomputes fees from snapshotted unit price × actual weight; checkout amount from DB only; strict schemas | Tests submit amounts/price/status in bodies → rejected; Stripe session amount equals DB `finalFeeMinor` |
| Fake payment success via redirect/query | Success URL display-only; verify calls Stripe server-side; webhook signature required | Test hitting success URL with fake params leaves request unpaid; verify checks Stripe data |
| Webhook forgery/replay | Raw-body Stripe signature verification; event dedupe by unique `eventId`; conditional reconciliation | Tests: invalid/missing signature → 400 no changes; duplicate event → single effect; wrong amount → anomaly/no PAID |
| Double payment / double PAID record | Partial unique indexes (one PENDING, one PAID per request), atomic request claim, idempotent reconcile | Concurrency/idempotency tests for simultaneous webhook+verify; duplicate paid session blocked |
| Failed payment marks request paid or blocks retry | Failure reconcile only sets FAILED; retry creates new attempt; `ALREADY_PAID` only when paid | Tests for expired/failed/cancelled → FAILED, retry succeeds, and retry after PAID → 409 |
| Internal bridge abuse | Secret header required, timing-safe compare, fail closed if unset, no CORS/cookies, operator-only HTTP role, target-role checks, timeouts | Tests: missing/wrong secret → 401; browser-like direct call without secret fails; create admin via bridge → rejected |
| NoSQL injection / regex DoS | Strict schemas, ObjectId casting, reject `$`/`.` keys, regex escaping, length caps, sort whitelist | Fuzz/negative tests with `$ne`, `$gt`, regex metacharacters, oversized search strings |
| Malicious upload / spoofed extension | Multer size limit, MIME+magic-byte allowlist (jpeg/png/webp), randomized ImgBB upload name, no local file write | Tests with SVG/GIF/exe/oversize/renamed files → 413/415/400; valid images accepted |
| Untrusted image URL / XSS via links | ImgBB CDN URL allowlist (`https://i.ibb.co/`) for downstream URLs; React escaping; no `dangerouslySetInnerHTML` | Tests reject `javascript:` and external URLs → 400 `INVALID_IMAGE_URL` |
| AI prompt injection / data leak | Fixed server system instruction, no tools/DB access, input caps, timeout, no PII sent, plain-text output, server-only key | Prompt-injection test messages cannot trigger account data; error handling tests; key not in client bundle |
| CSRF | Bearer tokens for API (no cookies), Better Auth trusted origins, bridge custom secret, webhook signature | Cross-origin form POST to API without Bearer → 401; auth endpoints reject untrusted origin |
| Clickjacking/header injection | Security headers, sanitized error handler, no user input in headers | Header check + malformed input tests |
| Secret leakage | `.gitignore` env files, `server-only` modules, `NEXT_PUBLIC_*` limited to URLs, log redaction | Build/bundle scan for secrets; repo scan; code review checklist |
| DoS/abuse | Rate limits (AI/upload/global), request caps, timeouts, pagination limits, connection pooling | Rate limit tests return 429; oversized payload/timeout tests |
| Stale operator assignment after deactivate | Admin must reassign before/after deactivation when pre-collection; deactivated operator blocked; history preserved | Lifecycle test: deactivate operator with active request → cannot access; admin sees operator inactive and reassigns |
| Delete bypass of history | Delete guards check references/records before delete; 409 codes | Tests for category/area/center/operator/request delete guards |

---

## 13. Security Verification Plan

Security tests are implemented alongside each phase and re-run in Phase 15/16. Minimum automated coverage:

1. **Auth tests:** missing/malformed/expired/tampered JWT; wrong issuer/audience/algorithm; deleted user; banned user with valid JWT; role changes effective immediately.
2. **Authorization matrix:** for every endpoint in `API.md §9`, test public/customer/operator/admin access expectations, including cross-user and cross-operator cases.
3. **Validation/mass assignment:** strict schema rejection of unknown fields and server-owned fields on all mutations; ObjectId/date/number/string boundary cases.
4. **Payments:** mocked Stripe tests for checkout amount source, verify mismatch/expiry/success, invalid webhook signature, duplicate events, concurrent reconcile, partial failure recovery, retry rules, unique-index conflicts.
5. **Uploads:** valid/invalid types, magic-byte spoofing, size limit, role/purpose map, URL allowlist.
6. **AI:** validation limits, auth/role, rate limit, timeout/upstream/not-configured error mapping, no system-prompt leakage, key absence from client bundle.
7. **Internal bridge:** secret required/timing-safe/fail-closed, method/field/role restrictions, upstream error mapping.
8. **UI security review:** no secrets in `NEXT_PUBLIC_*`/bundle, no `dangerouslySetInnerHTML` on user/AI/stored content, screenshots of error/loading states, responsive checks.

---

## 14. Security Incident / Anomaly Handling

- Payment anomalies (duplicate paid attempt, unmatched webhook session, mismatch) are logged with structured context (event id, session id, request id) without secrets and acknowledged/retried per `WORKFLOW.md`; remediation (e.g., manual refund) is outside the application. Never auto-delete financial records.
- Account compromise response for operators/admins: Admin can deactivate an operator (sessions revoked, API blocked). Admin account deactivation is not exposed in UI; rotate bootstrap/Better Auth secrets and modify DB/identity via server tooling if needed.
- If a secret is suspected exposed: rotate it in the hosting provider, update env, redeploy, revoke old Stripe/Gemini/ImgBB keys, and record the incident. No secrets are stored in code to rotate.

<!-- END -->

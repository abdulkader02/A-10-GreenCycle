# System Architecture

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT); Stripe test/live requires a supported-country account
**Version:** 1.1 (2026-12-17)

---

## 1. Architectural Principles

1. **Backend owns business logic.** Express services perform fee math, state transitions, validation, ownership checks, and aggregations. Frontend only renders and invokes APIs.
2. **Better Auth is the sole authentication authority.** It hashes passwords, manages sessions, OAuth linking, JWT issuance, and JWKS. Express verifies JWTs and authorizes; it never hashes or validates passwords.
3. **Never trust the frontend for money or state.** Amounts, prices, status changes, and payment results are derived/verified server-side.
4. **Single API surface for domain data.** All domain reads/writes go through Express. Next.js never writes domain collections directly.
5. **Clear data ownership.** Better Auth collections are written only by Better Auth (or through the secret-protected Identity Bridge in Next.js); domain collections are written only by Express.
6. **Historical integrity by snapshots.** Requests keep their own category/price/area/customer copies.
7. **Atomic, idempotent state changes.** Conditional updates on expected status; partial unique indexes for payment invariants; idempotent reconciliation.
8. **Simplicity over framework maximalism.** One repository, two apps, one tiny shared package; no WebSockets, queues, Redis, or global state library unless a requirement demands it.
9. **Mandatory vs recommendation discipline.** Recommendations are recorded as ADRs; nothing from the assignment is dropped or silently replaced.

---

## 2. System Context

```mermaid
flowchart LR
    Guest[Guest Browser]
    Customer[Customer Browser]
    Operator[Operator Browser]
    Admin[Admin Browser]

    subgraph Web["apps/web — Next.js App Router (web origin)"]
      UI[Public pages + dashboards]
      BA[Better Auth handler /api/auth/*]
      INT[Internal Identity Bridge /api/internal/identity/*]
    end

    subgraph Api["apps/api — Express.js (api origin)"]
      REST[REST API /api/*]
      SVC[Domain services + validation]
      AUTHZ[JWT verification + RBAC + ownership]
    end

    DB[(MongoDB)]
    Stripe[Stripe Checkout + Webhooks]
    Cloud[ImgBB]
    Gemini[Google Gemini]

    Guest & Customer & Operator & Admin --> UI
    UI -->|session cookie| BA
    UI -->|Bearer JWT REST| REST
    UI -->|Bearer JWT multipart| REST
    BA -->|auth collections| DB
    REST --> AUTHZ --> SVC
    SVC -->|domain collections + read-only user| DB
    SVC -->|HTTPS + internal secret| INT
    INT -->|create/update/deactivate users via Better Auth| DB
    SVC -->|create/retrieve sessions; verify webhooks| Stripe
    Stripe -->|signed webhook| REST
    SVC -->|upload image| Cloud
    SVC -->|chat completion| Gemini
```

### Trust boundaries

| Boundary | Trust | Controls |
|---|---|---|
| Browser ↔ Next.js | Untrusted input | Better Auth session cookie (HttpOnly, Secure, SameSite), server-side session checks, Zod/form validation |
| Browser ↔ Express | Untrusted input | `Authorization: Bearer <JWT>` verified via JWKS; authoritative user/role/ban lookup; Zod strict validation; CORS allowlist |
| Express ↔ Next internal bridge | Trusted server-to-server | Private network/HTTPS, `x-internal-secret` shared high-entropy secret, timing-safe compare; endpoints are not linked in UI and reject browser-origin calls lacking secret |
| Express ↔ Stripe | Signed events | Webhook signature verification with raw body; server-side retrievals; amount/currency/metadata checks |
| Express ↔ ImgBB/Gemini | Server-side secrets | Keys in env only; server-initiated calls; response validation |

---

## 3. Monorepo Architecture

```
greencycle/
├─ package.json                  # npm workspaces root, scripts (dev, build, test, lint, typecheck)
├─ package-lock.json
├─ .gitignore
├─ README.md                     # setup, env, scripts (created during implementation)
├─ AGENTS.md                     # permanent rules for future sessions
├─ docs/                         # this planning set
├─ apps/
│  ├─ web/                       # Next.js App Router + TypeScript + Tailwind + shadcn/ui + Better Auth
│  │  ├─ src/app/
│  │  │  ├─ (public)/            # /, /about, /services, /waste-categories, /privacy-policy, /terms
│  │  │  ├─ (auth)/login, register
│  │  │  ├─ dashboard/           # customer
│  │  │  ├─ operator/            # operator
│  │  │  ├─ admin/               # admin
│  │  │  ├─ api/auth/[...all]/   # Better Auth handler
│  │  │  ├─ api/internal/identity/ # secret-protected identity bridge
│  │  │  ├─ not-found.tsx, error.tsx, global-error.tsx, forbidden/, unauthorized/
│  │  ├─ src/components/         # ui (shadcn), layout, shared, feature components
│  │  ├─ src/features/           # domain UI modules (requests, payments, categories, ...)
│  │  ├─ src/lib/                # auth.ts, auth-client.ts, api-client.ts, utils, formatting
│  │  ├─ src/hooks/              # useSession, useApiList, useNotifications, ...
│  │  ├─ src/proxy.ts            # optimistic auth/role redirects (Next 16+; middleware.ts on older)
│  │  ├─ scripts/bootstrap-admin.ts
│  │  ├─ public/
│  │  └─ tests/                  # optional component/e2e tests
│  └─ api/                       # Express.js + TypeScript
│     ├─ src/
│     │  ├─ app.ts, server.ts
│     │  ├─ config/              # env schema, db connection, constants
│     │  ├─ middleware/          # auth, requireRole, ownership helpers, validate, rateLimit, errorHandler, notFound
│     │  ├─ modules/
│     │  │  ├─ categories/       # public + admin
│     │  │  ├─ areas/
│     │  │  ├─ recycling-centers/
│     │  │  ├─ operators/        # admin operator mgmt + internal bridge client
│     │  │  ├─ requests/         # customer, operator, admin services (shared domain logic)
│     │  │  ├─ payments/         # checkout, verify, webhook, reconcile
│     │  │  ├─ recycling/        # process + complete
│     │  │  ├─ notifications/
│     │  │  ├─ uploads/
│     │  │  ├─ ai/
│     │  │  ├─ profile/
│     │  │  └─ dashboard/        # aggregations
│     │  ├─ models/              # Mongoose models (domain + read-only User)
│     │  ├─ lib/                 # jwt verifier, stripe, imgbb, gemini, money, requestNumber, notifications, pagination, errors
│     │  └─ types/
│     └─ tests/                  # vitest unit + supertest integration
├─ packages/
│  └─ shared/                    # @greencycle/shared
│     └─ src/                    # enums, constants (time slots, limits), Zod input contracts, DTO types, money helpers (display only)
└─ scripts/                      # root utility scripts (seed demo data orchestration, etc.)
```

### Workspace tooling
- **npm workspaces** (no Turborepo/Nx needed at this scale).
- Root scripts delegate: `dev:web`, `dev:api`, `build`, `typecheck`, `test`, `lint`.
- `packages/shared` exports TypeScript source (or built JS) + types; Next.js `transpilePackages: ["@greencycle/shared"]`. If build friction appears, shared package emits compiled `dist` during prebuild; verified in Phase 01.
- Git repository to be initialized at root when implementation begins (no Git repo exists during Phase 00); `.env` files ignored; `.env.example` tracked (created during implementation, not in planning phase).

---

## 4. Frontend Architecture (`apps/web`)

### 4.1 Rendering & routing
- **App Router**, TypeScript strict. Route groups separate public, auth, and three role dashboards with dedicated layouts:
  - `(public)` layout: public Navbar/Footer.
  - `(auth)` layout: minimal centered auth card.
  - `dashboard/` layout: customer sidebar/header, notification bell, AI assistant link/page (`/dashboard/ai-assistant`), role guard.
  - `operator/` layout: operator sidebar/header, notification bell, role guard.
  - `admin/` layout: admin sidebar/header, notification bell, role guard.
- **Server Components** for static content and initial public data where convenient (e.g., public categories fetch with short revalidate/no-store). **Client Components** for dashboards, forms, charts, modals, and interactions.

### 4.2 Route protection (defense in depth)
1. `proxy.ts` (optimistic): checks Better Auth session cookie existence; unauthenticated on `/dashboard|/operator|/admin` → redirect `/login?next=...`; authenticated visiting `/login|/register` → redirect based on session role cookie fetch (or server layout handles).
2. **Authoritative server layout checks**: each dashboard layout calls `auth.api.getSession({ headers: await headers() })`; missing session → redirect `/login`; role mismatch → redirect own dashboard or `/access-denied`. This is the real UI gate.
3. **API layer**: Express independently verifies JWT + role/ownership. Even if UI guard fails, no data leaks or mutations succeed.
4. Error pages: `not-found.tsx` (404), `error.tsx` + `global-error.tsx` (500), `unauthorized` and `access-denied` pages.

### 4.3 Authentication client
- `lib/auth-client.ts`: `createAuthClient` (from `better-auth/react`) with plugins: `jwtClient()`, `adminClient()` only if needed on client. We do **not** call Better Auth admin endpoints from the browser for operator management; all operator management goes through Express (see §5.3). `inferAdditionalFields` for `phone`.
- `useSession` from auth client; `signIn.email`, `signIn.social({provider:"google"})`, `signUp.email`, `signOut`.
- `lib/api-client.ts` (`apiFetch`):
  - Base URL from `NEXT_PUBLIC_API_URL`.
  - Obtains JWT via `authClient.token()`; caches in memory with expiry check (refresh when <60s left). Never persists tokens in localStorage/sessionStorage (recommendation).
  - Adds `Authorization: Bearer <token>` and JSON content type (except FormData).
  - On 401: clears cached token, retries once with fresh token; if still 401 → redirect to `/login`.
  - On 403 `ACCOUNT_DISABLED`/`FORBIDDEN`: route to access-denied or show error.
  - Parses standard envelope; throws normalized `ApiError { status, code, message, details }`.
  - Supports query serialization and multipart upload (without forcing JSON header).
- No TanStack Query/Redux: small custom hooks (`useApiQuery`/`useApiMutation` style with loading/error state and refetch) keep dependencies minimal and loading states explicit.

### 4.4 Feature module structure (example)
```
src/features/requests/
  components/  (RequestCard, StatusBadge, RequestForm multi-step, Timeline, ...)
  hooks/       (useMyRequests, useRequest, useCreateRequest, ...)
  api.ts       (typed calls to /api/customer/requests ...)
  types.ts     (re-exports/derived DTO types)
```
Shared UI primitives (shadcn/ui) live in `src/components/ui`; no business logic there.

### 4.5 Forms & validation
- React Hook Form + Zod resolvers; shared schemas from `@greencycle/shared` where identical to backend input contracts (backend still validates independently).
- Multi-step pickup form keeps state in a single RHF form with per-step validation and review step; loading/disabled submit; error summary from server field `details`.

### 4.6 Charts & tables
- Recharts only in client components, wrapped for responsive container; data fetched from dashboard endpoints; custom tooltips/legend; empty-state handling.
- Tables: reusable `DataTable` with search input, filter selects, sortable headers, pagination controls, loading skeleton rows, empty state. Pagination is server-side (`page`, `limit`) with `meta`.

### 4.7 Loading, error, notification UI
- Route-level `loading.tsx` skeletons for dashboard pages and public catalogue.
- `sonner` or shadcn toast (implementation detail; keep one notification utility) for success/error messages.
- Confirmation dialogs (shadcn AlertDialog) for destructive actions: cancel request, reject request, delete category/area/operator/request, deactivate operator, mark completed (non-destructive but confirm).
- Notification bell in dashboard headers: unread count badge, dropdown/list, mark read, link to request detail where applicable.
- AI chat: floating panel/drawer in customer dashboard with message list, loading indicator ("typing"), error bubble with retry, multi-message history (client state only).

### 4.8 Styling / responsiveness
- Tailwind CSS with eco theme tokens (greens/teals, neutral slate, accent amber for warnings); shadcn/ui components.
- Subtle CSS transitions (hover/fade); no Motion dependency (AD-14).
- Mobile-first responsive layouts; sidebar collapses to drawer; tables scroll or switch to cards without page horizontal scroll.
- Next `<Image>` or styled `img` for ImgBB URLs (configure `images.remotePatterns` for `i.ibb.co` if using next/image). Equal aspect-ratio category images.

---

## 5. Backend Architecture (`apps/api`)

### 5.1 Layering
```
Route (method/path + middleware chain)
  → validate (Zod params/query/body, strict)
  → requireAuth (JWT verify + user load)
  → requireRole(...roles)
  → Controller (thin: maps request → service input, sends envelope)
  → Service (business rules, ownership checks, atomic updates, notifications)
  → Model (Mongoose schema/indexes)
```
- **Routes** per module (`modules/<name>/<name>.routes.ts`) mounted under `/api`.
- **Controllers** thin, no business logic.
- **Services** contain workflows, fee math, transition guards, aggregations. Cross-module helpers (notifications, fees, status enums) in `lib/` or shared.
- **Models** in `models/` or module-local; explicit collection names; indexes declared in schema.
- **Error handling:** `AppError(status, code, message, details?)`; async wrapper (Express 5 forwards rejected promises, still use consistent handlers); centralized `errorHandler` maps AppError, ZodError, Mongoose CastError/ValidationError, duplicate key 11000, JWT errors, Stripe/ImgBB/Gemini errors, unknown errors → envelope. 404 handler after routes.
- **Response helpers:** `sendSuccess(res, data, meta?)`, `sendCreated`, `sendNoContent`.

### 5.2 Request lifecycle (protected call)
1. CORS headers (allowlisted web origin; methods; Authorization header).
2. `helmet` security headers (recommended), body size limits (JSON 1 MB), rate limiter.
3. Route match. Webhook route mounted with `express.raw` **before** global `express.json`.
4. Zod validation (params, query, body; strict objects). Unknown mutation fields rejected.
5. `requireAuth`: extract Bearer; verify JWT via `jose.jwtVerify` against remote JWKS (`BETTER_AUTH_JWKS_URL`, default `${BETTER_AUTH_URL}/api/auth/jwks`), algorithms `["EdDSA"]`, issuer/audience `BETTER_AUTH_URL`, clock tolerance 5s; check `sub` is 24-hex ObjectId; load `user` by `_id` projection `{_id,name,email,role,phone,image,banned,banExpires}`; reject if missing (401) or banned & (banExpires null or future) (403 `ACCOUNT_DISABLED`); attach `req.auth = { userId, role, name, email, phone, image }`.
6. `requireRole(...)` checks effective DB role; mismatch 403 `FORBIDDEN`.
7. Ownership checks inside service (e.g., `request.customerId.equals(auth.userId)`); on other-user resources 403 (404 when missing).
8. Service performs atomic DB operations/aggregations, notifications.
9. Controller returns envelope; error handler formats failures.

### 5.3 Express ↔ Better Auth identity bridge
Problem: Better Auth lives in Next.js; admin-protected identity operations (operator create/update/deactivate/delete, profile update) are initiated through Express where the admin/customer JWT is verified.

Solution (single write path for Better Auth collections, secret-protected):
- `apps/web/src/app/api/internal/identity/...` route handlers, protected by `x-internal-secret` (timing-safe compare against `INTERNAL_API_SECRET`; reject if absent; never exposed via CORS).
- `apps/web/src/lib/identity-admin.ts` (`IdentityAdminService`):
  - **createUser(input):** calls `auth.api.createUser({ body: { email, password, name, role, data: { phone, image? } } })`. Verified against Better Auth source: when called server-side without request/headers, `createUser` runs in trusted mode (no session), hashes password via Better Auth, enforces email uniqueness, applies admin-plugin role field. We pass `role: "operator"` (or `"admin"` only from bootstrap script) and never expose this route publicly.
  - **updateProfile(userId, patch):** updates Better Auth `user` fields `name`, `phone`, `image` only (validated, whitelisted) via Better Auth's database (MongoClient collection `user`) or internal adapter; never touches email/password/role/banned here.
  - **deactivate(userId):** sets `banned=true`, `banReason`, `banExpires=null` on `user` and deletes all `session` documents for that user (matches Better Auth admin ban semantics; Better Auth's session-create hook blocks banned logins, and Express rejects banned users immediately).
  - **activate(userId):** sets `banned=false`, clears `banReason`/`banExpires`.
  - **deleteUser(userId):** deletes `user`, `session`, and `account` documents for that Better Auth user (used only after Express verifies the Unused rule).
- Express `modules/operators/identity.client.ts` calls these endpoints with `INTERNAL_API_URL` + secret via fetch with timeout; failures mapped to 502/409/404.
- **Admin bootstrap script** (`apps/web/scripts/bootstrap-admin.ts`) runs server-side with env `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (optional phone); idempotent: if an admin role user already exists → exit; else call `auth.api.createUser({ body: { role: "admin", ... } })` via IdentityAdminService. Never exposed as HTTP route.
- Why not let the browser call Better Auth admin endpoints directly? Keeps a single admin API (Express), allows Express to enforce domain guards (operator-in-use, validation) before identity mutations, and avoids splitting operator management across two origins/contracts. (See AD-04.)
- Better Auth remains sole hasher/authenticator. Direct field updates are limited to documented Better Auth user/session fields (verified against Better Auth schema) and contain no password logic.

### 5.4 Module summary

| Module | Responsibilities |
|---|---|
| `categories` | Public active list/detail; admin CRUD, used-check, delete/deactivate, image URL validation |
| `areas` | Active list for auth users; admin CRUD, used-check |
| `recycling-centers` | Active list for operators; admin CRUD (OD-01), used-check |
| `operators` | Admin list/detail/stats/assigned requests/create/update/activate/deactivate/delete; identity bridge client; reads Better Auth `user` (role operator) + requests |
| `requests` | Customer create/list/detail/cancel (create requires valid profile phone — OD-04; cancel in REQUESTED/APPROVED/SCHEDULED); admin approve/reassign, reject (`REQUESTED` only — OD-05), cancel, delete; operator list/detail/schedule/collection/confirm-fee; shared transitions, fee math, request numbers, snapshots, notifications |
| `payments` | Stripe client wrapper; checkout creation; verify; webhook; reconciliation; payment history/details; webhook events |
| `recycling` | Record recycling validation/update; complete request |
| `notifications` | Create (internal helper), list, unread count, mark read/read-all |
| `uploads` | Multer memory + file-type/magic check; ImgBB upload; purpose/role map |
| `profile` | GET/PATCH own profile through identity bridge |
| `ai` | Gemini call with system instruction, validation, timeout, error mapping, rate limit |
| `dashboard` | Customer/operator/admin aggregation services (MongoDB pipelines) |
| `health` | `GET /api/health` |

### 5.5 Shared package (`packages/shared`)
- Status/role/type enums as `as const` objects + TS types (`REQUEST_STATUS`, `PAYMENT_STATUS`, `RECYCLING_STATUS`, `ROLES`, `NOTIFICATION_TYPES`, `TIME_SLOTS`, `UPLOAD_PURPOSES`).
- Zod schemas for inputs shared with frontend (create request, pickup, category, area, recycling, operator create, profile update, pagination query, AI chat messages). Backend imports and may extend (e.g., strict variants).
- Constants: limits (max weights, text lengths, page sizes), regex patterns (phone), time slots list.
- Money formatting utilities for UI only (division by 100, Intl.NumberFormat); no business rounding shared with backend authority (backend has its own tested `calcFeeMinor`).
- No server-only code or secrets in shared.

---

## 6. Authentication Architecture (verified against Better Auth docs/source at planning time)

> Detailed schema facts and verification notes are in `docs/DATABASE.md §2`. Because Better Auth evolves, Phase 03 MUST re-verify these behaviors against the pinned version and record any deviation.

### 6.1 Placement
- Better Auth instance lives in `apps/web/src/lib/auth.ts`, mounted at `/api/auth/[...all]` via `toNextJsHandler(auth)`.
- Reasons: documented Next.js integration; first-party session cookie on the web origin avoids third-party cookie problems; Google OAuth callback lands on web; server components/layouts can call `auth.api.getSession`; account creation server API works from Next server code.
- MongoDB adapter: `mongodbAdapter(db, { client? })` using shared `MONGODB_URI`/`MONGODB_DB`. Pass `client` if the deployment is a replica set (Atlas) for transactions; standalone deployments omit it. Adapter auto-creates indexes (unique email, etc.) and requires no migrations on MongoDB.

### 6.2 Configuration (planned)

| Setting | Value / Behavior |
|---|---|
| `baseURL` / `trustedOrigins` | `BETTER_AUTH_URL` (web public URL); trusted origins include web URL |
| `secret` | `BETTER_AUTH_SECRET` (32+ random chars) |
| `emailAndPassword` | `{ enabled: true, minPasswordLength: 8 }` (max length guard by Better Auth) |
| `socialProviders.google` | clientId/secret from env; redirect URI `${BETTER_AUTH_URL}/api/auth/callback/google` |
| `user.additionalFields.phone` | `{ type: "string", required: false, input: true }` — stored on `user`; required for email/password registration; Google users may lack it at sign-up but must complete a valid phone in profile before submitting a pickup request (OD-04 resolved 2026-12-17; enforced in Express request creation) |
| `plugins` | `admin({ defaultRole: "customer" })`, `jwt({ jwt: { issuer: BETTER_AUTH_URL, audience: BETTER_AUTH_URL, expirationTime: "15m", definePayload } })`, `nextCookies()` last |
| `definePayload` | `({ user }) => ({ id: user.id, role: user.role, name: user.name, email: user.email })`; `sub` remains user id |
| Server-side validation hooks | database hook on user create: normalize/validate phone if present; assert public signups cannot set role (role field is `input:false` from admin plugin; default customer); sanitize name trim. Express request creation re-checks the DB user's phone (OD-04; else 400 `VALIDATION_ERROR` details `profile.phone`) |
| `account.accountLinking` | Verify defaults in Phase 03; ensure only provider-verified emails link; no implicit linking from unverified sources |
| Rate limiting | Better Auth built-in rate limiter enabled in production defaults; auth-specific limits documented in SECURITY.md |

Admin plugin facts verified from source: adds `role`, `banned`, `banReason`, `banExpires` to `user` (all `input:false`) and `impersonatedBy` to `session`; `createUser` when called server-side without session/request runs trusted; when called over HTTP enforces admin session and `user:create` permission; role arbitrary string when no custom roles configured; default role applied to public signup via before hook. Schema stays as plugin default (no custom table names) for simplicity.

### 6.3 JWT flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js (web)
    participant BA as Better Auth
    participant A as Express API
    participant DB as MongoDB

    B->>W: sign in (email/password or Google)
    W->>BA: /api/auth/...
    BA->>DB: create session (cookie)
    BA-->>B: Set-Cookie session
    B->>BA: authClient.token() (cookie-authenticated)
    BA->>DB: load JWKS private key (create if none)
    BA-->>B: { token: JWT (EdDSA, 15m) }
    B->>A: API request Authorization: Bearer JWT
    A->>A: jwtVerify via jose + remote JWKS (cached)
    A->>A: check iss/aud/exp/EdDSA/sub format
    A->>DB: load user _id=sub (role,banned,...)
    alt valid & active & role allowed
      A-->>B: 200 data
    else invalid/expired
      A-->>B: 401 UNAUTHORIZED
    else banned/inactive
      A-->>B: 403 ACCOUNT_DISABLED
    end
```

- Express caches JWKS in memory via `createRemoteJWKSet`; `jose` refetches on unknown `kid` (key rotation supported; default JWKS keys rotate only if configured).
- No secrets shared between Better Auth and Express for JWT verification (asymmetric keys via JWKS).
- Token expiry 15 min; frontend silently refreshes via `/api/auth/token` while session valid. Logout invalidates session; outstanding JWT remains cryptographically valid ≤15 min but Express's DB user/ban check protects deactivated accounts; role changes take effect immediately via DB role check. (Optionally reject if `iat < session invalidated` not feasible stateless; 15m bound accepted and documented.)
- If the frontend receives 401 it refreshes once; if the session was revoked it redirects to login.

### 6.4 Admin bootstrap
`npm run bootstrap:admin --workspace apps/web` with env `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` (and optional `ADMIN_PHONE`). Script:
1. Connects to DB via auth instance context.
2. If any user with `role="admin"` exists → logs and exits 0 (idempotent).
3. Calls IdentityAdminService.createUser with `role:"admin"` (server-side `auth.api.createUser` no-session trusted mode; password hashed by Better Auth; email normalized).
4. Exits; never prints password. Safe to re-run; no public endpoint.

Demo operator/customer accounts for submission are created through normal admin UI/registration during Phase 16 (seed script may create customer/operator via internal APIs or direct Better Auth signUp; credentials documented for submission only).

---

## 7. Authorization Strategy

### 7.1 Roles and guards
- **Backend (authoritative):** `requireAuth` + `requireRole(role...)` + service-level ownership.
- **Frontend (UX only):** server layout session/role checks + proxy optimistic redirects + conditional UI actions. Hiding a button is never a security control.

### 7.2 Ownership rules

| Resource | Customer | Operator | Admin |
|---|---|---|---|
| Request | Own (`customerId=me`) read/cancel/pay | Assigned (`operatorId=me`) read/schedule/collect/confirm-fee/recycle/complete | All read/manage |
| Payment | Own (`customerId=me`) read/checkout/verify | None (sees payment status on assigned requests via request detail only) | All read (via request detail) |
| Notifications | Own (`recipientId=me`) | Own | Own |
| Profile | Own | Own | Own |
| Categories/areas/centers | Read public/active only | Read active list (centers/areas for forms if needed) | CRUD |
| Operators | None | None | List/details/manage |

Response policy: resource missing → 404; exists but caller lacks ownership → 403 `FORBIDDEN`; wrong role on role-scoped route → 403; no/invalid token → 401.

### 7.3 Endpoint role matrix (summary)
(Full per-endpoint detail in `docs/API.md`; security test matrix in `docs/SECURITY.md`.)

| Endpoint group | Customer | Operator | Admin | Public |
|---|---|---|---|---|
| `GET /api/health`, `GET /api/categories*` | ✔ | ✔ | ✔ | ✔ |
| `GET /api/service-areas`, `GET /api/recycling-centers` | ✔ | ✔ | ✔ | — |
| `/api/profile` | own | own | own | — |
| `/api/notifications*` | own | own | own | — |
| `/api/uploads/image` | purpose waste/profile | proof/profile | category/profile | — |
| `/api/customer/*` | ✔ own | — | — | — |
| `/api/payments/checkout`, `/verify` | ✔ own | — | — | — |
| `/api/payments/webhook` | — | — | — | Stripe signature |
| `/api/operator/*` | — | ✔ assigned only | — | — |
| `/api/admin/*` | — | — | ✔ | — |
| `/api/ai/chat` | ✔ | — | — | — (OD-10) |
| `/api/internal/identity/*` (Next) | — | — | — | internal secret only |

---

## 8. Data Ownership & Access Strategy

| Collection | Owner (writes) | Readers | Notes |
|---|---|---|---|
| `user`, `session`, `account`, `verification`, `jwks` | Better Auth (via Next.js handlers or Identity Bridge) | Express read-only `user` projection | Never write auth collections from Express directly; Identity Bridge is the only non-Better-Auth-HTTP writer and uses Better Auth APIs for account creation |
| `wastecategories`, `serviceareas`, `recyclingcenters`, `collectionrequests`, `payments`, `stripewebhookevents`, `notifications` | Express API only | Express API; Next.js via REST only | Next server components fetch Express public API; no direct Mongoose in Next |

- Shared MongoDB database (`MONGODB_DB`), single connection string.
- Express uses Mongoose with explicit collection names matching Better Auth's singular auth collections (`user`, etc.) and plural domain collections (see DATABASE.md).
- Better Auth-generated user ids are 24-hex ObjectId strings (adapter default `ObjectId`); Express stores references as `ObjectId` and casts validated ids; JWT `sub` validated as 24-hex.

---

## 9. API Communication Strategy

- REST/JSON over HTTPS; base path `/api` on Express (`NEXT_PUBLIC_API_URL` + `/api/...`). No API version prefix (single client, assignment scope; AD-20).
- Envelope: `{ success: true, data, meta? }` / `{ success: false, error: { code, message, details? } }`.
- Auth header: `Authorization: Bearer <jwt>` for every protected call. CORS allows `WEB_ORIGIN`, `Authorization`, `Content-Type`, methods GET/POST/PATCH/DELETE/OPTIONS; credentials are **not** used between browser and Express (no cookies sent cross-origin), avoiding CSRF on the API and third-party-cookie issues.
- Internal server-to-server calls (Express → Next identity bridge) use `INTERNAL_API_URL` + `x-internal-secret`, no cookies.
- Payments webhook uses Stripe signature, not JWT.
- File uploads `multipart/form-data` to Express; server uploads to ImgBB; API returns URL/imageId.
- Query conventions: `page`, `limit` (1–100, default 10), `sortBy`, `sortOrder=asc|desc`, `search`, filters; validated by Zod; regex-escaped.
- Dates ISO-8601 UTC in JSON; date-only fields (`preferredDate`, `scheduledDate`, `collectedAt`) sent/returned as `YYYY-MM-DD`.
- No GraphQL, tRPC, WebSockets—REST sufficient and matches stack requirements.

---

## 10. External Service Integrations

### 10.1 Stripe
- SDK server-side only in Express; `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CURRENCY=bdt`. Platform currency is finalized as **BDT (Bangladeshi taka)** — lowercase ISO-4217 `bdt`, integer minor units with **100 poisha = 1 BDT** (OD-03 resolved 2026-12-17; `DECISIONS.md §2.2`). `STRIPE_CURRENCY` is required from env with **no fallback/default in code**.
- **Account/currency eligibility (OD-03):** Currency is resolved as BDT; Stripe remains the confirmed provider. Stripe does not support Bangladesh-based merchant accounts, so Stripe test-mode/live operations require a Stripe-supported-country entity/account (e.g., US company via Stripe Atlas, subject to approval/cost/tax obligations; BDT presentment charges convert to the account's settlement currency; no BDT payout to a Bangladesh bank for standard accounts). Checkout/webhook contracts remain Stripe-based per the confirmed stack. No local-provider substitution is approved (would require a new ADR + contract rewrite).
- Stripe Checkout hosted session (redirect) per assignment; amounts from DB; metadata requestId; webhook raw-body verification; retrieval in verify endpoint; reconciliation algorithm in WORKFLOW.md.
- Webhook route mounted before JSON parser; returns 2xx only after processing/dedupe; retries safe.
- No Stripe customer objects/refunds/subscriptions required.

### 10.2 Google Gemini
- Backend-only `@google/genai` SDK (or REST via fetch if preferred; official SDK recommended), `GEMINI_API_KEY`, `GEMINI_MODEL`, timeout 20s, max output tokens bounded, temperature low/moderate.
- Fixed system instruction (draft; finalized P13):
  > "You are GreenCycle's Waste Management Assistant. Help customers understand waste categories, suggest suitable categories from their descriptions, explain how plastic, paper, glass, and metal are recycled, explain accepted waste and the platform's collection process, and give practical waste reduction tips. You have no access to any account, request, payment, or platform records. Never invent or claim collection requests, payment information, statistics, prices, or account status. If asked about a specific request, payment, or account, tell the user to check their GreenCycle dashboard or contact support. Keep answers concise, practical, and focused on waste management and recycling. Do not request sensitive personal or payment data."
- Messages from client treated as untrusted; roles normalized (`user`/`model`); length capped; no tools/function calling; no DB queries; errors mapped (`AI_UPSTREAM_ERROR`, `AI_TIMEOUT`, `AI_NOT_CONFIGURED`); rate-limited per user.
- DOM safety: render reply as plain text (no raw HTML).

### 10.3 ImgBB
- Server-only REST upload (`POST https://api.imgbb.com/1/upload`) configured from env (`IMGBB_API_KEY`; never exposed via `NEXT_PUBLIC_*`).
- Upload endpoint uses multer memory storage (limits file size 1 file), MIME filter + magic-byte validation (`file-type`), then posts the base64-encoded image buffer to ImgBB with a randomized `<purpose>-<uuid>` image name. Returns `data.url` (or `data.display_url`) and `data.id` (`imageId`); `delete_url` is never returned to the client.
- Images served from ImgBB CDN (`i.ibb.co`); DB stores URL and `imageId` where useful for reference.

### 10.4 Google OAuth
- Configured through Better Auth social provider; redirect URI in Google Console; env client id/secret; errors surfaced on login page.

### 10.5 Failure handling summary

| Integration | Timeout/Behavior | User-facing |
|---|---|---|
| Stripe create/retrieve | SDK timeout + error mapping | 502 `UPSTREAM_ERROR` with message "Payment service unavailable, try again"; no state corruption |
| Stripe webhook | Verify signature; 400 invalid; 500 on processing error for retry | none (server-to-server) |
| ImgBB | 30s timeout; 502 | "Image upload failed, try again" |
| Gemini | 20s timeout; 502/504; 503 if key missing | chat error bubble + retry |
| Identity bridge | 10s timeout; 502/503 | admin action error. Creation is not cross-service transactional: if Better Auth created the user but the response was lost, retry returns 409 `EMAIL_TAKEN`; admin can refresh and see the new operator |

---

## 11. Deployment Topology (target; providers finalized in Phase 16)

- `apps/web` → Vercel (or Node host supporting Next.js) at `WEB_URL` / `BETTER_AUTH_URL`.
- `apps/api` → Render/Railway/Fly/VPS Node service at `API_URL`, CORS origin `WEB_URL`, outbound access to web `/api/auth/jwks` and `/api/internal/identity/*`, Stripe, ImgBB, Gemini.
- MongoDB → Atlas (replica set) with separate DB name per environment; IP access configured for both services.
- Env sets: web (`MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, Google creds, `INTERNAL_API_SECRET`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WEB_URL`, site contact/social config) and api (`PORT`, `NODE_ENV`, `MONGODB_URI`, `MONGODB_DB`, `WEB_ORIGIN`, `BETTER_AUTH_URL`, `BETTER_AUTH_JWKS_URL?`, `INTERNAL_API_URL`, `INTERNAL_API_SECRET`, Stripe keys + required `STRIPE_CURRENCY=bdt` with no default [BDT, 100 poisha = 1 BDT], Gemini key/model, `IMGBB_API_KEY`, upload limits).
- HTTPS everywhere; secure cookies in production.
- Deployment steps and demo data in `ROADMAP.md` Phase 16.

---

## 12. Cross-Cutting Concerns

- **Configuration:** Zod-validated `env.ts` at boot for both apps; fail fast with list of missing/invalid vars (no secrets printed).
- **Logging:** minimal request/error logging via small logger wrapper (or `pino` if desired as implementation detail); never log tokens, secrets, passwords, full Stripe payloads with PII, or Authorization headers.
- **Concurrency:** status transitions via atomic conditional `findOneAndUpdate`; payment invariants via partial unique indexes; notification creation best-effort.
- **Time:** store UTC `Date`; format in UI locale; date-only fields normalized to UTC midnight.
- **Accessibility:** semantic HTML, labels for inputs, keyboard-accessible dialogs/dropdowns (shadcn defaults), visible focus, sufficient color contrast.
- **Performance:** indexes per DATABASE.md; aggregation `$match` early; pagination everywhere; avoid over-fetching in lists.
- **No background jobs/queues/cron.** Payment reconciliation triggered by webhook/verify only; expired session cleanup handled lazily on next checkout/verify.

---

## 13. Explicit Non-Goals / Anti-Overengineering

- No microservices, message queues, Redis, Elasticsearch, or GraphQL.
- No separate service management, batch scheduling, transportation, or recycling-center external APIs.
- No multi-tenant/organization plugin, 2FA, magic links, passkeys, email verification, or password reset (not required).
- No custom global state library; server state via hooks/fetch.
- No Docker requirement for local dev (MongoDB Atlas/URI); optional if convenient (do not add unless needed).
- No admin user-management UI for customers/admins (only operator management, as required).

---

## 14. Key Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Better Auth API behavior differs in pinned version | Re-verify in Phase 03 (schema, createUser trusted mode, role defaults, Google linking); tests; ADR update if deviation |
| JWKS network dependency between API and Web | Cache JWKS; explicit env URL; retry/error 503 if unreachable; document deployment requirement |
| Stripe webhooks not reachable locally | Stripe CLI forwarding documented; verify endpoint as fallback reconciliation; mocked tests |
| Floating-point fee/money errors | Integer minor units; per-item `Math.round`; unit tests with edge weights |
| Race conditions on status/payment | Atomic filters + partial unique indexes; idempotent reconcile; tests |
| Operator/account creation partial failure across apps | Identity bridge createUser is single call; Express failure after creation → operator exists, admin refresh; email duplicate on retry communicates state |
| MongoDB standalone lacks transactions | Design avoids multi-doc transactions; idempotent steps + constraints; replica set optional |
| Scope creep from optional stack items | AGENTS.md gates; ADRs for deviations |

<!-- END -->

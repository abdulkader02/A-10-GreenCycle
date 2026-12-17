# GreenCycle — Smart Waste Collection & Recycling Platform

> **Project Status:** Stage 2 complete — workspace/tooling (P01), database models/indexes (P02), and Better Auth identity core with bootstrap + auth pages (P03 auth core). Remaining P03 work (identity bridge HTTP routes, admin operator CRUD) and later phases are pending. **OD-03 currency resolved: BDT (`bdt`, 100 poisha = 1 BDT)**; Stripe test/live keys require a supported-country account. See [AGENTS.md](AGENTS.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

GreenCycle is a full-stack waste collection and recycling management platform with three role surfaces (**Customer**, **Operator**, **Admin**), Better Auth + JWT authentication, Stripe Checkout payments, Google Gemini AI waste assistant, and **ImgBB** image hosting.

---

## Architecture Overview

Monorepo (npm workspaces):
- `apps/web` — Next.js App Router + TypeScript, Tailwind CSS, shadcn/ui, Better Auth (`/api/auth/*`, `/api/internal/identity/*`)
- `apps/api` — Node.js + Express.js + TypeScript, Mongoose (MongoDB), domain REST API (`/api/*`), Stripe, ImgBB, Gemini
- `packages/shared` — Framework-agnostic enums, constants, Zod schemas, and DTO types

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system design.

---

## Image Upload Functionality (ImgBB)

All image uploads (waste category images, customer/operator profile images, pickup waste images, and collection proof images) are hosted via **ImgBB** and handled **exclusively through the Express backend**:

1. **Authenticated Upload Endpoint:** `POST /api/uploads/image` (`multipart/form-data`, single file)
   - Purpose-mapped by role (`category-image` → Admin, `profile-image` → any authenticated user, `waste-image` → Customer, `collection-proof` → Operator).
   - Validates file size (default 5 MB, configurable up to 10 MB via `MAX_UPLOAD_BYTES`), client MIME type, and magic bytes (`jpeg`, `png`, `webp` only; SVG/GIF/executables rejected).
   - Never writes uploaded files to local disk or MongoDB.
2. **Server-Side ImgBB Upload:**
   - Express sends the validated image buffer to `POST https://api.imgbb.com/1/upload` using the server-only `IMGBB_API_KEY`.
   - Returns `{ url, imageId, purpose, format, width, height, bytes }` (ImgBB `delete_url` is never exposed to clients).
3. **Downstream URL Validation:**
   - Endpoints accepting image URLs (`imageUrl`, `wasteImageUrl`, `proofImageUrl`, profile `image`) verify that the URL uses the allowed ImgBB CDN prefix (`https://i.ibb.co/`); invalid URLs return `400 INVALID_IMAGE_URL`.

---

## Environment Variables & Security

Required environment variables are documented in [`.env.example`](.env.example) and [docs/SECURITY.md](docs/SECURITY.md).

### ImgBB Variable (Server-Side Only)

| Variable | Service | Secret? | Description |
|---|---|---|---|
| `IMGBB_API_KEY` | `apps/api` (Express) | **Yes** | ImgBB API key used server-side for `POST https://api.imgbb.com/1/upload` |

**Security rules:**
- **Never** expose `IMGBB_API_KEY` through `NEXT_PUBLIC_*` variables or client bundles.
- **Never** hardcode API keys or commit `.env` / `.env.local` files containing real credentials.
- Handle all ImgBB uploads through the Express backend (`apps/api`), never directly from the browser.

---

## Local Setup

1. **Prerequisites:**
   - Node.js `>= 20` and npm
   - A running MongoDB instance (local or MongoDB Atlas) for `apps/api`
2. **Copy the environment template** (do not commit your local `.env` files):
   ```bash
   cp .env.example .env
   ```
   Fill in `MONGODB_URI` and `MONGODB_DB`, plus the Web app auth variables: `BETTER_AUTH_SECRET` (32+ chars), `BETTER_AUTH_URL`, `NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_API_URL`, and the `ADMIN_*` values used only by the bootstrap script. Add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` to enable Google sign-in (both required together; otherwise the provider is disabled). Additional service keys (Stripe, Gemini, `IMGBB_API_KEY`) are required as their respective phases are enabled. Platform currency is BDT (`STRIPE_CURRENCY=bdt`, required from env with no default; 100 poisha = 1 BDT; OD-03 resolved). Stripe test/live keys require a supported-country Stripe account because Stripe does not support Bangladesh-based merchant accounts (see [docs/DECISIONS.md](docs/DECISIONS.md) §2.2).
3. **Install dependencies:**
   ```bash
   npm install
   ```
4. **Run development servers:**
   - Both apps together: `npm run dev`
   - Web only (`http://localhost:3000`): `npm run dev:web`
   - API only (`http://localhost:4000`): `npm run dev:api`
5. **Verify health checks:**
   - Web health: `GET http://localhost:3000/api/health`
   - API health: `GET http://localhost:4000/api/health`
6. **Create the first admin (idempotent):**
   ```bash
   npm --workspace=@greencycle/web run bootstrap:admin
   ```
   Uses `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME`/`ADMIN_PHONE`; exits without changes if an admin already exists. Never logs the password.
7. **Verify against MongoDB (optional, uses isolated temporary databases):**
   ```bash
   npm --workspace=@greencycle/api run verify:db
   npm --workspace=@greencycle/web run verify:auth
   ```
   `verify:db` checks model indexes and duplicate-key/partial-unique behavior; `verify:auth` checks signup/login/phone/role restrictions, JWT/JWKS, and bootstrap idempotency. Both require a reachable `MONGODB_URI` and drop their temp databases afterwards.
8. **Quality checks:**
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
9. **Auth routes (current):** `/register`, `/login`, `/complete-profile` (phone collection for Google accounts), with guarded placeholder dashboards at `/dashboard`, `/operator/dashboard`, `/admin/dashboard`. Google OAuth sign-in requires valid Google credentials and manual browser consent verification.

---

## Documentation

- [AGENTS.md](AGENTS.md) — Development rules and phase gates
- [docs/PRD.md](docs/PRD.md) — Product requirements
- [docs/SRS.md](docs/SRS.md) — Functional & validation specification
- [docs/WORKFLOW.md](docs/WORKFLOW.md) — State machines, fees, and metrics
- [docs/API.md](docs/API.md) — REST API contracts
- [docs/DATABASE.md](docs/DATABASE.md) — MongoDB schemas & indexes
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture & integrations
- [docs/SECURITY.md](docs/SECURITY.md) — Security controls & threat matrix
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture & open decisions
- [docs/ROADMAP.md](docs/ROADMAP.md) — Implementation phases (P01–P16)

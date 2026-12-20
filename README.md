# GreenCycle — Smart Waste Collection & Recycling Platform

GreenCycle is a full-stack waste collection and recycling management platform with three role surfaces (**Customer**, **Operator**, **Admin**). It supports pickup requests, operator collection/recycling workflows, Stripe Checkout payments (USD charge with BDT platform pricing), Gemini-powered recycling guidance, and ImgBB-hosted images.

## Stack

- **Monorepo:** npm workspaces (`apps/web`, `apps/api`, `packages/shared`)
- **Web (`apps/web`):** Next.js App Router + TypeScript, Tailwind CSS, shadcn/ui, Better Auth (email/password + Google), role dashboards
- **API (`apps/api`):** Node.js + Express + TypeScript, MongoDB/Mongoose, JWT verification via Better Auth JWKS, Stripe, Gemini, ImgBB
- **Shared (`packages/shared`):** Zod schemas, enums/constants, DTO/types

## Project structure

- `apps/web` — Next.js web app (public pages + customer/operator/admin dashboards)
- `apps/api` — Express REST API (domain/business logic, uploads, payments, AI)
- `packages/shared` — shared validation/constants/types
- `docs/` — PRD/SRS/API/DB/architecture/security/decisions/roadmap
- `.env.example` — environment variable template (names/placeholders only)

## Live deployment

- **Frontend:** https://greencycle-client.vercel.app
- **Backend API:** https://green-cycle-server.vercel.app
- **GitHub repo:** https://github.com/abdulkader02/A-10-GreenCycle

## Demo accounts

- **Customer:** customer@1.com
- **Operator:** ope@rator.com
- **Admin:** admin@admin.com

Passwords are provided separately for evaluation and are not stored in this repository.

## Setup

1. **Prerequisites**
   - Node.js `>= 20` and npm
   - MongoDB (local or Atlas) for API data
   - Stripe/Gemini/ImgBB/Google credentials only for the features you want to run

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Create local env file(s)**
   ```bash
   cp .env.example .env
   ```
   Fill in values locally. **Never commit `.env` files or real secrets.**

4. **Run workspaces**
   - Both (root): `npm run dev`
   - Web only: `npm run dev:web` (http://localhost:3000)
   - API only: `npm run dev:api` (http://localhost:4000)

5. **Build / quality checks (root)**
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

## Run each workspace

- **Web (`@greencycle/web`):** `npm run dev --workspace=@greencycle/web` | `build` | `lint` | `typecheck` | `test`
- **API (`@greencycle/api`):** `npm run dev --workspace=@greencycle/api` | `build` | `lint` | `typecheck` | `test`
- **Shared (`@greencycle/shared`):** `npm run build --workspace=@greencycle/shared` | `lint` | `typecheck` | `test`

## Required environment variable names (no values)

The list below matches `.env.example` exactly. Set values locally; do not commit secrets. Values shown in `.env.example` are placeholders/examples only.

### Shared / Database
- `MONGODB_URI`
- `MONGODB_DB`

### Web App (apps/web - Next.js)
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `NEXT_PUBLIC_WEB_URL`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_CONTACT_EMAIL`
- `NEXT_PUBLIC_CONTACT_PHONE`
- `NEXT_PUBLIC_SOCIAL_FACEBOOK_URL`
- `NEXT_PUBLIC_SOCIAL_X_URL`
- `NEXT_PUBLIC_SOCIAL_INSTAGRAM_URL`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `ADMIN_NAME`
- `ADMIN_PHONE`

### API Server (apps/api - Express)
- `PORT`
- `NODE_ENV`
- `WEB_ORIGIN`
- `BETTER_AUTH_URL`
- `BETTER_AUTH_JWKS_URL`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_CURRENCY`
- `BDT_TO_USD_RATE`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `IMGBB_API_KEY`
- `MAX_UPLOAD_BYTES`

## Admin account (bootstrap)

Create the first Admin account locally (idempotent):

```bash
npm --workspace=@greencycle/web run bootstrap:admin
```

- Uses `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, and optional `ADMIN_PHONE` from your local env.
- Set your own strong password in local env before running; do not commit it.
- The script exits without changes if an admin already exists.

## Demo Operator and Customer accounts (live site)

- **Customer:** register from `/register` on the live site. Set your own password during registration.
- **Operator:** sign in as Admin, open the Admin dashboard Operators page, and create the operator account. Set the operator's password via the Admin dashboard (or the operator creation flow) and share it securely outside the repo.
- **Passwords:** no real or example passwords are stored in this README or repo. Use your own passwords and rotate/change them as needed.

## Implementation notes

- Image hosting uses ImgBB, an allowed alternative to Cloudinary as stated in the assignment.
- Animations use CSS transitions via Tailwind; Motion (Framer Motion) is not used.

## Submission

- **Live web URL:** https://greencycle-client.vercel.app
- **Live API URL:** https://green-cycle-server.vercel.app
- **Demo Admin login:** email admin@admin.com - password: provided separately for evaluation (not stored in this repository).
- **Demo Operator login:** email ope@rator.com - password: provided separately for evaluation (not stored in this repository).
- **Demo Customer login:** email customer@1.com - password: provided separately for evaluation (not stored in this repository).

### Notes for evaluators

- Stripe checkout/webhook requires Stripe keys and webhook configuration; test/live Stripe use requires a supported-country Stripe account.
- Gemini assistant requires `GEMINI_API_KEY`; ImgBB uploads require `IMGBB_API_KEY`.
- Public contact/social footer values are env-driven and show placeholders when unset.

## Documentation

- [AGENTS.md](AGENTS.md) — development rules
- [docs/PRD.md](docs/PRD.md) — product requirements
- [docs/SRS.md](docs/SRS.md) — functional/validation spec
- [docs/WORKFLOW.md](docs/WORKFLOW.md) — state machines/fees/metrics
- [docs/API.md](docs/API.md) — API contracts
- [docs/DATABASE.md](docs/DATABASE.md) — schemas/indexes
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture
- [docs/SECURITY.md](docs/SECURITY.md) — security controls
- [docs/DECISIONS.md](docs/DECISIONS.md) — decisions/ADRs
- [docs/ROADMAP.md](docs/ROADMAP.md) — phase roadmap

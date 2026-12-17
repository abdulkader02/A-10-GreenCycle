# Database Design

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT)
**Version:** 1.1 (2026-12-17)

---

## 1. Conventions

- **Database engine:** MongoDB, single logical database (`MONGODB_DB`) shared by Better Auth (Next.js) and Express (Mongoose).
- **Timestamps:** `createdAt`, `updatedAt` on all domain documents (`timestamps: true`, UTC).
- **IDs:** domain documents use MongoDB `ObjectId` `_id`. References to users store `ObjectId` (Better Auth MongoDB adapter also uses `ObjectId` ids by default; API exposes them as 24-hex strings).
- **Money:** all monetary values are **integers in minor units** and suffixed `Minor` (e.g., `pricePerKgMinor`, `estimatedFeeMinor`, `finalFeeMinor`, `amountMinor`). Platform currency is **BDT (Bangladeshi taka)** (OD-03 resolved 2026-12-17): stored as integer minor units where **100 poisha = 1 BDT** (e.g., 1 BDT is stored as `100`; 12.50 BDT as `1250`). Currency is a lowercase ISO-4217 string (`bdt`) snapshotted from platform configuration (`STRIPE_CURRENCY=bdt`, required from env with no default in code; no schema default). No floating point money.
- **Weight:** kilograms as JS `number` (≤ 3 decimal places), suffix `Kg`. Validated finite, ≥ 0 or > 0 per rule, ≤ 100,000 (sanity cap).
- **Snapshots:** mutable catalogue/user data copied into requests/payments at event time (see §8).
- **Enums:** stored as uppercase strings exactly matching `packages/shared` and `docs/WORKFLOW.md`.
- **Ownership:** Better Auth collections are owned by Better Auth; all other collections are owned by Express (write matrix in §10).

---

## 2. Better Auth Collections — Verified Integration Notes

The following was verified against the pinned package (`better-auth@1.7.30`) during Stage 2; details and deviations are recorded in `DECISIONS.md §3`. Re-run the verification scripts on any Better Auth upgrade and update this document if schemas/indexes change.

### 2.1 Verified facts
- Mongo adapter (`@better-auth/mongo-adapter`): maps `id` ↔ `_id`; default collection names are the model names: `user`, `session`, `account`, `verification`; plugin tables add `jwks`. Adapter auto-creates indexes for fields marked unique/index (no schema migration CLI required for MongoDB). In 1.7.30 the `user.email` unique index is named `user_email_uidx`; raw duplicate email insertion fails with E11000 and API duplicate signup returns `422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL`.
- Default ID generation uses `ObjectId` (24-hex string output), unless `advanced.database.generateId` changes it. **We keep the default** so `sub` in JWTs is a 24-hex string; Express validates that format and stores references as `ObjectId`.
- Core `user` fields: `_id` (ObjectId, exposed as `id`), `name` (string), `email` (string, unique), `emailVerified` (boolean), `image` (string?), `createdAt`, `updatedAt`.
- Core `session`: `_id`, `expiresAt`, `token` (unique), `createdAt`, `updatedAt`, `ipAddress?`, `userAgent?`, `userId` (ObjectId ref `user`).
- Core `account`: `_id`, `accountId`, `providerId` (`"credential"` or `"google"`), `userId` (ObjectId ref `user`), `accessToken?`, `refreshToken?`, `idToken?`, `accessTokenExpiresAt?`, `refreshTokenExpiresAt?`, `scope?`, `password?` (hashed, credential accounts), `createdAt`, `updatedAt`.
- Core `verification`: `_id`, `identifier`, `value`, `expiresAt`, `createdAt`, `updatedAt`.
- **Admin plugin** adds to `user` (all `input: false`, not client-writable):
  - `role` (string; default set via `admin({ defaultRole: "customer" })`; values used here: `customer`, `operator`, `admin`)
  - `banned` (boolean, default `false`)
  - `banReason` (string?)
  - `banExpires` (date?)
  - and to `session`: `impersonatedBy` (string?)
  - Verified 1.7.30 behavior: supplying `role`/`banReason`/`banExpires` on public create or any of `role`/`banned: true`/`banReason`/`banExpires` on `update-user` returns `400 FIELD_NOT_ALLOWED`; `banned: true` on public create is ignored and stored as default `false`. The app additionally forces `role: "customer"` and clears ban fields in its before-create hook for public email/Google signups (`DECISIONS.md §3`).
- **JWT plugin** adds table `jwks`: `_id`, `publicKey`, `privateKey`, `createdAt`, `expiresAt?` (keys; private key encrypted by default). JWKS endpoint: `/api/auth/jwks`; token endpoint: `/api/auth/token`; default JWT alg EdDSA (Ed25519), `iss`/`aud` = `baseURL` (we set explicitly to `BETTER_AUTH_URL`), default 15-minute expiry. Verified 1.7.30: `/token` requires session headers and returns `{ token }`; `/jwks` returns public EdDSA OKP Ed25519 keys only; `definePayload` adds `id`, `role`, `name`, `email` claims.
- `createUser` admin-plugin server API called without request/headers (trusted server context) performs no session check by design; over HTTP it requires an admin session and `user:create` permission. We use the trusted server call only inside the internal identity service/bootstrap script. Verified 1.7.30: runtime accepts arbitrary role strings (`operator`/`admin`); `identity-admin.ts` validates strictly and maps duplicate-email errors.
- **Account linking:** app config sets `account.accountLinking { enabled: true, disableImplicitLinking: true }` (stricter than default) so an OAuth login never implicitly links into an existing account by email; returning Google users match their linked `account` provider id and new Google users get their own `user` row. See `DECISIONS.md §3`.
- Better Auth built-in rate limiting applies to `/api/auth/*` endpoints (memory storage by default).

### 2.2 Application configuration for Better Auth `user`
| Field | Source | Notes |
|---|---|---|
| `name` | Better Auth core | Registration full name |
| `email` | Better Auth core | Unique index created by adapter |
| `image` | Better Auth core | Profile image ImgBB URL |
| `phone` | **additionalFields**: `{ type: "string", required: false, input: true, validator: { input: phoneSchema } }` | Required for email/password registration (enforced by registration hook + validation; `400 PHONE_REQUIRED`/`VALIDATION_ERROR`); may be absent at Google sign-up or trusted create. Must be present and valid on the profile before the customer submits a pickup request (OD-04 resolved 2026-12-17; enforced by Express request creation); editable via `/update-user` (profile bridge in P05) with shared phone validation |
| `role` | admin plugin (`defaultRole: "customer"`) | Customer by default; `operator` only via Admin → Express → bridge; `admin` only via bootstrap |
| `banned`, `banReason`, `banExpires` | admin plugin | Operator deactivate/activate uses `banned` + session revocation |

No custom table names, no custom access-control roles, no extra auth tables. Do not hand-create unrelated indexes that conflict with adapter-managed indexes (adapter logs conflicts and skips).

### 2.3 Express read model
Express declares a Mongoose model `User` on collection `user` with fields `_id, name, email, emailVerified, role, phone, image, banned, banReason, banExpires`, used **read-only** (projection excludes password/account data; passwords live in `account` anyway). Role/ban checks read from this collection. The model declares no indexes (Better Auth owns them).

---

## 3. Domain Collections

Domain collections use explicit plural names (set in Mongoose `collection` option to avoid pluralization surprises).

### 3.1 `wastecategories`

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `name` | string | yes | trim; 2–80; unique case-insensitive (index with collation `{locale:"en", strength:2}`; app also pre-checks) |
| `description` | string | yes | 10–1000 |
| `acceptedExamples` | string[] | yes | 1–20 items, each 1–80 chars; **derived requirement GAP-01** (needed by public categories page) |
| `imageUrl` | string | yes | Must be ImgBB URL from our upload endpoint |
| `imageId` | string | no | ImgBB image id for reference |
| `pricePerKgMinor` | number (int) | yes | > 0, ≤ 100,000,000; snapshot source for new requests |
| `isActive` | boolean | yes | default `true` |
| `createdAt` / `updatedAt` | Date | auto | |

Usage: referenced by `collectionrequests.items.categoryId` (denormalized snapshots exist). Delete only when unreferenced.

### 3.2 `serviceareas`

| Field | Type | Required | Constraints |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `name` | string | yes | 2–80 |
| `city` | string | yes | 2–80 |
| `description` | string | no | ≤ 500; may be empty (optional short description) |
| `isActive` | boolean | yes | default `true` |
| timestamps | Date | auto | |

Unique compound index `(name, city)` case-insensitive (collation). Used if referenced by `collectionrequests.pickup.areaId`.

### 3.3 `recyclingcenters` (OD-01 resolved)

| Field | Type | Required | Constraints |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `name` | string | yes | 2–80; unique case-insensitive |
| `city` | string | no | ≤ 80 |
| `address` | string | no | ≤ 300 |
| `description` | string | no | ≤ 500 |
| `isActive` | boolean | yes | default `true` |
| timestamps | Date | auto | |

Used if referenced by `collectionrequests.items.recycling.recyclingCenterId`; delete only when unreferenced. Center selection on recycling is optional; active centers are listed to operators via `GET /api/recycling-centers` and managed by Admin via `/api/admin/recycling-centers` (OD-01 resolved 2026-12-17).

### 3.4 `notifications`

| Field | Type | Required | Constraints |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `recipientId` | ObjectId ref `user` | yes | Indexed with createdAt/isRead |
| `type` | string enum | yes | `NEW_REQUEST`, `REQUEST_APPROVED`, `OPERATOR_ASSIGNED`, `REQUEST_REJECTED`, `REQUEST_CANCELLED`, `REQUEST_REASSIGNED`, `PICKUP_SCHEDULED`, `WASTE_COLLECTED`, `PAYMENT_DUE`, `PAYMENT_COMPLETED`, `PAYMENT_FAILED`, `RECYCLING_COMPLETED`, `REQUEST_COMPLETED`, `ACCOUNT_CREATED` |
| `title` | string | yes | ≤ 120 |
| `message` | string | yes | ≤ 500; includes request number where relevant; never secrets |
| `requestId` | ObjectId ref `collectionrequests` | no | Nullable; retained even if request later deleted |
| `isRead` | boolean | yes | default `false` |
| `readAt` | Date | no | set when marked read |
| `createdAt` / `updatedAt` | Date | auto | |

---

## 4. Central Aggregate: `collectionrequests`

One document per collection request. Items and recycling are embedded because they share the request lifecycle and are always read together.

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `requestNumber` | string | yes | unique index; format `GC-YYYYMMDD-XXXXXX`; generated server-side |
| `customerId` | ObjectId ref `user` | yes | indexed; owner |
| `customer` | object snapshot | yes | `{ name: string, email: string, phone: string }` captured at creation; `phone` is always present because request creation requires a completed profile phone (OD-04 resolved 2026-12-17) |
| `operatorId` | ObjectId ref `user` | no (null) | indexed; assigned/active operator; set at approve/reassign |
| `operatorName` | string | no (null) | snapshot for lists; updated on assignment |
| `items` | array | yes | 1–20 entries, unique `categoryId` at creation |
| `items[]._id` | ObjectId | auto | used as `itemId` in APIs |
| `items[].categoryId` | ObjectId ref `wastecategories` | yes | indexed (multikey) for usage checks |
| `items[].categoryName` | string | yes | snapshot at creation |
| `items[].unitPricePerKgMinor` | number (int) | yes | **snapshot** of category price at creation; immutable |
| `items[].estimatedWeightKg` | number | yes | > 0, ≤ 100,000 |
| `items[].estimatedFeeMinor` | number (int) | yes | `round(estimatedWeightKg × unitPricePerKgMinor)` |
| `items[].description` | string | no | ≤ 500 |
| `items[].wasteImageUrl` | string | no | ImgBB URL |
| `items[].wasteImageId` | string | no | optional |
| `items[].actualWeightKg` | number | no | set by Operator collection; > 0, ≤ 100,000 |
| `items[].actualFeeMinor` | number (int) | no | `round(actualWeightKg × unitPricePerKgMinor)` |
| `items[].recycling` | object | yes | default `{ status: "PENDING" }` |
| `items[].recycling.status` | enum | yes | `PENDING` \| `PROCESSED` (only two) |
| `items[].recycling.recyclableWeightKg` | number | no | ≥ 0, ≤ actualWeightKg; ≤ 3 decimals |
| `items[].recycling.nonRecyclableWeightKg` | number | no | ≥ 0; sum equals `actualWeightKg` ±0.001 |
| `items[].recycling.recyclingCenterId` | ObjectId ref `recyclingcenters` | no | must be active at record time |
| `items[].recycling.recyclingCenterName` | string | no | snapshot |
| `items[].recycling.notes` | string | no | ≤ 500 |
| `items[].recycling.processedAt` | Date | no | |
| `items[].recycling.processedBy` | ObjectId ref `user` | no | operator |
| `pickup` | object | yes | |
| `pickup.areaId` | ObjectId ref `serviceareas` | yes | indexed |
| `pickup.areaName` | string | yes | snapshot |
| `pickup.city` | string | yes | snapshot of area city |
| `pickup.address` | string | yes | 10–300 |
| `pickup.preferredDate` | Date | yes | date-only at UTC midnight; ≥ creation day |
| `pickup.preferredTimeSlot` | string | yes | shared enum `TIME_SLOTS` |
| `pickup.instructions` | string | no | ≤ 500 |
| `schedule` | object | no | set when operator confirms schedule |
| `schedule.date` | Date | yes if schedule | date-only UTC midnight; ≥ today at confirmation |
| `schedule.timeSlot` | string | yes if schedule | `TIME_SLOTS` |
| `schedule.confirmedAt` | Date | yes if schedule | |
| `schedule.confirmedBy` | ObjectId ref `user` | yes if schedule | operator |
| `status` | string enum | yes | `REQUESTED`, `APPROVED`, `REJECTED`, `SCHEDULED`, `COLLECTED`, `AWAITING_PAYMENT`, `PAID`, `COMPLETED`, `CANCELLED`; default `REQUESTED` |
| `paymentStatus` | string enum | yes | `UNPAID`, `PENDING`, `PAID`, `FAILED`; default `UNPAID` |
| `currency` | string | yes | snapshot of platform currency at creation: lowercase ISO-4217 `"bdt"` (BDT, 100 poisha = 1 BDT; from `STRIPE_CURRENCY` config; no schema default) |
| `estimatedWeightKg` | number | yes | Σ item estimated weights |
| `estimatedFeeMinor` | number (int) | yes | Σ item estimated fees |
| `actualWeightKg` | number | no | Σ item actual weights; set at collection |
| `finalFeeMinor` | number (int) | no | draft at collection; frozen at confirm-fee; source for Stripe amount |
| `finalFeeConfirmedAt` | Date | no | set at `AWAITING_PAYMENT` transition |
| `recyclingTotals` | object | no | `{ recyclableWeightKg: number, nonRecyclableWeightKg: number }` recomputed from PROCESSED items |
| `collection` | object | no | |
| `collection.collectedAt` | Date | yes if collection | date-only UTC midnight; ≤ today |
| `collection.notes` | string | no | ≤ 500 |
| `collection.proofImageUrl` | string | no | ImgBB URL |
| `collection.proofImageId` | string | no | optional |
| `collection.recordedAt` | Date | yes if collection | |
| `collection.recordedBy` | ObjectId ref `user` | yes if collection | operator |
| `rejection` | object | no | `{ reason: string(3–500), at: Date, by: ObjectId }` |
| `cancellation` | object | no | `{ reason?: string(≤500), at: Date, by: ObjectId, byRole: "customer"\|"admin" }` |
| `paidAt` | Date | no | set on verified payment |
| `completedAt` | Date | no | set on completion |
| `statusHistory` | array | yes | ordered `{ status: string, at: Date, by?: ObjectId, byRole?: "customer"\|"operator"\|"admin"\|"system", note?: string }`; initial entry `REQUESTED` |
| `createdAt` / `updatedAt` | Date | auto | |

### 4.1 State invariants
- Status and its associated fields must be consistent: `schedule` exists iff status reached `SCHEDULED`; `collection` exists from `COLLECTED` onward; `finalFeeConfirmedAt` from `AWAITING_PAYMENT` onward; `rejection` only when `REJECTED`; `cancellation` only when `CANCELLED`; `completedAt` only when `COMPLETED`.
- Once `AWAITING_PAYMENT`: prices, items, actual weights, `finalFeeMinor` are immutable.
- Once `COMPLETED`: recycling fields are immutable.
- `paymentStatus=PAID` implies `status ∈ {PAID, COMPLETED}` and exactly one `payments` doc with same `requestId` and `status=PAID`.

---

## 5. Payments

### 5.1 `payments`

One document per Stripe Checkout attempt.

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `requestId` | ObjectId ref `collectionrequests` | yes | indexed |
| `requestNumber` | string | yes | snapshot for payment history display/search |
| `customerId` | ObjectId ref `user` | yes | owner (indexed with createdAt) |
| `amountMinor` | number (int) | yes | equals request `finalFeeMinor` at creation; > 0 |
| `currency` | string | yes | lowercase; equals request currency (`"bdt"`; BDT 100 poisha = 1 BDT; no default) |
| `gateway` | string | yes | `"stripe"` |
| `status` | enum | yes | `PENDING` \| `PAID` \| `FAILED`; default `PENDING` |
| `stripeCheckoutSessionId` | string | yes | unique index |
| `stripePaymentIntentId` | string | no | unique **partial** index where string; set when known (verify/webhook) |
| `paymentMethod` | string | no | display string derived from Stripe (e.g., `card`, `card ••••4242`) |
| `failureReason` | string | no | e.g., `expired`, `cancelled`, `async_payment_failed`, `superseded` |
| `paidAt` | Date | no | set when status → PAID |
| `createdAt` / `updatedAt` | Date | auto | |

**Critical indexes** (explicit names are required — two single-field partial unique indexes share `requestId`, and MongoDB rejects duplicate auto-generated index names)
1. `unique_stripe_checkout_session_id`: `{ stripeCheckoutSessionId: 1 }` unique, partial `{ stripeCheckoutSessionId: { $type: "string" } }`.
2. `unique_stripe_payment_intent_id`: `{ stripePaymentIntentId: 1 }` unique, partial `{ stripePaymentIntentId: { $type: "string" } }`.
3. `unique_paid_payment_per_request`: `{ requestId: 1 }` unique, partial `{ status: "PAID" }` → **at most one successful payment per request** (Challenge 4 hard guarantee).
4. `unique_pending_payment_per_request`: `{ requestId: 1 }` unique, partial `{ status: "PENDING" }` → at most one open attempt.
5. `{ customerId: 1, createdAt: -1 }`, `{ requestId: 1, createdAt: -1 }`, `{ status: 1, paidAt: -1 }`.

### 5.2 `stripewebhookevents`

Idempotency log for Stripe webhooks.

| Field | Type | Required | Notes |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `eventId` | string | yes | unique index (`evt_...`) |
| `type` | string | yes | Stripe event type |
| `status` | enum | yes | `RECEIVED` \| `PROCESSED` \| `FAILED` |
| `attempts` | number | yes | default 1 |
| `lastError` | string | no | truncated, no secrets |
| `firstReceivedAt` | Date | yes | |
| `processedAt` | Date | no | |
| `createdAt` / `updatedAt` | Date | auto | |

---

## 6. Relationships

```mermaid
erDiagram
    USER ||--o{ COLLECTIONREQUEST : "customerId"
    USER ||--o{ COLLECTIONREQUEST : "operatorId (assigned)"
    USER ||--o{ PAYMENT : "customerId"
    USER ||--o{ NOTIFICATION : "recipientId"
    USER ||--o{ SESSION : "Better Auth"
    USER ||--o{ ACCOUNT : "Better Auth"
    WASTECATEGORY ||--o{ REQUEST_ITEM : "categoryId (snapshot)"
    SERVICEAREA ||--o{ COLLECTIONREQUEST : "pickup.areaId (snapshot)"
    RECYCLINGCENTER ||--o{ REQUEST_ITEM_RECYCLING : "recyclingCenterId (snapshot)"
    COLLECTIONREQUEST ||--o{ REQUEST_ITEM : "items[] embedded"
    COLLECTIONREQUEST ||--o{ PAYMENT : "requestId (1..n attempts, <=1 PAID, <=1 PENDING)"
    COLLECTIONREQUEST ||--o{ NOTIFICATION : "requestId optional"
```

References are logical (no `$lookup` foreign keys enforced). Existence/active checks occur in services before writes; snapshots guarantee history if references later change. Deleting referenced catalogue/operator records is blocked (see §9).

---

## 7. Index Inventory

Indexes declared via Mongoose schemas (sync script / autoIndex in dev). Domain:

| Collection | Index | Type | Purpose |
|---|---|---|---|
| `wastecategories` | `{ name: 1 }` collation en strength 2 | unique | Unique category names case-insensitive |
| `wastecategories` | `{ isActive: 1, name: 1 }` | regular | Public active listing |
| `serviceareas` | `{ name: 1, city: 1 }` collation en strength 2 | unique | Unique area per city |
| `serviceareas` | `{ isActive: 1 }` | regular | Active list |
| `recyclingcenters` | `{ name: 1 }` collation | unique | Unique names |
| `recyclingcenters` | `{ isActive: 1 }` | regular | Active dropdown |
| `collectionrequests` | `{ requestNumber: 1 }` | unique | Request lookup/search |
| `collectionrequests` | `{ customerId: 1, createdAt: -1 }` | compound | Customer lists/dashboard |
| `collectionrequests` | `{ operatorId: 1, status: 1, createdAt: -1 }` | compound | Operator lists/stats |
| `collectionrequests` | `{ status: 1, createdAt: -1 }` | compound | Admin filters/dashboard |
| `collectionrequests` | `{ paymentStatus: 1 }` | regular | Admin payment filter |
| `collectionrequests` | `{ createdAt: -1 }` | regular | Default admin sort/monthly aggregations |
| `collectionrequests` | `{ pickup.areaId: 1 }` | regular | Usage check + area stats |
| `collectionrequests` | `{ pickup.preferredDate: 1 }` | regular | Sorting |
| `collectionrequests` | `{ items.categoryId: 1 }` | multikey | Category usage check/stats |
| `collectionrequests` | `{ items.recycling.recyclingCenterId: 1 }` | multikey | Center usage check/stats |
| `collectionrequests` | `{ "customer.name": 1 }` | regular | Customer-name search (prefix/partial) |
| `payments` | `unique_stripe_checkout_session_id` on `{ stripeCheckoutSessionId: 1 }` | unique (partial string) | Webhook/verify lookup + dedupe |
| `payments` | `unique_stripe_payment_intent_id` on `{ stripePaymentIntentId: 1 }` | unique (partial string) | Prevent duplicate PI association |
| `payments` | `unique_paid_payment_per_request` on `{ requestId: 1 }` | unique, partial `status="PAID"` | One PAID per request |
| `payments` | `unique_pending_payment_per_request` on `{ requestId: 1 }` | unique, partial `status="PENDING"` | One open attempt per request |
| `payments` | `{ customerId: 1, createdAt: -1 }` | compound | Customer payment history |
| `payments` | `{ requestId: 1, createdAt: -1 }` | compound | Attempt history |
| `payments` | `{ status: 1, paidAt: -1 }` | compound | Revenue aggregations |
| `stripewebhookevents` | `{ eventId: 1 }` | unique | Event idempotency |
| `notifications` | `{ recipientId: 1, createdAt: -1 }` | compound | User notification list |
| `notifications` | `{ recipientId: 1, isRead: 1 }` | compound | Unread count |

Better Auth-managed (do not recreate): `user.email` unique (verified 1.7.30 name `user_email_uidx`), `session.token` unique, `account` provider lookups, `jwks` — created by the adapter/plugin. Express's read-only `User` model declares no new collection-level unique indexes to avoid conflicts.

**Collation caveat:** unique indexes with case-insensitive collation require queries that rely on them to specify the same collation (or exact normalized value). Services pre-check duplicates with case-insensitive escaped regex to return friendly 409, while the index remains the hard guarantee. Verify behavior in P02/P07 tests.

---

## 8. Historical Data & Snapshot Rules

| Data | Where snapshotted | Mutation after snapshot |
|---|---|---|
| Category name, unit price per kg | `collectionrequests.items[].categoryName`, `.unitPricePerKgMinor` | Never changed by category edits |
| Category price at estimate | `items[].estimatedFeeMinor`, totals | Immutable |
| Area name, city | `pickup.areaName`, `pickup.city` | Immutable |
| Customer identity | `customer.name/email/phone` | Immutable |
| Operator name | `operatorName` (and history entries) | Updated on assignment/reassignment; history retains transitions |
| Currency | `collectionrequests.currency`, `payments.currency` | Immutable |
| Request number | `requestNumber` | Immutable |
| Fee values | `estimatedFeeMinor`, `finalFeeMinor`, item actual/estimated fees | Final fee immutable from `AWAITING_PAYMENT` |
| Status history | `statusHistory[]` | Append-only |
| Payment attempts | each `payments` doc | Status changes PENDING→PAID/FAILED only |
| Recycling center name | `items[].recycling.recyclingCenterName` | Immutable snapshot per processing |
| Customer name on payment history | `payments.requestNumber` snapshot (name not stored; list joins current request snapshot) | — |

Category/area price/name edits affect **future** requests only. Profile edits do not rewrite past request snapshots. Payment history shows current request number snapshot stored on payment.

---

## 9. Deletion, Deactivation & Retention Rules

| Action | Rule | Implementation |
|---|---|---|
| Delete category | Only if no request references `items.categoryId` | `exists()` check → 409 `CATEGORY_IN_USE`; else delete. UI offers deactivate. |
| Deactivate category | Allowed anytime; excluded from public endpoints + new requests; history intact | `isActive=false` |
| Delete area | Only if no request `pickup.areaId` | 409 `AREA_IN_USE`; else delete |
| Delete recycling center | Only if no item recycling references it | 409 `CENTER_IN_USE`; else delete (OD-01 resolved) |
| Delete operator | Only if no request `operatorId` references user | 409 `OPERATOR_IN_USE`; else delete Better Auth `user` + sessions + accounts via bridge |
| Deactivate operator | Allowed anytime; login/API blocked, sessions revoked; historical requests/stats remain | Set `banned=true`, `banReason`, delete sessions |
| Delete request | Only if no `collection` record and zero `payments` docs for requestId | 409 `REQUEST_HAS_RECORDS`; else hard delete. Notifications with requestId retained. |
| Delete notification | Not exposed (read/read-all only) | retained |
| Retention | No automatic TTL/cleanup required. `stripewebhookevents` may be retained indefinitely. | Out of scope |

"Used" means referenced by **any** request regardless of status (including `REJECTED`, `CANCELLED`) because the snapshot/report history still references the entity (AD-17).

---

## 10. Ownership & Write Matrix

| Collection | Better Auth | Next Identity Bridge | Express API | Next server components |
|---|---|---|---|---|
| `user` (incl. role/phone/banned) | create/session/Google/signup | createUser; profile field updates; ban/activate; delete (guarded) | read-only | read via Better Auth session only |
| `session`, `account`, `verification`, `jwks` | full | delete sessions/accounts during deactivate/delete | none | via Better Auth |
| `wastecategories` | — | — | full CRUD | read via REST |
| `serviceareas` | — | — | full CRUD | read via REST |
| `recyclingcenters` | — | — | full CRUD | read via REST |
| `collectionrequests` | — | — | full lifecycle | read via REST |
| `payments`, `stripewebhookevents` | — | — | full | read via REST |
| `notifications` | — | — | create/list/update read flags | read via REST |

Rules:
- Express never writes Better Auth collections directly. It calls the Identity Bridge (secret) for identity mutations, which lives in the Next app and updates Better Auth's documented fields via Better Auth APIs or direct data layer writes where no API exists (profile fields, ban fields, guarded delete).
- Next app never queries domain collections with Mongoose/SDK.
- No shared writes; no duplicated password logic.

---

## 11. Aggregation Data Map (Challenge 3)

| Metric | Source fields / pipeline sketch |
|---|---|
| Total collected waste by category | `collectionrequests` → `$unwind items` → `$match items.actualWeightKg exists` → `$group by items.categoryId/categoryName: $sum actualWeightKg, $sum items.actualFeeMinor`, `$sum:1` |
| Total recyclable / non-recyclable | `$unwind items` → `$match items.recycling.status="PROCESSED"` → group sum `recyclableWeightKg`, `nonRecyclableWeightKg` |
| Monthly waste collection | `$match` requests with `collection.collectedAt` → `$unwind items` → `$group by {$dateToString: "%Y-%m", date:"$collection.collectedAt"}` → sum actualWeight, recyclable, non-recyclable (processed), count distinct requests via separate facet |
| Monthly revenue | `payments` `$match status="PAID"` → `$group by month(paidAt)` sum amountMinor → zero-fill last 12 months |
| Monthly requests | `collectionrequests` `$group by month(createdAt)` count → zero-fill |
| Area-wise statistics | `collectionrequests` → `$group by pickup.areaId, pickup.areaName, pickup.city`: count, sum actualWeightKg, sum finalFeeMinor where status in PAID/COMPLETED (or join PAID payments) |
| Recycling center performance | `$unwind items` → `$match items.recycling.status="PROCESSED"` → `$group by recyclingCenterId/recyclingCenterName`: count items, sum recyclable/non-recyclable/total |
| Request status distribution | `collectionrequests` `$group by status` count |
| Customer/operator cards | count/sum with scoped `$match customerId/operatorId`; user role counts by `$match role` on `user` |

Dashboard queries are read-only aggregations; ensure `allowDiskUse` if needed for large data (not expected at assignment scale). Month buckets UTC.

---

## 12. Concurrency, Integrity & Index Management

- **Atomic transitions:** every status change filters on current `status` (and `operatorId`/`customerId` where relevant) in `findOneAndUpdate`; zero matched docs → reload to distinguish 404/403/409.
- **Payment invariants:** enforced by partial unique indexes + conditional updates; duplicate key errors (11000) on `payments` are handled explicitly (reuse pending / anomaly for paid) rather than bubbling as 500.
- **No multi-document transactions required:** works on standalone MongoDB; operations are ordered and idempotent (payment reconciliation). If Atlas replica set is used, transactions may wrap payment attempt+request update, but code must not depend on them.
- **Request numbers:** unique index; retry random suffix on 11000 (≤5).
- **Index creation:** Mongoose `autoIndex` enabled in development/test; production runs an explicit `syncIndexes`/index creation script per deployment (Phase 02). Verify partial unique indexes exist in production DB (payments!) during deployment checklist; an index that failed to build due to existing duplicates must be fixed before launch. Better Auth adapter creates its own indexes on startup.
- **Mongoose validation vs DB constraints:** schemas define validation, but atomic `findOneAndUpdate` bypasses document validators unless `runValidators`; services validate input and only set trusted computed values. Unique/partial indexes are the final guarantee.
- **Float safety:** fee values are computed with `Math.round` and stored as integers; weight validation rounds/compares within 0.001 tolerance for recycling.

---

## 13. Data Privacy & Minimal Exposure

- API responses exclude: password hashes, account tokens, session tokens, `jwks` private keys, internal Stripe event payload details.
- Customer snapshots contain name/email/phone only as needed for operator pickup contact and historical record.
- Payments store no card data (Stripe hosted).
- Logs do not contain full user/auth documents or secrets.

<!-- END -->

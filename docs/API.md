# API Contract Inventory

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Contracts normative — implementation in progress (OD-03 currency resolved: BDT)
**Version:** 1.1 (2026-12-17)

Base URL: Express origin (`API_URL`) + `/api`. Auth via `Authorization: Bearer <Better Auth JWT>` unless marked Public. All requests/responses JSON except the upload endpoint (`multipart/form-data`) and the Stripe webhook (`application/json` raw body). Contracts are normative for implementation and tests; changes require updating this file and `DECISIONS.md` if behavior changes.

---

## 1. Conventions

### 1.1 Success envelope
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 } }
```
`meta` is present only on paginated endpoints. Created: HTTP 201 with `data`. Delete: HTTP 204 with no body (or `{ success: true, data: null }` — choose 204 No Content; API client handles it).

### 1.2 Error envelope
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed", "details": [ { "path": "items.0.estimatedWeightKg", "message": "Must be greater than 0" } ] } }
```
| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Zod validation failed (params/query/body/file) |
| `INVALID_IMAGE_URL` | 400 | URL not from the allowed ImgBB CDN host |
| `INVALID_OPERATOR` | 400 | Operator missing/inactive/wrong role |
| `INVALID_SESSION_ID` | 400 | Malformed Stripe session id |
| `WEBHOOK_SIGNATURE_INVALID` | 400 | Stripe signature verification failed |
| `UNAUTHORIZED` | 401 | Missing/invalid/expired JWT or no session |
| `ACCOUNT_DISABLED` | 403 | User banned/deactivated |
| `FORBIDDEN` | 403 | Wrong role or not resource owner |
| `NOT_FOUND` | 404 | Resource does not exist |
| `INVALID_STATE` | 409 | Status transition/action not allowed in current state |
| `DUPLICATE_RESOURCE` | 409 | Duplicate name/etc. |
| `EMAIL_TAKEN` | 409 | Operator email already exists |
| `ALREADY_PAID` | 409 | Request already has verified payment |
| `PAYMENT_MISMATCH` | 409 | Verified gateway data inconsistent with stored payment/request |
| `CATEGORY_IN_USE` | 409 | Category referenced by requests; deactivate instead |
| `AREA_IN_USE` | 409 | Area referenced by requests; deactivate instead |
| `CENTER_IN_USE` | 409 | Recycling center referenced; deactivate instead |
| `OPERATOR_IN_USE` | 409 | Operator has assigned requests; deactivate instead |
| `REQUEST_HAS_RECORDS` | 409 | Request has collection or payment records |
| `PAYLOAD_TOO_LARGE` | 413 | Upload/body exceeds limit |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | File type not allowed |
| `RATE_LIMITED` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |
| `UPSTREAM_ERROR` | 502 | Stripe/ImgBB/internal bridge failure |
| `AI_NOT_CONFIGURED` | 503 | Gemini env key missing |
| `AI_UPSTREAM_ERROR` | 502 | Gemini error |
| `AI_TIMEOUT` | 504 | Gemini timeout |

Unknown mutation fields: rejected with `VALIDATION_ERROR` (strict schemas). Unknown query params ignored or rejected per schema (reject recommended).

### 1.3 Auth & roles
Role labels: `Public`, `Auth` (any logged-in role), `Customer`, `Operator`, `Admin`.
- Missing/invalid token → 401 `UNAUTHORIZED`; banned → 403 `ACCOUNT_DISABLED`; wrong role → 403 `FORBIDDEN`.
- Existing resource owned by another user → 403 `FORBIDDEN`; missing → 404 `NOT_FOUND`.

### 1.4 Pagination, search, sort (Challenge 1)
- Query: `page` (int ≥ 1, default 1), `limit` (int 1–100, default 10), `sortBy` (endpoint whitelist, default varies), `sortOrder` (`asc|desc`, default `desc`), `search` (string ≤100; escaped regex; endpoint-specific fields).
- Response `meta`: `{ page, limit, total, totalPages }` where `totalPages = Math.max(1, ceil(total/limit))` (0 results → `totalPages: 0`).
- Invalid params → 400 `VALIDATION_ERROR`.

### 1.5 Data formats
- ObjectIds: 24-hex strings in JSON.
- Dates/timestamps: ISO-8601 UTC strings (`2026-12-16T10:15:00.000Z`). Date-only inputs/outputs (`preferredDate`, `scheduledDate`, `collectedAt`): `YYYY-MM-DD`.
- Money: integer `*Minor` fields; for BDT the minor unit is poisha (**100 poisha = 1 BDT**). UI formats via `Intl.NumberFormat` using `currency`.
- Currency: single platform currency is **BDT (Bangladeshi taka)** (OD-03 resolved 2026-12-17), lowercase ISO-4217 `"bdt"`, configured from required env `STRIPE_CURRENCY=bdt` (no fallback/default in code, `DECISIONS.md §2.2`). Every request/payment snapshots its own `currency` (`"bdt"`); JSON examples below use `"bdt"` and amounts are integer minor units (poisha, 100 poisha = 1 BDT).
- Weights: `number` kg (≤3 decimals).
- Time slots (`TIME_SLOTS` enum, shared): `MORNING_09_12` (9:00 AM–12:00 PM), `AFTERNOON_12_15` (12:00–3:00 PM), `EVENING_15_18` (3:00–6:00 PM); display labels live in UI. List fixed by OD-07 (resolved 2026-12-17).

### 1.6 Pay Now flow endpoints overview
`POST /api/payments/checkout` → returns Stripe URL → browser redirects; on return, frontend calls `POST /api/payments/verify`.

---

## 2. Resource Shapes (Response DTOs)

### 2.1 Category
- **PublicCategory:** `{ id, name, description, acceptedExamples: string[], imageUrl, pricePerKgMinor, currency }`
- **AdminCategory:** `{ id, name, description, acceptedExamples: string[], imageUrl, imageId?, pricePerKgMinor, isActive, usageCount?, createdAt, updatedAt }` (`usageCount` only on detail endpoint)

### 2.2 Service area
- **PublicArea:** `{ id, name, city, description }` (active only)
- **AdminArea:** `{ id, name, city, description, isActive, usageCount?, createdAt, updatedAt }`

### 2.3 Recycling center
- **PublicCenter:** `{ id, name, city?, address?, description? }` (active only)
- **AdminCenter:** `{ id, name, city?, address?, description?, isActive, usageCount?, createdAt, updatedAt }`

### 2.4 Request
**RequestSummary**
```json
{
  "id": "…", "requestNumber": "GC-20261216-7KQ2M9",
  "status": "REQUESTED", "paymentStatus": "UNPAID",
  "customerId": "…", "customerName": "Jane Doe",
  "operatorId": null, "operatorName": null,
  "categories": [{ "categoryId": "…", "categoryName": "Plastic" }],
  "estimatedWeightKg": 12.5, "actualWeightKg": null,
  "estimatedFeeMinor": 18750, "finalFeeMinor": null, "currency": "bdt",
  "pickup": { "areaId": "…", "areaName": "Dhanmondi", "city": "Dhaka", "address": "House 1, Road 2", "preferredDate": "2026-12-20", "preferredTimeSlot": "MORNING_09_12" },
  "schedule": null,
  "createdAt": "…", "updatedAt": "…"
}
```
`actualWeightKg`/`finalFeeMinor` present as `null` until set. `schedule` is `{ date, timeSlot } | null`. Platform currency is BDT (`"bdt"`; amounts are integer poisha, 100 poisha = 1 BDT); currency values are snapshotted from server configuration (`STRIPE_CURRENCY=bdt`).

**RequestDetail** = all RequestSummary fields plus:
```json
{
  "items": [{
    "id": "…", "categoryId": "…", "categoryName": "Plastic",
    "description": "Bottles", "wasteImageUrl": null,
    "estimatedWeightKg": 10, "unitPricePerKgMinor": 1500, "estimatedFeeMinor": 15000,
    "actualWeightKg": null, "actualFeeMinor": null,
    "recycling": { "status": "PENDING", "recyclableWeightKg": null, "nonRecyclableWeightKg": null, "recyclingCenterId": null, "recyclingCenterName": null, "notes": null, "processedAt": null, "processedBy": null }
  }],
  "customer": { "name": "Jane Doe", "email": "jane@example.com", "phone": "+8801..." },
  "operator": null,
  "pickup": { "areaId": "…", "areaName": "…", "city": "…", "address": "…", "preferredDate": "2026-12-20", "preferredTimeSlot": "MORNING_09_12", "instructions": null },
  "collection": null,
  "finalFeeConfirmedAt": null, "paidAt": null, "completedAt": null,
  "rejection": null, "cancellation": null,
  "recyclingSummary": { "allProcessed": false, "processedItems": 0, "totalItems": 1, "recyclableWeightKg": 0, "nonRecyclableWeightKg": 0 },
  "statusHistory": [{ "status": "REQUESTED", "at": "…", "byRole": "customer", "note": null }],
  "payments": []   // present only in admin detail; summary items
}
```
`operator` (when assigned): `{ id, name, phone, image }`. `collection`: `{ collectedAt: "YYYY-MM-DD", notes, proofImageUrl, recordedAt, recordedBy }`. `rejection`: `{ reason, at }`. `cancellation`: `{ reason, at, byRole }`. `payments` item: `{ id, transactionId, amountMinor, currency, paymentMethod, status, failureReason, paidAt, createdAt }`.

### 2.5 Payment
**PaymentSummary:** `{ id, requestId, requestNumber, transactionId, amountMinor, currency, paymentMethod, status, paidAt, failureReason, createdAt }` (`transactionId = stripePaymentIntentId ?? stripeCheckoutSessionId`).
**PaymentDetail:** same fields (no additional sensitive gateway ids).

### 2.6 Profile
`{ id, name, email, phone, image, role }`

### 2.7 Notification
`{ id, type, title, message, requestId, isRead, createdAt, readAt }`

### 2.8 Upload result
`{ url, imageId, purpose, format, width, height, bytes }`

### 2.9 Operator
**OperatorSummary:** `{ id, name, email, phone, image, isActive, stats: { totalAssigned, inProgress, completed }, createdAt, updatedAt }`
`isActive = !(banned && (banExpires == null || banExpires > now))`; `inProgress` = assigned requests not in {COMPLETED, REJECTED, CANCELLED}; `completed` = status COMPLETED.
**OperatorDetail:** OperatorSummary + `recentRequests: RequestSummary[]` (latest 5).

### 2.10 Dashboards
**CustomerDashboard**
```json
{
  "currency": "bdt",
  "summary": { "totalRequests": 0, "pendingRequests": 0, "scheduledPickups": 0, "completedCollections": 0, "totalWasteCollectedKg": 0, "totalAmountPaidMinor": 0 },
  "recentRequests": [ /* RequestSummary[] max 5 */ ],
  "statusOverview": [{ "status": "REQUESTED", "count": 1 }]
}
```
**OperatorDashboard**
```json
{
  "summary": { "totalAssigned": 0, "newAssigned": 0, "scheduledPickups": 0, "collectedRequests": 0, "completedRequests": 0, "totalCollectedWeightKg": 0 },
  "monthlyCollections": [{ "month": "2026-12", "assignedCount": 0, "collectedCount": 0, "collectedWeightKg": 0 }],
  "categoryDistribution": [{ "categoryId": "…", "categoryName": "Plastic", "weightKg": 12.5, "itemCount": 2 }]
}
```
**AdminDashboard**
```json
{
  "currency": "bdt",
  "summary": { "totalCustomers": 0, "totalOperators": 0, "totalCollectionRequests": 0, "pendingRequests": 0, "scheduledPickups": 0, "completedRequests": 0, "totalWasteCollectedKg": 0, "totalRecycledWasteKg": 0, "totalRevenueMinor": 0 },
  "monthlyRequests": [{ "month": "YYYY-MM", "count": 0 }],
  "monthlyRevenue": [{ "month": "YYYY-MM", "amountMinor": 0 }],
  "categoryDistribution": [{ "categoryId": "…", "categoryName": "Plastic", "weightKg": 0, "itemCount": 0 }],
  "recycledVsNonRecycled": { "recyclableWeightKg": 0, "nonRecyclableWeightKg": 0 },
  "statusDistribution": [{ "status": "REQUESTED", "count": 0 }],
  "areaWise": [{ "areaId": "…", "areaName": "…", "city": "…", "requestCount": 0, "collectedWeightKg": 0, "revenueMinor": 0 }],
  "recyclingCenterPerformance": [{ "recyclingCenterId": "…|null", "recyclingCenterName": "…|Unassigned", "processedItemCount": 0, "recyclableWeightKg": 0, "nonRecyclableWeightKg": 0, "totalProcessedWeightKg": 0 }],
  "monthlyWaste": [{ "month": "YYYY-MM", "collectedWeightKg": 0, "recyclableWeightKg": 0, "nonRecyclableWeightKg": 0, "collectedRequestCount": 0 }]
}
```
Monthly arrays cover last 12 months UTC, zero-filled. Metric definitions: `WORKFLOW.md §9`.

---

## 3. Endpoint Index

| # | Method | Path | Role | Purpose |
|---|---|---|---|---|
| 1 | GET | `/api/health` | Public | Liveness |
| 2 | GET | `/api/categories` | Public | Active categories |
| 3 | GET | `/api/categories/:id` | Public | Active category detail |
| 4 | GET | `/api/service-areas` | Auth | Active service areas |
| 5 | GET | `/api/recycling-centers` | Auth | Active recycling centers |
| 6 | GET | `/api/profile` | Auth | Own profile |
| 7 | PATCH | `/api/profile` | Auth | Update own profile |
| 8 | GET | `/api/notifications` | Auth | Own notifications |
| 9 | GET | `/api/notifications/unread-count` | Auth | Own unread count |
| 10 | PATCH | `/api/notifications/:id/read` | Auth | Mark own notification read |
| 11 | POST | `/api/notifications/read-all` | Auth | Mark all own read |
| 12 | POST | `/api/uploads/image` | Auth (purpose-mapped) | ImgBB upload |
| 13 | GET | `/api/customer/dashboard` | Customer | Customer overview |
| 14 | POST | `/api/customer/requests` | Customer | Create request (requires profile phone) |
| 15 | GET | `/api/customer/requests` | Customer | Own request list |
| 16 | GET | `/api/customer/requests/:id` | Customer | Own request detail |
| 17 | POST | `/api/customer/requests/:id/cancel` | Customer | Cancel pre-collection (REQUESTED/APPROVED/SCHEDULED) |
| 18 | GET | `/api/customer/payments` | Customer | Own payment history |
| 19 | GET | `/api/customer/payments/:id` | Customer | Own payment details |
| 20 | POST | `/api/payments/checkout` | Customer | Create/reuse Stripe Checkout |
| 21 | POST | `/api/payments/verify` | Customer | Server-side verify session |
| 22 | POST | `/api/payments/webhook` | Stripe signature | Webhook handler |
| 23 | GET | `/api/operator/dashboard` | Operator | Operator stats/charts |
| 24 | GET | `/api/operator/requests` | Operator | Assigned list |
| 25 | GET | `/api/operator/requests/:id` | Operator | Assigned detail |
| 26 | POST | `/api/operator/requests/:id/schedule` | Operator | Confirm/reschedule pickup |
| 27 | POST | `/api/operator/requests/:id/collection` | Operator | Record actual weights |
| 28 | POST | `/api/operator/requests/:id/confirm-fee` | Operator | Freeze final fee → AWAITING_PAYMENT |
| 29 | POST | `/api/operator/requests/:id/recycling` | Operator | Record recycling |
| 30 | POST | `/api/operator/requests/:id/complete` | Operator | Mark COMPLETED |
| 31 | GET | `/api/admin/categories` | Admin | List categories |
| 32 | POST | `/api/admin/categories` | Admin | Create category |
| 33 | GET | `/api/admin/categories/:id` | Admin | Category detail |
| 34 | PATCH | `/api/admin/categories/:id` | Admin | Update category |
| 35 | DELETE | `/api/admin/categories/:id` | Admin | Delete unused category |
| 36 | GET | `/api/admin/areas` | Admin | List areas |
| 37 | POST | `/api/admin/areas` | Admin | Create area |
| 38 | GET | `/api/admin/areas/:id` | Admin | Area detail |
| 39 | PATCH | `/api/admin/areas/:id` | Admin | Update area |
| 40 | DELETE | `/api/admin/areas/:id` | Admin | Delete unused area |
| 41 | GET | `/api/admin/recycling-centers` | Admin | List centers (OD-01) |
| 42 | POST | `/api/admin/recycling-centers` | Admin | Create center (OD-01) |
| 43 | GET | `/api/admin/recycling-centers/:id` | Admin | Center detail (OD-01) |
| 44 | PATCH | `/api/admin/recycling-centers/:id` | Admin | Update center (OD-01) |
| 45 | DELETE | `/api/admin/recycling-centers/:id` | Admin | Delete unused center (OD-01) |
| 46 | GET | `/api/admin/operators` | Admin | List operators |
| 47 | POST | `/api/admin/operators` | Admin | Create operator account |
| 48 | GET | `/api/admin/operators/:id` | Admin | Operator detail |
| 49 | GET | `/api/admin/operators/:id/requests` | Admin | Operator assigned requests |
| 50 | PATCH | `/api/admin/operators/:id` | Admin | Update operator info |
| 51 | POST | `/api/admin/operators/:id/deactivate` | Admin | Deactivate operator |
| 52 | POST | `/api/admin/operators/:id/activate` | Admin | Activate operator |
| 53 | DELETE | `/api/admin/operators/:id` | Admin | Delete unused operator |
| 54 | GET | `/api/admin/requests` | Admin | All requests (advanced) |
| 55 | GET | `/api/admin/requests/:id` | Admin | Request detail |
| 56 | POST | `/api/admin/requests/:id/approve` | Admin | Approve + assign |
| 57 | POST | `/api/admin/requests/:id/reject` | Admin | Reject with reason (REQUESTED only) |
| 58 | POST | `/api/admin/requests/:id/reassign` | Admin | Reassign operator |
| 59 | POST | `/api/admin/requests/:id/cancel` | Admin | Cancel pre-collection (REQUESTED/APPROVED/SCHEDULED) |
| 60 | DELETE | `/api/admin/requests/:id` | Admin | Guarded delete |
| 61 | GET | `/api/admin/dashboard` | Admin | Admin stats/charts/analytics |
| 62 | POST | `/api/ai/chat` | Customer | Gemini assistant |

Better Auth endpoints (`/api/auth/*`, Next.js) are not redefined here: `sign-up/email`, `sign-in/email`, `sign-in/social`, callback, `sign-out`, `get-session`, `token`, `jwks`, plus admin-plugin endpoints (not called from the browser in our design). Internal Next.js identity-bridge endpoints are listed in §8.

---

## 4. Public, Profile, Notification & Upload Endpoints

### 1. `GET /api/health` — Public
- **Purpose:** liveness probe.
- **Response 200:** standard success envelope `{ success: true, data: { status: "ok", timestamp: "<ISO-8601 UTC>" } }`.
- **Errors:** 503 `INTERNAL_ERROR` if process unhealthy (only if DB check implemented optionally).

### 2. `GET /api/categories` — Public
- **Purpose:** active categories for navbar/home/services/waste-categories.
- **Response 200:** `PublicCategory[]` sorted by name ascending (only `isActive=true`).
- **Errors:** 500.

### 3. `GET /api/categories/:id` — Public
- **Purpose:** active category detail.
- **Params:** `id` ObjectId; malformed id, missing category, or inactive category → 404 `NOT_FOUND` (public reads do not distinguish these).
- **Response 200:** `PublicCategory`.
- **Errors:** 404.

### 4. `GET /api/service-areas` — Auth
- **Purpose:** active service areas for pickup form.
- **Response 200:** `PublicArea[]` sorted by name, city.
- **Errors:** 401/403.

### 5. `GET /api/recycling-centers` — Auth
- **Purpose:** active recycling centers for operator recycling form.
- **Response 200:** `PublicCenter[]` sorted by name (only active).
- **Errors:** 401/403.

### 6. `GET /api/profile` — Auth
- **Purpose:** own profile view.
- **Response 200:** `Profile`.
- **Errors:** 401/403.

### 7. `PATCH /api/profile` — Auth
- **Body:** `{ name?, phone?, image? }` — at least one field; unknown keys rejected. `image` must be an ImgBB URL (`https://i.ibb.co/...`) or `null` to remove; `phone` valid phone; `name` 2–100.
- **Response 200:** updated `Profile`.
- **Errors:** 400, 401, 403, 502 (`UPSTREAM_ERROR` if identity bridge fails).
- **Note (OD-04 resolved 2026-12-17):** `phone` may be absent for Google-created accounts at sign-up; it must be present and valid before submitting a pickup request (#14).

### 8. `GET /api/notifications` — Auth
- **Query:** `page`, `limit`, `unreadOnly` (boolean, default false), `sortOrder` (createdAt only; default desc).
- **Response 200:** `Notification[]` (own only) + `meta`.
- **Errors:** 400, 401.

### 9. `GET /api/notifications/unread-count` — Auth
- **Response 200:** `{ count }`.
- **Errors:** 401.

### 10. `PATCH /api/notifications/:id/read` — Auth
- **Purpose:** mark own notification read (idempotent).
- **Response 200:** updated `Notification`.
- **Errors:** 400 invalid id, 401, 403 (not owner), 404.

### 11. `POST /api/notifications/read-all` — Auth
- **Response 200:** `{ modifiedCount }`.
- **Errors:** 401.

### 12. `POST /api/uploads/image` — Auth (purpose-mapped)
- **Body:** `multipart/form-data`: `file` (single binary), `purpose` ∈ `category-image | profile-image | waste-image | collection-proof`.
- **Role rules:** `category-image` → Admin only; `waste-image` → Customer only; `collection-proof` → Operator only; `profile-image` → any authenticated role. Wrong role for purpose → 403 `FORBIDDEN`.
- **Validation:** single file; ≤ 5 MB (configurable); MIME + magic bytes JPEG/PNG/WebP; reject SVG/GIF/other → 415 `UNSUPPORTED_MEDIA_TYPE`; oversize → 413 `PAYLOAD_TOO_LARGE`; missing/invalid purpose → 400.
- **Response 201:** `{ url, imageId, purpose, format, width, height, bytes }` with `url` starting `https://i.ibb.co/`.
- **Errors:** 400, 401, 403, 413, 415, 502 `UPSTREAM_ERROR` (ImgBB failure).
- **Note:** Upload is a separate step; the returned `url` is submitted to the relevant create/update endpoint, which validates the ImgBB URL prefix (`INVALID_IMAGE_URL`).

---

## 5. Customer Endpoints

### 13. `GET /api/customer/dashboard` — Customer
- **Response 200:** `CustomerDashboard` (own data only).
- **Errors:** 401, 403.

### 14. `POST /api/customer/requests` — Customer
- **Body:**
```json
{
  "items": [
    { "categoryId": "…", "estimatedWeightKg": 10.5, "description": "Plastic bottles", "wasteImageUrl": "https://i.ibb.co/…" }
  ],
  "pickup": {
    "areaId": "…", "address": "House 10, Road 5, Dhanmondi",
    "preferredDate": "2026-12-20", "preferredTimeSlot": "MORNING_09_12",
    "instructions": "Call before arrival"
  }
}
```
- **Server behavior:** require the authenticated customer's authoritative profile `phone` to be present and valid before creating the request (OD-04 resolved; missing/invalid → 400 `VALIDATION_ERROR`, `details: [{ path: "profile.phone", message: "Complete your phone number in your profile before submitting a pickup request" }]`; no request created). Then validate all; require active category per item (unique), active area; snapshot name/price/area/customer (including non-null `customer.phone`); compute fees/currency; generate request number; status REQUESTED; paymentStatus UNPAID; history; notify admins.
- **Validation:** `items` 1–20; `estimatedWeightKg` >0 ≤100,000; `description` ≤500; `wasteImageUrl` ImgBB or omitted; `address` 10–300; `preferredDate` valid `YYYY-MM-DD` ≥ today (UTC date); `preferredTimeSlot` in `TIME_SLOTS`; `instructions` ≤500; no extra fields; customer profile `phone` present and valid.
- **Response 201:** `RequestDetail`.
- **Errors:** 400 `VALIDATION_ERROR` (field details, including missing/invalid profile phone with path `profile.phone`), 401, 403, 404 if category/area id not found (message "Category not found/active"/"Area not found/active" — 400 might be friendlier; spec: **400 `VALIDATION_ERROR` with details** when referenced category/area is missing or inactive to avoid leaking admin resources), 500.

### 15. `GET /api/customer/requests` — Customer
- **Query:** `page`, `limit`, `search` (request number contains), `status` (enum), `sortBy` ∈ `createdAt|preferredDate` (default `createdAt`), `sortOrder` (default `desc`).
- **Response 200:** `RequestSummary[]` (own) + `meta`.
- **Errors:** 400, 401.

### 16. `GET /api/customer/requests/:id` — Customer
- **Response 200:** `RequestDetail` (own).
- **Errors:** 401, 403 (exists, other owner), 404.

### 17. `POST /api/customer/requests/:id/cancel` — Customer
- **Body:** `{ reason? }` (≤300; optional; strict).
- **Preconditions:** own; `status ∈ {REQUESTED, APPROVED, SCHEDULED}` (OD-05 resolved).
- **Response 200:** updated `RequestDetail`.
- **Errors:** 400, 401, 403, 404, 409 `INVALID_STATE`.

### 18. `GET /api/customer/payments` — Customer
- **Query:** `page`, `limit`, `search` (requestNumber or transactionId contains), `status` ∈ `PENDING|PAID|FAILED`, `sortBy` ∈ `createdAt|paidAt|amountMinor` (default `createdAt`), `sortOrder` (default `desc`).
- **Response 200:** `PaymentSummary[]` (own) + `meta`.
- **Errors:** 400, 401.

### 19. `GET /api/customer/payments/:id` — Customer
- **Response 200:** `PaymentDetail` (own).
- **Errors:** 401, 403, 404.

### 20. `POST /api/payments/checkout` — Customer
- **Body:** `{ requestId }`.
- **Behavior:** see `WORKFLOW.md §6.2` (reuse open session; create Stripe Checkout Session server-side; persist PENDING attempt; set request paymentStatus PENDING).
- **Response 201:** `{ checkoutUrl, sessionId, reused: false }`; if an open session was reused: **200** `{ checkoutUrl, sessionId, reused: true }`.
- **Errors:** 400, 401, 403 (not owner), 404, 409 `INVALID_STATE` (status not AWAITING_PAYMENT or no fee), 409 `ALREADY_PAID`, 502 `UPSTREAM_ERROR` (Stripe create/retrieve failed).
- **Never accepts amount/currency.**

### 21. `POST /api/payments/verify` — Customer
- **Body:** `{ sessionId }` (`cs_...`).
- **Behavior:** retrieves session from Stripe, verifies metadata/amount/currency; reconciles success (also retrieve/verify PaymentIntent) or failure (expired); see `WORKFLOW.md §6.4`.
- **Response 200:** `{ requestId, requestStatus, paymentStatus, payment: PaymentSummary | null }`.
- **Errors:** 400 `INVALID_SESSION_ID`/validation, 401, 403 (payment belongs to another customer), 404 (unknown session), 409 `PAYMENT_MISMATCH` (verified gateway data conflicts), 502 `UPSTREAM_ERROR` (Stripe retrieval failed).

### 22. `POST /api/payments/webhook` — Stripe signature (Public route)
- **Body:** raw JSON Stripe event; header `Stripe-Signature`.
- **Behavior:** verify signature; dedupe event; reconcile supported events (`checkout.session.completed` paid-only, `checkout.session.async_payment_succeeded`, `async_payment_failed`, `expired`); see `WORKFLOW.md §6.5–6.7`.
- **Response 200:** `{ received: true }` for processed/ignored/duplicate events.
- **Errors:** 400 `WEBHOOK_SIGNATURE_INVALID` (invalid signature/payload); 500 on unexpected processing failure so Stripe retries. No auth token. Not rate-limited aggressively (or separate high limit).

---

## 6. Operator Endpoints (all require role `operator`; own-assigned ownership enforced)

### 23. `GET /api/operator/dashboard` — Operator
- **Response 200:** `OperatorDashboard` scoped to `operatorId = me`.
- **Errors:** 401, 403.

### 24. `GET /api/operator/requests` — Operator
- **Scope:** `operatorId = me`.
- **Query:** `page`, `limit`, `search` (requestNumber or customer.name contains), `status` (enum), `sortBy` ∈ `createdAt|preferredDate|pickup.preferredDate|status` (implement `createdAt|preferredDate|requestNumber`; default `createdAt`), `sortOrder`.
- **Response 200:** `RequestSummary[]` + `meta`.
- **Errors:** 400, 401, 403.

### 25. `GET /api/operator/requests/:id` — Operator
- **Response 200:** `RequestDetail` (must have `operatorId = me`).
- **Errors:** 401, 403 (assigned to another operator or unassigned), 404.

### 26. `POST /api/operator/requests/:id/schedule` — Operator
- **Body:** `{ scheduledDate: "YYYY-MM-DD", timeSlot: "MORNING_09_12" }`.
- **Preconditions:** own assigned; status `APPROVED` (→ `SCHEDULED`) or `SCHEDULED` (reschedule, status unchanged); date ≥ today; `timeSlot` in enum.
- **Response 200:** updated `RequestDetail`.
- **Errors:** 400, 401, 403, 404, 409 `INVALID_STATE`.

### 27. `POST /api/operator/requests/:id/collection` — Operator
- **Body:**
```json
{
  "collectedAt": "2026-12-21",
  "notes": "Collected from front gate",
  "proofImageUrl": "https://i.ibb.co/…",
  "items": [{ "itemId": "…", "actualWeightKg": 12.4 }]
}
```
- **Preconditions:** own assigned; status `SCHEDULED`; `items` covers every request item exactly once; `actualWeightKg` finite >0 ≤100,000; `collectedAt` valid date ≤ today; optional notes ≤500; optional proofImageUrl ImgBB.
- **Server computes:** `actualFeeMinor` per item, totals, draft `finalFeeMinor`; saves `collection`; status `COLLECTED`; history; notification.
- **Response 200:** updated `RequestDetail` (shows computed draft `finalFeeMinor`).
- **Errors:** 400, 401, 403, 404, 409 `INVALID_STATE`.

### 28. `POST /api/operator/requests/:id/confirm-fee` — Operator
- **Body:** `{}` (must be empty; any fields → 400).
- **Preconditions:** own assigned; status `COLLECTED`.
- **Server behavior:** recompute final fee from saved unit prices × actual weights; save `finalFeeMinor`, `finalFeeConfirmedAt`; status `AWAITING_PAYMENT`; history; notify customer.
- **Response 200:** updated `RequestDetail`.
- **Errors:** 400, 401, 403, 404, 409 `INVALID_STATE`.

### 29. `POST /api/operator/requests/:id/recycling` — Operator
- **Body:**
```json
{
  "items": [{
    "itemId": "…", "recyclableWeightKg": 15, "nonRecyclableWeightKg": 5,
    "recyclingCenterId": "…", "notes": "Baled and sent for shredding"
  }]
}
```
- **Preconditions:** own assigned; status `PAID`; request not `COMPLETED` (i.e., only PAID); `items` 1..N unique valid request item ids (partial processing of remaining items allowed, OD-11); per item sum validation ±0.001 kg; center active if provided; notes ≤500.
- **Response 200:** `{ request: RequestDetail, allProcessed: boolean }` (recycling summary + totals updated; submitted items `PROCESSED`).
- **Errors:** 400 (`VALIDATION_ERROR` incl. sum message), 401, 403, 404, 409 `INVALID_STATE` (not PAID/already completed).

### 30. `POST /api/operator/requests/:id/complete` — Operator
- **Body:** `{}` (empty).
- **Preconditions:** own assigned; status `PAID`; all items recycling `PROCESSED`.
- **Response 200:** updated `RequestDetail` (`status=COMPLETED`).
- **Errors:** 400, 401, 403, 404, 409 `INVALID_STATE` (message lists pending categories).

---

## 7. Admin Endpoints (all require role `admin`)

### 7.1 Categories (31–35)

#### 31. `GET /api/admin/categories`
- **Query:** `page`, `limit`, `search` (name/description contains), `isActive` (boolean), `sortBy` ∈ `name|pricePerKgMinor|createdAt` (default `createdAt`), `sortOrder` (default `desc`).
- **Response 200:** `AdminCategory[]` + `meta`.
- **Errors:** 400, 401, 403.

#### 32. `POST /api/admin/categories`
- **Body:** `{ name, description, acceptedExamples: string[], imageUrl, imageId?, pricePerKgMinor, isActive? }`.
- **Validation:** per SRS §5; imageUrl must be an ImgBB URL; name unique (case-insensitive) → 409 `DUPLICATE_RESOURCE`.
- **Response 201:** `AdminCategory`.
- **Errors:** 400, 401, 403, 409.

#### 33. `GET /api/admin/categories/:id`
- **Response 200:** `AdminCategory` + `usageCount` (number of requests referencing category).
- **Errors:** 400 invalid id, 401, 403, 404.

#### 34. `PATCH /api/admin/categories/:id`
- **Body:** partial `{ name?, description?, acceptedExamples?, imageUrl?, imageId?, pricePerKgMinor?, isActive? }`, at least one field, strict.
- **Behavior:** updates category; price/name changes do not modify existing requests (snapshots). Unique name conflict → 409.
- **Response 200:** `AdminCategory`.
- **Errors:** 400, 401, 403, 404, 409 `DUPLICATE_RESOURCE`.

#### 35. `DELETE /api/admin/categories/:id`
- **Preconditions:** unreferenced by any `collectionrequests.items.categoryId`.
- **Response 204.**
- **Errors:** 400, 401, 403, 404, 409 `CATEGORY_IN_USE` (message suggests deactivate).

### 7.2 Service Areas (36–40)

#### 36. `GET /api/admin/areas`
- **Query:** `page`, `limit`, `search` (name/city/description), `isActive`, `sortBy` ∈ `name|city|createdAt` (default `createdAt`), `sortOrder`.
- **Response 200:** `AdminArea[]` + `meta`.

#### 37. `POST /api/admin/areas`
- **Body:** `{ name, city, description?, isActive? }`.
- **Validation:** name/city 2–80, description ≤500; unique name+city case-insensitive → 409.
- **Response 201:** `AdminArea`.

#### 38. `GET /api/admin/areas/:id`
- **Response 200:** `AdminArea` + `usageCount`.

#### 39. `PATCH /api/admin/areas/:id`
- **Body:** partial `{ name?, city?, description?, isActive? }` ≥1 field strict.
- **Response 200:** `AdminArea`.

#### 40. `DELETE /api/admin/areas/:id`
- **Preconditions:** unreferenced by any request `pickup.areaId`.
- **Response 204.**
- **Errors:** 409 `AREA_IN_USE`.

(All have standard 400/401/403/404 errors.)

### 7.3 Recycling Centers (41–45) — OD-01 resolved

#### 41. `GET /api/admin/recycling-centers`
- **Query:** `page`, `limit`, `search`, `isActive`, `sortBy` ∈ `name|createdAt`, `sortOrder`.
- **Response 200:** `AdminCenter[]` + `meta`.

#### 42. `POST /api/admin/recycling-centers`
- **Body:** `{ name, city?, address?, description?, isActive? }`; name unique case-insensitive.
- **Response 201:** `AdminCenter`.

#### 43. `GET /api/admin/recycling-centers/:id` — `AdminCenter` + `usageCount`.

#### 44. `PATCH /api/admin/recycling-centers/:id` — partial update; response `AdminCenter`.

#### 45. `DELETE /api/admin/recycling-centers/:id` — 204 if unreferenced; 409 `CENTER_IN_USE`; else errors as above.

### 7.4 Operators (46–53)

#### 46. `GET /api/admin/operators`
- **Query:** `page`, `limit`, `search` (name/email/phone), `status` ∈ `active|inactive` (maps `banned`), `sortBy` ∈ `name|createdAt`, `sortOrder`.
- **Response 200:** `OperatorSummary[]` + `meta` (only `role="operator"` users; stats aggregated from requests).
- **Errors:** 400, 401, 403.

#### 47. `POST /api/admin/operators`
- **Body:** `{ name, email, phone, password }` (temporary password).
- **Validation:** name 2–100; email valid unique (→ 409 `EMAIL_TAKEN`); phone pattern; password 8–128.
- **Behavior:** Express calls internal identity bridge to create Better Auth user with `role: "operator"`; returns created operator. Creates an `ACCOUNT_CREATED` notification for the new operator (login email only; never the temporary password; best-effort per notification rules).
- **Response 201:** `OperatorDetail` (recentRequests empty).
- **Errors:** 400, 401, 403, 409 `EMAIL_TAKEN`, 502 `UPSTREAM_ERROR`.

#### 48. `GET /api/admin/operators/:id`
- **Preconditions:** target user exists and role `operator`; missing user or a user with another role → 404 `NOT_FOUND` (keeps the operator resource scoped to role `operator`).
- **Response 200:** `OperatorDetail` (profile, isActive, stats, recentRequests 5).
- **Errors:** 400, 401, 403, 404.

#### 49. `GET /api/admin/operators/:id/requests`
- **Purpose:** view assigned collection requests for an operator.
- **Query:** same as admin requests list: `page`, `limit`, `search`, `status`, `paymentStatus?`, `sortBy`, `sortOrder`; implicitly filtered `operatorId=:id`.
- **Response 200:** `RequestSummary[]` + `meta`.
- **Errors:** 400, 401, 403, 404 (operator not found).

#### 50. `PATCH /api/admin/operators/:id`
- **Body:** `{ name?, phone?, image? }` ≥1 field strict (no email/role/password/banned).
- **Response 200:** `OperatorDetail`.
- **Errors:** 400, 401, 403, 404, 502.

#### 51. `POST /api/admin/operators/:id/deactivate`
- **Body:** `{}` empty.
- **Behavior:** sets `banned=true`, `banReason="Deactivated by admin"`, `banExpires=null`; deletes all sessions for user (immediate revocation). Idempotent if already inactive.
- **Response 200:** `OperatorDetail` (`isActive:false`).
- **Errors:** 400, 401, 403, 404, 502.

#### 52. `POST /api/admin/operators/:id/activate`
- **Body:** `{}` empty.
- **Behavior:** clears ban fields. Idempotent.
- **Response 200:** `OperatorDetail` (`isActive:true`).
- **Errors:** 400, 401, 403, 404, 502.

#### 53. `DELETE /api/admin/operators/:id`
- **Preconditions:** operator role; no request references `operatorId = :id`; target not self (role prevents admin self anyway).
- **Behavior:** Express checks unused, then calls identity bridge deleteUser (removes user, sessions, accounts).
- **Response 204.**
- **Errors:** 400, 401, 403, 404, 409 `OPERATOR_IN_USE`, 502.

### 7.5 Collection Requests (54–60)

All actions return the updated `RequestDetail` (HTTP 200) unless noted; transitions are atomic conditional updates (WORKFLOW.md §3) and append `statusHistory`. On status conflict the response is 409 `INVALID_STATE`.

#### 54. `GET /api/admin/requests`
- **Query:** `page`, `limit` (1–100, default 10), `search` (case-insensitive contains on `requestNumber` or `customer.name`; escaped regex; ≤100 chars), `status` (request status enum), `paymentStatus` (`UNPAID|PENDING|PAID|FAILED`), `operatorId` (ObjectId; matches assigned operator), `sortBy` ∈ `createdAt|preferredDate|updatedAt|requestNumber` (default `createdAt`), `sortOrder` ∈ `asc|desc` (default `desc`).
- **Response 200:** `RequestSummary[]` + `meta`.
- **Errors:** 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN`.

#### 55. `GET /api/admin/requests/:id`
- **Response 200:** full `RequestDetail` including customer snapshot, items, collection, operator info, `payments` summary list, rejection, cancellation, `statusHistory`, `recyclingSummary`.
- **Errors:** 400 `VALIDATION_ERROR` (invalid ObjectId), 401, 403, 404 `NOT_FOUND`.

#### 56. `POST /api/admin/requests/:id/approve`
- **Body:** `{ operatorId }` (strict; ObjectId string).
- **Preconditions:** request exists; current status `REQUESTED`; operator exists in Better Auth `user` with `role="operator"` and is active (`!(banned && (banExpires == null || banExpires > now))`).
- **Behavior (T2):** atomically sets `status=APPROVED`, `operatorId`, `operatorName` snapshot (from `user.name`), appends `statusHistory` (`byRole:"admin"`); notifications: customer `REQUEST_APPROVED`, assigned operator `OPERATOR_ASSIGNED` (best-effort).
- **Response 200:** `RequestDetail`.
- **Errors:** 400 `VALIDATION_ERROR` / `INVALID_OPERATOR` (missing, wrong role, inactive), 401, 403, 404 `NOT_FOUND` (request), 409 `INVALID_STATE`.

#### 57. `POST /api/admin/requests/:id/reject`
- **Body:** `{ reason }` (required, string, 3–500 chars; trimmed non-empty).
- **Preconditions:** current status **`REQUESTED` only** (OD-05 resolved 2026-12-17). Any other status, including `APPROVED`, `SCHEDULED`, or `COLLECTED`/later → 409 `INVALID_STATE` (after approval, Admin uses cancel #59 instead).
- **Behavior (T3):** atomically sets `status=REJECTED`, `rejection = { reason, at, by }`, appends `statusHistory`; notifications: customer `REQUEST_REJECTED` (message includes reason). No operator is assigned in `REQUESTED`, so no operator notification applies.
- **Response 200:** `RequestDetail`.
- **Errors:** 400 `VALIDATION_ERROR`, 401, 403, 404, 409 `INVALID_STATE`.

#### 58. `POST /api/admin/requests/:id/reassign`
- **Body:** `{ operatorId }` (strict; ObjectId string).
- **Preconditions:** current status ∈ `{APPROVED, SCHEDULED}`; new operator exists, `role="operator"`, active, and is different from the currently assigned operator.
- **Behavior (T5):** updates `operatorId`/`operatorName`, appends `statusHistory` entry (`byRole:"admin"`, note "Reassigned"); status is unchanged (`APPROVED` stays `APPROVED`, `SCHEDULED` stays `SCHEDULED`). Notifications: new operator `OPERATOR_ASSIGNED`, old operator `REQUEST_REASSIGNED`, customer `REQUEST_REASSIGNED` with new operator name.
- **Response 200:** `RequestDetail`.
- **Errors:** 400 `VALIDATION_ERROR` / `INVALID_OPERATOR` (missing, wrong role, inactive, or same operator), 401, 403, 404, 409 `INVALID_STATE`.

#### 59. `POST /api/admin/requests/:id/cancel`
- **Body:** `{ reason? }` (optional string ≤500 chars; strict).
- **Preconditions:** current status ∈ `{REQUESTED, APPROVED, SCHEDULED}` (pre-collection; OD-05 resolved).
- **Behavior (T4):** atomically sets `status=CANCELLED`, `cancellation = { reason?, at, by, byRole:"admin" }`, appends `statusHistory`; notifications: customer `REQUEST_CANCELLED`, assigned operator (if any) `REQUEST_CANCELLED`, all active admins `REQUEST_CANCELLED` (excluding acting admin).
- **Response 200:** `RequestDetail`.
- **Errors:** 400 `VALIDATION_ERROR`, 401, 403, 404, 409 `INVALID_STATE`.

#### 60. `DELETE /api/admin/requests/:id`
- **Preconditions:** request exists; **no collection record** (no `collection.collectedAt`, no item `actualWeightKg`, and status not in `{COLLECTED, AWAITING_PAYMENT, PAID, COMPLETED}`) and **no payment documents** of any status (including `FAILED`) referencing the request.
- **Behavior (T12):** hard-deletes the request document. Related notifications are retained (or safely orphaned by `requestId`); no cascade to auth or catalogue. UI confirms via dialog.
- **Response 204** (no body).
- **Errors:** 400, 401, 403, 404, 409 `REQUEST_HAS_RECORDS` (message suggests cancel/reject instead).

### 7.6 Admin Dashboard (61)

#### 61. `GET /api/admin/dashboard`
- **Response 200:** `AdminDashboard` (see §2.10); all card/chart metrics computed live from MongoDB aggregation pipelines per `WORKFLOW.md §9.3`; monthly series cover the last 12 UTC months with zero-fill.
- **Errors:** 401, 403, 500.

### 7.7 AI Assistant (62)

#### 62. `POST /api/ai/chat` — Customer (OD-10)
- **Body:**
```json
{ "messages": [ { "role": "user", "content": "How do I recycle plastic bottles?" } ] }
```
- **Validation (strict):** `messages` array length 1–12; each item `{ role: "user" | "assistant", content: string }` with no extra keys; last message role must be `user`; each content 1–2000 chars after trim; total content length ≤8000 chars. Conversation history is supplied by the browser and kept in memory only; the server stores nothing.
- **Server behavior:** prepend the fixed system instruction from `ARCHITECTURE.md §10.2`; map `user`→Gemini `user` and `assistant`→Gemini `model`; call Gemini with the server-only key, bounded output tokens, low temperature, and a 20 s timeout; no tools/function calling and no database access; return the model's text reply.
- **Rate limit:** per authenticated user (proposed 20 requests / 5 minutes; configurable). Exceeded → 429 `RATE_LIMITED`.
- **Response 200:** `{ "reply": "…" }` (plain text; UI renders as text, never HTML).
- **Errors:** 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN` / `ACCOUNT_DISABLED`, 429 `RATE_LIMITED`, 502 `AI_UPSTREAM_ERROR` (Gemini error or empty/blocked response), 503 `AI_NOT_CONFIGURED` (missing `GEMINI_API_KEY`), 504 `AI_TIMEOUT`, 500 `INTERNAL_ERROR`.

---

## 8. Internal Identity Bridge (Next.js, server-to-server only)

Mounted in `apps/web` under `/api/internal/identity/*`; **not** part of the Express API and never called from the browser. Required header: `x-internal-secret` equal to `INTERNAL_API_SECRET` (timing-safe compare; if the env var is unset the routes return 503/401 and refuse all calls). Requests use JSON with strict schemas; no cookies are used. Express authenticates/authorizes the original user first and is the **only** caller.

| # | Method | Path (web origin) | Body | Behavior | Success |
|---|---|---|---|---|---|
| I1 | POST | `/api/internal/identity/users` | `{ name, email, phone, password, role: "operator" }` | Creates Better Auth user via trusted server-side `auth.api.createUser`; hashes password, enforces email uniqueness. `role` restricted to `"operator"` on the HTTP route (admin creation happens only in the bootstrap script via the same service). Duplicate email → 409 `EMAIL_TAKEN`. | 201 `BridgeUser` |
| I2 | PATCH | `/api/internal/identity/users/:id/profile` | `{ name?, phone?, image? }` (≥1 field; strict) | Updates only whitelisted Better Auth `user` fields; never email/role/password/banned. | 200 `BridgeUser` |
| I3 | POST | `/api/internal/identity/users/:id/deactivate` | `{}` | Target must have `role="operator"`; sets `banned=true`, `banReason="Deactivated by admin"`, `banExpires=null`; deletes all `session` rows for the user. Idempotent. | 200 `BridgeUser` |
| I4 | POST | `/api/internal/identity/users/:id/activate` | `{}` | Target must have `role="operator"`; sets `banned=false`, clears `banReason`/`banExpires`. Idempotent. | 200 `BridgeUser` |
| I5 | DELETE | `/api/internal/identity/users/:id` | — | Target must have `role="operator"`; deletes Better Auth `user`, `session`, and `account` rows for that user. Express performs the unused check before calling. | 204 |

`BridgeUser` = `{ id, name, email, phone, image, role, banned, banExpires, createdAt, updatedAt }` (no password hashes or account rows).
- **Errors:** 400 `VALIDATION_ERROR`, 401 `UNAUTHORIZED` (missing/invalid secret), 404 `NOT_FOUND`, 409 `EMAIL_TAKEN` / `ROLE_NOT_ALLOWED`, 500 `INTERNAL_ERROR`. Express maps network/timeout/non-2xx upstream failures to 502 `UPSTREAM_ERROR` (except 409 `EMAIL_TAKEN`, 404 `NOT_FOUND`, 400 `VALIDATION_ERROR` passed through).
- **Bootstrap:** `apps/web/scripts/bootstrap-admin.ts` invokes `IdentityAdminService.createUser` in-process with `role:"admin"` from env (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, optional `ADMIN_PHONE`); no HTTP endpoint creates admins.

---

## 9. Authorization Summary Matrix

| Resource / action | Public | Customer | Operator | Admin |
|---|---|---|---|---|
| Health, active categories (2–3), auth endpoints | ✔ | ✔ | ✔ | ✔ |
| Active service areas / recycling centers (4–5) | — | ✔ | ✔ | ✔ |
| Own profile, notifications, profile-image upload | — | ✔ own | ✔ own | ✔ own |
| Customer dashboard, own requests (create/list/detail/cancel), own payments (list/detail/checkout/verify) | — | ✔ own | — | — |
| Waste-image upload; AI chat | — | ✔ | — (OD-10) | — (OD-10) |
| Operator dashboard, assigned requests (list/detail/schedule/collection/confirm-fee/recycling/complete), collection-proof upload | — | — | ✔ assigned only | — |
| Admin categories/areas/recycling centers CRUD + category-image upload | — | — | — | ✔ |
| Admin operators list/create/detail/requests/update/activate/deactivate/delete | — | — | — | ✔ |
| Admin requests list/detail/approve/reject/reassign/cancel/delete, admin dashboard | — | — | — | ✔ |
| Stripe webhook | Stripe signature only | — | — | — |
| Internal identity bridge | Internal secret only | — | — | — |

## 10. Cross-Cutting Contract Notes

- **Error precedence:** 401 authentication → 403 banned/wrong role → 400 validation/malformed ids → 404 missing → 403 wrong owner (for existing owned resources) → 409 state/business conflict. Services enforce ownership before revealing whether another user's resource exists only where feasible; missing resources return 404.
- **Idempotency:** `PATCH`/`POST` action endpoints are not idempotent by request key; state-machine guards make repeated transitions return 409 (except activate/deactivate which are idempotent). Payment reconciliation and webhook processing are idempotent per `WORKFLOW.md §6`.
- **Timestamps:** all server-generated timestamps are UTC ISO-8601; client-supplied timestamps are ignored/rejected.
- **No client-supplied amounts:** no endpoint accepts fee, total, price, currency, status, role, or `paymentStatus` from untrusted roles; strict schemas reject unknown fields.

<!-- END -->
# Workflow & Business Logic Specification

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT)
**Version:** 1.1 (2026-12-17)

This document is the single source of truth for lifecycle states, transitions, fee math, validation, notifications, and dashboard metric definitions. Implementation and tests must match it.

---

## 1. Actors & Responsibility Matrix

| Step | Customer | Operator (assigned) | Admin | System |
|---|---|---|---|---|
| Submit request | ✔ (create) | — | — | Validate, snapshot, compute estimate, number, notify admins |
| Approve & assign | — | — | ✔ | Set `APPROVED`, notify customer + operator |
| Reject | — | — | ✔ (reason required; `REQUESTED` only, OD-05) | Set `REJECTED`, notify customer |
| Reassign operator | — | — | ✔ before collection | Update operator, notify |
| Cancel | ✔ only pre-collection (`REQUESTED`/`APPROVED`/`SCHEDULED`, OD-05) | — | ✔ pre-collection (`REQUESTED`/`APPROVED`/`SCHEDULED`, OD-05) | Set `CANCELLED`, notify |
| Schedule pickup | — | ✔ own assigned | — | Set `SCHEDULED`, notify customer |
| Record collection | — | ✔ own assigned | — | Save actual weights, compute draft final fee, set `COLLECTED`, notify |
| Confirm final fee | — | ✔ own assigned | — | Freeze final fee, set `AWAITING_PAYMENT`, notify customer |
| Pay | ✔ own request | — | — | Create Stripe session, set payment `PENDING` |
| Verify payment | — | — | — | Verify with Stripe, reconcile (idempotent), set request+payment `PAID` |
| Record recycling | — | ✔ own assigned, paid | — | Validate sum; set item `PROCESSED`; totals |
| Complete | — | ✔ own assigned | — | Set `COMPLETED` if all processed, notify |

Ownership is enforced before every action. No role may perform another role's action, even if a UI bug allows the request.

---

## 2. Status Registries (strict values)

### 2.1 Request status (`collectionrequests.status`)

| Status | Meaning | Terminal? |
|---|---|---|
| `REQUESTED` | Customer submitted request; awaiting Admin review | No |
| `APPROVED` | Admin approved and assigned an Operator | No |
| `SCHEDULED` | Operator confirmed pickup schedule | No |
| `COLLECTED` | Operator recorded actual weights; fee computed draft | No |
| `AWAITING_PAYMENT` | Operator confirmed final fee; Customer must pay | No |
| `PAID` | Payment verified via Stripe | No |
| `COMPLETED` | Recycling finished for all categories | Yes |
| `REJECTED` | Admin rejected with reason (allowed only from `REQUESTED`) | Yes |
| `CANCELLED` | Customer or Admin cancelled before collection (`REQUESTED`, `APPROVED`, `SCHEDULED`) | Yes |

Normal chain: `REQUESTED → APPROVED → SCHEDULED → COLLECTED → AWAITING_PAYMENT → PAID → COMPLETED`.

### 2.2 Payment status on request (`collectionrequests.paymentStatus`)

| Status | Meaning |
|---|---|
| `UNPAID` | No payment attempt yet (initial value; remains through REQUESTED…AWAITING_PAYMENT until checkout) |
| `PENDING` | A Checkout Session is open / awaiting Stripe confirmation |
| `PAID` | Verified successful payment (irreversible) |
| `FAILED` | Latest attempt failed, was cancelled/expired/superseded; retry allowed |

Payment status is independent of request status. Examples: `AWAITING_PAYMENT + UNPAID`, `AWAITING_PAYMENT + PENDING`, `AWAITING_PAYMENT + FAILED`, `PAID + PAID`, `COMPLETED + PAID`.

### 2.3 Payment transaction status (`payments.status`)

| Status | Meaning |
|---|---|
| `PENDING` | Attempt created; Checkout Session open |
| `PAID` | Verified success |
| `FAILED` | Attempt failed / cancelled / expired / superseded; `failureReason` explains |

Transactions reuse the payment-status vocabulary subset; `UNPAID` is never stored on a transaction. Cancelled-by-user and expired sessions are stored as `FAILED` with descriptive `failureReason` (AD-09).

### 2.4 Recycling processing status (`items[].recycling.status`)

Only `PENDING` (default) and `PROCESSED`.

### 2.5 Color/UI badge mapping (recommendation for consistent UI)

`REQUESTED` amber · `APPROVED` blue · `SCHEDULED` indigo · `COLLECTED` cyan · `AWAITING_PAYMENT` orange · `PAID` teal · `COMPLETED` green · `REJECTED` red · `CANCELLED` gray. Payment: `UNPAID` gray, `PENDING` amber, `PAID` green, `FAILED` red.

---

## 3. Request State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Customer submits request
    REQUESTED --> APPROVED: Admin approves + assigns operator
    REQUESTED --> REJECTED: Admin rejects (reason, REQUESTED only)
    REQUESTED --> CANCELLED: Customer/Admin cancels
    APPROVED --> SCHEDULED: Assigned operator confirms schedule
    APPROVED --> APPROVED: Admin reassigns operator
    APPROVED --> CANCELLED: Customer/Admin cancels
    SCHEDULED --> SCHEDULED: Operator reschedules / Admin reassigns
    SCHEDULED --> COLLECTED: Operator records collection
    SCHEDULED --> CANCELLED: Customer/Admin cancels
    COLLECTED --> AWAITING_PAYMENT: Operator confirms final fee
    AWAITING_PAYMENT --> PAID: Verified Stripe payment
    PAID --> COMPLETED: Operator completes after all recycling PROCESSED
    REJECTED --> [*]
    CANCELLED --> [*]
    COMPLETED --> [*]
```

### 3.1 Transition table

Every transition MUST be implemented as an atomic conditional update (`findOneAndUpdate` with expected current status/ownership in the filter) and record `statusHistory`. If the filter does not match → 409 `INVALID_STATE` (or 403 if ownership fails first).

| # | From → To | Actor | Trigger / Endpoint | Preconditions & Validations | Side Effects |
|---|---|---|---|---|---|
| T1 | (none) → `REQUESTED` | Customer | `POST /api/customer/requests` | Active categories, active area, valid items/pickup; customer profile has a valid phone (OD-04; else 400 `VALIDATION_ERROR`, details path `profile.phone`); server computes prices/fees | `requestNumber`, snapshots, `paymentStatus=UNPAID`, history, notify admins `NEW_REQUEST` |
| T2 | `REQUESTED` → `APPROVED` | Admin | `POST /api/admin/requests/:id/approve` body `{operatorId}` | Operator exists, role operator, active (not banned) | Set operatorId/operatorName, history; notify customer `REQUEST_APPROVED`, operator `OPERATOR_ASSIGNED` |
| T3 | `REQUESTED` → `REJECTED` | Admin | `POST /api/admin/requests/:id/reject` body `{reason}` | Current status `REQUESTED` only (any other status → 409 `INVALID_STATE`); `reason` 3–500 chars | Set rejection {reason, at, by}; history; notify customer `REQUEST_REJECTED` (no operator is assigned in `REQUESTED`, so no operator notification) |
| T4 | `REQUESTED`/`APPROVED`/`SCHEDULED` → `CANCELLED` | Customer (own) or Admin | Customer `POST /api/customer/requests/:id/cancel`; Admin `POST /api/admin/requests/:id/cancel` | Optional reason ≤300 (customer) / ≤500 (admin); not collected; current status in the three allowed statuses (OD-05) | Set cancellation {reason?, at, by, byRole}; history; notify customer (if admin cancelled), admins + assigned operator |
| T5 | `APPROVED` → `APPROVED`; `SCHEDULED` → `SCHEDULED` (status unchanged) | Admin | `POST /api/admin/requests/:id/reassign` body `{operatorId}` | New operator active role operator and different from current | Update operatorId/operatorName; history entry "REASSIGNED"; notify new operator `OPERATOR_ASSIGNED`, old operator `REQUEST_REASSIGNED`, customer `REQUEST_REASSIGNED` (message includes new operator name) |
| T6 | `APPROVED` → `SCHEDULED`; `SCHEDULED` → `SCHEDULED` (reschedule) | Assigned Operator | `POST /api/operator/requests/:id/schedule` body `{scheduledDate, timeSlot}` | Date ≥ today; valid slot; own assigned | Save `schedule`; if first time set status `SCHEDULED` + history; if reschedule update schedule + history note; notify customer `PICKUP_SCHEDULED` |
| T7 | `SCHEDULED` → `COLLECTED` | Assigned Operator | `POST /api/operator/requests/:id/collection` | Own assigned; all items exactly once; actualWeight > 0 ≤100,000; collectedAt ≤ today; proof URL valid if present | Save item actual weights + actualFeeMinor + totals, `collection` info; compute draft `finalFeeMinor`; set `COLLECTED`; history; notify customer `WASTE_COLLECTED` |
| T8 | `COLLECTED` → `AWAITING_PAYMENT` | Assigned Operator | `POST /api/operator/requests/:id/confirm-fee` (empty body) | Own assigned; recompute fee server-side | Save `finalFeeMinor`, `finalFeeConfirmedAt`; set `AWAITING_PAYMENT`; history; notify customer `PAYMENT_DUE` |
| T9 | `AWAITING_PAYMENT` → `PAID` | System (verified Stripe) | Webhook reconciliation or `POST /api/payments/verify` | Verified paid session/Intent; amount+currency+request match; no existing PAID payment | Payment → `PAID`; request `status=PAID`, `paymentStatus=PAID`; history; notify customer `PAYMENT_COMPLETED` |
| T10 | `PAID` → `COMPLETED` | Assigned Operator | `POST /api/operator/requests/:id/complete` | Own assigned; all items recycling `PROCESSED` | Set `COMPLETED`, `completedAt`; history; notify customer with two notifications: `RECYCLING_COMPLETED` and `REQUEST_COMPLETED` |
| T11 | `PAID` → `PAID` (recycling record) | Assigned Operator | `POST /api/operator/requests/:id/recycling` | Own assigned; request `PAID`; item sum validation; center active if present | Item `recycling` fields, status `PROCESSED`; `recyclingTotals`; history entry "RECYCLING_RECORDED" (status unchanged) |
| T12 | any request → deleted | Admin | `DELETE /api/admin/requests/:id` | No collection record and no payment documents exist | Hard delete; 204 |

Notes:
- T3 (Admin reject) is allowed only from `REQUESTED`; T4 (Customer/Admin cancel) is allowed only in `REQUESTED`, `APPROVED`, `SCHEDULED` (OD-05 resolved 2026-12-17). In any other status those actions return 409 `INVALID_STATE`; approve and reject both target `REQUESTED` atomically, so concurrent attempts produce exactly one transition.
- `cancellation`/`rejection` do not involve payments because payment only begins after collection.
- Editing request/category/price is never possible after creation; only the listed transitions are allowed.

---

## 4. Cancellation, Rejection, Reassignment Rules

| Rule | Customer cancel | Admin cancel | Admin reject | Admin reassign |
|---|---|---|---|---|
| Allowed statuses | REQUESTED, APPROVED, SCHEDULED | REQUESTED, APPROVED, SCHEDULED | **REQUESTED only** | APPROVED, SCHEDULED |
| Reason | Optional (≤300) | Optional (≤500) | **Required** (3–500) | n/a |
| Notify customer | No self-notification (UI confirmation toast) | `REQUEST_CANCELLED` | `REQUEST_REJECTED` (includes reason) | `REQUEST_REASSIGNED` |
| Notify operator | If assigned: `REQUEST_CANCELLED` | If assigned: `REQUEST_CANCELLED` | — (no operator assigned in `REQUESTED`) | New: `OPERATOR_ASSIGNED`; old: `REQUEST_REASSIGNED` |
| Notify admins | Yes: all active admins `REQUEST_CANCELLED` | Yes: all active admins `REQUEST_CANCELLED` | — | — |
| After COLLECTED | 409 | 409 | 409 | 409 |

Admin reject attempted in `APPROVED`, `SCHEDULED`, or any later status returns 409 `INVALID_STATE` (no state change); after approval, Admin uses cancel instead.

Rationale: cancellation is allowed only before collection starts (`REQUESTED`, `APPROVED`, `SCHEDULED`) for both Customer and Admin; after collection begins, actual waste/fee/payment records exist and the assignment forbids cancellation/rejection and payment on cancelled/rejected requests. Admin rejection is restricted to the initial review stage (`REQUESTED`) per OD-05. No refund path is defined or implemented (out of scope).

---

## 5. Fee Calculation

### 5.1 Units
- Money: integer minor units — for BDT the minor unit is **poisha**, with **100 poisha = 1 BDT** (e.g., 1.00 BDT is stored as `100`; 338.33 BDT as `33833`). Never floats in storage.
- Weight: kilograms, number with up to 3 decimal places (e.g., `12.345`). UI displays kg.
- Currency: single platform currency **BDT (Bangladeshi taka)**, lowercase ISO-4217 `"bdt"`, configured from required env `STRIPE_CURRENCY=bdt` (no fallback/default in code) and snapshotted on request and payment (OD-03 resolved 2026-12-17; `DECISIONS.md §2.2`). Code and tests/fixtures must use `bdt` values and must not assume or default to `usd`/USD or any other currency.

### 5.2 At request creation (estimated)
For each selected category `i`:
```
unitPricePerKgMinor_i = category.pricePerKgMinor      (snapshot)
estimatedFeeMinor_i   = round(estimatedWeightKg_i × unitPricePerKgMinor_i)
```
```
estimatedWeightKg  = Σ estimatedWeightKg_i
estimatedFeeMinor  = Σ estimatedFeeMinor_i
```
`round` = JavaScript `Math.round` (half up for non-negative numbers). Fees are computed exclusively in Express; the frontend Step 4 only previews using the same formula for display and the backend value is authoritative.

### 5.3 At collection (draft final fee), at fee confirmation (final)
For each item `i`:
```
actualFeeMinor_i = round(actualWeightKg_i × savedUnitPricePerKgMinor_i)
```
```
actualWeightKg  = Σ actualWeightKg_i            (request-level total)
finalFeeMinor   = Σ actualFeeMinor_i
```
- Uses **saved** `unitPricePerKgMinor` from request creation, never the current category price.
- Operator cannot edit `unitPricePerKgMinor` or submit a final amount. `POST .../confirm-fee` accepts no amount. Strict request validation rejects unknown keys.
- Draft final fee is saved when collection is recorded; confirmation recomputes and freezes it (`finalFeeConfirmedAt`).
- After `AWAITING_PAYMENT`, `finalFeeMinor` is immutable.

### 5.4 Worked example
| Item | Actual kg | Saved unit price (minor) | `round(kg × price)` |
|---|---|---|---|
| Plastic | 20.000 | 1500 (= 15.00/kg) | 30000 |
| Paper | 7.500 | 400 (= 4.00/kg) | 3000 |
| Glass | 3.333 | 250 (= 2.50/kg) | 833 |
| **Total** | 30.833 | — | **33833** (= 338.33) |

Edge cases: weight decimals × price integers may produce fractional minor units; per-item rounding before summing is the contract. Zero-fee is impossible for normal flows because weights > 0 and active categories require positive price.

### 5.5 Stripe mapping
`finalFeeMinor` is passed as Stripe `line_items[0].price_data.unit_amount` with quantity 1 and matching currency `bdt`; Stripe expects integer minor units (poisha, 100 poisha = 1 BDT). Verification compares Stripe `amount_total` (and `amount_received` of PaymentIntent) exactly to `finalFeeMinor`.

---

## 6. Payment Lifecycle

### 6.1 State diagrams

Request payment status (on `collectionrequests.paymentStatus`):
```mermaid
stateDiagram-v2
    [*] --> UNPAID
    UNPAID --> PENDING: checkout session created
    FAILED --> PENDING: customer retries (new attempt)
    PENDING --> FAILED: session failed/cancelled/expired/superseded
    PENDING --> PAID: Stripe verification success
    UNPAID --> PAID: verification success (if webhook arrives without prior PENDING state)
    PAID --> [*]
```
`UNPAID → PAID` covers the case where a webhook/verify reconciles successfully before the DB recorded PENDING (defensive; attempt row exists). `FAILED` never becomes `PAID` directly without a new verified session.

Transaction (`payments.status`):
```mermaid
stateDiagram-v2
    [*] --> PENDING: Checkout Session created
    PENDING --> PAID: verified success
    PENDING --> FAILED: expired / cancelled / async failed / superseded
    PENDING --> PENDING: reused open session (no state change)
    PAID --> [*]
    FAILED --> [*]
```

### 6.2 Checkout creation algorithm (`POST /api/payments/checkout`)

1. Authenticate customer; load request by `requestId`; if missing → 404; if `customerId != user` → 403.
2. If any `payments` doc for the request has `status=PAID` OR request `paymentStatus=PAID` → respond 409 `ALREADY_PAID` (no mutation; the UI should already show paid; any pending repair of the request is handled by reconciliation in §6.5, not by checkout).
3. Require `request.status == AWAITING_PAYMENT` → else 409 `INVALID_STATE`.
4. Require `request.finalFeeMinor > 0` → else 409 `INVALID_STATE`.
5. Look for an existing `PENDING` attempt for the request:
   - Retrieve Stripe session. If `session.status == 'open'` and not expired and `amount_total == finalFeeMinor` and currency matches → ensure request `paymentStatus=PENDING` (only if still `AWAITING_PAYMENT`) and return `{checkoutUrl: session.url, sessionId, reused: true}`.
   - If session expired/complete-unpaid → mark attempt FAILED (`failureReason: 'expired'|'superseded'`), and continue.
6. Create Stripe Checkout Session:
   - `mode: "payment"`, `client_reference_id: requestId`, `customer_email: user.email` (optional), `line_items: [{ price_data: { currency, product_data: { name: "GreenCycle collection <requestNumber>" }, unit_amount: finalFeeMinor }, quantity: 1 }]`, `metadata: { requestId, requestNumber }`, `payment_intent_data: { metadata: { requestId } }`, `success_url: "${WEB_URL}/dashboard/requests/${requestId}?payment=success&session_id={CHECKOUT_SESSION_ID}"`, `cancel_url: "${WEB_URL}/dashboard/requests/${requestId}?payment=cancelled&session_id={CHECKOUT_SESSION_ID}"`, `expires_at` optional ≤24h. Use Stripe idempotency key for the attempt (e.g., `checkout:${requestId}:${attemptNo}`).
7. Insert `payments` doc `{status:"PENDING", requestId, customerId, requestNumber, amountMinor: finalFeeMinor, currency, stripeCheckoutSessionId, gateway:"stripe"}`. Partial unique indexes guarantee at most one `PENDING` and one `PAID` per request; on duplicate-key race for PENDING, re-read existing attempt and reuse/return.
8. Update request `paymentStatus="PENDING"` (only if still `AWAITING_PAYMENT` and not PAID).
9. Return `{checkoutUrl, sessionId, reused:false}` (201). Stripe create failure → 502 `UPSTREAM_ERROR`, no new DB record, request paymentStatus unchanged.

### 6.3 Frontend payment UX
- Customer clicks **Pay Now** on request detail (visible when `status=AWAITING_PAYMENT` and not PAID). Button shows loading while checkout is created. On success `window.location.assign(checkoutUrl)`.
- Stripe redirects back to request detail with `?payment=success&session_id=...` or `?payment=cancelled&session_id=...`.
- On `payment=success`: page calls `POST /api/payments/verify {sessionId}`; shows loading, then displays authoritative result (PAID → success + payment details; otherwise pending/failed message). On `payment=cancelled`: page calls verify too (to reconcile session state), shows "Payment was not completed" and allows retry. Query params alone never displayed as "paid".
- Payment history and request detail refresh after verification.

### 6.4 Verification endpoint algorithm (`POST /api/payments/verify`)
1. Auth customer; find payment attempt by `stripeCheckoutSessionId = sessionId`; none → 404; `payment.customerId != user` → 403.
2. Retrieve session from Stripe (authoritative).
3. Validate `session.metadata.requestId == payment.requestId`, `session.client_reference_id == payment.requestId` (if present), `session.amount_total == payment.amountMinor`, `session.currency == payment.currency`.
4. If `session.payment_status == "paid"`:
   - If `session.payment_intent` present, retrieve PaymentIntent; require `status == "succeeded"` and `amount_received == payment.amountMinor` and currency match; else 409/502? If inconsistent → record anomaly, return 409 `PAYMENT_MISMATCH`.
   - Call `reconcileSuccess(session, paymentIntent)`.
5. Else if `session.status == "expired"`: call `reconcileFailure(session.id, "expired")`.
6. Else (open / complete-unpaid): if attempt PENDING and session already closed/unpaid → optionally reconcile failure for `async_payment_failed`; otherwise leave PENDING.
7. Return `{requestId, requestStatus, paymentStatus, payment: {...}}` read fresh from DB.

### 6.5 Webhook algorithm (`POST /api/payments/webhook`)
1. Route uses raw body parser (before JSON middleware). Verify `Stripe-Signature` with `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`; invalid → 400 (no state change, no event record required).
2. Event types handled:
   - `checkout.session.completed`: if `payment_status == "paid"` → reconcileSuccess; else no-op (async methods await later event).
   - `checkout.session.async_payment_succeeded`: reconcileSuccess.
   - `checkout.session.async_payment_failed`: reconcileFailure(reason from failure message / `'async_payment_failed'`).
   - `checkout.session.expired`: reconcileFailure(session id, `'expired'`).
   - Other event types: record/ignore and return 200.
3. Event dedupe (`stripewebhookevents`): unique `eventId`. Insert on first receipt with status `RECEIVED`; if duplicate and status `PROCESSED` → return 200 without re-processing. Otherwise (retry/previous failure) re-run reconciliation (which is idempotent).
4. Reconciliation success/failure as below; on success mark event `PROCESSED`; on unexpected error mark `FAILED` with `lastError`, return 500 so Stripe retries.
5. Always respond `{received:true}` 200 quickly after processing; never include secrets in response.

### 6.6 Reconcile success (idempotent)
```
reconcileSuccess(session, paymentIntent?):
  attempt = payments.findOne({ stripeCheckoutSessionId: session.id })
  if !attempt: log anomaly; return (unknown session — ignore)
  if session.metadata.requestId != attempt.requestId: anomaly; return
  if session.amount_total != attempt.amountMinor or currency mismatch: anomaly; return
  if attempt.status != "PAID":
      try:
        payments.findOneAndUpdate(
          { _id: attempt._id, status: { $ne: "PAID" } },
          { $set: { status: "PAID", stripePaymentIntentId, paymentMethod, paidAt } }
        )
      catch duplicate key (partial unique PAID per request):
        // another payment already PAID for this request → do NOT create second success
        record anomaly; do not modify request; return DUPLICATE_PAYMENT
  request = collectionrequests.findById(attempt.requestId)
  if request.status == "AWAITING_PAYMENT" and request.paymentStatus != "PAID":
      res = collectionrequests.findOneAndUpdate(
        { _id: request._id, status: "AWAITING_PAYMENT", paymentStatus: { $ne: "PAID" } },
        { $set: { status: "PAID", paymentStatus: "PAID", paidAt },
          $push: { statusHistory: { status: "PAID", at: now, byRole: "system", note: "Payment verified" } } },
        { new: true }
      )
      if res: notify(attempt.customerId, PAYMENT_COMPLETED, ...)
  else:
      // idempotent re-entry or request already paid
      if request.paymentStatus == "PAID" and request.status in {PAID, COMPLETED}: no-op
      else: log anomaly
```
Notes:
- The partial unique index `payments {requestId:1} where status="PAID"` is the hard guarantee against two successful payments per request.
- Payment method: derived from Stripe (`session.payment_method_types[0]`, optionally brand/last4 via payment method retrieval); stored as display string e.g., `card`, `card ••••4242`. If retrieval fails, fallback to payment type.
- Crash-safety: steps are conditionally idempotent; re-running repairs partial progress. MongoDB transactions are not required (works on standalone and replica-set MongoDB).

### 6.7 Reconcile failure (idempotent)
```
reconcileFailure(sessionId, reason):
  attempt = payments.findOne({ stripeCheckoutSessionId: sessionId })
  if !attempt or attempt.status == "PAID": return
  update attempt where status == "PENDING" → status "FAILED", failureReason=reason
  request = collectionrequests.findById(attempt.requestId)
  if request.status == "AWAITING_PAYMENT" and request.paymentStatus == "PENDING":
      // only if no other open PENDING attempt and no PAID payment exists
      if payments.count({requestId, status:"PENDING"}) == 0 and payments.count({requestId,status:"PAID"}) == 0:
          set request.paymentStatus = "FAILED"
          notify(customer, PAYMENT_FAILED)
```
A failed payment never changes request.status (stays `AWAITING_PAYMENT`), never marks paid, and never blocks retry.

### 6.8 Idempotency & duplicate prevention summary

| Risk | Control |
|---|---|
| Duplicate webhook delivery | unique `stripewebhookevents.eventId` + idempotent reconcile functions |
| Two open checkout sessions | partial unique `payments {requestId}` where `status="PENDING"`; reuse open session; expire old before new |
| Two successful payments for one request | partial unique `payments {requestId}` where `status="PAID"` + atomic conditional updates + anomaly handling |
| Frontend spoofing success | only webhook/verify with Stripe signature/retrieval can reconcile; success URL is display-only |
| Amount tampering | amount = DB `finalFeeMinor`; verify session/PI amounts & currency against DB |
| Race payment vs request transition | atomic `findOneAndUpdate` with expected status; request immutable while AWAITING_PAYMENT except payment reconcile |
| Retry after failure | new attempt row/session; old FAILED retained in history |

---

## 7. Recycling Processing Workflow

1. Payment verified → request `PAID`; every item recycling.status starts `PENDING`.
2. Operator opens `/operator/recycling` (own assigned, `PAID` + completed history) and selects a request; `/operator/recycling/[id]` shows each category: actual weight (`actualWeightKg`), current recyclable/non-recyclable inputs, recycling center dropdown (active only; optional), notes.
3. Operator submits `POST /api/operator/requests/:id/recycling` with one or more items (partial processing allowed, OD-11). For each item:
   - `recyclableWeightKg ≥ 0`, `nonRecyclableWeightKg ≥ 0` (≤ 3 decimals).
   - `recyclableWeightKg + nonRecyclableWeightKg == actualWeightKg` within `0.001 kg`. Example: actual 20 kg → 15 + 5 accepted; 15 + 4.9 rejected (400 `VALIDATION_ERROR` with field path).
   - Optional `recyclingCenterId` must exist and be active; snapshot name.
   - Save item recycling fields, status `PROCESSED`, processedAt, processedBy; recompute request `recyclingTotals` from all PROCESSED items.
4. Operator can repeat for remaining categories. Already PROCESSED items may be corrected while request remains `PAID`; once `COMPLETED`, 409.
5. When every item is `PROCESSED`, operator sees enabled **Mark Completed** → `POST /api/operator/requests/:id/complete` → `COMPLETED` (T10). Attempting completion earlier returns 409 `INVALID_STATE` (message lists pending categories).
6. Customer and Admin see recycling summary per category: actual, recyclable, non-recyclable, center (if any), notes; and totals.

No batch collection, transportation automation, or external recycling-center integration (explicitly out of scope).

---

## 8. Notification Trigger Matrix

All notifications are stored in `notifications` with `recipientId` (user `_id`), `type`, `title`, `message`, optional `requestId`. Creation best-effort after primary transition.

| Event | Type | Recipients | When |
|---|---|---|---|
| New request submitted | `NEW_REQUEST` | All active Admins | T1 |
| Request approved + operator assigned | `REQUEST_APPROVED` | Customer | T2 |
| Operator assigned | `OPERATOR_ASSIGNED` | Assigned Operator | T2, T5 |
| Request rejected | `REQUEST_REJECTED` | Customer (message includes reason) | T3 (only from `REQUESTED`; no operator assigned, so no operator notification) |
| Request cancelled | `REQUEST_CANCELLED` | Customer (if cancelled by Admin), all active Admins, assigned Operator (if any) | T4 |
| Operator reassigned | `REQUEST_REASSIGNED` (to Customer and old Operator) + `OPERATOR_ASSIGNED` (to new Operator) | Customer, Old operator, New operator | T5 |
| Pickup scheduled / rescheduled | `PICKUP_SCHEDULED` | Customer | T6 |
| Waste collected | `WASTE_COLLECTED` | Customer | T7 |
| Final fee ready to pay | `PAYMENT_DUE` | Customer | T8 |
| Payment verified | `PAYMENT_COMPLETED` | Customer | T9 |
| Payment failed/cancelled/expired | `PAYMENT_FAILED` | Customer | 6.7 (only when request paymentStatus moves to FAILED) |
| Recycling fully processed / request completed | `RECYCLING_COMPLETED` + `REQUEST_COMPLETED` | Customer | T10 (two notifications or one combined; implement both types for clarity) |
| Operator account created | `ACCOUNT_CREATED` | Created Operator (message includes login email, never the password) | Admin creates operator (API #47) |

Notification content must include relevant request number but never sensitive payment secrets. Admin recipients are all users with `role="admin"` and not banned.

---

## 9. Dashboard Metric Definitions

All figures use live DB data. "Own" scoping: Customer `customerId=me`; Operator `operatorId=me`; Admin global. Aggregations use MongoDB aggregation pipelines (`$match`, `$group`, `$lookup` where needed, `$facet` optional) — no in-memory full scans of unsanitized data required at this scale.

### 9.1 Customer dashboard (`GET /api/customer/dashboard`)

| Metric | Definition |
|---|---|
| Total Requests | count(requests, customerId=me) |
| Pending Requests | count(customerId=me, status ∈ {REQUESTED, APPROVED}) (OD-06) |
| Scheduled Pickups | count(customerId=me, status=SCHEDULED) |
| Completed Collections | count(customerId=me, status=COMPLETED) |
| Total Waste Collected | Σ `actualWeightKg` over own requests where `actualWeightKg` exists (COLLECTED onward) |
| Total Amount Paid | Σ `payments.amountMinor` where customerId=me and status=PAID |
| Recent requests | latest 5 own requests by createdAt desc (RequestSummary) |
| Status overview | count(customerId=me) grouped by status (include zero or all statuses present) |

### 9.2 Operator dashboard (`GET /api/operator/dashboard`) — scoped `operatorId=me`

| Metric | Definition |
|---|---|
| Total Assigned Requests | count(all own-assigned requests) |
| New Assigned Requests | count(status=APPROVED) (assigned, not yet scheduled) (OD-06) |
| Scheduled Pickups | count(status=SCHEDULED) |
| Collected Requests | count(status ∈ {COLLECTED, AWAITING_PAYMENT, PAID, COMPLETED}) (collection recorded) (OD-06) |
| Completed Requests | count(status=COMPLETED) |
| Total Collected Waste Weight | Σ `actualWeightKg` for own-assigned requests with actual weights |
| Collection statistics chart | per month (last 12): assigned request count, collected request count (status reached COLLECTED+), collected weight kg |
| Waste category distribution | unwind items of own-assigned requests with actualWeightKg; group by categoryId/categoryName snapshot: weight kg (sum actualWeightKg), item count |
| Total collected waste weight (chart card) | same as Total Collected Waste Weight |

### 9.3 Admin dashboard (`GET /api/admin/dashboard`)

| Card | Definition |
|---|---|
| Total Customers | count(Better Auth `user` where role=`customer`) |
| Total Operators | count(`user` where role=`operator`) |
| Total Collection Requests | count(all requests) |
| Pending Requests | count(status ∈ {REQUESTED, APPROVED}) (OD-06) |
| Scheduled Pickups | count(status=SCHEDULED) |
| Completed Requests | count(status=COMPLETED) |
| Total Waste Collected | Σ `actualWeightKg` over all requests where actual weights recorded |
| Total Recycled Waste | Σ `items.recycling.recyclableWeightKg` where `recycling.status=PROCESSED` |
| Total Revenue | Σ `payments.amountMinor` where status=PAID |

| Chart / analytics | Pipeline definition |
|---|---|
| Monthly Collection Requests | requests grouped by `YYYY-MM(createdAt)` for last 12 months → count; zero-fill months |
| Monthly Revenue | PAID payments with valid paidAt grouped by YYYY-MM(paidAt) (UTC) last 12 months; sum dtAmountMinor; zero-fill. Exclude PAID payments missing paidAt (no updatedAt fallback) |
| Waste Category Distribution | unwind request items with `actualWeightKg`; group by `categoryId` + snapshot `categoryName`: Σ actualWeightKg, item count. (Total collected waste by category — Challenge 3) |
| Recycled vs Non-Recycled Waste | Σ processed `recyclableWeightKg` vs Σ processed `nonRecyclableWeightKg` (all items `PROCESSED`) |
| Collection Request Status Distribution | group all requests by `status` → count |
| Monthly Waste Collection Statistics | for last 12 months (by collection/paid milestone — use `collection.collectedAt` or `updatedAt` when status reached COLLECTED; define: requests with actual weights grouped by month of `collection.collectedAt`): Σ actualWeightKg, Σ recyclableWeightKg processed, Σ nonRecyclableWeightKg processed, request count; zero-fill |
| Area-wise Collection Statistics | group requests by `pickup.areaId` + snapshot `areaName`, `city`: request count, Σ actualWeightKg, Σ finalFeeMinor where PAID/completed, total revenue from PAID payments grouped via requestId (or Σ finalFeeMinor for PAID/COMPLETED requests) |
| Recycling Center Performance | unwind items with `recycling.status=PROCESSED`; group by `recyclingCenterId`/snapshot `recyclingCenterName` (include null bucket "Unassigned"): processed item count, Σ recyclableWeightKg, Σ nonRecyclableWeightKg, Σ total processed weight |
| Monthly Revenue (challenge metric) | same as Monthly Revenue |
| Total recyclable / non-recyclable | same as Recycled vs Non-Recycled Waste |

Consistency requirements: total revenue equals sum of PAID payments always; request-level final fees are not counted as revenue unless payment is PAID. All monthly labels use server timezone UTC `YYYY-MM`.

---

## 10. Request Number Generation

Format: `GC-YYYYMMDD-XXXXXX` (e.g., `GC-20261216-7KQ2M9`) where `YYYYMMDD` is UTC creation date and `XXXXXX` is 6 random uppercase Base36 characters from `crypto.randomBytes`. Unique index on `requestNumber`; on duplicate key retry up to 5 times; failure → 500. Request numbers are never reused.

---

## 11. Edge Cases & Expected Behavior

| Scenario | Expected behavior |
|---|---|
| Customer double-submits request form | UI disables submit while pending; backend may create duplicates (no idempotency key required). If desired, client sends same payload once; optional idempotency not required. |
| Category deactivated after request creation | Existing request unaffected (snapshot); public page hides it; new requests reject it. |
| Category price changed after request creation | Existing request final fee uses saved unit price. |
| Admin assigns banned operator | 400 `INVALID_OPERATOR` (operator must be active). |
| Operator tries to access another operator's request | 403 `FORBIDDEN`. |
| Customer tries to pay COLLECTED (not yet AWAITING_PAYMENT) | 409 `INVALID_STATE`. |
| Customer pays, then clicks Pay Again | 409 `ALREADY_PAID`; UI hides Pay button when PAID. |
| Webhook arrives before redirect verify | Verify call sees already PAID and returns same state. |
| Redirect success but webhook delayed | Verify endpoint retrieves from Stripe and reconciles, marking PAID. |
| Stripe reports unpaid on success redirect | Verify returns PENDING/failed appropriately; UI does not claim success. |
| Payment succeeded but request cannot transition (data anomaly) | Payment attempt marked PAID only if first; request remains; anomaly logged; admin investigation. |
| Duplicate webhook | Event deduped; no second payment; 200. |
| Second paid session for same request (manual/anomaly) | Partial unique index blocks second PAID; anomaly recorded; manual refund outside system. |
| Collection recorded with missing item / duplicate item | 400 validation. |
| Actual weight 0 or negative | 400 validation. |
| Recycling sum off by 0.002 | 400 validation. |
| Recycling center deactivated | Recording with it rejected; existing records keep snapshot. |
| Complete with PENDING categories | 409 `INVALID_STATE`. |
| Operator deactivated mid-task | Login blocked, JWT blocked (banned check), sessions revoked; Admin can reassign active operator if request pre-collection. |
| Admin tries delete request with payment FAILED only | Payment record exists → 409 `REQUEST_HAS_RECORDS`. |
| Admin tries delete used category/area/operator | 409 with specific `*_IN_USE` code; deactivate instead. |
| AI returns error/timeout | UI shows retryable error; message not added as assistant response. |
| Token about to expire mid-session | API client fetches fresh JWT from `/api/auth/token` when <60s remain or on first 401 retry. |
| Session expires/logout | Next routes redirect to login; API returns 401; client clears in-memory token and redirects. |
| File too large or spoofed type | Upload rejected client-side (UX) and server-side (authoritative) with 413/415/400. |

<!-- END -->

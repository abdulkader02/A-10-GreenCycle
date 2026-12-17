# Product Requirements Document (PRD)

**Project:** GreenCycle — Smart Waste Collection & Recycling Platform
**Assignment:** Assignment 10 (CAT_0014) — `Assignment-10_CAT_0014.pdf`
**Phase:** 00 — Requirement Analysis & Engineering Planning
**Status:** Planning baseline approved for implementation — OD-03 currency resolved (BDT)
**Version:** 1.1 (2026-12-17)

---

## 1. Purpose & Source of Truth

This PRD translates **Assignment-10_CAT_0014.pdf** and the user-confirmed stack into a development baseline.

Precedence when documents disagree:

1. The assignment PDF (mandatory requirements).
2. User-confirmed stack and approvals.
3. This PRD and `docs/SRS.md`.
4. Other planning documents (`ARCHITECTURE`, `DATABASE`, `API`, `WORKFLOW`, `SECURITY`, `ROADMAP`).

Rules used throughout:

- Nothing here is invented as an assignment requirement. Items that go **beyond** the assignment are labeled **Recommendation** or **Decision pending approval**.
- Priorities:
  - **M** = Mandatory (assignment requirement).
  - **C** = Challenge requirement (assignment section 9; treated as mandatory).
  - **S** = Submission requirement (not separately graded, but required to submit).
  - **R** = Recommendation / engineering derivation (not explicitly stated in the PDF).
- Requirement IDs allow tracing from requirement → design → phase → test.

---

## 2. Product Overview

GreenCycle is a full-stack Smart Waste Collection & Recycling Platform. Households and businesses (Customers) request waste collection; a waste management company (Admin + Operators) manages collection, sorting, recycling, and payment collection; an AI assistant helps Customers understand recycling.

### 2.1 Goals (assignment)

- Make waste collection easier to request and manage.
- Encourage recycling.
- Help reduce improper waste disposal.
- Provide a complete, coordinated workflow across three dashboards.

### 2.2 Exactly Three User Roles

| Role | Description (assignment) | Primary surface |
|---|---|---|
| **Customer** | Uses the platform to request waste collection services | Public site + `/dashboard/*` |
| **Operator** | Manages assigned waste collection requests | `/operator/*` |
| **Admin** | Manages the complete platform | `/admin/*` |

No other roles exist. Public registration creates **Customer** accounts only.

### 2.3 In Scope

Everything in Assignment 10 sections 1–11: public website, authentication with Better Auth + JWT, three dashboards, request → approve → schedule → collect → pay → recycle → complete workflow, Stripe payments, Gemini AI chatbot, ImgBB uploads, notifications, search/filter/sort/pagination, advanced aggregations, validation, loading/error states, responsive UI, and deployment/submission.

### 2.4 Out of Scope (not requested by the assignment)

- Email/SMS sending, email verification, password reset (no email provider in the assignment).
- Real-time WebSockets; notifications are fetched through normal APIs.
- Batch management, automated transportation, external recycling-center integrations (explicitly excluded).
- Refund automation (no refund workflow is defined).
- Service management as a separate system (explicitly excluded; Services page is derived from waste categories).
- AI image classification, image generation, advanced AI automation (explicitly optional).
- Multi-tenant organizations, multi-currency, multi-language.

---

## 3. Confirmed Technology Stack

User-confirmed stack; deviations require approval.

| Layer | Technology |
|---|---|
| Frontend | Next.js (App Router) + TypeScript |
| Styling / UI | Tailwind CSS + shadcn/ui |
| Backend | Node.js + Express.js + TypeScript |
| Database | MongoDB + Mongoose |
| Authentication | Better Auth (MongoDB adapter) + JWT integration + RBAC |
| Payment | Stripe (assignment allows exactly one of SSLCommerz or Stripe) |
| AI | Google Gemini API |
| Image hosting | ImgBB |
| Validation | Zod |
| Forms | React Hook Form |
| Charts | Recharts |

Assignment-stack items **not adopted** (allowed but unnecessary): Framer Motion / Motion — subtle animations will use CSS/Tailwind to avoid an extra dependency (Recommendation, see AD-14). Better Auth's admin plugin is used for role defaults and secure account creation (details in `ARCHITECTURE.md`).

---

## 4. Actors & Permissions Summary

| Capability | Guest | Customer | Operator | Admin |
|---|---|---|---|---|
| View public pages and active categories | Yes | Yes | Yes | Yes |
| Register (Customer only) / Login / Google login | Yes | — | — | — |
| Request collection, cancel own pre-collection request | No | Own | No | No |
| View own requests/payments, pay final fee | No | Own | No | No |
| Use AI recycling assistant | No | Yes | No | No |
| View assigned requests, schedule, record collection, confirm final fee, record recycling, complete | No | No | Assigned only | No |
| Manage categories, areas, operators, requests | No | No | No | Yes |
| View all requests, approve/reject/reassign/cancel/guarded-delete | No | No | No | Yes |
| View all dashboards | No | Own | Own assigned | Yes |

Full endpoint-level matrix: `docs/SECURITY.md`; business rules: `docs/WORKFLOW.md`.

---

## 5. Page Inventory & Routes

### 5.1 Public Pages (accessible without login)

| Route | Page | Requirement |
|---|---|---|
| `/` | Home | M |
| `/services` | Our Services | M |
| `/waste-categories` | Waste Categories | M |
| `/about` | About Us | M (linked by navbar + footer; short static content per OD-02 resolved) |
| `/login` | Login (email/password + Google) | M |
| `/register` | Register (Full Name, Email, Password, Phone) | M |
| `/privacy-policy` | Privacy Policy | M link via footer; short static content per OD-02 resolved |
| `/terms` | Terms and Conditions | M link via footer; short static content per OD-02 resolved |
| 404 | Custom Not Found page | M |
| 500 | Custom Server Error page | M |
| Unauthorized page | Shown when authentication is required | M |
| Access Denied page | Shown when role/ownership forbids access | M |

### 5.2 Customer Dashboard (`/dashboard`, role: customer)

| Route | Page |
|---|---|
| `/dashboard` | Overview cards, recent requests, status overview |
| `/dashboard/request-pickup` | 5-step request form (requires a valid phone on the customer's profile; Google accounts without phone are prompted to complete profile first — OD-04) |
| `/dashboard/requests` | My collection requests (search/filter/sort/pagination) |
| `/dashboard/requests/[id]` | Request details + status timeline + Pay Now / Cancel |
| `/dashboard/payments` | Payment history + View Details |
| `/dashboard/profile` | View/update profile + profile image |
| `/dashboard/ai-assistant` | Dedicated AI chatbot interface (linked from dashboard header/navigation) |
| Global (dashboard header) | Notification interface + link to AI assistant |

### 5.3 Operator Dashboard (`/operator`, role: operator)

| Route | Page |
|---|---|
| `/operator/dashboard` | Overview cards + charts |
| `/operator/requests` | My assigned requests |
| `/operator/requests/[id]` | View info, confirm schedule, record collection, confirm final fee |
| `/operator/recycling` | Paid requests eligible for recycling processing |
| `/operator/recycling/[id]` | Record recyclable / non-recyclable quantities per category |
| `/operator/profile` | Profile view + profile image (profile dropdown destination; OD-09) |
| Global (dashboard header) | Notification interface |

### 5.4 Admin Dashboard (`/admin`, role: admin)

| Route | Page |
|---|---|
| `/admin/dashboard` | Summary cards + all required charts + challenge analytics |
| `/admin/categories` | Waste category CRUD |
| `/admin/operators` | Create/manage Operator accounts |
| `/admin/operators/[id]` | Operator details, assigned requests, stats |
| `/admin/areas` | Service area CRUD |
| `/admin/requests` | All requests, advanced search/filter/sort/pagination |
| `/admin/requests/[id]` | Request details + approve/assign/reject/reassign/cancel/delete |
| `/admin/profile` | Profile view (profile dropdown destination; OD-09) |
| `/admin/recycling-centers` | Recycling center management (OD-01 resolved) |
| Global (dashboard header) | Notification interface |

All dashboard routes are protected; unauthenticated users are redirected to `/login`; wrong-role users are redirected to their own dashboard or Access Denied.

---

## 6. Functional Requirements

Priority: **M** mandatory, **C** challenge, **S** submission, **R** recommendation.

### 6.1 Navigation & Footer

| ID | Requirement | Priority |
|---|---|---|
| FR-NAV-01 | Modern, professional, responsive navbar with logo/brand, Home, About Us, Services, Categories, Login, Register. | M |
| FR-NAV-02 | Logged out: show Login + Register; all public pages accessible. | M |
| FR-NAV-03 | Logged in: hide Login + Register; show Dashboard link (redirects by role), user profile info, profile dropdown with Profile and Logout. | M |
| FR-NAV-04 | Responsive mobile navigation; no horizontal scroll. | M |
| FR-FOOT-01 | Footer contains: logo, short platform description, quick links, waste category links (dynamic), contact info (email + phone), social links (latest X logo if X included), Privacy Policy link, Terms link, copyright. | M |

### 6.2 Authentication & Authorization

| ID | Requirement | Priority |
|---|---|---|
| FR-AUTH-01 | Use Better Auth with MongoDB for authentication and user storage. | M |
| FR-AUTH-02 | Customer registration with Full Name, Email, Password, Phone; validate all required fields; unique email; securely stored passwords. | M |
| FR-AUTH-03 | Login with email + password; login with Google. | M |
| FR-AUTH-04 | Show appropriate success and error messages for auth flows. | M |
| FR-AUTH-05 | Public registration creates Customer accounts only; customers cannot select Admin or Operator roles and cannot change their own role. | M |
| FR-AUTH-06 | Admin account created through a secure initial setup (no public endpoint). | M |
| FR-AUTH-07 | Only Admin can create Operator accounts. | M |
| FR-AUTH-08 | Protect all dashboard pages. Customers cannot access Admin or Operator dashboards; Operators cannot access Admin dashboard; Admin can access admin pages. | M |
| FR-AUTH-09 | Unauthenticated users redirected to Login; authenticated users redirected to role dashboard: Customer `/dashboard`, Operator `/operator/dashboard`, Admin `/admin/dashboard`. | M |
| FR-AUTH-10 | Frontend sends JWT to Express as `Authorization: Bearer <token>`; Express verifies the token before protected endpoints. Use Better Auth JWT integration. | M |
| FR-AUTH-11 | Role-Based Access Control enforced on all backend endpoints (not only UI). | M |

### 6.3 Public Website

| ID | Requirement | Priority |
|---|---|---|
| FR-HOME-01 | Hero: heading, short description, waste-management banner image, "Request Waste Pickup" button (Login/Register or Customer request page), "Explore Services" button (→ `/services`). | M |
| FR-HOME-02 | Dynamic active waste categories from MongoDB: image, name, short description, "Learn More"; active only. | M |
| FR-HOME-03 | "Why Choose Us?" benefits section. | M |
| FR-HOME-04 | "How It Works" with 5 process steps: submit request, admin approves, operator collects, customer pays, sorted & recycled. | M |
| FR-HOME-05 | Recycling awareness section. | M |
| FR-HOME-06 | Two additional sections of our choice. | M |
| FR-SERV-01 | `/services`: services displayed as attractive cards with descriptions, images/icons, dynamically fetched waste categories where applicable, and a Request Pickup button. | M |
| FR-SERV-02 | No separate service management system; Admin-managed waste categories drive available services. | M |
| FR-CAT-01 | `/waste-categories`: all active categories with name, image, description, examples of accepted waste, collection price per kg where available. | M |
| FR-CAT-02 | Fetch categories from backend; active only; category details section/modal; Request Pickup button. | M |
| FR-CAT-03 | Category info comes from the same collection used by Admin; never hardcoded on frontend. | M |

### 6.4 Customer Dashboard

| ID | Requirement | Priority |
|---|---|---|
| FR-CUST-01 | `/dashboard` cards: Total Requests, Pending Requests, Scheduled Pickups, Completed Collections, Total Waste Collected, Total Amount Paid; recent requests; status overview; all computed from the logged-in Customer's own records. | M |
| FR-CUST-02 | `/dashboard/request-pickup` multi-section form: Step 1 multi-select active categories; Step 2 per category estimated weight kg, optional description, optional waste image; Step 3 address, active area, preferred date, time slot, optional instructions; Step 4 review (categories, quantities, unit price, estimated fee, address, date/time); Step 5 submit. Requires a valid phone on the customer's profile (OD-04 resolved): Google-created accounts without phone must complete it in `/dashboard/profile` first; the form gates submission with a prompt/link and Express rejects missing/invalid profile phone with 400 `VALIDATION_ERROR` (details `profile.phone`). | M |
| FR-CUST-03 | Estimated weight is only for initial pricing/planning; actual weight is recorded by Operator after collection. | M |
| FR-CUST-04 | On submit: unique request number; save customer info; save categories, estimated quantities, applicable unit prices; save pickup info; status `REQUESTED`; payment status `UNPAID`; confirmation message; appears in Admin dashboard. | M |
| FR-CUST-05 | Customers cannot assign Operators or approve their own requests. | M |
| FR-CUST-06 | `/dashboard/requests`: own requests; search by request number; filter by status; view details; sort by request date; status badges; pagination (Challenge 1). | M/C |
| FR-CUST-07 | `/dashboard/requests/[id]`: request number, categories, estimated weight, actual collected weight, pickup address, scheduled pickup date, assigned operator info, estimated fee, final fee, payment status, collection status, collection notes, recycling summary, status timeline; own requests only. | M |
| FR-CUST-08 | Customer can cancel only while status is `REQUESTED`, `APPROVED`, or `SCHEDULED`; cannot cancel after collection starts. | M |
| FR-CUST-09 | `/dashboard/payments`: request number, transaction ID, amount, method, date, status; own records only; View Details per transaction. | M |
| FR-CUST-10 | `/dashboard/profile`: view and update profile information; email change not required. | M |

### 6.5 Operator Dashboard

| ID | Requirement | Priority |
|---|---|---|
| FR-OPER-01 | Operator can only manage requests assigned to them; never requests of other Operators. | M |
| FR-OPER-02 | `/operator/dashboard` cards: Total Assigned Requests, New Assigned Requests, Scheduled Pickups, Collected Requests, Completed Requests; charts: collection statistics, waste category distribution, total collected waste weight. | M |
| FR-OPER-03 | `/operator/requests` lists own assigned requests with request number, customer name, pickup address, preferred pickup date, waste categories, estimated weight, current status; search/filter/sort/pagination (Challenge 1). | M/C |
| FR-OPER-04 | `/operator/requests/[id]` Step 1 view customer info, pickup address, categories, estimated quantities, customer instructions, preferred pickup date. | M |
| FR-OPER-05 | Step 2 confirm pickup schedule: select confirmed pickup date + time slot; save; status becomes `SCHEDULED`. | M |
| FR-OPER-06 | Step 3 record collection: actual weight per selected category, optional proof image, optional notes, collection date; on submit status becomes `COLLECTED`. | M |
| FR-OPER-07 | Final fee calculated on backend from actual collected weight × saved unit price per category; saved on request; visible to Customer; after confirming final amount status becomes `AWAITING_PAYMENT`. Operator cannot edit unit prices or enter an arbitrary final amount. | M |
| FR-OPER-08 | `/operator/recycling`: after successful payment, record per category: actual collected weight, recyclable weight, non-recyclable weight, optional active recycling center, processing notes. Validation: recyclable + non-recyclable = actual collected weight. Processing statuses only `PENDING` and `PROCESSED`. | M |
| FR-OPER-09 | Recycling info displayed to Admin and Customer. When all categories are `PROCESSED`, Operator marks request `COMPLETED`. | M |
| FR-OPER-10 | No batch management, automated transportation, or external recycling center integration. | M (constraint) |

### 6.6 Admin Dashboard

| ID | Requirement | Priority |
|---|---|---|
| FR-ADM-01 | `/admin/dashboard` cards: Total Customers, Total Operators, Total Collection Requests, Pending Requests, Scheduled Pickups, Completed Requests, Total Waste Collected, Total Recycled Waste, Total Revenue. | M |
| FR-ADM-02 | Charts: Monthly Collection Requests, Monthly Revenue, Waste Category Distribution, Recycled vs Non-Recycled Waste, Collection Request Status Distribution. | M |
| FR-ADM-03 | `/admin/categories`: CRUD with name, description, image, price per kg, active status. View all/details; update info/image/status. Delete unused categories; deactivate categories already used in collection records. Inactive categories must not appear in new Customer requests; existing requests retain saved category info. | M |
| FR-ADM-04 | `/admin/operators`: create Operator (full name, email, phone, temporary password); view all, details, assigned requests, statistics; update info; activate/deactivate; delete unused; deactivate Operators with existing collection records. Only Admin can create Operator accounts. | M |
| FR-ADM-05 | `/admin/areas`: create/view/update/activate/deactivate/delete unused service areas; fields: name, city/district, short description, active status. Customers can only request from active areas. | M |
| FR-ADM-06 | `/admin/requests`: view all requests; search by request number; search by Customer name; filter by request status; filter by payment status; view details; pagination/sorting (Challenge 1). | M/C |
| FR-ADM-07 | Approve and assign: review request, select an active Operator, assign, approve; status becomes `APPROVED`; notify Customer and Operator. | M |
| FR-ADM-08 | Reject request before collection starts with mandatory reason; reason saved; status `REJECTED`; notify Customer. Per OD-05 resolved, reject is allowed only while status is `REQUESTED`; in `APPROVED`/`SCHEDULED`/later it returns 409 `INVALID_STATE` (after approval, Admin cancels instead). | M |
| FR-ADM-09 | Reassign Operator before collection starts. | M |
| FR-ADM-10 | Admin must not delete requests containing collection or payment records. | M |
| FR-ADM-11 | Admin can cancel a request before collection (`CANCELLED`), allowed only in `REQUESTED`, `APPROVED`, or `SCHEDULED` (OD-05 resolved). | M |

### 6.7 Collection & Payment Workflow

| ID | Requirement | Priority |
|---|---|---|
| FR-WF-01 | Normal status flow: `REQUESTED → APPROVED → SCHEDULED → COLLECTED → AWAITING_PAYMENT → PAID → COMPLETED`. | M |
| FR-WF-02 | Alternative statuses: `REJECTED` (Admin rejects), `CANCELLED` (Customer or Admin cancels before collection). | M |
| FR-WF-03 | Request status and payment status are separate fields. Payment statuses: `UNPAID`, `PENDING`, `PAID`, `FAILED`. | M |
| FR-WF-04 | After successful verified payment: request status becomes `PAID` and payment status becomes `PAID`. | M |
| FR-PAY-01 | Integrate Stripe. Create payment sessions from Express backend; redirect Customer to gateway. | M |
| FR-PAY-02 | Handle successful, failed, and cancelled payments. | M |
| FR-PAY-03 | Verify payment responses using Stripe server-side verification (webhook signature + retrieval). | M |
| FR-PAY-04 | Store transaction records in MongoDB; show payment results to Customers. | M |
| FR-PAY-05 | Never trust frontend success page; only verified payments become `PAID`. | M |
| FR-PAY-06 | Prevent the same transaction from being processed multiple times; allow retry of failed/cancelled payments; never create multiple successful payments for the same request. | M |
| FR-PAY-07 | A failed payment must not mark the request as paid. | M |

### 6.8 AI Integration (Mandatory)

| ID | Requirement | Priority |
|---|---|---|
| FR-AI-01 | AI-powered Waste Management Assistant chatbot (Gemini API) for Customers: explain categories; suggest categories from descriptions; explain recycling of plastic, paper, glass, metal; explain accepted waste types; guide collection request process; explain collection process; waste reduction tips; answer general recycling questions. | M |
| FR-AI-02 | Express backend configures Gemini; dedicated AI endpoint; API key in env; suitable system instruction; handle API errors. | M |
| FR-AI-03 | Chatbot UI: user messages, AI responses, loading indicator, error messages, multiple messages. | M |
| FR-AI-04 | AI must not invent collection records, payment information, or platform statistics. | M |
| FR-AI-05 | AI image classification, image generation, advanced automation are optional and NOT required. | Constraint |

### 6.9 Additional Requirements (Accounting/Quality)

| ID | Requirement | Priority |
|---|---|---|
| FR-SYS-01 | Loading states for initial app load, dashboard data, table data, form submission, image upload, payment processing, AI responses (skeletons/loaders). | M |
| FR-SYS-02 | Error pages: custom 404, 500, Unauthorized, Access Denied with clear messages. | M |
| FR-SYS-03 | In-app notifications stored in MongoDB, associated with correct user, fetched via normal APIs (no WebSockets). Examples: new collection request, approved, rejected, pickup scheduled, waste collected, payment completed, recycling completed. | M |
| FR-SYS-04 | ImgBB uploads for category images, customer profile images, operator profile images, waste images, collection proof images. Upload optional except waste category images. Validate file type and size. | M |
| FR-SYS-05 | Form validation on frontend and backend for registration, login, collection requests, category creation, pricing, operator creation, recycling records, payment information. | M |
| FR-SYS-06 | Responsive on mobile, tablet, desktop; no horizontal scrolling or broken layouts. | M |

### 6.10 Challenge Requirements (Mandatory)

| ID | Requirement | Priority |
|---|---|---|
| CH-01 | Advanced search, sorting, filtering, and pagination on relevant Admin and Operator pages (and Customer lists where sensible). | C |
| CH-02 | Advanced JWT verification and role-based middleware in Express plus resource ownership enforcement across all roles. | C |
| CH-03 | Advanced MongoDB aggregation pipelines for dashboards: total collected waste by category; total recyclable and non-recyclable; monthly waste collection statistics; monthly revenue; area-wise collection statistics; recycling center performance; request status distribution. All from actual DB records. | C |
| CH-04 | Advanced payment and processing validation: prevent duplicate successful payments; prevent duplicate transaction processing; verify transaction details with gateway; validate actual collected quantities. | C |

### 6.11 UI Design Requirements

| ID | Requirement | Priority |
|---|---|---|
| UI-01 | Unique professional environmental theme; consistent heading fonts/sizes/colors; balanced paragraph spacing; readable fonts; uniform image sizes; consistent button styles; proper spacing/alignment; equal-sized cards; suitable icons/illustrations; subtle animations; latest X logo if X shown. | M |
| UI-02 | Dashboards: responsive sidebar; consistent color theme; full-width content; summary cards; charts; tables with pagination; search/filter controls; user profile section; notification interface; confirmation dialogs for destructive actions. | M |

### 6.12 Submission Requirements

| ID | Requirement | Priority |
|---|---|---|
| SUB-01 | Live frontend URL. | S |
| SUB-02 | Live backend URL. | S |
| SUB-03 | GitHub repository URL. | S |
| SUB-04 | Admin, Operator, and Customer demo credentials. | S |

---

## 7. Non-Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| NFR-01 | **Usability/Responsiveness:** all pages usable on mobile, tablet, desktop; no horizontal scroll; clear loading, empty, and error states. | M |
| NFR-02 | **Security:** passwords hashed by Better Auth; JWT verified on every protected API request; RBAC + ownership enforced server-side; input validated on both tiers; payment verified server-side; secrets in environment variables; image uploads validated. | M |
| NFR-03 | **Data integrity:** monetary snapshots at request creation; final fee computed only on backend; status transitions guarded atomically; one successful payment per request; audit-friendly status timeline. | M/C |
| NFR-04 | **Maintainability:** modular monorepo, typed contracts, shared enums, layered backend, consistent API envelope; no duplicated auth logic; business logic in backend. | R |
| NFR-05 | **Performance:** indexed queries; aggregation pipelines for dashboards; pagination on lists; server-side request timeouts for external APIs. No numeric SLA is defined by the assignment. | R |
| NFR-06 | **Compatibility:** current stable Chrome/Firefox/Edge/Safari; current Node.js LTS; MongoDB Atlas-compatible. | R |
| NFR-07 | **Reliability:** external integration failures (Stripe/ImgBB/Gemini) return clear errors without corrupting state; payment reconciliation is idempotent. | M/R |
| NFR-08 | **Privacy:** public pages expose only active catalogue data; customers see only their own records; operators see only assigned requests; API never returns sensitive auth fields (password hashes, tokens, JWKS private data). | M |
| NFR-09 | **Security hardening (recommended):** rate limiting, security headers, CORS allowlist, request size limits, magic-byte upload inspection, structured server logs without secrets. | R |

---

## 8. Requirement Gaps, Contradictions & Interpretations

The PDF leaves some details unspecified or in tension. Each item is resolved as a documented decision/assumption in `docs/DECISIONS.md`; resolved ODs are recorded with dates there. **OD-03 currency** is resolved (2026-12-17: **BDT**, integer minor units with 100 poisha = 1 BDT); the Stripe supported-country entity/account requirement remains an operational prerequisite for Stripe test/live keys (`DECISIONS.md §2.2`).

| ID | Gap / tension | Planned resolution |
|---|---|---|
| GAP-01 | Public categories page requires **"Examples of accepted waste"**, but Admin category fields omit it. | Add `acceptedExamples: string[]` to category schema + Admin form (AD-16). Mandatory to satisfy public page. |
| GAP-02 | Operator selects an **"active recycling center"**, but no page manages recycling centers. | Minimal Admin CRUD `/admin/recycling-centers` + `recyclingcenters` collection + endpoints #41–45 (OD-01 resolved 2026-12-17). |
| GAP-03 | Navbar/Footer require **About Us**, no section specifies its content. | Short static `/about` page with clearly standard/placeholder content (OD-02 resolved 2026-12-17). |
| GAP-04 | Footer requires Privacy Policy + Terms links, no page requirements. | Short static `/privacy-policy`, `/terms` pages with clearly standard/placeholder legal text; not legal advice (OD-02 resolved 2026-12-17). |
| GAP-05 | Step 5 says status becomes `AWAITING_PAYMENT` after collection; section 5.2-D says after **confirming** the final amount. | Two-step: collection submit → `COLLECTED`; operator confirm fee → `AWAITING_PAYMENT` (AD-10). |
| GAP-06 | "Profile" dropdown exists for all roles, but only Customer profile is specified in detail; operator profile image is required. | Shared profile pages for all roles: `/dashboard/profile`, `/operator/profile`, `/admin/profile` (OD-09 resolved 2026-12-17). |
| GAP-07 | Registration requires phone; Google sign-in may not provide phone. | Email/password registration requires phone; Google-created accounts may omit phone at sign-up, but Customer must complete a valid phone in `/dashboard/profile` before submitting a pickup request. `/dashboard/request-pickup` gates the form with a profile link; Express returns 400 `VALIDATION_ERROR` (details path `profile.phone`) if still missing/invalid (OD-04 resolved 2026-12-17). |
| GAP-08 | Notification list is described as examples ("Examples:"). | Define explicit notification trigger matrix in `WORKFLOW.md`; in-app only. |
| GAP-09 | Stack lists optional Motion; user confirmed Tailwind + shadcn/ui only. | Use CSS/Tailwind transitions; no Motion dependency (AD-14). |
| GAP-10 | Payment currency is unspecified. | **Resolved 2026-12-17 (OD-03): platform currency is BDT (Bangladeshi taka)**, stored as integer minor units with **100 poisha = 1 BDT** (two-decimal minor unit; lowercase `bdt` in stored snapshots/JSON/env). Single env-configured currency (`STRIPE_CURRENCY=bdt`, required, no fallback/default in code). Stripe remains the confirmed stack; Stripe does not support Bangladesh-based merchant accounts, so test/live Stripe operations require a supported-country entity/account (`DECISIONS.md §2.2`). |
| GAP-11 | "Reject before collection starts", "cancel before collection" — exact allowed statuses implied, not enumerated. | Customer cancel and Admin cancel allowed in `REQUESTED`, `APPROVED`, `SCHEDULED`; Admin reject allowed only in `REQUESTED` (APPROVED/SCHEDULED/later → 409 `INVALID_STATE`; after approval Admin cancels instead). No operator is assigned in REQUESTED, so reject notifies Customer only (OD-05 resolved 2026-12-17). |
| GAP-12 | "Pending Requests" and "Collected Requests" card definitions are ambiguous. | Explicit metric definitions in `WORKFLOW.md §9` (OD-06 resolved 2026-12-17). |
| GAP-13 | Pickup time slots not defined. | Shared fixed enum: `MORNING_09_12`, `AFTERNOON_12_15`, `EVENING_15_18` (OD-07 resolved 2026-12-17). |
| GAP-14 | "Deactivate categories already used in collection records" — meaning of "used". | Used = referenced by any request (any status); delete blocked, deactivate offered (AD-17). |
| GAP-15 | Stack says choose one of SSLCommerz or Stripe. | Stripe confirmed by user; no second gateway and no local-provider substitution without instructor approval + new ADR. **OD-03 currency resolved 2026-12-17 (BDT)**; Stripe does not support Bangladesh-registered merchant accounts, so Stripe test/live operations still require a supported-country business entity/account (`DECISIONS.md §2.2`). |
| GAP-16 | Request status `PAID` AND payment status `PAID` both listed. | Explicitly separate fields; both set `PAID` after verified payment; never merged (FR-WF-03/04). |
| GAP-17 | No refund flow or payment failure handling details beyond retry. | Stripe Checkout attempt model; failed/cancelled/expired attempts recorded FAILED; retry allowed; no refunds implemented (not required). |
| GAP-18 | Public "How It Works" order says "operator collects" then "customer pays" — matches actual status order (collection before payment). | Kept as written. |

---

## 9. Key Business Rules (Summary)

Detailed in `docs/WORKFLOW.md`; single source for implementation and tests.

- **BR-01** Request unit prices and category/area/customer info are snapshotted when the request is created; later catalogue changes never alter existing requests.
- **BR-02** Estimated fee = Σ `round(estimatedWeightKg × unitPricePerKgMinor)`; final fee = Σ `round(actualWeightKg × saved unitPricePerKgMinor)`. All fee math is server-side only.
- **BR-03** Client-submitted fee/price/status/operator fields are ignored or rejected; backend derives them.
- **BR-04** Customer can cancel only in `REQUESTED`, `APPROVED`, `SCHEDULED` (OD-05 resolved).
- **BR-05** Admin rejection requires a reason and is allowed only in `REQUESTED` (OD-05 resolved); in `APPROVED`/`SCHEDULED`/later it returns 409 `INVALID_STATE` — after approval, Admin cancels before collection instead.
- **BR-06** Admin reassignment allowed only before collection begins (`APPROVED`, `SCHEDULED`); operator must be active and role `operator`.
- **BR-07** Only verified Stripe payments mark a request/payment `PAID`; failed/cancelled/expired attempts stay `FAILED`; retries create new attempts; at most one `PAID` payment per request.
- **BR-08** Recycling recording requires request `PAID`; per category `recyclableWeightKg + nonRecyclableWeightKg = actualWeightKg` (tolerance 0.001 kg); center optional, must be active if provided.
- **BR-09** Completion requires request `PAID` and every item's recycling status `PROCESSED` (partial processing allowed per OD-11 resolved).
- **BR-10** Delete rules: categories/areas/recycling centers/operators only when unreferenced; requests only when no collection and no payment records.
- **BR-11** Activation/deactivation: inactive categories/areas/centers are hidden from new requests/public pages; historical records remain intact.
- **BR-12** Inactive/banned users cannot authenticate or call protected APIs even with an unexpired JWT.
- **BR-13** Customer must have a valid phone number on their profile before submitting a pickup request; Google-created accounts may omit phone at sign-up but must complete it via `/dashboard/profile` first. `/dashboard/request-pickup` gates the form with a prompt/link; Express returns 400 `VALIDATION_ERROR` (details path `profile.phone`) while missing/invalid (OD-04 resolved).

---

## 10. Assumptions

- Single platform currency is **BDT (Bangladeshi taka)**, configured by environment (`STRIPE_CURRENCY=bdt`, required, no fallback/default in code) and stored as integer minor units with **100 poisha = 1 BDT** (OD-03 resolved 2026-12-17). Payments use Stripe per the confirmed stack; because a Bangladesh-registered business cannot open a standard Stripe account, Stripe test/live operations require a supported-country entity/account (`DECISIONS.md §2.2`).
- Single waste-management company (one Admin role, many Admins technically allowed via DB state but bootstrap creates one; no Admin management UI required).
- Uploads are single-image per slot: category image, profile image, each waste item image, collection proof image.
- Weights are kilograms with up to 3 decimal places; money stored as integer minor units.
- Notification delivery is in-app only (DB + REST fetch); no email/SMS/push.
- No real-time updates (no WebSockets/polling required beyond fetch/refetch).
- Deployment providers chosen in Phase 16 (OD-12 resolved 2026-12-17; Stripe test/live keys require a supported-country account; OD-03 currency resolved BDT); architecture supports typical serverless/container hosts.
- English UI only.

---

## 11. Traceability Matrix (Assignment → Requirements → Phases)

| Assignment section | Requirement IDs | Primary phases |
|---|---|---|
| 1 Project Overview / 3 roles | §2, §4 | P03, P04, P08–P13 |
| 2.1 Navbar | FR-NAV-01..04 | P06, P03 |
| 2.2 Footer | FR-FOOT-01 | P06 |
| 3.1 Registration/Login/Google/Role restrictions | FR-AUTH-01..07 | P03, P04 |
| 3.2 RBAC + JWT + redirects | FR-AUTH-08..11 | P03, P04 |
| 4.1 Home | FR-HOME-01..06 | P06 |
| 4.2 Services | FR-SERV-01..02 | P06 |
| 4.3 Waste Categories | FR-CAT-01..03 | P06, P07 |
| 5.1 Customer Dashboard | FR-CUST-01..10 | P05, P08, P12, P13, P15 |
| 5.2 Operator Dashboard | FR-OPER-01..10 | P05, P11, P12, P13, P15 |
| 5.3 Admin Dashboard | FR-ADM-01..11 | P05, P07, P09, P10, P15 |
| 6.1 Complete Workflow | FR-WF-01..04, FR-PAY-01..07 | P08–P13 |
| 6.2 Payment | FR-PAY-01..07 | P12 |
| 6.3 Status Management | FR-WF-01..04 | P02, P08–P13 |
| 7 AI Integration | FR-AI-01..05 | P14 |
| 8.1 Loading states | FR-SYS-01 | All UI phases |
| 8.2 Error pages | FR-SYS-02 | P06, P15, P16 |
| 8.3 Notifications | FR-SYS-03 | P05, P08, P10–P13 |
| 8.4 Image upload | FR-SYS-04 | P05, P07, P08, P11 |
| 8.5 Form validation | FR-SYS-05 | All |
| 8.6 Responsive | FR-SYS-06, NFR-01 | All UI phases, P16 |
| 9 Challenges 1–4 | CH-01..04 | P04, P07, P08, P10–P13, P15, P16 |
| 10 Tech Stack | §3, ADRs | P01 |
| 11 UI Design | UI-01..02 | P06–P16 |
| Final Submission | SUB-01..04 | P16 |

---

## 12. Acceptance Summary (product level)

The product is acceptable when:

1. Every **M** and **C** requirement above is implemented and demonstrable on the deployed app.
2. All three role journeys work end-to-end: Customer request → Admin approve/assign → Operator schedule/collect/confirm fee → Customer pays via Stripe → Operator records recycling → Operator marks complete → Customer/Admin see recycling summary.
3. Negative/security cases hold: unauthorized/forbidden redirects, cross-user data isolation, duplicate payment prevention, tampered webhook rejection, invalid recycling sum rejection, delete guards, inactive category/area/operator rules.
4. All submission artifacts (SUB-01..04) are provided.
5. Decision records OD-01..OD-12 are recorded in `docs/DECISIONS.md` and resolved before the phase that needs them: as of 2026-12-17 OD-01, OD-02 and OD-04..OD-12 are resolved, and the OD-03 currency decision is **BDT** (100 poisha = 1 BDT); Stripe test/live operations still require a supported-country entity/account (`DECISIONS.md §2.2`).

<!-- END -->


# EVOLIX OS — MASTER SYSTEM AUDIT & REDEVELOPMENT DISCOVERY
**Document ID:** `01_MASTER_AUDIT`  
**Classification:** Internal Architectural Discovery & Security Audit  
**Organization:** Evolix Studio  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Author:** Principal Software Architect & Security Audit Team  
**Audit Date:** November 2, 2026  
**Status:** Complete — Discovery & Planning Only (Zero Code Modifications)

---

## 1. EXECUTIVE SUMMARY

An exhaustive, evidence-based architectural, security, database, and operational audit of **Evolix OS** was performed across the complete repository (`d:\evolix\Evolix-CRM`). Evolix OS is a custom-built, full-stack enterprise resource planning (ERP) and customer relationship management (CRM) application tailored specifically for Evolix Studio's digital agency operations (web development, custom software engineering, digital marketing, branding, and automation).

### Key Audit Findings at a Glance

1. **Architecture & Stack:**
   - Full-stack monolithic application powered by **Next.js 14.2.3** (App Router architecture with React 18 Server Components and Client Components), TypeScript 5.4.5, Tailwind CSS 3.4.3, Lucide React icons, and **Prisma ORM 5.14.0** connected to a serverless **PostgreSQL** database hosted on **Neon**.
   - Custom stateless authentication leveraging signed **JWTs (`jose` v6.2.8)** stored in an HTTP-only cookie (`evolix_session`), with password hashing via **`bcryptjs` v3.0.3**.
   - Backend logic is encapsulated in a dedicated service layer (`lib/services/*.ts`) consumed by 45+ Next.js Route Handlers (`app/api/**/route.ts`).

2. **Module Inventory:**
   - The application does not contain merely 8 modules; it contains **16 fully articulated modules and sub-systems**:
     1. Leads & Sales Pipeline (including Call Logging & Follow-up Workarea)
     2. Meetings & Discovery Scheduler
     3. Quotations & Proposal Generator (with print/PDF export engine)
     4. Clients & Corporate Contacts Registry
     5. Client Onboarding Tracker
     6. Projects & Milestones Management (Phased billing & progress)
     7. Team Tasks & Delegation (Accept/Decline workflow & subtasks)
     8. Workboard (Kanban cross-project executive task view)
     9. Invoices & Billing Engine
     10. Finance & Cashflow (Payments, Expenses, Expense Categories, Net Profit)
     11. Recurring Deals & Subscription Contracts (Automated billing periods)
     12. Attendance & Biometric/QR Kiosk (Shift tracking, Office QR, Auto-checkout)
     13. Team & Staff Management (Staff directory, role assignments)
     14. Communications & WhatsApp Gateway (Baileys WebSocket gateway & Evolution API)
     15. Notifications & Activity Audit Trail (58 distinct action types)
     16. Backup & Disaster Recovery (Table-by-table export, validation, checksums)

3. **Critical Quality & Compilation Blocker:**
   - **TypeCheck Failure:** A clean typecheck (`npx tsc --noEmit`) revealed **10 fatal TypeScript compilation errors** residing in `app/api/communications/send/route.ts`, `app/api/whatsapp/test-send/route.ts`, `lib/services/recurring.service.ts`, and `lib/services/whatsapp-automation.service.ts`. Currently, `npm run build` will fail in production/CI.
   - **Undeclared Production Dependencies:** The custom WhatsApp daemon in `scripts/whatsapp-gateway.ts` relies on `@whiskeysockets/baileys`, `pino`, and `qrcode`. None of these packages are declared in `package.json`. If a fresh environment runs `npm install`, these files fail immediately.
   - **Ephemeral Filesystem Writes:** WhatsApp automation and configuration settings write to local files (`.whatsapp_config.json`, `.whatsapp_auth/`) via `fs.writeFileSync`. On serverless deployment targets (such as Netlify), local disk writes are ephemeral and will break between serverless function invocations.

4. **Security & RBAC Posture:**
   - **The Good:** Financial APIs (`/api/finance/*`, `/api/invoices/*`) enforce strict server-side role checks (`requireCoFounder`) inside their route handlers and service layers. Intern dashboards execute zero financial queries.
   - **Vulnerabilities Discovered:**
     1. *Financial Leak in Project Phases:* In `lib/services/project.service.ts` (`formatProject`), while top-level project `contractValue` is stripped for interns, the nested milestone amounts (`phases[].amount`, `phases[].amountReceived`, `phases[].amountPending`) are **not stripped**, allowing interns to calculate total project financials.
     2. *Unauthenticated Auto-Checkout Endpoint:* In `app/api/attendance/auto-checkout/route.ts`, if the `CRON_SECRET` environment variable is unset, the authorization check evaluates to `false` and is bypassed entirely, allowing unauthenticated public callers to bulk check-out all employees.
     3. *Cookie Secure Flag Inconsistency:* In `app/api/auth/login/route.ts`, `secure: isSecure` only activates if `process.env.COOKIE_SECURE === "true"`, meaning HTTPS enforcement can be accidentally disabled in production if that specific variable is omitted.
     4. *JWT Secret Fallback:* Both `middleware.ts` and `lib/auth/jwt.ts` contain a hardcoded development fallback string (`evolix-os-super-secret-development-key-32-chars`).

5. **Redevelopment Viability:**
   - **Frontend Modernization:** Highly viable without touching the backend. The service layer and API routes return cleanly structured JSON envelopes (`{ success: true, data: ... }`). The existing UI is tightly coupled only to these JSON schemas, meaning all UI screens and components can be progressively redesigned into the requested warm-ivory / peach-orange modern SaaS visual system without altering database schemas or business calculations.
   - **New Modules:** Both the **Credentials Manager** and **Sites & Access Manager** can reuse the existing `Client`, `Project`, and `User` models cleanly without mutating existing tables, using foreign-key relational extensions.

---

## 2. REPOSITORY & TECHNICAL METADATA

| Property | Verified Value | Evidence File |
|---|---|---|
| **Repository Name** | `evolix-os` | `package.json#L2` |
| **Root Directory** | `D:\evolix\Evolix-CRM` | Filesystem |
| **Git Working Branch** | `master` | Git command output |
| **Git Remote Origin** | `main` / `origin/main` | Git command output |
| **Monorepo vs Single App** | Single Full-Stack Next.js Application | Project structure |
| **Primary Framework** | Next.js `14.2.3` (App Router) | `package.json#L24` |
| **Frontend Library** | React `18.3.1` / React-DOM `18.3.1` | `package.json#L25-L26` |
| **TypeScript Version** | TypeScript `5.4.5` | `package.json#L42` |
| **Styling Engine** | Tailwind CSS `3.4.3` + PostCSS `8.4.38` | `package.json#L38,40` |
| **Component Primitives** | Class Variance Authority (`0.7.0`), Clsx (`2.1.1`), Tailwind-Merge (`2.3.0`) | `package.json#L20,21,27` |
| **Icon System** | Lucide React (`0.378.0`) | `package.json#L23` |
| **Database ORM** | Prisma ORM `5.14.0` (`@prisma/client`) | `package.json#L18,39` |
| **Database Engine** | PostgreSQL (Serverless on Neon Cloud) | `prisma/schema.prisma#L6`, `.neon#L1-4` |
| **Neon Organization ID** | `org-holy-moon-81405806` | `.neon#L2` |
| **Neon Project ID** | `orange-haze-00538224` | `.neon#L3` |
| **Authentication Engine** | Custom JWT via `jose` `6.2.8` + `bcryptjs` `3.0.3` | `package.json#L19,22` |
| **Validation Library** | Zod `3.23.8` | `package.json#L28` |
| **Deployment Target** | Netlify (`@netlify/plugin-nextjs`, Node 18) | `netlify.toml#L1-9` |
| **Test Framework** | **None Installed** (No Jest, Vitest, Cypress, Playwright) | `package.json` |

---

## 3. ARCHITECTURAL OVERVIEW

Evolix OS is structured as a full-stack Next.js application following modern App Router design patterns.

```
                              ┌───────────────────────────────────────────────┐
                              │            Evolix OS Browser Client           │
                              │    (Server-rendered HTML + React 18 Islands)   │
                              └───────────────────────┬───────────────────────┘
                                                      │ HTTP / NextRequest
                                                      ▼
                              ┌───────────────────────────────────────────────┐
                              │           middleware.ts (Edge / Node)         │
                              │   - JWT verification (jose)                   │
                              │   - Route protection & role headers           │
                              └───────────────────────┬───────────────────────┘
                                                      │
                       ┌──────────────────────────────┴──────────────────────────────┐
                       │                                                             │
                       ▼ Page Navigation                                             ▼ API Fetch
        ┌───────────────────────────────┐                             ┌───────────────────────────────┐
        │  app/(dashboard)/**/page.tsx  │                             │    app/api/**/route.ts        │
        │  - Server Components          │                             │  - 45+ REST Route Handlers    │
        │  - Dynamic auth hydration     │                             │  - Zod request validation     │
        │  - Initial data fetching      │                             │  - Role verification guards   │
        └──────────────┬────────────────┘                             └───────────────┬───────────────┘
                       │                                                              │
                       └──────────────────────────────┬───────────────────────────────┘
                                                      │ Internal Service Calls
                                                      ▼
                                       ┌──────────────────────────────┐
                                       │     lib/services/*.ts        │
                                       │  - Lead & quotation flows    │
                                       │  - Project & task management │
                                       │  - Invoicing & net profit    │
                                       │  - Attendance calculations   │
                                       └──────────────┬───────────────┘
                                                      │
                                                      ▼
                                       ┌──────────────────────────────┐
                                       │       lib/db/prisma.ts       │
                                       │      Prisma Client Pool      │
                                       └──────────────┬───────────────┘
                                                      │ TLS TCP / Pooling
                                                      ▼
                                       ┌──────────────────────────────┐
                                       │   Neon Serverless Postgres   │
                                       │    (28 Normalized Tables)    │
                                       └──────────────────────────────┘
```

### Request Lifecycle
1. **Edge Interception:** Incoming browser requests hit `middleware.ts`. Requests to protected routes (`/dashboard`, `/leads`, `/finance`, etc.) or protected APIs (`/api/*`) are inspected for the `evolix_session` cookie. If valid, user ID and role are injected into downstream request headers (`x-user-id`, `x-user-role`).
2. **Page Layer:** Server components (`app/(dashboard)/**/page.tsx`) call `getCurrentUser()` via `lib/auth/session.ts` and fetch data directly from `lib/services/*.ts`, rendering client-side UI shells (`components/**`).
3. **API Layer:** Client components trigger mutations via `fetch("/api/...")`. Route handlers parse input using Zod schemas (`lib/validation/*.ts`), enforce server permissions (`lib/permissions/guards.ts`), execute transactions via Prisma (`lib/db/prisma.ts`), and return standardized JSON responses.

---

## 4. COMPREHENSIVE MODULE INVENTORY SUMMARY

A complete inventory identified **16 active operational modules**:

| # | Module Name | Primary Route | Role Access | Database Entities | Status |
|---|---|---|---|---|---|
| 1 | **Dashboard (Agency Command)** | `/dashboard` | CO_FOUNDER, INTERN, EMPLOYEE | `Lead`, `Client`, `Project`, `Task`, `Payment`, `Expense`, `Notification` | Implemented with evidence |
| 2 | **Leads & Pipeline** | `/leads` | CO_FOUNDER | `Lead`, `LeadActivity`, `LeadFollowUp`, `Meeting`, `CommunicationLog` | Implemented with evidence |
| 3 | **Meetings & Discovery** | Embedded in `/leads` & `/clients` | CO_FOUNDER, INTERN | `Meeting`, `MeetingReminder` | Implemented with evidence |
| 4 | **Quotations & Proposals** | `/quotations` | CO_FOUNDER | `Quotation`, `QuotationItem`, `Client`, `Opportunity` | Implemented with evidence (Print engine intact) |
| 5 | **Clients & Directory** | `/clients` | CO_FOUNDER, INTERN, EMPLOYEE | `Client`, `Contact`, `ClientBusinessContact`, `Project`, `Task` | Implemented with evidence |
| 6 | **Client Onboarding** | `/onboarding` | CO_FOUNDER, INTERN | `Onboarding`, `Client` | Implemented with evidence |
| 7 | **Projects & Milestones** | `/projects` | CO_FOUNDER, INTERN, EMPLOYEE | `Project`, `ProjectMember`, `ProjectPhase`, `Task` | Implemented with evidence |
| 8 | **Tasks & Delegation** | `/tasks` | CO_FOUNDER, INTERN, EMPLOYEE | `Task`, `Subtask`, `TaskComment`, `TaskAttachment` | Implemented with evidence (Accept/Decline flow verified) |
| 9 | **Workboard (Kanban)** | `/workboard` | CO_FOUNDER | `Task`, `Project`, `User` | Implemented with evidence |
| 10 | **Invoices & Billing** | `/invoices` | CO_FOUNDER | `Invoice`, `InvoiceItem`, `Payment`, `ProjectPhase` | Implemented with evidence |
| 11 | **Finance & Cashflow** | `/finance` | CO_FOUNDER strictly | `Payment`, `Expense`, `ExpenseCategory` | Implemented with evidence |
| 12 | **Recurring Contracts** | `/recurring` | CO_FOUNDER | `RecurringContract`, `RecurringBillingPeriod`, `Invoice` | Implemented with evidence (TS error in service) |
| 13 | **Attendance & Kiosk** | `/attendance`, `/attendance/kiosk` | CO_FOUNDER, INTERN, EMPLOYEE | `Attendance`, `User` | Implemented with evidence (QR scan & Kiosk) |
| 14 | **Team & Staff** | `/team` | CO_FOUNDER | `User`, `Attendance`, `Task`, `ProjectMember` | Implemented with evidence |
| 15 | **Communications & WhatsApp** | `/whatsapp`, modal dialogs | CO_FOUNDER | `MessageTemplate`, `CommunicationLog` | Partially implemented (Baileys gateway unbundled) |
| 16 | **Audit Trail & Backup** | `/activity`, `/backup` | CO_FOUNDER strictly | `ActivityLog`, `ScheduledJobRun` | Implemented with evidence (CLI + UI) |

---

## 5. DATABASE ARCHITECTURE OVERVIEW

The database schema (`prisma/schema.prisma`) comprises **28 models and 18 enums**.

### Enums
- `UserRole`: `CO_FOUNDER`, `INTERN`, `EMPLOYEE`
- `LeadStatus`: `NEW`, `CONTACTED`, `QUALIFIED`, `MEETING`, `PROPOSAL_SENT`, `NEGOTIATION`, `WON`, `LOST`
- `LeadPriority`: `LOW`, `MEDIUM`, `HIGH`, `URGENT`
- `LeadSource`: `INSTAGRAM`, `FACEBOOK`, `LINKEDIN`, `WHATSAPP`, `WEBSITE`, `REFERRAL`, `UPWORK`, `FIVERR`, `FREELANCER`, `COLD_OUTREACH`, `GOOGLE`, `COLD_CALL`, `EMAIL`, `EXISTING_CLIENT`, `WALK_IN`, `OTHER`
- `LeadActivityType`: `NOTE`, `CALL`, `EMAIL`, `WHATSAPP`, `MEETING`, `FOLLOW_UP`, `STATUS_CHANGE`, `ASSIGNMENT`
- `CallOutcome`: `CONNECTED`, `NOT_CONNECTED`, `BUSY`, `CALL_BACK`, `INTERESTED`, `NOT_INTERESTED`, `WRONG_NUMBER`, `MEETING_FIXED`, `OTHER`
- `FollowUpType`: `CALL`, `EMAIL`, `WHATSAPP`, `MEETING`, `OTHER`
- `MeetingType`: `ONLINE`, `OFFLINE`, `PHONE`, `GOOGLE_MEET`, `ZOOM`, `OTHER`
- `MeetingStatus`: `SCHEDULED`, `COMPLETED`, `CANCELLED`, `MISSED`
- `ClientStatus`: `ONBOARDING`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `INACTIVE`, `ARCHIVED`
- `OnboardingStatus`: `NOT_STARTED`, `IN_PROGRESS`, `WAITING_FOR_CLIENT`, `COMPLETED`, `CANCELLED`
- `ProjectServiceType`: `WEBSITE`, `SOFTWARE`, `BRANDING`, `SOCIAL_MEDIA`, `DIGITAL_MARKETING`, `SEO`, `THREE_D_ANIMATION`, `PRODUCT_PHOTOGRAPHY`, `ECOMMERCE`, `AI_AUTOMATION`, `OTHER`
- `ProjectStatus`: `PLANNING`, `IN_PROGRESS`, `ON_HOLD`, `COMPLETED`, `CANCELLED`
- `PhaseStatus`: `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `ON_HOLD`
- `TaskStatus`: `ASSIGNED`, `ACCEPTED`, `DECLINED`, `IN_PROGRESS`, `SUBMITTED`, `COMPLETED`, `CANCELLED`, `BLOCKED`, `WAITING_CLIENT`
- `PaymentMethod`: `BANK_TRANSFER`, `UPI`, `CASH`, `CARD`, `OTHER`
- `PaymentStatus`: `UNPAID`, `PARTIAL`, `PENDING`, `PAID`, `FAILED`, `REFUNDED`
- `AttendanceStatus`: `PRESENT`, `ABSENT`, `HALF_DAY`, `LEAVE`

### Structural Characteristics
- **Primary Keys:** Every model uses UUID string primary keys generated via `@default(uuid()) @db.Uuid`.
- **Financial Precision:** Currency fields (`contractValue`, `amount`, `estimatedValue`, `monthlyAmount`, `unitRate`) use `@db.Decimal(12, 2)` to eliminate floating-point rounding errors.
- **Relational Integrity:** Foreign keys enforce strict referential actions:
  - Critical ownership entities (e.g. `Client` referenced by `Project`, `Payment`, `Invoice`) utilize `onDelete: Restrict`.
  - Dependent sub-entities (e.g. `ProjectPhase`, `TaskComment`, `Subtask`, `QuotationItem`, `InvoiceItem`) utilize `onDelete: Cascade`.
  - Optional user assignments utilize `onDelete: SetNull`.

---

## 6. AUTHENTICATION & ACCESS CONTROL (RBAC)

### User Role Reality Check
The initial prompt stated:
> *"The intended organizational structure includes: Co-Founders, Team Leaders, and Interns."*

**Verified Implementation Finding:**
- The Prisma schema (`prisma/schema.prisma#L10-14`) contains **only three roles**:
  `CO_FOUNDER`, `INTERN`, `EMPLOYEE`.
- **There is NO `TEAM_LEAD` or `TEAM_LEADER` role in the database schema or TypeScript types.**
- In `lib/permissions/guards.ts#L35`, `EMPLOYEE` is treated identically to `INTERN` (`requireIntern` checks `INTERN || EMPLOYEE || CO_FOUNDER`).
- In `lib/services/dashboard.service.ts#L25-28`, `EMPLOYEE` is currently unhandled and throws `AppError.forbidden("Unrecognized user role.")`.
- **Architectural Conclusion:** Team Leader functionality must be introduced by adding a migration for `TEAM_LEADER` enum value and establishing dedicated permission guards.

### Actual Access Matrix Discovered in Code

| Feature / Resource | CO_FOUNDER | EMPLOYEE | INTERN | Server Enforcement Mechanism |
|---|:---:|:---:|:---:|---|
| **View Agency Financials (Revenue, Profit, Cashflow)** | ✅ Full | ❌ Blocked | ❌ Blocked | `requireCoFounder` in API routes & services |
| **Manage Invoices & Payments** | ✅ Full | ❌ Blocked | ❌ Blocked | `middleware.ts` + `requireCoFounder` |
| **View Leads & Manage Pipeline** | ✅ Full | ❌ Blocked | ❌ Blocked | `middleware.ts` + `requireCoFounder` |
| **Quotations & Estimates** | ✅ Full | ❌ Blocked | ❌ Blocked | `middleware.ts` + `requireCoFounder` |
| **Recurring Contracts** | ✅ Full | ❌ Blocked | ❌ Blocked | `middleware.ts` + `requireCoFounder` |
| **Projects (Create & Delete)** | ✅ Full | ❌ Blocked | ❌ Blocked | `requireCoFounder` in `project.service.ts` |
| **Projects (View & Update Phases)** | ✅ Full | ⚠️ Member only | ⚠️ Member only | `requireProjectAccess` (Owner or Member) |
| **Project Financials (Milestone Amounts)** | ✅ Full | ⚠️ **LEAKED** | ⚠️ **LEAKED** | `formatProject` fails to strip phase amounts |
| **Tasks (Create & Assign)** | ✅ Full | ⚠️ Member | ⚠️ Member | `requireProjectAccess` |
| **Tasks (Accept, Decline, Submit)** | ✅ Full | ✅ Assigned | ✅ Assigned | Assigned user check in `task.service.ts` |
| **Team Management & Role Changes** | ✅ Full | ❌ Blocked | ❌ Blocked | `requireCoFounder` |
| **Attendance Check-In & Check-Out** | ✅ Full | ✅ Self | ✅ Self | `user.id` matching in `attendance.service.ts` |
| **Kiosk Display Mode** | ✅ Full | ✅ View | ✅ View | Public/Session verified |
| **Backup Export & System Audit Logs** | ✅ Full | ❌ Blocked | ❌ Blocked | `requireCoFounder` strictly |

---

## 7. CRITICAL SECURITY & TECHNICAL RISKS IDENTIFIED

### Risk 1: Financial Information Leak in Project Milestones (Severity: HIGH)
- **File:** `lib/services/project.service.ts#L27-66, L109-112`
- **Description:** In `formatProject()`, top-level project `contractValue`, `amountReceived`, and `amountPending` are conditionally omitted for non-founders:
  ```ts
  contractValue: userRole === "CO_FOUNDER" && project.contractValue ? Number(project.contractValue) : undefined
  ```
  However, inside `phasesList` (lines 52, 57, 58), the milestone amounts (`amount`, `amountReceived`, `amountPending`) are mapped directly without any role check. An intern assigned to a project can inspect the network response and calculate the total financial value by summing phase amounts.
- **Remediation:** Apply `userRole === "CO_FOUNDER"` checks to `ProjectPhaseItem` financial properties before returning to client.

### Risk 2: Unauthenticated Auto-Checkout Route (Severity: HIGH)
- **File:** `app/api/attendance/auto-checkout/route.ts#L8-12`
- **Description:** The endpoint is meant for a scheduled cron job to auto-checkout users at midnight. The authorization check is written as:
  ```ts
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  ```
  If `CRON_SECRET` is not set in `.env`, `process.env.CRON_SECRET` is falsy, the `if` condition evaluates to `false`, and the route executes without any authentication. Anyone on the internet could trigger a bulk checkout.
- **Remediation:** Enforce `if (!process.env.CRON_SECRET || authHeader !== ...)`.

### Risk 3: Broken TypeScript Build (`next build` Failure) (Severity: CRITICAL)
- **Files:**
  - `app/api/communications/send/route.ts#L31`
  - `app/api/whatsapp/test-send/route.ts#L109, L122`
  - `lib/services/recurring.service.ts#L283`
  - `lib/services/whatsapp-automation.service.ts#L111, 157, 208, 260, 317, 356, 399`
- **Description:** Executing `npx tsc --noEmit` fails with 10 compilation errors. Specifically, `SendCommunicationDirectParams` in `lib/services/communication.service.ts` does not accept `userId`, and `InvoiceWhereInput` in `recurring.service.ts` uses `recurringBillingPeriods` (plural) instead of Prisma's expected relation name `recurringBillingPeriod` (singular). This blocks deployment on Netlify or Vercel.
- **Remediation:** Update the parameter interfaces and Prisma relation queries to restore type safety.

### Risk 4: Undeclared WhatsApp Dependencies (Severity: MEDIUM)
- **File:** `scripts/whatsapp-gateway.ts#L7-16`
- **Description:** `@whiskeysockets/baileys`, `pino`, and `qrcode` are imported in the gateway script and present in local `node_modules`, but missing from `package.json`. In fresh CI environments, this script will fail to load.
- **Remediation:** Move `@whiskeysockets/baileys`, `pino`, and `qrcode` into `package.json` or isolate the WhatsApp gateway as a standalone microservice.

### Risk 5: Inconsistent Cookie Secure Flag (Severity: LOW)
- **File:** `app/api/auth/login/route.ts#L53`
- **Description:** The cookie configuration sets `secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "true"`. If `COOKIE_SECURE` is omitted from production environment variables, session cookies will be transmitted without the `Secure` flag.
- **Remediation:** Default `secure: process.env.NODE_ENV === "production"`.

---

## 8. EXPLICIT ANSWERS TO THE 15 ARCHITECTURAL QUESTIONS

### 1. Can we redesign the existing frontend without replacing the backend?
**YES, 100% CONFIRMED.** The existing backend is decoupled from presentation through Next.js Route Handlers (`app/api/**/route.ts`) and the service layer (`lib/services/**.ts`). All controllers return standard JSON payloads (`ApiResponse<T>`). No backend rewrite is needed.

### 2. Is the current frontend architecture suitable for progressive modernization?
**YES.** Next.js App Router allows modular, screen-by-screen replacement. We can redesign individual route directories (`app/(dashboard)/leads/page.tsx`, `app/(dashboard)/dashboard/page.tsx`) and component folders without breaking adjacent functional screens.

### 3. Which existing UI components should be reused?
- **Base UI Primitives:** `components/ui/modal.tsx`, `components/ui/confirm-dialog.tsx`, `components/ui/drawer.tsx`, `components/ui/toast.tsx`, `components/ui/tabs.tsx`, and `components/ui/badge.tsx` (re-skinned with new color tokens).
- **Specialized Complex UI:**
  - `components/quotations/quotation-document-preview.tsx` (the print/PDF engine is strictly styled and works cleanly).
  - `components/attendance/camera-scanner-modal.tsx` & `office-qr-modal.tsx` (hardware camera & QR generation logic).
  - `components/opportunities/opportunity-wizard-modal.tsx` (multi-step operational wizard logic).

### 4. Which components should be replaced?
- `components/layout/sidebar.tsx`: Replace dark navy background (`#122238`) and teal accents (`#14b8a6`) with the warm ivory, compact navigation shell with circular icon containers.
- `components/layout/header.tsx`: Replace with the modern dark charcoal search pill, refined notification flyout, and clean user profile pill.
- `components/dashboard/cofounder-dashboard.tsx` & `intern-dashboard.tsx`: Replace with modern rounded bento-grid cards, soft orange/peach gradient accents, and Recharts gradient curves.
- `components/finance/finance-stat-cards.tsx` & `finance-chart.tsx`: Modernize visual presentation to match ClientRidge style.
- All filter bars (`*-filter-bar.tsx`) and data tables (`*-list-table.tsx`): Update to minimalist borders, rounded corners, and soft hover states.

### 5. Which business workflows are most sensitive to regression?
1. **Lead Conversion to Client & Onboarding:** `convertLeadToClient()` in `lib/services/lead.service.ts` executes an ACID Prisma transaction that updates Lead to WON, generates a Client, creates an Onboarding record, compiles lead activity notes, and alerts founders.
2. **Quotation to Project Data Transfer:** `convertQuotationToProjectData()` in `lib/services/quotation.service.ts` converts accepted quotations into project deliverables.
3. **Task Assignment & Accept/Decline Workflow:** Status state machine (`ASSIGNED` → `ACCEPTED` / `DECLINED` with reason → `IN_PROGRESS` → `SUBMITTED` → `COMPLETED`) must not be bypassed in the UI.
4. **Attendance QR Validation & IST Timezone Calculations:** Shifts are keyed to `Asia/Kolkata` date strings; modifying time handling risks corrupting attendance logs.
5. **Print Styles for Quotations:** CSS `@media print` rules in `app/globals.css` and `#quotation-print-portal` must remain intact.

### 6. What existing database entities can the two new modules reuse?
Both modules can directly link to:
- `Client` (`clients.id` UUID)
- `Project` (`projects.id` UUID)
- `User` (`users.id` UUID for account owners, assignees, and audit actors)
- `ActivityLog` (`activity_logs` with new `EntityType` enum entries)
- `Notification` (`notifications` for expiration alerts)

### 7. What minimum backend changes are necessary for the new modules?
- **Schema Additions (Non-destructive):**
  - Add `credentials` and `credential_access_logs` models.
  - Add `managed_sites`, `site_infrastructure_components`, and `domain_records` models.
  - Extend `EntityType` enum with `CREDENTIAL`, `MANAGED_SITE`, `INFRASTRUCTURE`.
  - Extend `ActivityAction` enum with `CREDENTIAL_CREATED`, `CREDENTIAL_ACCESSED`, `SITE_CREATED`, `SITE_UPDATED`.
- **New Service Layer Files:**
  - `lib/services/credentials.service.ts`
  - `lib/services/sites.service.ts`
- **New Route Handlers:**
  - `app/api/credentials/**/route.ts`
  - `app/api/sites/**/route.ts`

### 8. Should Credentials Manager use an external vault or native encryption?
**RECOMMENDATION: A HYBRID ARCHITECTURE (Option A-Prime).**
- *Phase 1 (Immediate / Safest):* Implement **Metadata Registry + External Vault Referencing** (Bitwarden/1Password deep URI schemes: `bitwarden://uuid` or 1Password item references). Evolix OS stores accounts, providers, URLs, usernames, client links, and permission policies, but delegates secret storage to dedicated enterprise vaults.
- *Phase 2 (Optional Native Vault):* If native secrets storage is required, use **AES-256-GCM Envelope Encryption** with an external KMS/Master Key outside the database, strict per-record decryption logs, and Co-Founder only access. Storing plaintext secrets or single-key symmetrical secrets inside PostgreSQL is strictly rejected.

### 9. How should Sites & Access Manager link to clients and projects?
- Many client sites correspond 1:1 with a client's deliverable project, but mature clients have multiple sites (e.g. web app, marketing landing page, documentation portal, staging site).
- Therefore, a `ManagedSite` entity must have a mandatory foreign key to `clientId` (`Client`) and an **optional foreign key to `projectId` (`Project`)**.
- Components (Frontend, Backend, Database, DNS, Repository) are child entities linked to `ManagedSite`, with optional references to `CredentialAccount`.

### 10. What is the safest implementation order?
1. **Phase 1 — Quality & Security Hardening:** Fix the 10 TypeScript compilation errors, patch the milestone phase leak, and secure the auto-checkout endpoint.
2. **Phase 2 — Design System & Shell Modernization:** Implement the warm ivory / peach gradient tokens, modern sidebar, and header in `components/layout/`.
3. **Phase 3 — Dashboard & Core Modules Redesign:** Modernize Dashboard, Leads, Clients, Projects, Tasks, and Finance screens iteratively.
4. **Phase 4 — Credentials Manager Module:** Introduce database schema extensions, service layer, and UI for credentials management.
5. **Phase 5 — Sites & Access Manager Module:** Introduce sites, infrastructure components, domain tracker, and credential linkages.
6. **Phase 6 — Testing & Deployment Hardening:** Verification against regression checklist and production Netlify deployment.

### 11. What is the current security posture based on code inspection?
**Overall Rating: Moderate-to-High (7/10).**
- *Strengths:* Good database normalization, parameterized Prisma queries (eliminating SQL injection), strong JWT authentication, robust password hashing with bcrypt, dedicated audit logging table with 58 action types.
- *Weaknesses:* Missing `Secure` cookie enforcement when `COOKIE_SECURE` env is missing; unauthenticated auto-checkout when `CRON_SECRET` is unset; milestone financial leak to interns; JWT fallback key present in source code.

### 12. What must be fixed before production deployment?
1. **Resolve 10 TypeScript errors** in `app/api/communications/send/route.ts`, `app/api/whatsapp/test-send/route.ts`, `lib/services/recurring.service.ts`, and `lib/services/whatsapp-automation.service.ts`.
2. **Patch Project Phase financial leak** in `lib/services/project.service.ts`.
3. **Secure Auto-Checkout Route** in `app/api/attendance/auto-checkout/route.ts`.
4. **Set production `AUTH_SECRET`** with >= 32 random characters and mandate HTTPS `Secure` cookies.
5. **Add missing dependencies** (`@whiskeysockets/baileys`, `pino`, `qrcode`) to `package.json` if the WhatsApp daemon is to be run.

### 13. Which existing features are incomplete or potentially broken?
1. **WhatsApp Multi-Device Gateway:** `scripts/whatsapp-gateway.ts` is an uncompiled Node.js script using local disk auth `.whatsapp_auth/`, which will not persist on serverless platforms (Netlify).
2. **Settings Persistence:** `lib/services/whatsapp-automation.service.ts` writes configuration to `.whatsapp_config.json` via local `fs.writeFileSync`.
3. **Employee Role Handling:** Users assigned role `EMPLOYEE` are rejected with `Unrecognized user role` when visiting `/dashboard` because `dashboard.service.ts#L23-28` only handles `CO_FOUNDER` and `INTERN`.
4. **Team Leader Role:** Non-existent in the schema despite business requirements.

### 14. What should we test before and after the redesign?
- **Before Redesign:** Run TypeScript compilation (`tsc --noEmit`), execute linting (`next lint`), and perform manual baseline verification of the 12 acceptance scenarios in `scripts/verify-acceptance-scenarios.ts` in a staging environment.
- **After Redesign:**
  - Verify lead-to-client conversion flow end-to-end.
  - Verify quotation creation, calculation, and A4 print/PDF layout.
  - Verify task state transitions (Assign → Accept/Decline → Submit → Complete).
  - Verify intern account cannot access `/finance` or receive financial amounts in API payloads.
  - Verify attendance check-in/out and QR scanner responsiveness on mobile devices.

### 15. What information must be confirmed manually by the Evolix team?
1. **Team Leader Role Definition:** Should `TEAM_LEADER` be a distinct Prisma `UserRole` enum or an organizational title/permission flag on `EMPLOYEE`?
2. **WhatsApp Gateway Hosting Strategy:** Will Evolix host the Baileys daemon on a persistent VPS (e.g. Render, Railway, DigitalOcean) with a webhook to Next.js, or use an external provider (Evolution API)?
3. **Credentials Storage Preference:** Is Evolix standardizing on an external company vault (Bitwarden/1Password) with deep-linking, or is an in-database AES-256 encrypted vault required?
4. **Netlify vs Alternative Hosting:** Given that Netlify serverless functions do not support long-running background daemons (such as the Baileys socket) or persistent local disk storage, is there a plan to split the WhatsApp daemon to a separate service?

---

## 9. DOCUMENTATION SUITE DIRECTORY MAP

This master audit is accompanied by six detailed engineering blueprints located in `docs/evolix-audit/`:

1. **`01_MASTER_AUDIT.md`** *(This document)*: Executive summary, stack verification, security posture, and final architectural recommendations.
2. **`02_ARCHITECTURE_AND_DATA_FLOW.md`**: Complete architectural diagrams, request flows, state machines, and Mermaid ER diagrams.
3. **`03_MODULE_AND_FEATURE_INVENTORY.md`**: Screen-by-screen, endpoint-by-endpoint analysis of all 16 modules with status classifications.
4. **`04_DEPLOYMENT_AND_SECURITY_AUDIT.md`**: Deep dive into hosting, environment variables catalog, RBAC matrix, and security remediation.
5. **`05_FRONTEND_REDESIGN_BLUEPRINT.md`**: Design system tokens, ClientRidge warm ivory/peach aesthetic specs, component overhaul strategy, and role dashboards.
6. **`06_NEW_MODULES_BLUEPRINT.md`**: Detailed technical specifications, data models, APIs, and UIs for Credentials Manager and Sites & Access Manager.
7. **`07_IMPLEMENTATION_ROADMAP.md`**: Phased, prioritized engineering task breakdown, Git branching strategy, safety guidelines, and release criteria.


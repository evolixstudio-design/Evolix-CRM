# EVOLIX OS — COMPLETE SYSTEM AUDIT & REDEVELOPMENT DOSSIER
**Document ID:** `EVOLIX_OS_MASTER_REVIEW_DOSSIER`  
**Classification:** Complete Architectural Discovery & Engineering Specification for External AI Review  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Organization:** Evolix Studio  
**Audit Date:** November 2, 2026  
**Status:** Complete Architectural Baseline (Zero Application Code Modified)

---

> ### 🤖 INSTRUCTIONS FOR THE REVIEWING AI
> You are acting as a **Principal Software Architect, Senior Security Auditor, and Lead DevOps Engineer**.
> 
> This document is a complete, self-contained, evidence-based architectural dossier of **Evolix OS**. It captures the verified implementation state of the codebase, its 16 functional modules, data models, active security vulnerabilities, frontend modernization specifications, and plans for two new operational modules (**Credentials Manager** and **Sites & Access Manager**).
> 
> **Your objectives during review:**
> 1. Evaluate the proposed **"Premium Orange Gradient SaaS"** frontend redesign and component reuse strategy.
> 2. Validate the **Credentials Manager** hybrid vault architecture (metadata registry + external Bitwarden/1Password deep-linking vs. native in-DB AES-256 encryption).
> 3. Review the **Sites & Access Manager** relational model and multi-provider infrastructure mapping.
> 4. Verify the **Sprint 0** pre-requisite hardening plan (fixing 10 fatal TypeScript compilation errors and patching security vulnerabilities).
> 5. Confirm whether the proposed phased roadmap satisfies zero-regression requirements for critical agency workflows (lead conversion, A4 quotation printing, task accountability, and IST attendance).

---

## 1. PROJECT & BUSINESS CONTEXT

- **Product:** Evolix OS
- **Organization:** Evolix Studio
- **Business Domains:** Digital marketing, custom website engineering, bespoke software development, brand identity design, AI automation, and ongoing retainer client services.
- **Repository Location:** `d:\evolix\Evolix-CRM` (Single full-stack Next.js repository).
- **Hosting Target:** Netlify Serverless Functions (`@netlify/plugin-nextjs`, Node.js 18) and Neon Cloud Serverless PostgreSQL (`orange-haze-00538224`).
- **Core Purpose:** Single operational source of truth managing inquiries, quotations, client onboarding, project deliverables, staff accountability, attendance shifts, expenses, invoices, and cashflow.

---

## 2. VERIFIED TECHNOLOGY STACK

All versions and packages were verified from `package.json`, `package-lock.json`, and environment configurations:

| Layer | Technology | Version | Key Notes |
|---|---|---|---|
| **Framework** | Next.js App Router | `14.2.3` | React Server Components + Client Components |
| **Frontend Runtime** | React / React-DOM | `18.3.1` | Concurrent mode, hooks, portal modals |
| **Language** | TypeScript | `5.4.5` | Strict mode enabled, ES5 target, Bundler resolution |
| **Styling System** | Tailwind CSS | `3.4.3` | PostCSS 8.4.38, custom CVA / clsx / tailwind-merge |
| **Iconography** | Lucide React | `0.378.0` | Comprehensive SVG icon system |
| **Database ORM** | Prisma ORM | `5.14.0` | 28 tables, 18 enums, relational client pool |
| **Database Engine** | PostgreSQL 16 | Serverless on Neon Cloud | Org: `org-holy-moon-81405806` / Proj: `orange-haze-00538224` |
| **Auth & Security** | `jose` (JWT) + `bcryptjs` | `6.2.8` / `3.0.3` | Stateless HS256 JWT in HTTP-only `evolix_session` cookie |
| **Data Validation** | Zod | `3.23.8` | Schema validation across all API route handlers |
| **Cloud Hosting** | Netlify | Node 18 | Configured via `netlify.toml` build command |
| **Testing Tooling** | **None Installed** | None | No Jest, Vitest, Cypress, or Playwright installed |

---

## 3. SYSTEM TOPOLOGY & ARCHITECTURAL DATA FLOW

```mermaid
flowchart TB
    subgraph Browser["Browser Client Layer"]
        UI_RSC["Next.js Server Pages (SSR / RSC)"]
        UI_Client["Client Components ('use client')"]
        UI_Modals["Controlled Modals & Drawers"]
        UI_Print["A4 Print Engine (#quotation-print-portal)"]
    end

    subgraph Edge["Edge & Middleware Layer"]
        MW["middleware.ts (Edge / Node)"]
        CookieJar["Cookie: evolix_session (HTTP-only)"]
    end

    subgraph API["Backend API Layer (Next.js Route Handlers)"]
        Routes_Auth["/api/auth/*"]
        Routes_Leads["/api/leads/*"]
        Routes_Clients["/api/clients/*"]
        Routes_Projects["/api/projects/*"]
        Routes_Tasks["/api/tasks/*"]
        Routes_Finance["/api/finance/*"]
        Routes_Invoices["/api/invoices/*"]
        Routes_Attendance["/api/attendance/*"]
    end

    subgraph Core["Domain Services Layer (lib/services/*.ts)"]
        Svc_Lead["lead.service.ts"]
        Svc_Client["client.service.ts"]
        Svc_Project["project.service.ts"]
        Svc_Task["task.service.ts"]
        Svc_Finance["finance.service.ts"]
        Svc_Invoice["invoice.service.ts"]
        Svc_Attendance["attendance.service.ts"]
    end

    subgraph Persistence["Persistence & Database Layer"]
        PrismaPool["Prisma Client Pool (lib/db/prisma.ts)"]
        NeonDB[("Neon Cloud PostgreSQL 16\n(28 Relational Tables)")]
    end

    Browser -->|HTTP Requests| MW
    MW -->|Route Protection & Auth Headers| API
    MW -->|Hydrate SSR| UI_RSC
    UI_Client -->|Fetch JSON| API
    API --> Core
    Core --> PrismaPool
    PrismaPool --> NeonDB
```

---

## 4. MASTER MODULE INVENTORY (ALL 16 DISCOVERED MODULES)

| # | Module Name | Primary Route | Permitted Roles | Database Tables Involved | Status & Findings |
|---|---|---|---|---|---|
| 1 | **Dashboard** | `/dashboard` | `CO_FOUNDER`, `INTERN` | `Lead`, `Client`, `Project`, `Task`, `Payment`, `Expense` | **Functional** (Crash bug: role `EMPLOYEE` unhandled) |
| 2 | **Leads & Pipeline** | `/leads` | `CO_FOUNDER` strictly | `Lead`, `LeadActivity`, `LeadFollowUp`, `Meeting` | **Functional** (Call logs & follow-up workarea intact) |
| 3 | **Meetings** | Embedded | `CO_FOUNDER`, `INTERN` | `Meeting`, `MeetingReminder`, `User` | **Functional** (Google Meet, Zoom, internal alerts) |
| 4 | **Quotations** | `/quotations` | `CO_FOUNDER` strictly | `Quotation`, `QuotationItem`, `Client`, `Opportunity` | **Functional** (Strict 2-page A4 print engine intact) |
| 5 | **Clients** | `/clients` | `CO_FOUNDER`, `INTERN` | `Client`, `Contact`, `ClientBusinessContact`, `Project` | **Functional** (Normalized phone/email contacts) |
| 6 | **Onboarding** | `/onboarding` | `CO_FOUNDER`, `INTERN` | `Onboarding`, `Client` | **Functional** (Initialized automatically on lead conversion) |
| 7 | **Projects** | `/projects` | `CO_FOUNDER`, `INTERN` | `Project`, `ProjectMember`, `ProjectPhase`, `Task` | **Functional** (**Security leak:** milestone amounts exposed) |
| 8 | **Tasks** | `/tasks` | `CO_FOUNDER`, `INTERN`, `EMPLOYEE` | `Task`, `Subtask`, `TaskComment`, `TaskAttachment` | **Functional** (Accept/Decline reason state machine) |
| 9 | **Workboard** | `/workboard` | `CO_FOUNDER` strictly | `Task`, `Project`, `User` | **Functional** (Kanban board cross-project view) |
| 10 | **Invoices** | `/invoices` | `CO_FOUNDER` strictly | `Invoice`, `InvoiceItem`, `Payment`, `ProjectPhase` | **Functional** (Sequential IDs `EVX-INV-YYYYMM-XXXX`) |
| 11 | **Finance** | `/finance` | `CO_FOUNDER` strictly | `Payment`, `Expense`, `ExpenseCategory` | **Functional** (Atomic net profit aggregation) |
| 12 | **Recurring** | `/recurring` | `CO_FOUNDER` strictly | `RecurringContract`, `RecurringBillingPeriod` | **Partially Broken** (1 fatal TypeScript error in service) |
| 13 | **Attendance** | `/attendance`, `/kiosk` | `CO_FOUNDER`, `INTERN`, `EMPLOYEE` | `Attendance`, `User` | **Functional** (**Security flaw:** unauthenticated auto-checkout) |
| 14 | **Team & Staff** | `/team` | `CO_FOUNDER` strictly | `User`, `Attendance`, `Task`, `ProjectMember` | **Functional** (Staff provisioning & workload status) |
| 15 | **WhatsApp** | `/whatsapp` | `CO_FOUNDER` strictly | `MessageTemplate`, `CommunicationLog` | **Partially Broken** (9 TS errors; missing Baileys packages) |
| 16 | **Audit & Backup** | `/activity`, `/backup` | `CO_FOUNDER` strictly | `ActivityLog`, `ScheduledJobRun`, all 28 tables | **Functional** (58 action types; JSON export/restore CLI) |

---

## 5. CRITICAL BUSINESS WORKFLOWS & LOGIC PROTECTION

### 5.1 Atomic Lead-to-Client Conversion
Implemented in `lib/services/lead.service.ts#L817`. Must execute in a single ACID transaction:
1. Validate lead exists and has not already been converted.
2. Update `Lead.status = WON` and set `convertedAt = new Date()`.
3. Concatenate all historical `LeadActivity` logs into formatted client notes.
4. Create `Client` record with `convertedFromLeadId = leadId` and `status = ONBOARDING`.
5. Create `Onboarding` record with `status = NOT_STARTED` carrying over services and estimated deal value.
6. Write immutable `ActivityLog` entry (`action: LEAD_CONVERTED`).
7. Dispatch internal notifications to all active Co-Founders.

### 5.2 Task Accountability State Machine
Implemented in `lib/services/task.service.ts#L413-500`:
- **Assignment:** Task created with status `ASSIGNED`.
- **Acceptance:** Assignee must click Accept (`acceptTask()`), setting status to `ACCEPTED` and clearing `declineReason`.
- **Decline:** Assignee can decline (`declineTask()`) only by submitting a mandatory reason of $\ge 3$ characters. Status becomes `DECLINED` and the creator is notified.
- **Submission & Approval:** Assignee marks `SUBMITTED`. Only founders/managers can approve to `COMPLETED`.

### 5.3 Cashflow & Net Profit Calculations
Implemented in `lib/services/finance.service.ts#L97`:
$$\text{Total Paid Revenue} = \sum \text{Payment.amount} \quad [\text{WHERE status} = \text{PAID}]$$
$$\text{Total Expenses} = \sum \text{Expense.amount}$$
$$\mathbf{Net\ Profit} = \mathbf{Total\ Paid\ Revenue} - \mathbf{Total\ Expenses}$$
$$\text{Total Pending Inflow} = \sum \text{Payment.amount} \quad [\text{WHERE status} = \text{PENDING}]$$

### 5.4 Attendance & Shift Normalization
Implemented in `lib/services/attendance.service.ts`:
- All dates are normalized to Indian Standard Time (`Asia/Kolkata`) using `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })`. Shifts crossing midnight or recorded from varying server clocks are correctly attributed to the local business day.
- Dynamic Office QR code uses an HMAC signature: `SHA256(dateStr + ":" + AUTH_SECRET).slice(0, 16)`.

---

## 6. DATABASE ARCHITECTURE & RELATIONAL TOPOLOGY

```mermaid
erDiagram
    User ||--o{ Lead : "assignedTo"
    User ||--o{ Client : "assignedTo"
    User ||--o{ Project : "owns"
    User ||--o{ ProjectMember : "staffs"
    User ||--o{ Task : "assignedTasks"
    User ||--o{ Payment : "recordedPayments"
    User ||--o{ Expense : "recordedExpenses"
    User ||--o{ Attendance : "logs"

    Lead ||--o| Client : "converts to"
    Lead ||--o{ LeadActivity : "activities"
    Lead ||--o{ LeadFollowUp : "followUps"
    Lead ||--o{ Meeting : "meetings"
    Lead ||--o{ Quotation : "quotes"

    Client ||--o| Onboarding : "onboarding"
    Client ||--o{ Project : "projects"
    Client ||--o{ Quotation : "quotes"
    Client ||--o{ Invoice : "invoices"
    Client ||--o{ Payment : "payments"
    Client ||--o{ RecurringContract : "contracts"
    Client ||--o{ ClientBusinessContact : "contacts"
    Contact ||--o{ ClientBusinessContact : "linkedTo"

    Project ||--o{ ProjectMember : "members"
    Project ||--o{ ProjectPhase : "phases"
    Project ||--o{ Task : "tasks"
    Project ||--o{ Invoice : "invoices"
    Project ||--o{ Payment : "payments"

    ProjectPhase ||--o{ Task : "tasks"
    ProjectPhase ||--o{ Payment : "payments"

    Task ||--o{ Subtask : "subtasks"
    Task ||--o{ TaskComment : "comments"
    Task ||--o{ TaskAttachment : "files"

    Quotation ||--o{ QuotationItem : "items"
    Invoice ||--o{ InvoiceItem : "items"
    Invoice ||--o{ Payment : "payments"

    RecurringContract ||--o{ RecurringBillingPeriod : "periods"
```

- **Primary Keys:** UUID v4 across all 28 tables (`@id @default(uuid()) @db.Uuid`).
- **Precision:** `@db.Decimal(12, 2)` for all monetary values (`contractValue`, `amount`, `unitRate`, `monthlyAmount`).
- **Referential Integrity:** `onDelete: Restrict` on critical parent records (`Client` referenced by `Project`, `Payment`, `Invoice`); `onDelete: Cascade` on dependent child entities (`ProjectPhase`, `Subtask`, `TaskComment`, `QuotationItem`, `InvoiceItem`).

---

## 7. SECURITY & ACCESS CONTROL (RBAC) AUDIT

### 7.1 Role Reality Check
- **Schema Roles:** `CO_FOUNDER`, `INTERN`, `EMPLOYEE`.
- **Missing Roles:** **There is NO `TEAM_LEAD` or `TEAM_LEADER` role.**
- **Access Rule:** Interns must never access financial metrics or financial dashboard cards.

### 7.2 Security Vulnerability Register

| ID | Severity | OWASP Category | Finding & Impact | File Location | Remediation |
|---|:---:|---|---|---|---|
| **SEC-1** | **HIGH** | A01: Broken Access Control | **Project Phase Financial Leak:** While project `contractValue` is stripped for interns, `phases[].amount`, `amountReceived`, and `amountPending` are exposed in `/api/projects/[id]`. Interns can calculate total project contract value by summing milestone amounts. | `lib/services/project.service.ts#L52` | Strip `amount`, `amountReceived`, and `amountPending` from `ProjectPhaseItem` when `userRole !== "CO_FOUNDER"`. |
| **SEC-2** | **HIGH** | A07: Identification Failures | **Unauthenticated Shift Auto-Checkout:** If `CRON_SECRET` is unset in `.env`, the validation `process.env.CRON_SECRET && ...` evaluates to `false`, allowing unauthenticated public requests to trigger bulk checkout of all staff. | `app/api/attendance/auto-checkout/route.ts#L10` | Enforce: `if (!cronSecret \|\| authHeader !== `Bearer ${cronSecret}`)`. |
| **SEC-3** | **MEDIUM** | A05: Security Misconfiguration | **Hardcoded JWT Fallback Key:** `middleware.ts` silently falls back to `"evolix-os-super-secret-development-key-32-chars"` if `AUTH_SECRET` is missing. | `middleware.ts#L11` | Throw startup error if `AUTH_SECRET` is missing or $< 32$ chars. |
| **SEC-4** | **MEDIUM** | A05: Security Misconfiguration | **Cookie Secure Flag Omission:** Cookie `secure` attribute requires `COOKIE_SECURE === "true"`. If omitted in production, session cookies are transmitted over insecure HTTP. | `app/api/auth/login/route.ts#L53` | Set `secure: process.env.NODE_ENV === "production"`. |
| **SEC-5** | **LOW** | Availability | **Dashboard Crash for `EMPLOYEE`:** Visiting `/dashboard` as `EMPLOYEE` throws `AppError.forbidden("Unrecognized user role.")`. | `lib/services/dashboard.service.ts#L28` | Route `EMPLOYEE` through `getInternDashboardData` or dedicated team view. |

---

## 8. DEPLOYMENT & BUILD GATE BLOCKERS

### 8.1 The 10 Fatal TypeScript Errors (`npx tsc --noEmit`)
Production builds (`next build` on Netlify) currently fail due to 10 compilation errors:
1. `app/api/communications/send/route.ts#L31`: Property `userId` does not exist in type `SendCommunicationDirectParams`.
2. `app/api/whatsapp/test-send/route.ts#L109`: Property `userId` does not exist in type `SendCommunicationDirectParams`.
3. `app/api/whatsapp/test-send/route.ts#L122`: Property `communication` does not exist on type `EvolutionGoResponse<any>`.
4. `lib/services/recurring.service.ts#L283`: Relation `recurringBillingPeriods` (plural) does not exist on `InvoiceWhereInput` (Prisma schema expects singular `recurringBillingPeriod`).
5. `lib/services/whatsapp-automation.service.ts` (lines 111, 157, 208, 260, 317, 356, 399): Passing undeclared `userId` property to `sendCommunicationDirect`.

### 8.2 Missing Package Declarations
`scripts/whatsapp-gateway.ts` imports `@whiskeysockets/baileys`, `pino`, and `qrcode`. None are declared in `package.json`. Fresh CI/CD clones will fail during dependency installation.

### 8.3 Ephemeral Disk Writes on Serverless
WhatsApp configuration writes to local disk (`.whatsapp_config.json` and `.whatsapp_auth/`). Netlify functions run in ephemeral serverless execution environments; disk writes are lost between function invocations.

---

## 9. OBJECTIVE A: FRONTEND MODERNIZATION BLUEPRINT

### Visual Identity Specifications (ClientRidge Aesthetic)
- **Primary Canvas:** Warm ivory (`#faf9f6` / `#fdfbf7`) replacing cold gray (`#f8fafc`).
- **Brand Accents:** Vivid coral orange (`#f97316`) and deep burnt orange (`#ea580c`), with soft peach container fills (`#fff7ed` / `#ffedd5`).
- **Dark Charcoal Search Pill:** High-contrast pill in top header (`bg-[#1c1917] text-stone-200 rounded-full px-5 py-2.5 w-96 shadow-md`).
- **Compact Circular Navigation:** 40x40px circular icon backgrounds (`rounded-full bg-[#f4f1ea] hover:bg-orange-50 hover:text-orange-600`), active state illuminated in vibrant orange (`bg-[#ea580c] text-white shadow-sm shadow-orange-500/30`).
- **Spacious Bento Cards:** Rounded 24px cards (`rounded-2xl` / `rounded-3xl`) with ultra-soft shadows (`rgba(28, 25, 23, 0.04)`) and subtle borders (`border-[#ede8df]`).

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  EVOLIX OS — MODERNIZED TOP HEADER                                                                     │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│  [ BRAND ]         ┌──────────────────────────────────────┐     ┌───┐    ┌───┐    ┌─────────────────┐  │
│  EVOLIX OS         │ 🔍 Search anything (⌘K)              │     │🔔2│    │☀️ │    │👤 Qusai [CF]    │  │
│                    └──────────────────────────────────────┘     └───┘    └───┘    └─────────────────┘  │
├──────────────┬─────────────────────────────────────────────────────────────────────────────────────────┤
│ SIDEBAR      │ MAIN CONTENT WORKSPACE (Warm Ivory Canvas: #faf9f6)                                     │
│              │                                                                                         │
│ (⭕) Dash     │ ┌────────────────────────────── BENTO-GRID DASHBOARD ────────────────────────────────┐  │
│              │ │ ┌───────────────────────────┐ ┌───────────────────────────┐ ┌────────────────────┐ │  │
│ (⭕) Leads    │ │ │ TOTAL REVENUE (Gradient)  │ │ ACTIVE PROJECTS           │ │ NET PROFIT         │ │  │
│              │ │ │ ₹14,85,000                │ │ 12 In-Flight Deliverables │ │ ₹9,20,000 (62%)    │ │  │
│ (⭕) Clients  │ │ └───────────────────────────┘ └───────────────────────────┘ └────────────────────┘ │  │
│              │ │ ┌───────────────────────────────────────────┐ ┌──────────────────────────────────┐ │  │
│ (⭕) Projects │ │ │ MONTHLY CASHFLOW ANALYTICS (Recharts Area)│ │ UPCOMING MILESTONES              │ │  │
│              │ │ │ (Smooth Peach/Orange Gradient Spline)     │ │ • Acme Corporate (Due 3d)        │ │  │
│ (⭕) Tasks    │ │ └───────────────────────────────────────────┘ └──────────────────────────────────┘ │  │
│              │ └──────────────────────────────────────────────────────────────────────────────────────┘  │
│ (⭕) Finance  │                                                                                         │
│              │                                                                                         │
│ (⭕) Creds    │                                                                                         │
│              │                                                                                         │
│ (⭕) Sites    │                                                                                         │
└──────────────┴─────────────────────────────────────────────────────────────────────────────────────────┘
```

### Component Overhaul Plan

| Component | Verdict | Action |
|---|:---:|---|
| `components/layout/sidebar.tsx` | **REPLACE** | Replace dark navy (`#122238`) with warm ivory, circular icon containers, and collapsible mobile drawer. |
| `components/layout/header.tsx` | **REPLACE** | Replace with dark charcoal search pill (`⌘K`), glowing notification bell, and user profile pill. |
| `components/layout/dashboard-shell.tsx` | **MODIFY** | Retain shell composition; update background token from `bg-slate-50` to `bg-[#faf9f6]`. |
| `components/dashboard/cofounder-dashboard.tsx` | **REPLACE** | Rebuild as responsive Bento Grid with Recharts area curves and team workload rings. |
| `components/dashboard/intern-dashboard.tsx` | **REPLACE** | Rebuild as personal workspace bento with zero financial data. |
| `components/quotations/quotation-document-preview.tsx` | **RETAIN STRICTLY** | **Do not modify.** Preserves the 2-page A4 print portal (`#quotation-print-portal`) and `@media print` rules. |
| `components/attendance/camera-scanner-modal.tsx` | **RETAIN ENGINE** | Retain `html5-qrcode` engine; restyle modal borders and buttons. |

---

## 10. OBJECTIVES B & C: NEW OPERATIONAL MODULES BLUEPRINTS

### 10.1 Objective B: Credentials Manager Module
- **Problem Statement:** Evolix manages accounts across Render, Netlify, Vercel, Hostinger, Cloudflare, GoDaddy, GitHub, Neon, Stripe, and Google. Credentials are currently scattered in local notes or private vaults, creating offboarding risks and bottlenecking developers.
- **Architectural Recommendation: Hybrid Model (Option A-Prime)**
  - *Standard:* Evolix OS serves as the single source of truth for **metadata** (Title, Category, Provider, Login URL, Username/Email, MFA Status, Client/Project FK, Access Level) and deep-links directly into Bitwarden or 1Password items (`vaultItemReference: "bitwarden://vault?id=..."`).
  - *In-App Vault (Optional):* Supports optional AES-256-GCM encrypted secrets for non-critical shared staging tokens, guarded by founder password re-prompt and immutable access logs (`CredentialAccessLog`).
- **Prisma Schema Extension:**
  ```prisma
  model CredentialAccount {
    id                  String                @id @default(uuid()) @db.Uuid
    clientId            String?               @db.Uuid
    projectId           String?               @db.Uuid
    title               String
    category            CredentialCategory    @default(HOSTING)
    providerName        String
    loginUrl            String?
    usernameOrEmail     String
    vaultType           String?               @default("BITWARDEN")
    vaultItemReference  String?
    encryptedSecret     String?
    encryptionIv        String?
    authTag             String?
    mfaEnabled          Boolean               @default(false)
    mfaMethod           String?
    accessLevel         CredentialAccessLevel @default(CO_FOUNDERS_ONLY)
    internalOwnerId     String?               @db.Uuid
    lastVerifiedAt      DateTime?
    createdAt           DateTime              @default(now())
    updatedAt           DateTime              @updatedAt

    client              Client?               @relation("ClientCredentials", fields: [clientId], references: [id], onDelete: SetNull)
    project             Project?              @relation("ProjectCredentials", fields: [projectId], references: [id], onDelete: SetNull)
    internalOwner       User?                 @relation("CredentialOwner", fields: [internalOwnerId], references: [id], onDelete: SetNull)
    accessLogs          CredentialAccessLog[]
    linkedComponents    SiteComponent[]       @relation("ComponentCredentials")
    @@map("credential_accounts")
  }
  ```

---

### 10.2 Objective C: Sites & Access Manager Module
- **Problem Statement:** Multiple client digital properties have distributed components (Vercel frontend, Render backend, Neon database, GoDaddy registrar, Cloudflare DNS, GitHub repo). Agency staff lack a unified source of truth to answer where systems are deployed, which branch is in production, when domains expire, and who is responsible for renewals.
- **Prisma Schema Extension:**
  ```prisma
  model ManagedSite {
    id                    String              @id @default(uuid()) @db.Uuid
    clientId              String              @db.Uuid
    projectId             String?             @db.Uuid
    siteName              String
    primaryUrl            String
    siteType              SiteType            @default(WEB_APPLICATION)
    status                SiteStatus          @default(LIVE_PRODUCTION)
    projectManagerId      String?             @db.Uuid
    leadDeveloperId       String?             @db.Uuid
    uptimeStatus          String?             @default("HEALTHY")
    launchDate            DateTime?
    createdAt             DateTime            @default(now())
    updatedAt             DateTime            @updatedAt

    client                Client              @relation("ClientManagedSites", fields: [clientId], references: [id], onDelete: Restrict)
    project               Project?            @relation("ProjectManagedSites", fields: [projectId], references: [id], onDelete: SetNull)
    components            SiteComponent[]
    domains               DomainRecord[]
    @@map("managed_sites")
  }

  model SiteComponent {
    id                    String              @id @default(uuid()) @db.Uuid
    siteId                String              @db.Uuid
    credentialAccountId   String?             @db.Uuid
    componentType         ComponentType       @default(FRONTEND)
    providerName          String
    environment           String              @default("PRODUCTION")
    deploymentUrl         String?
    dashboardUrl          String?
    repositoryUrl         String?
    branchName            String?             @default("main")
    buildFramework        String?

    site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)
    credentialAccount     CredentialAccount?  @relation("ComponentCredentials", fields: [credentialAccountId], references: [id], onDelete: SetNull)
    @@map("site_components")
  }

  model DomainRecord {
    id                    String              @id @default(uuid()) @db.Uuid
    siteId                String              @db.Uuid
    domainName            String
    registrarName         String
    dnsProvider           String
    expirationDate        DateTime?
    autoRenewEnabled      Boolean             @default(true)
    sslStatus             String?             @default("ACTIVE")
    renewalParty          RenewalBillingParty @default(CLIENT_DIRECT)

    site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)
    @@map("domain_records")
  }
  ```

---

## 11. PHASED IMPLEMENTATION ROADMAP

```
Sprint 0: Pre-requisite Hardening & Build Fixes (CRITICAL GATE)
   ├── Resolve 10 TypeScript compilation errors in communication & recurring services
   ├── Patch Project Milestone financial amount leakage in formatProject()
   ├── Secure unauthenticated Auto-Checkout route (/api/attendance/auto-checkout)
   ├── Mandate HTTPS Secure cookie enforcement in auth/login
   └── Add missing Baileys, Pino & QRCode dependencies to package.json
   │
Sprint 1: Design System & Modern Shell Overhaul
   ├── Integrate warm ivory (#faf9f6), stone charcoal (#1c1917), and peach/orange tokens
   ├── Modernize Sidebar with compact circular icon backgrounds
   ├── Implement Top Header Bar with dark charcoal search pill (⌘K)
   └── Restyle base UI primitives (buttons, modals, drawers, cards, badges)
   │
Sprint 2: Core CRM Modules Bento Redesign
   ├── Redesign Executive & Intern Dashboards with Recharts gradient splines
   ├── Redesign Leads Pipeline (Table + Kanban segmented toggle & quick drawer)
   ├── Redesign Clients Directory & 360° Profile View
   ├── Redesign Projects & Tasks (Milestone steppers, Accept/Decline action pills)
   └── Redesign Finance & Attendance (Preserving strict A4 quotation print engine)
   │
Sprint 3: Credentials Manager Module Development
   ├── Add CredentialAccount & CredentialAccessLog models to prisma/schema.prisma
   ├── Implement lib/services/credentials.service.ts with role-based access filtering
   ├── Implement /api/credentials route handlers
   └── Build /credentials registry UI & Client 360° credentials tab
   │
Sprint 4: Sites & Access Manager Module Development
   ├── Add ManagedSite, SiteComponent & DomainRecord models to prisma/schema.prisma
   ├── Implement lib/services/sites.service.ts with infrastructure mapping & domain expiry checks
   ├── Implement /api/sites route handlers
   └── Build /sites interactive topology view & domain renewal calendar
   │
Sprint 5: Production Release & Regression Verification
   ├── Execute automated test suite (12 acceptance scenarios)
   ├── Verify 0 TypeScript errors & 0 ESLint warnings
   └── Execute zero-downtime deployment to Netlify & Neon
```

---

## 12. ANSWERS TO THE 15 CORE ARCHITECTURAL QUESTIONS

1. **Can we redesign the existing frontend without replacing the backend?**  
   **YES.** The backend service layer and Route Handlers return clean JSON envelopes (`ApiResponse<T>`); no backend rewrite is required.
2. **Is the current frontend architecture suitable for progressive modernization?**  
   **YES.** Next.js App Router allows modular, screen-by-screen replacement without cross-screen disruption.
3. **Which existing UI components should be reused?**  
   Base UI primitives (`modal.tsx`, `drawer.tsx`, `toast.tsx`), camera scanner (`camera-scanner-modal.tsx`), and the **strict A4 print engine** (`quotation-document-preview.tsx`).
4. **Which components should be replaced?**  
   Dark navy sidebar (`sidebar.tsx`), top header (`header.tsx`), monolithic dashboard grids, and dense tables.
5. **Which business workflows are most sensitive to regression?**  
   Atomic lead-to-client conversion transaction, quotation mathematical calculations & A4 print CSS, task accept/decline state machine, and IST attendance date normalization.
6. **What existing database entities can the two new modules reuse?**  
   `Client`, `Project`, `User`, `ActivityLog`, and `Notification`.
7. **What minimum backend changes are necessary for the new modules?**  
   Additive Prisma models (`CredentialAccount`, `ManagedSite`, `SiteComponent`, `DomainRecord`), two new domain service files, and standard route handlers.
8. **Should Credentials Manager use an external vault or native encryption?**  
   **Hybrid (Option A-Prime):** Use Evolix OS for the metadata registry, client/project linking, and deep URI links to Bitwarden/1Password (`bitwarden://...`). Native in-DB encrypted secrets should be restricted to non-critical staging tokens.
9. **How should Sites & Access Manager link to clients and projects?**  
   Mandatory foreign key to `clientId` (`Client`) and optional foreign key to `projectId` (`Project`), allowing multi-site client portfolios.
10. **What is the safest implementation order?**  
    **Sprint 0:** Fix 10 TS errors & security flaws → **Sprint 1:** Design system & shell → **Sprint 2:** Core CRM modules → **Sprint 3:** Credentials Manager → **Sprint 4:** Sites & Access Manager → **Sprint 5:** Production release.
11. **What is the current security posture based on code inspection?**  
    **Moderate-to-High (7/10).** Strong parameterized Prisma queries and password hashing, but vulnerable to milestone phase financial leakage, unauthenticated auto-checkout when env vars are omitted, and hardcoded JWT fallback keys.
12. **What must be fixed before production deployment?**  
    Resolve the 10 TypeScript compilation errors, patch the milestone phase leak, secure the auto-checkout route, mandate HTTPS cookies, and declare missing Baileys packages in `package.json`.
13. **Which existing features are incomplete or potentially broken?**  
    Baileys WhatsApp daemon (unbundled packages & ephemeral local disk writes), recurring invoice generation (TypeScript syntax error in Prisma query), and the unhandled `EMPLOYEE` role in dashboard routing.
14. **What should we test before and after the redesign?**  
    Execute `npx tsc --noEmit` and `npm run lint`. Validate the 12 acceptance scenarios in `scripts/verify-acceptance-scenarios.ts`. Verify zero financial leakage to interns via API responses.
15. **What information must be confirmed manually by the Evolix team?**  
    Team Leader role specification (enum vs organizational flag), WhatsApp daemon hosting environment (standalone VPS vs Netlify), and company-wide password vault tool preference (Bitwarden vs 1Password).

---

## 13. AUDIT REPOSITORY FILE INDEX

This master dossier is corroborated by the detailed audit documents on disk:
- Master Audit: [`docs/evolix-audit/01_MASTER_AUDIT.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/01_MASTER_AUDIT.md)
- Architecture & Data Flow: [`docs/evolix-audit/02_ARCHITECTURE_AND_DATA_FLOW.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/02_ARCHITECTURE_AND_DATA_FLOW.md)
- Module & Feature Inventory: [`docs/evolix-audit/03_MODULE_AND_FEATURE_INVENTORY.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/03_MODULE_AND_FEATURE_INVENTORY.md)
- Deployment & Security Audit: [`docs/evolix-audit/04_DEPLOYMENT_AND_SECURITY_AUDIT.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/04_DEPLOYMENT_AND_SECURITY_AUDIT.md)
- Frontend Redesign Blueprint: [`docs/evolix-audit/05_FRONTEND_REDESIGN_BLUEPRINT.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/05_FRONTEND_REDESIGN_BLUEPRINT.md)
- New Modules Blueprint: [`docs/evolix-audit/06_NEW_MODULES_BLUEPRINT.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/06_NEW_MODULES_BLUEPRINT.md)
- Implementation Roadmap: [`docs/evolix-audit/07_IMPLEMENTATION_ROADMAP.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/07_IMPLEMENTATION_ROADMAP.md)
- Consolidated AI Dossier: [`docs/evolix-audit/EVOLIX_OS_COMPLETE_AUDIT_AND_REVIEW_DOSSIER.md`](file:///d:/evolix/Evolix-CRM/docs/evolix-audit/EVOLIX_OS_COMPLETE_AUDIT_AND_REVIEW_DOSSIER.md)

---
*End of Dossier. Ready for external AI review and architectural approval.*


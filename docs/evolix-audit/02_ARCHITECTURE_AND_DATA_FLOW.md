# EVOLIX OS — SYSTEM ARCHITECTURE AND DATA FLOW
**Document ID:** `02_ARCHITECTURE_AND_DATA_FLOW`  
**Classification:** Technical Architecture & Engineering Reference  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Complete Technical Blueprint

---

## 1. HIGH-LEVEL APPLICATION ARCHITECTURE

Evolix OS is engineered as a monolithic Next.js 14.2.3 application leveraging the React 18 App Router paradigm. Presentation, business logic, authorization, database abstraction, and background jobs are unified within a single repository, deployed as serverless functions backed by a managed cloud PostgreSQL database.

```mermaid
flowchart TB
    subgraph ClientLayer["Frontend Client Layer (Browser)"]
        UI_Pages["Next.js Server Pages (SSR / RSC)"]
        UI_Client["React 18 Interactive Components ('use client')"]
        UI_Modals["Modals & Drawers (Portals)"]
        UI_Print["A4 Print Engine (#quotation-print-portal)"]
    end

    subgraph EdgeLayer["Edge / Middleware Layer"]
        MW["middleware.ts (NextRequest interceptor)"]
        CookieJar["Cookie: evolix_session (HTTP-only)"]
    end

    subgraph BackendLayer["Backend Application Layer (Node.js / App Router)"]
        subgraph APIRoutes["Next.js Route Handlers (app/api/**/route.ts)"]
            AuthRoutes["/api/auth/*"]
            LeadRoutes["/api/leads/*"]
            ClientRoutes["/api/clients/*"]
            ProjectRoutes["/api/projects/*"]
            TaskRoutes["/api/tasks/*"]
            FinanceRoutes["/api/finance/*"]
            InvoiceRoutes["/api/invoices/*"]
            AttendanceRoutes["/api/attendance/*"]
            BackupRoutes["/api/backup/*"]
        end

        subgraph ValidationLayer["Validation & Error Pipeline"]
            ZodSchemas["Zod Validation (lib/validation/*.ts)"]
            ErrorHandler["handleApiError & AppError (lib/errors)"]
        end

        subgraph SecurityLayer["Security & Access Guards"]
            AuthGuards["requireAuth, requireCoFounder, requireIntern (lib/permissions)"]
            AccessGuards["requireProjectAccess, requireTaskAccess, requireClientAccess"]
        end

        subgraph ServiceLayer["Domain Services (lib/services/*.ts)"]
            LeadSvc["lead.service.ts"]
            ClientSvc["client.service.ts"]
            ProjectSvc["project.service.ts"]
            TaskSvc["task.service.ts"]
            FinanceSvc["finance.service.ts"]
            InvoiceSvc["invoice.service.ts"]
            AttendanceSvc["attendance.service.ts"]
            BackupSvc["backup.service.ts"]
        end
    end

    subgraph DataLayer["Persistence Layer"]
        PrismaClient["Prisma ORM 5.14.0 Client Pool"]
        NeonDB[("Neon Serverless PostgreSQL Database")]
    end

    ClientLayer -->|HTTP Requests| MW
    MW -->|Authorize & Forward| APIRoutes
    MW -->|SSR Hydration| UI_Pages
    UI_Client -->|Fetch API (JSON)| APIRoutes
    APIRoutes --> ZodSchemas
    APIRoutes --> SecurityLayer
    SecurityLayer --> ServiceLayer
    ServiceLayer --> PrismaClient
    PrismaClient --> NeonDB
    ErrorHandler -.->|Standard JSON Response| UI_Client
```

---

## 2. FRONTEND ARCHITECTURE & COMPONENT MODEL

### 2.1 Server Components vs. Client Components

The frontend rigorously separates server-side data hydration from client-side stateful reactivity:

1. **Page Containers (`app/(dashboard)/**/page.tsx`):**
   - Implemented as **React Server Components (RSC)**.
   - Execute directly in the Node.js runtime.
   - Enforce authentication via `await requireAuth()` before rendering.
   - Fetch initial data directly from the service layer (e.g. `await getDashboardData(user)`), avoiding an unnecessary internal HTTP round-trip on first paint.
   - Pass strongly typed data payloads as props into client-side view components.

2. **Interactive Views & Components (`components/**`):**
   - Declared with `"use client"`.
   - Manage local UI state (`React.useState`, `React.useReducer`, `React.useCallback`).
   - Coordinate asynchronous updates via `fetch("/api/...")`.
   - Implement optimistic UI updates, toast alerts (`components/ui/toast.tsx`), and confirmation dialogs (`components/ui/confirm-dialog.tsx`).

### 2.2 Shell & Layout Composition

The dashboard layout is managed through a layered shell structure:

```
app/layout.tsx (Root HTML, Inter font, Global CSS)
└── app/(dashboard)/layout.tsx (Server session hydration: getCurrentUser())
    └── components/layout/dashboard-shell.tsx (Desktop Sidebar + Mobile Drawer + Top Header)
        ├── components/layout/sidebar.tsx (Navigation links filtered by user.role)
        ├── components/layout/header.tsx (Global search, notifications polling, theme toggle, profile)
        └── <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
```

### 2.3 Modal & Dialog Orchestration Pattern

Evolix OS does not use routing modals (`@modal/default.tsx`). Instead, it uses **Controlled Client-Side Component Modals**:
- State resides in the parent page or table component (e.g., `isCreateModalOpen: boolean`, `selectedLeadId: string | null`).
- Modals render inside custom portals (`components/ui/modal.tsx`) with backdrop blur and escape key handlers.
- When an operation completes, the modal triggers an `onSuccess()` callback that invalidates and refreshes parent data.

---

## 3. BACKEND & API ARCHITECTURE

### 3.1 REST API Route Conventions

All API endpoints follow standardized REST conventions:
- **Base Route:** `/api/[resource]` (e.g., `/api/leads`, `/api/projects`, `/api/finance/payments`)
- **Entity Route:** `/api/[resource]/[id]` (e.g., `/api/leads/[id]`, `/api/tasks/[id]`)
- **Action Route:** `/api/[resource]/[id]/[action]` (e.g., `/api/leads/[id]/convert`, `/api/tasks/[id]/accept`, `/api/tasks/[id]/decline`)
- **Dynamic Configuration:** Every route file exports `export const dynamic = "force-dynamic";` to prevent Next.js from caching dynamic operational queries.

### 3.2 Response & Error Envelope Specification

Every endpoint returns a consistent JSON contract defined in `types/index.ts`:

#### Success Response
```json
{
  "success": true,
  "data": { ... }
}
```

#### Paginated Success Response
```json
{
  "success": true,
  "data": {
    "items": [ ... ],
    "total": 128,
    "page": 1,
    "limit": 10,
    "totalPages": 13
  }
}
```

#### Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input data",
    "fields": {
      "email": ["Invalid email address format"],
      "amount": ["Amount must be greater than zero"]
    }
  }
}
```

### 3.3 Centralized Error Handling Pipeline

Errors are managed through custom subclass `AppError` (`lib/errors/index.ts`):
- `AppError.unauthorized()` → HTTP 401
- `AppError.forbidden()` → HTTP 403
- `AppError.notFound()` → HTTP 404
- `AppError.conflict()` → HTTP 409
- `AppError.unprocessableEntity()` → HTTP 422
- `AppError.internal()` → HTTP 500

The catch-block helper `handleApiError(error)` catches any `AppError`, logs the stack trace internally, and serializes the safe JSON envelope to the client. Unhandled runtime or database exceptions are caught and sanitized to prevent leaking database connection strings or raw SQL errors.

---

## 4. DATABASE ENTITY RELATIONSHIPS

The database contains 28 normalized tables. The diagram below illustrates the core operational domain:

```mermaid
erDiagram
    User ||--o{ Lead : "assigned to"
    User ||--o{ Client : "assigned to"
    User ||--o{ Project : "owns"
    User ||--o{ ProjectMember : "participates in"
    User ||--o{ Task : "assigned to"
    User ||--o{ Payment : "records"
    User ||--o{ Expense : "records"
    User ||--o{ Attendance : "logs"

    Lead ||--o| Client : "converts into"
    Lead ||--o{ LeadActivity : "contains"
    Lead ||--o{ LeadFollowUp : "schedules"
    Lead ||--o{ Meeting : "has"
    Lead ||--o{ Quotation : "receives"

    Client ||--o| Onboarding : "initiates"
    Client ||--o{ Project : "commissions"
    Client ||--o{ Quotation : "receives"
    Client ||--o{ Invoice : "billed to"
    Client ||--o{ Payment : "pays"
    Client ||--o{ RecurringContract : "subscribes"
    Client ||--o{ ClientBusinessContact : "links"
    Contact ||--o{ ClientBusinessContact : "linked to"

    Project ||--o{ ProjectMember : "staffed by"
    Project ||--o{ ProjectPhase : "divided into"
    Project ||--o{ Task : "contains"
    Project ||--o{ Invoice : "generates"
    Project ||--o{ Payment : "credited to"
    Project ||--o{ Expense : "incurs"

    ProjectPhase ||--o{ Task : "groups"
    ProjectPhase ||--o{ Payment : "tracks payment for"
    ProjectPhase ||--o| Invoice : "linked invoice"

    Task ||--o{ Subtask : "broken into"
    Task ||--o{ TaskComment : "discussed in"
    Task ||--o{ TaskAttachment : "has files"

    Quotation ||--o{ QuotationItem : "line items"
    Invoice ||--o{ InvoiceItem : "line items"
    Invoice ||--o{ Payment : "reconciled by"

    RecurringContract ||--o{ RecurringBillingPeriod : "schedules"
    RecurringBillingPeriod ||--o| Invoice : "generates"
```

---

## 5. AUTHENTICATION & SESSION FLOW

Authentication is completely stateless, relying on cryptographic JWT verification via `jose` without requiring session lookups in Redis or the database on every middleware hop.

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant MW as middleware.ts
    participant LoginAPI as /api/auth/login
    participant UserDB as PostgreSQL (User Table)
    participant SessionCookie as HTTP-only Cookie (evolix_session)

    User->>LoginAPI: POST /api/auth/login { email, password }
    LoginAPI->>UserDB: findUnique({ email })
    UserDB-->>LoginAPI: User record (with passwordHash)
    LoginAPI->>LoginAPI: bcrypt.compare(password, passwordHash)
    
    alt Password Invalid or Inactive
        LoginAPI-->>User: 401 Unauthorized
    else Password Valid
        LoginAPI->>LoginAPI: signSessionToken({ userId, email, role, name }) [HS256, 7d]
        LoginAPI->>UserDB: ActivityLog.create(USER_LOGIN)
        LoginAPI-->>SessionCookie: Set-Cookie: evolix_session=JWT; HttpOnly; SameSite=Lax; Path=/
        LoginAPI-->>User: 200 OK { success: true, user: { id, name, role } }
    end

    Note over User, MW: Subsequent Protected Request
    User->>MW: GET /projects (Cookie: evolix_session)
    MW->>MW: jwtVerify(token, AUTH_SECRET)
    
    alt Token Invalid / Expired
        MW-->>User: Redirect 302 -> /login?callbackUrl=/projects
    else Token Valid
        MW->>MW: Verify Role against Restricted Route Matcher
        MW->>User: Forward request with headers (x-user-id, x-user-role)
    end
```

---

## 6. BUSINESS WORKFLOW SPECIFICATIONS

### 6.1 Lead-to-Client Conversion Lifecycle

The sales lifecycle transforms prospective leads into active clients while preserving historical interactions and initializing onboarding:

```mermaid
flowchart TD
    L_New["Lead Created (Status: NEW)"] --> L_Contact["Contacted / Discovery (Status: CONTACTED)"]
    L_Contact --> L_FollowUp["Follow-Ups & Calls Logged (LeadActivity)"]
    L_FollowUp --> L_Meet["Discovery Meeting Scheduled (Meeting)"]
    L_Meet --> L_Prop["Quotation Prepared & Sent (Status: PROPOSAL_SENT)"]
    L_Prop --> L_Nego["Negotiation (Status: NEGOTIATION)"]
    
    L_Nego -->|Client Accepts| L_Convert{"Convert Lead Action (Co-Founder Only)"}
    L_Nego -->|Client Declines| L_Lost["Lead Marked LOST"]

    subgraph AtomicConversion["Prisma $transaction in lead.service.ts"]
        L_Convert --> T1["Update Lead Status = WON, convertedAt = NOW"]
        T1 --> T2["Compile LeadActivity history into Client Notes"]
        T2 --> T3["Create Client Record (status: ONBOARDING, convertedFromLeadId: leadId)"]
        T3 --> T4["Create Onboarding Record (status: NOT_STARTED, carry services & dealInfo)"]
        T4 --> T5["Log ActivityLog (LEAD_CONVERTED)"]
        T5 --> T6["Create Notifications for all Co-Founders"]
    end

    T6 --> O_Start["Onboarding Initiated"]
```

### 6.2 Quotation-to-Project & Phased Billing Lifecycle

Accepted quotations transition into structured client projects with milestone billing:

```mermaid
flowchart TD
    Q_Draft["Quotation Created (DRAFT)"] --> Q_Sent["Quotation Sent to Client (SENT)"]
    Q_Sent --> Q_Accepted["Client Accepts Terms (ACCEPTED)"]
    
    Q_Accepted --> Q_Convert["convertQuotationToProjectData()"]
    Q_Convert --> Q_Mark["Quotation Status = CONVERTED"]
    Q_Mark --> P_Create["Create Project (contractValue = quotation.totalAmount)"]
    
    P_Create --> P_Phases["Define ProjectPhases (Milestones 1..N)"]
    P_Phases --> P_Tasks["Assign Tasks to Milestones"]
    
    subgraph MilestoneBilling["Phase Milestone Completion"]
        P_Tasks --> Phase_Done["All Tasks in Phase Completed"]
        Phase_Done --> Inv_Gen["Generate Phase Invoice (InvoiceStatus: SENT)"]
        Inv_Gen --> Pay_Rec["Record Client Payment (PaymentStatus: PAID)"]
        Pay_Rec --> Phase_Paid["Phase paymentStatus = PAID"]
    end

    Phase_Paid --> P_Complete["Project Handover & Completion"]
```

### 6.3 Task Assignment, Acceptance & Execution State Machine

Tasks enforce an accountable assignment workflow where team members must explicitly accept or decline tasks:

```mermaid
stateDiagram-v2
    [*] --> ASSIGNED: Task Created by Co-Founder/Lead
    
    ASSIGNED --> ACCEPTED: Assignee Accepts (acceptTask)
    ASSIGNED --> DECLINED: Assignee Declines with Reason >= 3 chars (declineTask)
    
    DECLINED --> ASSIGNED: Re-assigned / Updated by Creator
    
    ACCEPTED --> IN_PROGRESS: Assignee starts work
    IN_PROGRESS --> BLOCKED: Work blocked by external dependency
    BLOCKED --> IN_PROGRESS: Blocker resolved
    IN_PROGRESS --> WAITING_CLIENT: Waiting for client asset/feedback
    WAITING_CLIENT --> IN_PROGRESS: Client responds
    
    IN_PROGRESS --> SUBMITTED: Assignee submits work / uploads proof
    
    SUBMITTED --> COMPLETED: Co-Founder / Lead approves work
    SUBMITTED --> IN_PROGRESS: Work rejected / revisions requested
    
    COMPLETED --> [*]
    DECLINED --> CANCELLED: Creator cancels task
    CANCELLED --> [*]
```

### 6.4 Financial Inflow & Profit Calculation Flow

All revenue and expenses flow through atomic aggregation queries in `lib/services/finance.service.ts`:

```mermaid
flowchart LR
    subgraph Inflow["Cash Inflow (Payments)"]
        P1["Payment (status: PAID)"]
        P2["Payment (status: PARTIAL)"]
        P3["Payment (status: PENDING)"]
    end

    subgraph Outflow["Cash Outflow (Expenses)"]
        E1["Vendor Payments"]
        E2["Software Subscriptions"]
        E3["Contractor Payouts"]
        E4["Hosting & Domains"]
    end

    subgraph Calculations["Finance Engine (getFinanceSummary)"]
        AggRev["Total Paid Revenue = SUM(Payment.amount WHERE status = PAID)"]
        AggPend["Total Pending Inflow = SUM(Payment.amount WHERE status = PENDING)"]
        AggExp["Total Expenses = SUM(Expense.amount)"]
        NetProfit["Net Profit = Total Paid Revenue - Total Expenses"]
    end

    P1 --> AggRev
    P2 --> AggRev
    P3 --> AggPend
    E1 --> AggExp
    E2 --> AggExp
    E3 --> AggExp
    E4 --> AggExp

    AggRev --> NetProfit
    AggExp --> NetProfit
```

---

## 7. ATTENDANCE & BIOMETRIC/QR KIOSK ARCHITECTURE

Attendance tracking is engineered for agency office shifts:
1. **IST Timezone Normalization:** All shift dates are calculated against `Asia/Kolkata` using `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })`. This guarantees that check-ins past midnight or across server timezones are correctly attributed to the local workday.
2. **Dynamic Office QR Token Generation:**
   - The office kiosk displays an auto-refreshing QR code (`components/attendance/office-qr-modal.tsx`).
   - The token incorporates an HMAC signature derived from `AUTH_SECRET` and the current date:
     ```ts
     token = SHA256(`${dateStr}:${AUTH_SECRET}`).slice(0, 16)
     ```
3. **QR Camera Scanner:**
   - Interns use their mobile device camera (`components/attendance/camera-scanner-modal.tsx` backed by `html5-qrcode`).
   - The scanned token is posted to `/api/attendance/qr-scan`, which verifies the HMAC token and toggles the user's check-in / check-out status atomically.
4. **Auto-Checkout Daemon:**
   - Scheduled job running at 23:59 IST checks for active check-ins where `checkOut == null` and closes the shift with an `[Auto-Checkout]` audit flag.


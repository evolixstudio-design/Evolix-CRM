# EVOLIX OS — FINAL ARCHITECTURE & IMPLEMENTATION PLAN (SPRINT 0–6)
**Document ID:** `08_FINAL_ARCHITECTURE_AND_IMPLEMENTATION_PLAN`  
**Classification:** Authoritative Technical Blueprint & Engineering Action Plan  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Organization:** Evolix Studio  
**Effective Date:** November 3, 2026  
**Status:** APPROVED ARCHITECTURAL BASELINE — Active Implementation Phase

---

## 1. ARCHITECTURAL SCOPE & CONDITIONAL APPROVAL DIRECTIVES

Following comprehensive review of the `EVOLIX_OS_MASTER_REVIEW_DOSSIER` and all audit documents in `docs/evolix-audit/`, the architecture has received **conditional approval** subject to seven mandatory requirements:

1. **NFC Smart Attendance (Sprint 1):** Deploy a four-tag NFC architecture: three founder-specific `CHECK_IN_ONLY` desk tags (Saifuddin, Taikhum, Qusai) and one shared `CHECK_OUT_ONLY` exit tag. User identity is derived strictly from the authenticated server-side session (`evolix_session`), **never from tag-stored identity**. Tag URLs are strictly read-only on HTTP GET; attendance mutations occur via authenticated, CSRF-protected POST requests. Existing IST timezone logic and QR attendance functionality must be fully preserved.
2. **WhatsGateway v1.5.6 Security Isolation & Staging (Sprint 4):** Incorporate the static source-code security audit of WebotApp WhatsGateway v1.5.6. **The gateway must remain completely separate from Evolix OS** in a dedicated isolated staging repository and independent database. It must not be deployed to production until all 5 critical installer/bootstrap blockers, licensing verifications, and vendor provenance checks pass.
3. **Credentials Manager Revision (Sprint 3):** Focus the initial release on a robust **metadata registry with deep external vault linking** (Bitwarden `bitwarden://...` / 1Password `onepassword://...`), avoiding complex in-database encryption for master secrets.
4. **Sites & Access Manager Revision (Sprint 4):** Extend the infrastructure model to support **internal agency products** (`isInternalProduct`), **shared provider accounts** (e.g., agency-wide Vercel / Cloudflare subscriptions), **multiple deployment environments** (`PRODUCTION`, `STAGING`, `DEVELOPMENT`, `PREVIEW`), and **explicitly unverified infrastructure statuses** (`UNVERIFIED`, `VERIFIED`, `STALE`).
5. **Prioritization of Pre-requisites (Sprint 0):** Immediate resolution of the 10 fatal TypeScript compilation errors, the project milestone financial leak, the unauthenticated bulk auto-checkout endpoint, cookie `secure` flag misconfiguration, and unhandled `EMPLOYEE` dashboard role routing.
6. **Strict Preservation of Existing CRM Foundations:** Zero regressions across atomic lead-to-client conversion, quotations calculation and strict 2-page A4 print engine, task accept/decline accountability state machine, and server-side role guards.
7. **Comprehensive Roadmap (Sprint 0 through Sprint 6):** Structured delivery schedule spanning Sprint 0 through Sprint 6 with explicit verification gates.

---

## 2. NFC SMART ATTENDANCE ARCHITECTURE (TASK 1 / SPRINT 1)

```mermaid
flowchart TD
    subgraph PhysicalTags["Physical Office NFC Tags (NDEF URL)"]
        Tag1["Desk Tag 1: Saifuddin\n(CHECK_IN_ONLY)"]
        Tag2["Desk Tag 2: Taikhum\n(CHECK_IN_ONLY)"]
        Tag3["Desk Tag 3: Qusai\n(CHECK_IN_ONLY)"]
        Tag4["Exit Tag: Office Door\n(CHECK_OUT_ONLY - Shared)"]
    end

    subgraph MobileDevice["Founder Mobile Phone"]
        TapAction["NFC Tap on Physical Stand/Tag"]
        Browser["Mobile Browser (Chrome / Safari)"]
        LandingPage["GET /attendance/nfc/[opaqueToken]\n(Read-Only Page + CSRF Token)"]
        PostAction["Client Auto-POST /api/attendance/nfc/tap\n(Idempotency Key + Token)"]
    end

    subgraph ServerBackend["Evolix OS Backend (Node.js App Router)"]
        AuthMiddleware["middleware.ts\n(Validates evolix_session cookie)"]
        NfcRoute["app/api/attendance/nfc/tap/route.ts"]
        NfcService["lib/services/nfc-attendance.service.ts"]
        AttendanceSvc["lib/services/attendance.service.ts\n(IST Shift Normalization)"]
    end

    subgraph Database["Neon PostgreSQL 16"]
        NfcTagTable[("nfc_tags\n(Opaque Token, Type, Assigned User)")]
        NfcTapLogs[("nfc_tap_logs\n(Audit Trail: IP, User, Timestamp)")]
        AttendanceTable[("attendance\n(IST Shift Date, CheckIn, CheckOut)")]
    end

    PhysicalTags -->|Opens URL| TapAction
    TapAction --> Browser
    Browser -->|HTTP GET| LandingPage
    LandingPage -->|Triggers Protected POST| PostAction
    PostAction --> AuthMiddleware
    AuthMiddleware --> NfcRoute
    NfcRoute --> NfcService
    NfcService --> AttendanceSvc
    NfcService --> NfcTagTable
    NfcService --> NfcTapLogs
    AttendanceSvc --> AttendanceTable
```

### 2.1 Physical Tag Allocation & Role Mapping
1. **Tag 1 (Saifuddin Desk):**
   - Type: `CHECK_IN_ONLY`
   - Bound User: `saifuddin@evolix.io` (User UUID: `f47ac10b-58cc-4372-a567-0e02b2c3d479` or dynamic user lookup)
   - Behavior: Only Saifuddin's authenticated session can check in via this tag.
2. **Tag 2 (Taikhum Desk):**
   - Type: `CHECK_IN_ONLY`
   - Bound User: `taikhum@evolix.io`
   - Behavior: Only Taikhum's authenticated session can check in via this tag.
3. **Tag 3 (Qusai Desk):**
   - Type: `CHECK_IN_ONLY`
   - Bound User: `qusai@evolix.io`
   - Behavior: Only Qusai's authenticated session can check in via this tag.
4. **Tag 4 (Office Exit Door):**
   - Type: `CHECK_OUT_ONLY`
   - Bound User: `NULL` (Shared by all authenticated Co-Founders)
   - Behavior: Any logged-in Co-Founder tapping this tag will check out their active shift.

---

### 2.2 Security, Invariance & Mutation Rules

1. **GET Requests Are Strictly Idempotent and Read-Only:**
   - Scanning the NFC tag opens `https://crm.evolix.io/attendance/nfc/[opaqueToken]`.
   - The HTTP GET handler **must never mutate the database**. It renders a lightweight confirmation screen that displays the tag name, fetches the authenticated user session, generates a client-side idempotency key, and issues a protected `POST /api/attendance/nfc/tap`.
   - If the user is unauthenticated, they are redirected to `/login?callbackUrl=/attendance/nfc/[opaqueToken]`.
2. **Anti-Cross-Contamination Guarantee:**
   - If Taikhum taps Qusai's desk tag, the server inspects the session user ID against `NfcTag.assignedUserId`.
   - Result: Rejection with HTTP 403 Forbidden (*"Access Denied: This desk tag is exclusively assigned to Qusai"*). An audit log entry is recorded in `nfc_tap_logs` with action `REJECTED_MISMATCH`.
3. **State Invariance (No Accidental Check-outs or Toggles):**
   - **Desk tags can NEVER check out.** Resting a phone on a desk stand all day will not trigger check-out under any circumstance. Subsequent taps on a desk tag while checked in return *"Shift already active since [IST Time]"* with zero database change.
   - **Exit tag can NEVER check in.** If an employee taps the exit tag without an active check-in for the current IST shift, the server returns *"No active shift found to check out"* with zero database change.
4. **Concurrency & Double-Tap Idempotency:**
   - The client page disables repeated requests for 10 seconds.
   - The server enforces an idempotency window using atomic Prisma transactions: duplicate taps within 30 seconds for the same user return the previous tap result without creating duplicate attendance rows.
5. **IST Shift Continuity:**
   - Reuses `getCurrentShiftDate()` and `getISTDateString()` from [`attendance.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/attendance.service.ts), guaranteeing that shifts active across midnight remain attributed to the initial workday.

---

### 2.3 Proposed Database Schema Extension (Sprint 1)

```prisma
enum NfcTagType {
  CHECK_IN_ONLY
  CHECK_OUT_ONLY
}

enum NfcTapAction {
  CHECK_IN
  CHECK_OUT
  REJECTED_MISMATCH
  REJECTED_INACTIVE
  REJECTED_NO_SHIFT
  DUPLICATE_IGNORED
}

model NfcTag {
  id              String       @id @default(uuid()) @db.Uuid
  name            String       // e.g. "Saifuddin Desk Stand", "Office Exit Door"
  opaqueToken     String       @unique // 32-char cryptographically random hex token
  tagType         NfcTagType   @default(CHECK_IN_ONLY)
  assignedUserId  String?      @db.Uuid
  isActive        Boolean      @default(true)
  notes           String?
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt

  assignedUser    User?        @relation("AssignedNfcTag", fields: [assignedUserId], references: [id], onDelete: SetNull)
  tapLogs         NfcTapLog[]

  @@index([opaqueToken])
  @@index([assignedUserId])
  @@map("nfc_tags")
}

model NfcTapLog {
  id              String        @id @default(uuid()) @db.Uuid
  tagId           String        @db.Uuid
  userId          String        @db.Uuid
  action          NfcTapAction
  shiftDate       DateTime      // IST Normalized Date
  ipAddress       String?
  userAgent       String?
  responseMessage String?
  createdAt       DateTime      @default(now())

  tag             NfcTag        @relation(fields: [tagId], references: [id], onDelete: Cascade)
  user            User          @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@index([tagId, createdAt])
  @@index([userId, createdAt])
  @@index([shiftDate])
  @@map("nfc_tap_logs")
}
```

---

## 3. WHATSGATEWAY V1.5.6 SECURITY ASSESSMENT & ISOLATION BOUNDARY (TASK 2 / SPRINT 4)

### 3.1 Static Source Assessment Summary
The vendor package `whats-gateway-v1.5.6-source-code_(1).zip` (552 entries, Next.js 16.1.1, React 19.2.3, Baileys 7.0.0-rc.9, Prisma 5.22) represents a standalone, multi-tenant WhatsApp Web gateway. 

**Strict Directive: It must NEVER be unzipped into the Evolix CRM repository or connected to the Evolix CRM database.**

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 WHATSGATEWAY ISOLATION & HARDENING MATRIX                              │
├──────┬──────────┬─────────────────────────────────────────────────┬────────────────────────────────────┤
│ Item │ Severity │ Vulnerability / Defect in Vendor Source         │ Mandatory Hardening Action         │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ A    │ BLOCKER  │ Unauthenticated installer at                    │ Remove /api/install/setup entirely │
│      │          │ `src/app/api/install/setup/route.ts` writes     │ or gate behind a one-time private  │
│      │          │ `.env` and provisions SUPERADMIN without checks │ bootstrap secret in environment.   │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ B    │ BLOCKER  │ Unauthenticated status endpoint at              │ Redact `purchase_code` and buyer   │
│      │          │ `src/app/api/install/status/route.ts` leaks     │ info; return `{ isInstalled: true }`│
│      │          │ complete license object and purchase code       │ only.                              │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ C    │ BLOCKER  │ Default admin credentials provisioned by code in│ Remove hardcoded admin accounts;   │
│      │          │ `src/server/bootstrap.ts` and `docker-compose`  │ force administrator to provide     │
│      │          │ with first-user auto-promotion to superadmin    │ custom strong credentials.         │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ D    │ BLOCKER  │ Syntax errors in `scripts/setup-admin.js:14` and │ Correct invalid literal            │
│      │          │ `scripts/auto-setup.js:17` (`startsWith(""")`)  │ `startsWith("\"")` and verify via  │
│      │          │ causing node parse crash                        │ `node --check`.                    │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ E    │ HIGH     │ Unauthenticated arbitrary DB connection test    │ Delete `/api/install/test-db` to   │
│      │          │ in `src/app/api/install/test-db/route.ts`       │ eliminate SSRF/probing vectors.    │
├──────┼──────────┼─────────────────────────────────────────────────┼────────────────────────────────────┤
│ F    │ ARCH     │ Baileys is an unofficial WhatsApp Web transport │ Deploy on dedicated isolated VPS   │
│      │          │ with risk of temporary number bans              │ with independent PostgreSQL.       │
└──────┴──────────┴─────────────────────────────────────────────────┴────────────────────────────────────┘
```

---

## 4. CRM PROVIDER ADAPTER ARCHITECTURE (TASK 3 / SPRINT 4)

In Evolix CRM, client communications will interface through a strictly typed provider boundary:

```mermaid
flowchart LR
    CRM_Service["Communication Service\n(lib/services/communication.service.ts)"] --> ProviderInterface["WhatsAppProvider Interface\n- sendMessage()\n- getStatus()\n- verifyWebhook()"]
    
    ProviderInterface -->|Option 1: Production Safe| MetaCloudApi["MetaCloudApiProvider\n(Official WhatsApp Cloud API)"]
    ProviderInterface -->|Option 2: Internal / Staging| HardenedGateway["HardenedGatewayProvider\n(WhatsGateway REST API + X-API-Key)"]
    
    MetaCloudApi --> MetaServers["Meta Graph API"]
    HardenedGateway --> IsolatedGateway["Isolated WhatsGateway Process\n(Port 8085 / Docker Network)"]
    IsolatedGateway --> Baileys["Baileys Multi-Device Socket"]
```

### Provider Contract Definition
```ts
export interface SendMessageOptions {
  recipientPhone: string;
  messageText: string;
  templateKey?: string;
  templateVariables?: Record<string, string | number>;
  idempotencyKey?: string;
}

export interface SendMessageResult {
  success: boolean;
  messageId?: string;
  providerStatus?: string;
  error?: string;
}

export interface WhatsAppProvider {
  name: "META_CLOUD_API" | "HARDENED_GATEWAY";
  sendMessage(options: SendMessageOptions): Promise<SendMessageResult>;
  getConnectionStatus(): Promise<{ connected: boolean; state: string }>;
  verifyWebhookSignature(payload: string, signature: string): boolean;
}
```

---

## 5. REVISED CREDENTIALS MANAGER BLUEPRINT (SPRINT 3)

The initial release focuses on **Metadata Registry + External Vault Referencing** (Bitwarden / 1Password deep-links) rather than storing sensitive production master passwords in the CRM database.

### 5.1 Relational Schema Extension
```prisma
enum CredentialCategory {
  HOSTING_PLATFORM
  DOMAIN_REGISTRAR
  DNS_PROVIDER
  DATABASE_CLOUD
  GIT_REPOSITORY
  EMAIL_SERVICE
  PAYMENT_GATEWAY
  SAAS_TOOL
  CMS_ADMIN
  OTHER
}

enum CredentialAccessScope {
  CO_FOUNDERS_ONLY
  ASSIGNED_DEVELOPERS
  PUBLIC_TEAM
}

model CredentialAccount {
  id                  String                @id @default(uuid()) @db.Uuid
  clientId            String?               @db.Uuid
  projectId           String?               @db.Uuid
  title               String                // e.g. "Acme Corp Production Vercel"
  category            CredentialCategory    @default(HOSTING_PLATFORM)
  providerName        String                // e.g. "Vercel", "Cloudflare", "Hostinger"
  loginUrl            String?               // e.g. "https://vercel.com/login"
  accountIdentifier   String                // e.g. "admin@acmecorp.com"
  
  // External Vault Referencing
  vaultProvider       String                @default("BITWARDEN") // "BITWARDEN", "ONE_PASSWORD", "OTHER"
  vaultItemUri        String?               // "bitwarden://vault?id=..." or "onepassword://..."
  vaultNotes          String?               // Instructions on finding record in company vault
  
  // Security & Health
  mfaEnabled          Boolean               @default(false)
  mfaType             String?               // "AUTHENTICATOR_APP", "SMS", "HARDWARE_KEY"
  accessScope         CredentialAccessScope @default(CO_FOUNDERS_ONLY)
  lastVerifiedAt      DateTime?
  internalOwnerId     String?               @db.Uuid
  notes               String?
  createdAt           DateTime              @default(now())
  updatedAt           DateTime              @updatedAt

  client              Client?               @relation("ClientCredentials", fields: [clientId], references: [id], onDelete: SetNull)
  project             Project?              @relation("ProjectCredentials", fields: [projectId], references: [id], onDelete: SetNull)
  internalOwner       User?                 @relation("CredentialOwner", fields: [internalOwnerId], references: [id], onDelete: SetNull)
  accessLogs          CredentialAccessLog[]
  linkedComponents    SiteComponent[]       @relation("ComponentCredentials")

  @@index([clientId])
  @@index([projectId])
  @@index([category])
  @@map("credential_accounts")
}

model CredentialAccessLog {
  id                  String             @id @default(uuid()) @db.Uuid
  credentialId        String             @db.Uuid
  userId              String             @db.Uuid
  action              String             // "VIEW_RECORD", "LAUNCH_VAULT", "UPDATE_METADATA"
  ipAddress           String?
  userAgent           String?
  createdAt           DateTime           @default(now())

  credential          CredentialAccount  @relation(fields: [credentialId], references: [id], onDelete: Cascade)
  user                User               @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@index([credentialId, createdAt])
  @@index([userId, createdAt])
  @@map("credential_access_logs")
}
```

---

## 6. REVISED SITES & ACCESS MANAGER BLUEPRINT (SPRINT 4)

Extended to support **internal products**, **shared provider accounts**, **multiple deployment environments**, and **explicitly unverified infrastructure statuses**.

### 6.1 Relational Schema Extension
```prisma
enum SiteEnvironment {
  PRODUCTION
  STAGING
  DEVELOPMENT
  PREVIEW
}

enum InfrastructureVerificationStatus {
  UNVERIFIED
  VERIFIED_ACTIVE
  DRIFT_DETECTED
  STALE
  DECOMMISSIONED
}

enum RenewalBillingParty {
  EVOLIX_STUDIO
  CLIENT_DIRECT
  INCLUDED_IN_RETAINER
}

model ManagedSite {
  id                    String              @id @default(uuid()) @db.Uuid
  clientId              String?             @db.Uuid // Optional: NULL for Evolix internal products
  isInternalProduct     Boolean             @default(false) // TRUE for Evolix OS, agency sites
  projectId             String?             @db.Uuid
  siteName              String              // e.g. "ClientRidge CRM Platform"
  primaryUrl            String              // e.g. "https://clientridge.com"
  environment           SiteEnvironment     @default(PRODUCTION)
  verificationStatus    InfrastructureVerificationStatus @default(UNVERIFIED)
  
  // Leadership & Team
  leadDeveloperId       String?             @db.Uuid
  projectManagerId      String?             @db.Uuid
  lastAuditedAt         DateTime?
  launchDate            DateTime?
  notes                 String?
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  client                Client?             @relation("ClientManagedSites", fields: [clientId], references: [id], onDelete: Restrict)
  project               Project?            @relation("ProjectManagedSites", fields: [projectId], references: [id], onDelete: SetNull)
  leadDeveloper         User?               @relation("SiteLeadDev", fields: [leadDeveloperId], references: [id], onDelete: SetNull)
  projectManager        User?               @relation("SitePM", fields: [projectManagerId], references: [id], onDelete: SetNull)
  components            SiteComponent[]
  domains               DomainRecord[]

  @@index([clientId])
  @@index([isInternalProduct])
  @@index([environment])
  @@index([verificationStatus])
  @@map("managed_sites")
}

model SiteComponent {
  id                    String              @id @default(uuid()) @db.Uuid
  siteId                String              @db.Uuid
  credentialAccountId   String?             @db.Uuid // Linked account in Credentials Manager
  componentRole         String              // "FRONTEND", "BACKEND_API", "DATABASE", "CDN_STORAGE"
  providerName          String              // "Vercel", "Render", "Neon", "Cloudflare"
  isSharedAgencyAccount Boolean             @default(true) // Shared Evolix team account vs Client personal account
  
  // Technical Deployment References
  serviceNameOrId       String?             // Provider service ID
  deploymentUrl         String?             // e.g. "https://clientridge.vercel.app"
  dashboardUrl          String?             // Direct console link
  gitRepositoryUrl      String?             // GitHub repository link
  gitBranch             String?             @default("main")
  buildFramework        String?             // "Next.js 14", "FastAPI"
  verificationStatus    InfrastructureVerificationStatus @default(UNVERIFIED)

  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)
  credentialAccount     CredentialAccount?  @relation("ComponentCredentials", fields: [credentialAccountId], references: [id], onDelete: SetNull)

  @@index([siteId])
  @@index([componentRole])
  @@map("site_components")
}

model DomainRecord {
  id                    String              @id @default(uuid()) @db.Uuid
  siteId                String              @db.Uuid
  domainName            String              // e.g. "clientridge.com"
  registrarName         String              // "Cloudflare", "GoDaddy", "Namecheap"
  dnsProvider           String              // "Cloudflare", "Hostinger"
  expirationDate        DateTime?
  autoRenewEnabled      Boolean             @default(true)
  sslStatus             String?             @default("ACTIVE")
  renewalParty          RenewalBillingParty @default(CLIENT_DIRECT)
  renewalCostEstimated  Decimal?            @db.Decimal(10, 2)
  notes                 String?
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)

  @@index([siteId])
  @@index([domainName])
  @@index([expirationDate])
  @@map("domain_records")
}
```

---

## 7. COMPLETE DEVELOPMENT ROADMAP (SPRINTS 0–6)

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                              EVOLIX OS COMPLETE REDEVELOPMENT ROADMAP                                  │
├──────────┬────────────────────────────────────────────────────┬────────────────────────────────────────┤
│ Sprint   │ Focus Area & Deliverables                          │ Primary Verification Gate              │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 0 │ Security and Build Hardening                       │ `npx tsc --noEmit` exits 0;            │
│          │ (Dedicated Branch: `fix/sprint-0-hardening`)       │ `npm run lint` exits 0; Zero leaks     │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 1 │ NFC Smart Attendance Engine                        │ 4-Tag NFC tap tests passed;            │
│          │ (3 Founder desk tags + 1 Shared exit tag)          │ Anti-cross-contamination verified; IST │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 2 │ Orange-Gradient Design System & Frontend Foundation│ Warm ivory tokens; Circular sidebar;   │
│          │ ("Premium Orange Gradient SaaS" / ClientRidge)     │ Dark charcoal search pill (⌘K); Bento  │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 3 │ Existing CRM UI Modernization                      │ Core screens restyled (Leads, Clients, │
│          │ (Leads, Clients, Projects, Tasks, Attendance UI)   │ Projects, Tasks); A4 print preserved   │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 4 │ Credentials Manager and Sites & Access Manager     │ Vault registry; Multi-env sites;       │
│          │ (Bitwarden/1Password linking + Topology Tracker)   │ Domain renewal calendar; Zero secrets  │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 5 │ WhatsApp Gateway Integration                       │ WhatsGateway isolated container;       │
│          │ (Hardened staging instance + Decoupled adapter)    │ Provider abstraction; Zero CRM DB leak │
├──────────┼────────────────────────────────────────────────────┼────────────────────────────────────────┤
│ Sprint 6 │ Final Testing and Production Release               │ 12 acceptance scenarios pass; A4 print │
│          │ (Netlify + Neon Zero-Downtime Rollout)             │ portal verified; Founder sign-off      │
└──────────┴────────────────────────────────────────────────────┴────────────────────────────────────────┘
```

---

## 8. SPRINT 0 EXECUTION PLAN (IMMEDIATE PRE-REQUISITES)

Sprint 0 is executed on the newly created branch `fix/sprint-0-hardening`.

### Task 0.1: Resolve 10 Fatal TypeScript Errors
- **Files to Modify:**
  1. [`lib/services/communication.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/communication.service.ts): Add `userId?: string; instanceName?: string;` to `SendCommunicationDirectParams`.
  2. [`app/api/whatsapp/test-send/route.ts`](file:///d:/evolix/Evolix-CRM/app/api/whatsapp/test-send/route.ts): Replace `sendRes.communication?.id` with `(sendRes as any).messageId`.
  3. [`lib/services/recurring.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/recurring.service.ts): In line 283, replace `where: { recurringBillingPeriods: { some: { id: period.id } } }` with `where: { recurringBillingPeriod: { id: period.id } }` to match the generated Prisma relation.
  4. [`lib/services/whatsapp-automation.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/whatsapp-automation.service.ts): Pass compliant parameters into `sendCommunicationDirect`.
- **Acceptance Criterion:** `npx tsc --noEmit` exits with 0 errors.

### Task 0.2: Patch Project Milestone Financial Leak
- **File to Modify:** [`lib/services/project.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/project.service.ts)
- **Logic:** In `formatProject()`, conditionally omit `amount`, `amountReceived`, and `amountPending` in `ProjectPhaseItem` if `userRole !== "CO_FOUNDER"`.
- **Acceptance Criterion:** Inspecting network response as an intern returns `undefined`/`null` for all phase financial values.

### Task 0.3: Secure Unauthenticated Bulk Auto-Checkout Route
- **File to Modify:** [`app/api/attendance/auto-checkout/route.ts`](file:///d:/evolix/Evolix-CRM/app/api/attendance/auto-checkout/route.ts)
- **Logic:** Require `CRON_SECRET` strictly:
  ```ts
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  ```
- **Acceptance Criterion:** Requests without valid bearer token return HTTP 401 even if `CRON_SECRET` is unset.

### Task 0.4: Mandate HTTPS Secure Cookie in Production
- **File to Modify:** [`app/api/auth/login/route.ts`](file:///d:/evolix/Evolix-CRM/app/api/auth/login/route.ts)
- **Logic:** Change `isSecure` definition to `const isSecure = process.env.NODE_ENV === "production";`.
- **Acceptance Criterion:** `Set-Cookie: evolix_session=...; Secure` is always emitted in production.

### Task 0.5: Handle Role `EMPLOYEE` in Dashboard Service
- **File to Modify:** [`lib/services/dashboard.service.ts`](file:///d:/evolix/Evolix-CRM/lib/services/dashboard.service.ts)
- **Logic:** Map `user.role === "EMPLOYEE"` to `getInternDashboardData(user.id)` (or operational workspace) instead of throwing HTTP 403.
- **Acceptance Criterion:** Users with role `EMPLOYEE` can view `/dashboard` without error.

---
*Document officially approved for Sprint 0 execution.*


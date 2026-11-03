# EVOLIX OS — IMPLEMENTATION ROADMAP & RELEASE PLAN
**Document ID:** `07_IMPLEMENTATION_ROADMAP`  
**Classification:** Engineering Execution Plan & Safe Release Strategy  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Implementation Blueprint (Zero Code Modifications During Audit)

---

## 1. REDEVELOPMENT PRINCIPLES & SAFETY DIRECTIVES

To modernize Evolix OS with zero regression, the engineering team must adhere to four immutable rules:
1. **Preserve Business Logic & Domain APIs:** The backend route handlers (`app/api/**/route.ts`) and domain service methods (`lib/services/**.ts`) must not be refactored or replaced. The frontend overhaul is strictly a visual and ergonomic transformation.
2. **Non-Destructive Database Evolution:** Database migrations must only perform additive schema changes (`CREATE TABLE`, `ADD COLUMN`). No existing tables, columns, constraints, or enums may be dropped or destructively renamed.
3. **Strict Feature Parity:** All existing capabilities—including lead conversion transactions, A4 quotation print layouts, task accept/decline workflows, and attendance QR validations—must continue functioning identically post-redesign.
4. **Mandatory Type & Build Verification:** No feature branch may be merged into `master` unless `npx tsc --noEmit` exits with 0 errors and `npm run lint` completes cleanly.

---

## 2. PRE-REQUISITES & INITIAL HARDENING (SPRINT 0)

Before initiating visual redesign or building new modules, the 10 existing TypeScript compilation errors and security vulnerabilities must be resolved on a dedicated hardening branch.

### Sprint 0 Tasks
- [ ] **Task 0.1: Create Isolation Branch**
  - Branch from `master` to `fix/typecheck-and-security-hardening`.
- [ ] **Task 0.2: Resolve 10 TypeScript Compilation Errors**
  - Fix `SendCommunicationDirectParams` interface in `lib/services/communication.service.ts` to accept `userId?: string`.
  - Fix `app/api/communications/send/route.ts` and `app/api/whatsapp/test-send/route.ts` to conform to the updated interface.
  - Fix Prisma query in `lib/services/recurring.service.ts#L283` (change `recurringBillingPeriods` relation to singular `recurringBillingPeriod`).
  - Update `lib/services/whatsapp-automation.service.ts` callers to pass valid parameter signatures.
  - Verify with `npx tsc --noEmit` → must exit code 0.
- [ ] **Task 0.3: Patch Project Milestone Financial Leak**
  - In `lib/services/project.service.ts` (`formatProject`), wrap `phasesList.amount`, `amountReceived`, and `amountPending` in a `userRole === "CO_FOUNDER"` conditional check.
- [ ] **Task 0.4: Secure Bulk Auto-Checkout Route**
  - In `app/api/attendance/auto-checkout/route.ts`, enforce strict validation:
    ```ts
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    ```
- [ ] **Task 0.5: Enforce HTTPS Secure Cookie**
  - In `app/api/auth/login/route.ts`, change cookie configuration to `secure: process.env.NODE_ENV === "production"`.

---

## 3. GIT BRANCHING & RELEASE WORKFLOW

```
master (Production / Protected)
  │
  ├── fix/sprint-0-hardening (Sprint 0) ──────────────────────────► Merge to master
  │
  ├── feat/nfc-attendance (Sprint 1) ────────────────────────────► Merge to master
  │
  ├── feat/design-system-foundation (Sprint 2) ──────────────────► Merge to master
  │
  ├── feat/crm-ui-modernization (Sprint 3) ──────────────────────► Merge to master
  │
  ├── feat/credentials-and-sites (Sprint 4) ─────────────────────► Merge to master
  │
  ├── feat/whatsapp-gateway-integration (Sprint 5) ──────────────► Merge to master
  │
  └── release/v2.0.0-production-release (Sprint 6) ──────────────► Merge to master
```

### Git Rules
- Work only in short-lived feature branches prefixed with `feat/` or `fix/`.
- Never commit secret values or modified `.env` files.
- Run `npm run lint` and `npx tsc --noEmit` before opening pull requests.

---

## 4. APPROVED PHASED IMPLEMENTATION TIMELINE (SPRINT 0–6)

### Sprint 0: Security and Build Hardening
*Objective: Eliminate all build blockers and active security vulnerabilities.*
- **Step 0.1:** Resolve 10 fatal TypeScript compilation errors so `npx tsc --noEmit` exits with 0.
- **Step 0.2:** Patch milestone phase financial amount leakage in `lib/services/project.service.ts`.
- **Step 0.3:** Secure unauthenticated bulk auto-checkout in `app/api/attendance/auto-checkout/route.ts`.
- **Step 0.4:** Fix cookie `secure` flag enforcement in `app/api/auth/login/route.ts`.
- **Step 0.5:** Gracefully handle role `EMPLOYEE` in `lib/services/dashboard.service.ts`.
- **Step 0.6:** Verify clean build gate with `npx tsc --noEmit` and `npm run lint`.

### Sprint 1: NFC Smart Attendance Engine
*Objective: Deploy four-tag NFC smart attendance with zero physical PII storage.*
- **Step 1.1:** Add `NfcTag` and `NfcScanLog` additive models to `prisma/schema.prisma`.
- **Step 1.2:** Build `lib/services/nfc-attendance.service.ts` with anti-tamper guards and IST shift date scoping.
- **Step 1.3:** Build mobile landing page `app/attendance/nfc/[token]/page.tsx` (read-only GET status inspection + auto-submitting protected POST tap).
- **Step 1.4:** Build route handlers `app/api/attendance/nfc/tap/route.ts` and `status/route.ts` with idempotency controls and double-tap suppression.
- **Step 1.5:** Implement Co-Founder tag management modal (`components/attendance/nfc-tag-management-modal.tsx`) with safe simulation test mode.
- **Step 1.6:** Pass 17 automated regression scenarios (47 assertions) and 21 live HTTP tests.

### Sprint 2: Orange-Gradient Design System and Frontend Foundation
*Objective: Establish the ClientRidge-inspired "Premium Orange Gradient SaaS" design foundation and application shell.*
- **Step 2.1: Design Tokens & Typography**
  - Integrate warm ivory application background (`#faf9f6` / `#fcfbf9`), stone charcoal typography (`#1c1917`), and peach-to-orange gradient variables (`#fff7ed` to `#ea580c`).
  - Configure Inter / Geist font hierarchy and tokens in `tailwind.config.js` and `app/globals.css`.
- **Step 2.2: Modernized Sidebar Navigation**
  - Rebuild `components/layout/sidebar.tsx` with circular icon containers, compact navigation layout, active gradient pill highlights, and collapsible drawer support.
- **Step 2.3: Executive Top Header & Search Bar**
  - Rebuild `components/layout/header.tsx` with dark charcoal global command search bar (`⌘K`), glowing notification pill, and role-badged profile pill.
- **Step 2.4: Bento Grid & UI Primitive System**
  - Restyle `components/ui/button.tsx`, `components/ui/card.tsx`, `components/ui/badge.tsx`, `components/ui/input.tsx`, `components/ui/modal.tsx`, `components/ui/table.tsx`, and `components/ui/drawer.tsx` to match the 20px rounded bento aesthetic.
  - Implement accessible color contrast, micro-interactions, smooth hover transitions, and responsive drawer navigation.

### Sprint 3: Existing CRM UI Modernization
*Objective: Modernize all existing operational modules onto the new bento design system while strictly preserving backend logic and A4 print engines.*
- **Step 3.1: Executive & Intern Dashboards (`/dashboard`)**
  - Modernize `components/dashboard/cofounder-dashboard.tsx` with revenue bento cards, Recharts area curves, and team workload gauges.
  - Modernize `components/dashboard/intern-dashboard.tsx` as an ergonomic personal workspace with zero financial leakage.
- **Step 3.2: Leads & Sales Pipeline (`/leads`)**
  - Implement segmented table/kanban view toggle and slide-out quick action drawer.
- **Step 3.3: Clients & Projects (`/clients`, `/projects`, `/tasks`)**
  - Modernize client directory, 360° profile, milestone steppers, and Accept/Decline action pills.
  - **Preserve strictly** `#quotation-print-portal` A4 print engine and `@media print` styles.
- **Step 3.4: Attendance & Kiosk Screens (`/attendance`, `/attendance/kiosk`)**
  - Modernize attendance history tables, summary cards, and kiosk interface to the orange-gradient system.

### Sprint 4: Credentials Manager and Sites & Access Manager
*Objective: Deploy the metadata credential vault registry and digital infrastructure topology tracker.*
- **Step 4.1: Credentials Manager (Vault Referencing)**
  - Add `CredentialAccount` and `CredentialAccessLog` models.
  - Build `lib/services/credentials.service.ts` with external Bitwarden/1Password deep URI schemes (`bitwarden://vault?id=...`).
  - Deploy `/credentials` dashboard view with category filters and embed credentials tab in Client 360° profile.
- **Step 4.2: Sites & Access Manager**
  - Add `ManagedSite`, `SiteComponent`, and `DomainRecord` models supporting internal products, shared accounts, multi-env, and verification statuses.
  - Build `lib/services/sites.service.ts` and `/sites` interactive topology view (Frontend → Backend → Database → DNS).
  - Deploy domain renewal calendar with expiration reminders and cross-link credentials.

### Sprint 5: WhatsApp Gateway Integration
*Objective: Isolate, harden, and stage WhatsGateway v1.5.6 with a decoupled provider adapter.*
- **Step 5.1: WhatsGateway v1.5.6 Isolation & Hardening**
  - Extract and patch vendor source in isolated staging repository (`d:\evolix\whats-gateway-staging\`).
  - Remediate Blockers A–E (installer route bypass, license data leakage, default admin passwords, syntax errors).
  - Deploy with dedicated PostgreSQL container (never connect to Evolix CRM DB).
- **Step 5.2: CRM WhatsApp Provider Adapter**
  - Implement `WhatsAppProvider` interface supporting `MetaCloudApiProvider` and `HardenedGatewayProvider`.
  - Connect message templates and notification queues through the decoupled adapter.

### Sprint 6: Final Testing and Production Release
*Objective: Comprehensive end-to-end regression validation and production rollout.*
- **Step 6.1: Automated Acceptance Suite**
  - Execute full acceptance scenarios in `scripts/verify-acceptance-scenarios.ts`.
- **Step 6.2: Print & Financial Leakage Audit**
  - Execute A4 quotation print and PDF rendering audit.
  - Verify zero financial leakage across all intern API requests.
- **Step 6.3: Production Deployment**
  - Perform zero-downtime deployment to Netlify and Neon Cloud.
  - Create `app/api/credentials/**/route.ts` route handlers.
- **Step 3.3: Frontend UI Components**
  - Build `/credentials` dashboard view with category filters (Hosting, DNS, DB, SaaS).
  - Build `CredentialModal` for adding/editing account metadata and Bitwarden/1Password deep URI references.
  - Build `CredentialRevealModal` with founder password re-prompt.
  - Embed Credentials tab inside Client 360° profile view.

### Phase 4: Sites & Access Manager Module
*Objective: Establish single source of truth for client websites, deployments, and domains.*
- **Step 4.1: Database Schema Extension**
  - Add `ManagedSite`, `SiteComponent`, and `DomainRecord` models to `prisma/schema.prisma`.
  - Execute non-destructive migration.
- **Step 4.2: Service Layer & API Handlers**
  - Create `lib/services/sites.service.ts` with CRUD operations, component mapping, and domain expiry checks.
  - Create `app/api/sites/**/route.ts` route handlers.
- **Step 4.3: Frontend UI Components**
  - Build `/sites` directory with health status indicators (`LIVE`, `STAGING`, `MAINTENANCE`).
  - Build Interactive Topology Diagram showing Frontend → Backend → Database → DNS mapping.
  - Build Domain & Renewal Calendar tracking upcoming expiration dates.
  - Cross-link credentials with 1-click vault launch actions.

---

## 5. DATABASE BACKUP & ZERO-DOWNTIME MIGRATION PROTOCOL

Before applying any schema updates:
1. **Create Pre-Migration JSON Backup:**
   Execute the built-in backup CLI:
   ```bash
   npx tsx scripts/backup-cli.ts export --output=backups/pre-redesign-backup.json
   ```
2. **Verify Backup Integrity:**
   Ensure record count matches `BackupService.getDatabaseStats()` and SHA-256 checksum is valid.
3. **Execute Additive Schema Push:**
   ```bash
   npx prisma generate
   npx prisma db push
   ```
4. **Rollback Contingency:**
   In the event of database issues, execute:
   ```bash
   npx tsx scripts/backup-cli.ts restore --file=backups/pre-redesign-backup.json
   ```

---

## 6. RELEASE READINESS CRITERIA & TESTING PROTOCOL

Prior to production deployment on Netlify, the following verification gates must pass:

| Gate | Verification Check | Acceptance Criteria |
|---|---|---|
| **Compilation Gate** | `npx tsc --noEmit` | **0 errors**. All route handlers and services strongly typed. |
| **Linting Gate** | `npm run lint` | **0 errors**. All Next.js ESLint rules satisfied. |
| **Build Gate** | `npm run build` | Next.js production build creates `.next` bundle successfully. |
| **Auth Gate** | Login / Logout test | Session cookie sets `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS. |
| **RBAC Gate** | Intern Role Test | Direct requests to `/api/finance/*` and `/api/invoices/*` return HTTP 403. Milestone amounts in `/api/projects/[id]` are null/undefined. |
| **Print Gate** | Quotation PDF Test | Printing a quotation via browser produces clean 2-page A4 document without UI navigation or background clutter. |
| **Lead Flow Gate** | Conversion Test | Converting a lead creates Client, Onboarding, compiles notes, and alerts founders. |
| **Task Flow Gate** | Accept/Decline Test | Declining a task requires reason >= 3 chars and updates status to `DECLINED`. |
| **Audit Gate** | ActivityLog Check | All credential access actions log user ID, timestamp, and action type. |


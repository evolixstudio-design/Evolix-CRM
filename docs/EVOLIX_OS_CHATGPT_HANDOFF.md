# Evolix OS — Master Architecture & Engineering Handoff
**Document Purpose:** Complete Architecture, Engineering & Operational Handoff for ChatGPT, Peer LLMs, and Future Engineering Teams  
**Release Tag:** `v1.0.0-release.nov2026`  
**Current Date:** November 19, 2026  
**Primary Repository:** `git@github.com:evolixstudio-design/Evolix-CRM.git`  
**Production Domain:** `https://crm.evolix-studio.in`  
**Author:** Lead Software Architect & Principal Systems Engineer  

---

## 1. System Overview & Technology Stack

**Evolix OS** is an enterprise-grade digital agency operating system and CRM custom-built for **Evolix Studio Design**. It integrates client relationship management, financial accounting, task workboards, WhatsApp client messaging, hardware NFC attendance, automated attendance-linked payroll, and an on-premise local AI worker pipeline.

### Core Technology Stack
- **Frontend & Full-Stack Framework:** Next.js 14.2.3 (React 18, App Router, Server Actions & Route Handlers).
- **Language & Runtime:** TypeScript 5.4, Node.js 20+ (ESNext modules).
- **Styling & Design System:** Tailwind CSS with custom Evolix design tokens (`rounded-3xl`, stone/amber/emerald palettes, responsive containers).
- **Database & ORM:** Prisma ORM 5.22.0 with Neon Serverless PostgreSQL (`@db.Decimal` for all financial logic).
- **Authentication:** Custom JWT-based stateless session management (`evolix_session` HTTP-only cookies) with strict Role-Based Access Control (`CO_FOUNDER` vs `INTERN` vs `EMPLOYEE`).
- **NFC Hardware Subsystem:** Web NFC (`NDEFReader`) in-page scanner with authenticated one-click mobile fallbacks.
- **Local AI Pipeline:** Windows background worker (`tools/evolix-ai-worker`), Faster-Whisper multilingual ASR (`small`, `int8` CPU), and Ollama (`qwen3.5:4b` / `qwen3.5:14b` on CUDA0).

---

## 2. Directory Structure & Key Module Map

```
Evolix-CRM/
├── app/                                 # Next.js App Router
│   ├── (auth)/                          # Authentication pages (/login)
│   ├── (dashboard)/                     # Protected dashboard pages
│   │   ├── attendance/                  # NFC Attendance & Kiosk (/attendance, /attendance/kiosk)
│   │   ├── payroll/                     # December 2026 Automated Payroll (/payroll)
│   │   ├── leads/                       # CRM Leads Pipeline & Call Intelligence
│   │   ├── clients/                     # Client accounts & onboarding
│   │   ├── projects/                    # Project delivery & milestones
│   │   ├── tasks/                       # Task management & workboard
│   │   ├── quotations/                  # Sequential quotations
│   │   ├── invoices/                    # GST invoices & payment status
│   │   ├── finance/                     # Profitability, cashflow & expenses
│   │   ├── whatsapp/                    # WhatsApp Studio & gateway configuration
│   │   ├── credentials/                 # Encrypted client credentials registry
│   │   └── sites/                       # Client site & domain monitoring
│   └── api/                             # Backend API Route Handlers
│       ├── attendance/                  # Attendance & NFC routes (/nfc/tap, /today, etc.)
│       ├── payroll/                     # Payroll runs, settings, reconciliation & payslips
│       ├── ai/                          # AI queue & worker polling routes (/worker/claim, etc.)
│       ├── leads/                       # Lead activities & recordings (/leads/[id]/recordings)
│       └── whatsapp/                    # Outbox polling, webhooks, and template delivery
├── components/                          # Reusable UI & Feature Components
│   ├── attendance/                      # In-page NFC Tap Scanner & Tag Management modal
│   ├── layout/                          # Sidebar, header, command palette, dashboard shell
│   └── ui/                              # Atoms: Button, Input, Modal, Badge, EmptyState
├── lib/                                 # Shared Business Logic & Services
│   ├── services/
│   │   ├── payroll.service.ts           # Decimal payroll calculation & reconciliation engine
│   │   ├── nfc-attendance.service.ts    # NFC tap processing, desk validation & token rotation
│   │   ├── call-recording.service.ts    # Secure lead-recording association & authorization
│   │   ├── lead.service.ts              # Lead CRM logic & activity timeline
│   │   └── attendance.service.ts        # Shift calculations in Asia/Kolkata timezone
│   ├── db/prisma.ts                     # Prisma database client singleton
│   ├── permissions/                     # RBAC guards: requireCoFounder, requireIntern, requireAuth
│   └── auth/jwt.ts                      # Session token signing and verification
├── prisma/                              # Database Schema & Migrations
│   ├── schema.prisma                    # Master database schema
│   └── migrations/                      # 8 sequentially applied SQL migrations
├── tools/evolix-ai-worker/              # Local AI worker daemon (Faster-Whisper + Ollama)
└── docs/                                # Release documentation, audit reports, and runbooks
```

---

## 3. Database Schema Overview & Migration History

The schema contains 30+ relational models supporting all agency workflows:
- **`User`:** Identity and RBAC (`CO_FOUNDER`, `INTERN`, `EMPLOYEE`).
- **`Attendance` & `NfcTag` & `NfcScanLog`:** Multi-device shift recording with token tracking.
- **`EmployeeSalarySetting` & `PayrollRun` & `Payslip`:** Decimal precision payroll pipeline.
- **`Lead` & `LeadActivity` & `Client`:** Core CRM pipeline and client accounts.
- **`Quotation` & `Invoice` & `Payment`:** Billing sequence with atomic number generation.
- **`AiJob`:** Leased task queue state machine (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`).

### Sequential Migration Timeline
1. `20261103000000_sprint4_credentials_and_sites`
2. `20261103010000_sprint5_whatsapp_platform`
3. `20261103020000_sprint6_production_hardening`
4. `20261103_add_nfc_attendance`
5. `20261104000000_sprint6_outbox_safety_and_leases`
6. `20261107000000_sprint7_ai_job_queue`
7. `20261112000000_sprint8_call_summary`
8. `20261118000000_add_payroll_and_leave_management` **(Sprint 9 / Master Release)**

---

## 4. Key Subsystem Implementation Guide

### 4.1 NFC Attendance Subsystem (Pilot: Nov 19, 2026)
- **Problem Solved:** Employees previously suffered browser redirects and slow page reloads when tapping tags programmed with URLs.
- **Current Architecture:**
  - Standard NTAG213/215 stickers are programmed with opaque random tokens (`evx-tag-sec-...`).
  - Employees open `/attendance` where `<NfcTapScanner />` activates the native browser Web NFC `NDEFReader`.
  - When the phone touches the desk tag or exit door tag, the event is intercepted in memory, parsed, and posted to `POST /api/attendance/nfc/tap`.
  - An instant green/blue confirmation card displays check-in/out status, time in IST, and duration worked with zero page reload.
  - For iOS Safari or desktop, the component surfaces an authenticated 1-click Quick Punch fallback.

### 4.2 Automated Payroll Module (Effective: Dec 1, 2026)
- **Problem Solved:** Decoupled, auditable compensation calculations with zero floating-point drift.
- **Current Architecture:**
  - All math uses `Prisma.Decimal` and banker's rounding to 2 decimals.
  - Formula: $\text{Unpaid Deduction} = \text{Gross} \times \frac{\text{Unpaid Days}}{26}$.
  - Workflow: Attendance $\rightarrow$ Monthly Reconciliation $\rightarrow$ Draft Run $\rightarrow$ Review $\rightarrow$ Approval $\rightarrow$ Lock $\rightarrow$ Payslips (CSV/Print) $\rightarrow$ Separate Payment Recording.
  - Operates in shadow/draft mode for December activation.

### 4.3 AI Call Intelligence & Job Queue (Sprint 8.3 Hardened)
- **Problem Solved:** Sprint 8.2 identified potential recording-to-lead cross-association risk.
- **Current Architecture:**
  - `CallRecordingService.validateRecordingAssociation` enforces two-factor server validation verifying that the requested audio file is genuinely associated with the target lead before any worker job is created.
  - In production mode (`NODE_ENV === "production"`), test fixtures are strictly rejected.
  - Local AI worker uses Faster-Whisper (`small`, `int8` CPU) for high-accuracy Hindi, English, and Hinglish transcription, generating exact evidence quotes with millisecond timestamps.

---

## 5. Verification Commands & Daily Operations

```bash
# 1. Typecheck the entire codebase
npx tsc --noEmit

# 2. Run ESLint
npm run lint

# 3. Validate Prisma schema
npx prisma validate

# 4. Run NFC & Payroll Automated Test Suite (32 tests)
npx tsx scripts/test-payroll-and-nfc.ts

# 5. Run 7-Viewport Responsive QA Suite (56 checks)
npx tsx scripts/verify-full-responsive-qa.ts

# 6. Run AI Call Intelligence & Cross-Lead Protection Suites
npx tsx scripts/test-cross-lead-protection.ts
npx tsx scripts/test-sprint-8-call-intelligence.ts

# 7. Compile Next.js Production Build
npm run build
```

---

## 6. Security Boundaries & Architectural Invariants

1. **Zero-Plaintext Secret Policy:** Never commit `.env` or paste database credentials in code or public markdown.
2. **Zero-Unapproved Production Mutation:** Never run migrations or deploy to `crm.evolix-studio.in` without explicit founder authorization.
3. **Decoupled AI Architecture:** Financial, payroll, and attendance core logic must remain completely deterministic and independent of the Ollama AI worker.
4. **RBAC Isolation:** Founders have administrative rights; Interns and Employees must never access unassigned clients, financial totals, or other employees' payslips.

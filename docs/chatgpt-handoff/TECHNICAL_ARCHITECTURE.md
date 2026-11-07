# Evolix OS — Technical Architecture & Implementation Blueprint

## 1. Directory Structure & Code Organization

```
Evolix-CRM/
├── app/                              # Next.js 14 App Router
│   ├── (auth)/login/                 # Authentication portal
│   ├── (dashboard)/                  # Protected agency workspace
│   │   ├── dashboard/                # Founder & Intern bento dashboards
│   │   ├── leads/                    # Inbound lead pipeline & Kanban
│   │   ├── clients/                  # Client master ledger
│   │   ├── onboarding/               # Client onboarding checklist
│   │   ├── projects/                 # Projects, phases, milestones
│   │   ├── tasks/                    # Task assignments & approvals
│   │   ├── workboard/                # Team Kanban workboard
│   │   ├── quotations/               # Commercial proposals & PDF portal
│   │   ├── invoices/                 # Tax invoices & payments ledger
│   │   ├── recurring/                # Brand deal retainers & schedule
│   │   ├── finance/                  # Financial ledger & expense tracker
│   │   ├── team/                     # Team roster & workload
│   │   ├── attendance/               # Smart attendance & NFC kiosk
│   │   ├── whatsapp/                 # WhatsApp inbox & template console
│   │   ├── credentials/              # Zero-secret credential registry
│   │   ├── sites/                    # Website & DNS infrastructure
│   │   ├── reports/                  # System audit & business intelligence
│   │   └── backup/                   # Disaster recovery & database exports
│   └── api/                          # REST API route handlers
│       ├── auth/                     # Session authentication (login/logout/me)
│       ├── leads/, clients/, ...     # Domain API endpoints
│       └── webhooks/                 # Meta WhatsApp & telephony webhooks
├── components/                       # React 18 UI component library
│   ├── ui/                           # Base design primitives (button, badge, modal, etc.)
│   ├── dashboard/, leads/, ...       # Feature-specific component trees
│   └── attendance/                   # NFC card reader & QR camera scanners
├── lib/                              # Core backend logic & services
│   ├── auth/                         # Session token encryption & cookies
│   ├── db/                           # Prisma client singleton & sequence counters
│   ├── errors/                       # AppError & Prisma exception normalizers
│   ├── permissions/                  # RBAC authorization guards
│   ├── services/                     # Business logic service layer
│   ├── validation/                   # Zod schemas for request validation
│   └── utils/                        # Currency, date, formatting, SSRF guard
├── prisma/                           # Database schema & migrations
│   ├── schema.prisma                 # Declarative PostgreSQL schema (55 models/enums)
│   └── migrations/                   # Applied migration history
└── docs/                             # Documentation, audits, and handoff specs
```

---

## 2. Authentication, Session & RBAC Architecture
- **Session Mechanism:** Stateless encrypted HTTP-only session cookie (`evolix_session`).
- **Session Payload:**
  ```typescript
  interface SessionPayload {
    userId: string;
    email: string;
    role: "CO_FOUNDER" | "EMPLOYEE" | "INTERN";
    createdAt: number;
    expiresAt: number;
  }
  ```
- **Permission Hierarchy:**
  - `CO_FOUNDER`: Unrestricted access across all domains (financial ledger, invoices, credentials, employee payroll, system backups).
  - `EMPLOYEE`: Access to leads, clients, owned projects, assigned tasks, and authorized credential vault entries.
  - `INTERN`: Restricted to personal assigned tasks, clock-in attendance, and basic project tasks. Financial metrics, quotes, invoices, and credentials are completely blocked with 403 Forbidden.

---

## 3. Database & ORM Strategy
- **Database Engine:** PostgreSQL hosted on Neon Serverless (`aws-ap-southeast-1`).
- **Connection Strategy:**
  - `DATABASE_URL`: Connection pooler endpoint (`c-3.ap-southeast-1.aws.neon.tech`) for standard serverless API execution.
  - `DIRECT_URL`: Direct compute endpoint for DDL operations and Prisma migrations (`npx prisma migrate deploy`).
- **Singleton Pattern:** Global Prisma client caching (`lib/db/prisma.ts`) avoids connection starvation during Vercel serverless function cold starts.

---

## 4. Security & Isolation Boundaries
1. **SSRF Guard (`lib/utils/ssrf-guard.ts`):** Validates all outbound URL fetches to prevent Server-Side Request Forgery against internal networks, private IP ranges (RFC 1918), link-local addresses, and AWS/cloud metadata services (`169.254.169.254`).
2. **Zero-Plaintext Secret Policy:** Credential registry stores ONLY metadata and external vault pointers (Bitwarden, 1Password, Google Password Manager). Raw passwords or API secret keys in request payloads trigger automatic rejection by Zod regex heuristics.
3. **Decoupled External Workers:** WhatsApp outbox queue operates asynchronously, preventing third-party latency from blocking CRM transactions.


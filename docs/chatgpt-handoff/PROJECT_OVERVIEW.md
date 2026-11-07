# Evolix OS — Project Overview & Executive Summary

## 1. Product Vision & Mission
**Evolix OS** is an agency operating system and CRM custom-built for **Evolix Studio** (a digital design, branding, and full-stack engineering agency). The platform unifies the entire client lifecycle into an operational command center:
- **Lead Generation & Inbound Pipelines:** Multi-source lead intake (Meta Ads, Website, Referrals, Cold Outreach) with automated stage tracking.
- **Sales & Commercial Operations:** Quotations, PDF generation, phase-based milestones, and contract negotiation.
- **Client & Project Operations:** Client management, project boards, phase milestones, deliverables tracking, and task delegation.
- **Financial Ledger & Invoicing:** Real-time revenue aggregation, operational expense tracking, net profit balances, monthly time-series analytics, and automated multi-month retainer billing.
- **Team Operations & Smart Attendance:** Role-based access control (Co-Founder vs. Intern/Employee), workload capacity monitoring, and hardware-integrated NFC / QR office attendance.
- **Multi-Channel Communications:** Meta WhatsApp Cloud API integration, outbox reliability queue, template messaging, and customer interaction logs.
- **Infrastructure & Assets:** Zero-plaintext Credential Vault registry, Sites & DNS management, and backup orchestration.

---

## 2. Technology Stack & Runtime Profile
- **Framework:** Next.js 14 (App Router, hybrid SSR and client-side interactivity).
- **Language & Runtime:** TypeScript 5.4.5, Node.js v24.11.1, npm 11.6.2.
- **Database & ORM:** PostgreSQL (Neon Serverless with connection pooling in `aws-ap-southeast-1`), Prisma ORM 5.14.0.
- **Styling & UI:** Tailwind CSS 3.4.3, Lucide React icons, Class Variance Authority (CVA), custom Bento Grid design system.
- **Hosting & Infrastructure:** Deployed on Vercel (`https://crm.evolix-studio.in`) with function region colocated in `sin1` (Singapore) for sub-millisecond Neon database latency.
- **Hardware Integration:** Web NFC API and HTML5 QR scanner for physical office kiosk check-in/out.
- **Local AI Readiness:** Queue-backed asynchronous bridge architecture for offline Ollama LLM execution.

---

## 3. High-Level System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                        EVOLIX OS (NEXT.JS 14)                          │
├────────────────────────────────────────────────────────────────────────┤
│  Frontend (App Router Dashboard)                                       │
│  ├── /dashboard (Founder Bento Grid & Operations)                     │
│  ├── /leads, /clients, /onboarding                                     │
│  ├── /projects, /tasks, /workboard                                     │
│  ├── /quotations, /invoices, /recurring, /finance                     │
│  ├── /attendance (NFC / QR / Live Kiosk)                               │
│  ├── /whatsapp (Inbox, Templates, Outbox)                              │
│  └── /credentials, /sites, /reports, /backup                           │
├────────────────────────────────────────────────────────────────────────┤
│  API & Security Boundaries                                             │
│  ├── Next.js Route Handlers (`app/api/*`)                              │
│  ├── Session Authentication (`evolix_session` encrypted cookie)       │
│  ├── RBAC Guards (`requireCoFounder()`, `requireIntern()`)              │
│  ├── SSRF Protection Guard (`lib/utils/ssrf-guard.ts`)                 │
│  └── Zod Request Validation & Prisma Error Normalization              │
├────────────────────────────────────────────────────────────────────────┤
│  Database Layer                                                        │
│  └── Neon Lakebase PostgreSQL (Pooled + Direct connections)            │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Outbound / Inbound Queues
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        EXTERNAL INTEGRATIONS                           │
├────────────────────────────────────────────────────────────────────────┤
│  • Meta WhatsApp Cloud API (Webhooks, Templates, Outbox Worker)        │
│  • Exotel Telephony (Call logging & customer dialer)                   │
│  • Vercel Edge Network (Edge CDN, SSL Termination, Cron Triggers)      │
│  • Local Ollama AI Worker (Authenticated asynchronous task queue)       │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Current State & Production Readiness
- **Core Platform:** 100% operational on `https://crm.evolix-studio.in`.
- **Database State:** 30 invoices generated and synchronized with payments ledger; 27 paid invoices (₹241,500.00 settled revenue) and 3 pending invoices (₹32,650.00 pending receivables).
- **Security Posture:** Zero-plaintext password architecture in credential registry, SSRF URL filters active, Git history exposed credential remediation pending separately approved protocol.


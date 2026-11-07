# Evolix OS — Module Status & Inventory

## 1. Module Inventory & Operational Matrix

| Module | Route / Subpaths | Status | Implementation Details & Key Capabilities | Security & RBAC |
| :--- | :--- | :--- | :--- | :--- |
| **Founder Dashboard** | `/dashboard` | **Complete** | Bento Grid layout, KPI stat counters (Revenue, Expenses, Net Profit, Outstanding Inflow, Active Projects, Overdue Tasks), team workload matrix. | Co-Founder sees full financials; Intern sees assigned tasks & personal stats. |
| **Leads & Inbound** | `/leads` | **Complete** | Kanban pipeline + List view, multi-source intake (Meta, Website, Cold Outreach), follow-up schedulers, lead-to-client conversion wizard. | Co-Founder & Employees. |
| **Clients & Accounts** | `/clients`, `/onboarding` | **Complete** | Client master ledger, business contacts, active project links, client portal onboarding checklist, document attachments. | Team-wide access; financials masked for interns. |
| **Projects & Milestones** | `/projects`, `/projects/[id]` | **Complete** | Phase milestone breakdowns, progress percentages, deadline tracking, task associations, payment progress bar. | Role-based; interns only see assigned projects. |
| **Tasks & Workboard** | `/tasks`, `/workboard` | **Complete** | Kanban board (TODO, IN_PROGRESS, IN_REVIEW, COMPLETED), task assignments, subtasks, proof-of-work uploads, activity comments. | All active team members. |
| **Quotations & Proposals** | `/quotations`, `/quotations/[id]` | **Complete** | Multi-item proposal builder, tax & discount calculation, printable PDF portal with print-optimized CSS, lead conversion linkage. | Co-Founder access only for pricing and creation. |
| **Invoices & Billing** | `/invoices`, `/invoices/[id]` | **Complete** | Complete 2026 invoice sequence (`INV-2026-0001` to `INV-2026-0030`), payment linkage, PDF preview, WhatsApp delivery triggers. | Co-Founder access only. |
| **Recurring Retainers** | `/recurring` | **Complete** | Brand deal contracts (e.g. 12-month retainers), scheduled billing periods, overdue period reminders, automated invoice generator. | Co-Founder access only. |
| **Financial Ledger** | `/finance` | **Complete** | Real-time paid revenue ledger, operational expense tracking, profit margin calculations, monthly time-series bar charts, pagination & search. | Co-Founder access strictly enforced. |
| **Smart Attendance** | `/attendance`, `/attendance/kiosk` | **Complete** | NFC hardware tag scanning (Web NFC API), HTML5 QR code scanning, kiosk camera mode, daily punch-in/out logs, work hours calculation. | Team-wide check-in; Co-Founder admin review. |
| **Team Management** | `/team` | **Complete** | Member roster, role assignment (`CO_FOUNDER`, `EMPLOYEE`, `INTERN`), active status toggles, workload overview. | Co-Founder administrative controls. |
| **WhatsApp Platform** | `/whatsapp` | **Complete** | Meta Cloud API inbox/outbox, pre-approved message templates, webhook event ingestion, rate-limit retry worker, opt-in consent records. | Co-Founder & authorized operators. |
| **Credentials Vault** | `/credentials` | **Complete** | Zero-Plaintext Secret Architecture, external vault pointers (Bitwarden, 1Password, Google Passwords), MFA verification status, member grant ACL. | Co-Founder creation; Employee authorized viewing. |
| **Sites & Infrastructure** | `/sites`, `/sites/[id]` | **Complete** | Client website directory, DNS records, SSL status checks, hosting component associations, deployment environments. | Co-Founder & technical team members. |
| **System Reports** | `/reports` | **Complete** | System audit logs, employee activity history, revenue reports, pipeline conversion analytics. | Co-Founder access only. |
| **Backup & Disaster Recovery** | `/backup` | **Complete** | Database snapshot triggers, JSON export, Neon point-in-time recovery pointers, audit trail. | Co-Founder access strictly enforced. |

---

## 2. In-Depth Module Specifications

### 2.1 Financial & Invoicing Sync
- **Current Data Alignment:** 30 invoices active in PostgreSQL. 27 invoices marked `PAID` linked directly to corresponding paid client transactions totaling ₹241,500.00. 3 invoices marked `SENT` (`INV-2026-0012` for ₹7,000, `INV-2026-0023` for ₹4,650, `INV-2026-0028` for ₹21,000) representing ₹32,650.00 in outstanding pending receivables.
- **Formulas:**
  - `Total Paid Revenue = SUM(payments WHERE status = 'PAID')`
  - `Total Expenses = SUM(expenses.amount)`
  - `Net Profit = Total Paid Revenue - Total Expenses`
  - `Outstanding Inflow = SUM(invoices WHERE status IN ('SENT', 'OVERDUE', 'PARTIALLY_PAID') - paid_amount)`

### 2.2 Attendance & Hardware NFC Kiosk
- **Hardware Integration:** Supports NDEF-compatible NFC physical cards and tags via the browser `NDEFReader` API.
- **Fallback Verification:** Real-time office QR rotating token display with camera scanner fallback for mobile devices without NFC hardware.

### 2.3 WhatsApp Cloud API & Messaging Outbox
- **Architecture:** Outbox pattern with `whatsapp_message_attempts` preventing duplicate message dispatches on network drops.
- **Webhook Ingestion:** Signed Meta signature verification (`sha256` HMAC) ensuring payload authenticity.


# EVOLIX OS — COMPLETE MODULE & FEATURE INVENTORY
**Document ID:** `03_MODULE_AND_FEATURE_INVENTORY`  
**Classification:** Functional Specification & Feature-Parity Reference  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Complete Inventory

---

## 1. INVENTORY OVERVIEW & CLASSIFICATION METHODOLOGY

Every module in the Evolix OS repository was audited against its frontend components, API endpoints, backend services, and database tables.

### Status Classification Criteria
- **Implemented with evidence:** Full code path verified across database schema, service layer, route handlers, and interactive UI components.
- **Partially implemented:** Functional code exists, but some workflows, dependencies, or type contracts are broken or incomplete.
- **Placeholder / mock implementation:** UI renders mock data or lacks backend wiring.
- **Apparently unused:** Code exists in repository but is not referenced in active navigation or routes.
- **Unable to verify:** External integration requires runtime credentials or external server not available in repository.

---

## 2. DETAILED MODULE-BY-MODULE INVENTORY

### Module 1: Executive Dashboard (Agency Command Center)
- **Business Purpose:** Central agency overview providing high-level business health, real-time financials, and team workload metrics.
- **Route / Path:** `/dashboard` (`app/(dashboard)/dashboard/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` (Executive view), `INTERN` (Operational workspace view). *Note: `EMPLOYEE` throws forbidden error in current code.*
- **Key UI Components:**
  - `components/dashboard/cofounder-dashboard.tsx`
  - `components/dashboard/intern-dashboard.tsx`
- **Backend Endpoints:**
  - `GET /api/dashboard` (`app/api/dashboard/route.ts` → `getDashboardData()`)
- **Database Entities:** `Lead`, `Client`, `Project`, `Task`, `Payment`, `Expense`, `User`, `Notification`
- **Primary Workflows:**
  - Dynamic branching based on authenticated role (`CO_FOUNDER` vs `INTERN`).
  - Co-founder view aggregates total/new/won leads, active retainers, active projects, pending/overdue tasks, gross paid revenue, current month revenue, total expenses, net profit, pending cashflow, and active team member task loads.
  - Intern view aggregates personal assigned tasks, today's due tasks, overdue tasks, assigned projects, active clients, and personal notifications. Zero financial queries executed.
- **Implementation Status:** **Implemented with evidence**
- **Feature-Parity Protection:** Calculations for conversion rate (`wonLeads / totalLeads`), monthly date bounds, and role-based data isolation must remain identical.

---

### Module 2: Leads & Sales Pipeline
- **Business Purpose:** Manage sales inquiries, prospect qualification, activity logging, follow-up scheduling, and deal conversion.
- **Route / Path:** `/leads` (`app/(dashboard)/leads/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly (enforced in `middleware.ts#L40` and `lead.service.ts#L116`)
- **Key UI Components:**
  - `components/leads/lead-list-table.tsx`
  - `components/leads/lead-filter-bar.tsx`
  - `components/leads/lead-form-modal.tsx`
  - `components/leads/lead-details-modal.tsx`
  - `components/leads/lead-call-modal.tsx`
  - `components/leads/lead-followup-modal.tsx`
  - `components/leads/lead-followup-workarea.tsx`
- **Backend Endpoints:**
  - `GET /api/leads` (Paginated search and multi-parameter filtering)
  - `POST /api/leads` (Create new lead)
  - `GET /api/leads/[id]` (Lead details with timeline)
  - `PATCH /api/leads/[id]` (Update lead metadata and status)
  - `DELETE /api/leads/[id]` (Delete lead)
  - `POST /api/leads/[id]/convert` (Atomic lead-to-client conversion)
  - `POST /api/leads/[id]/activities` (Add notes, status changes)
  - `POST /api/leads/[id]/calls` (Log call outcome, duration, notes)
  - `GET /api/leads/[id]/follow-ups` (List follow-ups)
  - `POST /api/leads/[id]/follow-ups` (Schedule follow-up)
  - `GET /api/leads/follow-ups/workarea` (Executive follow-up summary: today, overdue, upcoming)
  - `PATCH /api/leads/follow-ups/[followUpId]` (Complete follow-up)
- **Database Entities:** `Lead`, `LeadActivity`, `LeadFollowUp`, `Client`, `Onboarding`, `ActivityLog`, `Notification`
- **Primary Workflows:**
  - Lead capture with priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) and source attribution (16 sources).
  - Call logger with structured outcomes (`CONNECTED`, `BUSY`, `CALL_BACK`, `MEETING_FIXED`, etc.).
  - Follow-up work area grouping pending calls/emails by urgency.
  - Conversion workflow: updates lead to `WON`, creates `Client` and `Onboarding`, compiles history into notes, alerts founders.
- **Implementation Status:** **Implemented with evidence**
- **Feature-Parity Protection:** Lead search across name, company, email, and phone; atomic conversion transaction; follow-up completion state.

---

### Module 3: Meetings & Discovery Scheduler
- **Business Purpose:** Schedule, track, and send reminders for client and lead discovery sessions.
- **Route / Path:** Embedded in `/leads` and `/clients`, plus dedicated workarea APIs.
- **Allowed Roles:** `CO_FOUNDER`, `INTERN` (Organizer or Participant)
- **Key UI Components:**
  - `components/meetings/meeting-form-modal.tsx`
  - `components/meetings/meeting-workarea.tsx`
- **Backend Endpoints:**
  - `GET /api/meetings` (List meetings filtered by date, lead, or client)
  - `POST /api/meetings` (Schedule meeting with reminder rules)
  - `GET /api/meetings/[id]` (Meeting details)
  - `PATCH /api/meetings/[id]` (Update time, link, participants, status)
  - `DELETE /api/meetings/[id]` (Cancel meeting)
  - `GET /api/meetings/workarea` (Today's upcoming meetings agenda)
- **Database Entities:** `Meeting`, `MeetingReminder`, `Lead`, `Client`, `User`
- **Primary Workflows:**
  - Supports Google Meet, Zoom, Phone, and Offline meetings.
  - Generates automated internal user reminders (`MeetingReminder`).
- **Implementation Status:** **Implemented with evidence**

---

### Module 4: Quotations & Proposal Generator
- **Business Purpose:** Generate formal commercial proposals with itemized scopes, discounts, taxes, and produce pixel-perfect print/PDF documents.
- **Route / Path:** `/quotations` (`app/(dashboard)/quotations/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/quotations/quotation-form-modal.tsx` (Dynamic line item builder)
  - `components/quotations/quotation-details-modal.tsx`
  - `components/quotations/quotation-document-preview.tsx` (Official A4 document layout)
- **Backend Endpoints:**
  - `GET /api/quotations` (List quotations)
  - `POST /api/quotations` (Create quotation with line items)
  - `GET /api/quotations/[id]` (Get quotation details)
  - `PATCH /api/quotations/[id]` (Update quotation terms/items)
  - `POST /api/quotations/[id]/convert` (Convert accepted quotation to project payload)
  - `DELETE /api/quotations/[id]` (Delete draft quotation)
- **Database Entities:** `Quotation`, `QuotationItem`, `Client`, `Lead`, `Opportunity`, `Project`
- **Primary Workflows:**
  - Auto-calculation: `subtotal = SUM(quantity * unitRate)`, `taxAmount = subtotal * (taxRate / 100)`, `totalAmount = subtotal + taxAmount - discountAmount`.
  - Sequential quotation numbering (`EVX-Q-YYYYMM-XXXX`).
  - Strict A4 print portal (`#quotation-print-portal`) in `app/globals.css` with 2-page print boundary rules.
  - Conversion into deliverable Project specifications.
- **Implementation Status:** **Implemented with evidence**
- **Feature-Parity Protection:** Print layout CSS (`@media print`), currency formatting (`₹`), line-item order index, and quotation status transitions.

---

### Module 5: Clients & Corporate Directory
- **Business Purpose:** Directory of retained clients, company details, assigned founders/interns, and primary business contacts.
- **Route / Path:** `/clients` (`app/(dashboard)/clients/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER`, `INTERN` (assigned clients only)
- **Key UI Components:**
  - `components/clients/client-list-table.tsx`
  - `components/clients/client-filter-bar.tsx`
  - `components/clients/client-form-modal.tsx`
  - `components/clients/client-profile-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/clients` (List clients with project counts and assigned team)
  - `POST /api/clients` (Create direct client)
  - `GET /api/clients/[id]` (Full client 360° profile with projects, invoices, contacts)
  - `PATCH /api/clients/[id]` (Update company metadata, intern assignment)
  - `DELETE /api/clients/[id]` (Archive/Delete client — restricted if projects exist)
  - `GET /api/clients/[id]/opportunities` (Client upsell opportunities)
- **Database Entities:** `Client`, `Contact`, `ClientBusinessContact`, `Project`, `Invoice`, `Payment`, `Onboarding`
- **Primary Workflows:**
  - Multi-contact support linking normalized phone and email records.
  - Direct assignment of team members and interns.
- **Implementation Status:** **Implemented with evidence**

---

### Module 6: Client Onboarding
- **Business Purpose:** Manage client welcome workflows, asset collection, brand guidelines, and kickoff preparations.
- **Route / Path:** `/onboarding` (`app/(dashboard)/onboarding/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER`, `INTERN`
- **Key UI Components:**
  - `components/onboarding/onboarding-card-grid.tsx`
  - `components/onboarding/onboarding-update-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/onboarding` (List active onboarding cards by status)
  - `GET /api/onboarding/[id]` (Get onboarding record)
  - `PATCH /api/onboarding/[id]` (Update status, documents, target dates)
- **Database Entities:** `Onboarding`, `Client`
- **Primary Workflows:**
  - Status progression: `NOT_STARTED` → `IN_PROGRESS` → `WAITING_FOR_CLIENT` → `COMPLETED`.
  - Automatically initialized during lead conversion.
- **Implementation Status:** **Implemented with evidence**

---

### Module 7: Projects & Milestones Management
- **Business Purpose:** Delivery management for client deliverables across 11 service types with phased milestones and team allocations.
- **Route / Path:** `/projects` (`app/(dashboard)/projects/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER`, `INTERN` (members/owners only)
- **Key UI Components:**
  - `components/projects/project-list-table.tsx`
  - `components/projects/project-filter-bar.tsx`
  - `components/projects/project-form-modal.tsx`
  - `components/projects/project-details-modal.tsx`
  - `components/projects/project-phases-panel.tsx`
- **Backend Endpoints:**
  - `GET /api/projects` (Paginated list with progress calculations)
  - `POST /api/projects` (Create project)
  - `GET /api/projects/[id]` (Full project detail)
  - `PATCH /api/projects/[id]` (Update scope, deadline, status)
  - `DELETE /api/projects/[id]` (Delete project)
  - `GET /api/projects/[id]/phases` (List project phases / milestones)
  - `POST /api/projects/[id]/phases` (Create phase)
  - `PATCH /api/projects/phases/[phaseId]` (Update phase progress/status)
  - `POST /api/projects/[id]/members` (Assign team member to project)
  - `DELETE /api/projects/[id]/members` (Remove team member)
  - `GET /api/projects/[id]/change-requests` (Scope change requests)
- **Database Entities:** `Project`, `ProjectMember`, `ProjectPhase`, `Task`, `Invoice`, `Payment`
- **Primary Workflows:**
  - Progress calculation: averages completion across all milestone phases.
  - Financial isolation: `contractValue` is hidden from interns (though phase leak exists in `formatProject`).
- **Implementation Status:** **Implemented with evidence**
- **Feature-Parity Protection:** Milestone creation order, percentage calculation rules, and project team membership validation.

---

### Module 8: Tasks & Team Delegation
- **Business Purpose:** Granular operational task allocation with assignment acknowledgment and completion review.
- **Route / Path:** `/tasks` (`app/(dashboard)/tasks/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER`, `INTERN`, `EMPLOYEE`
- **Key UI Components:**
  - `components/tasks/task-list-table.tsx`
  - `components/tasks/task-filter-bar.tsx`
  - `components/tasks/task-form-modal.tsx`
  - `components/tasks/task-details-modal.tsx`
  - `components/tasks/task-decline-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/tasks` (Filter by project, client, assignee, status, priority, due date)
  - `POST /api/tasks` (Create task linked to project and client)
  - `GET /api/tasks/[id]` (Task details with subtasks, comments, attachments)
  - `PATCH /api/tasks/[id]` (Update task details)
  - `DELETE /api/tasks/[id]` (Delete task)
  - `POST /api/tasks/[id]/accept` (Assignee accepts task)
  - `POST /api/tasks/[id]/decline` (Assignee declines task with mandatory reason)
  - `POST /api/tasks/[id]/comments` (Add discussion comment)
  - `POST /api/tasks/[id]/subtasks` (Create checklist subtask)
  - `PATCH /api/tasks/subtasks/[subtaskId]` (Toggle subtask completion)
- **Database Entities:** `Task`, `Subtask`, `TaskComment`, `TaskAttachment`, `Project`, `Client`, `User`, `Notification`
- **Primary Workflows:**
  - Strict Accept/Decline workflow (`acceptTask`, `declineTask`).
  - Due date tracking with automatic overdue badge computation (`dueDate < now && status != COMPLETED`).
- **Implementation Status:** **Implemented with evidence**

---

### Module 9: Workboard (Kanban Executive View)
- **Business Purpose:** Cross-project Kanban board tracking tasks across execution stages.
- **Route / Path:** `/workboard` (`app/(dashboard)/workboard/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Backend Endpoints:**
  - `GET /api/workboard` (`app/api/workboard/route.ts` → `getWorkboardData()`)
- **Database Entities:** `Task`, `Project`, `User`
- **Primary Workflows:**
  - Columns: `ASSIGNED`, `ACCEPTED`, `IN_PROGRESS`, `SUBMITTED`, `COMPLETED`, `BLOCKED`.
  - Drag-and-drop / status update support.
- **Implementation Status:** **Implemented with evidence**

---

### Module 10: Invoices & Billing Engine
- **Business Purpose:** Generate, issue, and track payment status for client invoices.
- **Route / Path:** `/invoices` (`app/(dashboard)/invoices/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/invoices/invoice-form-modal.tsx`
  - `components/invoices/invoice-details-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/invoices` (List invoices with payment status)
  - `POST /api/invoices` (Generate invoice)
  - `GET /api/invoices/[id]` (Invoice line items and linked payments)
  - `PATCH /api/invoices/[id]` (Update status, due date, terms)
- **Database Entities:** `Invoice`, `InvoiceItem`, `Payment`, `Client`, `Project`, `ProjectPhase`
- **Primary Workflows:**
  - Invoices support partial and full settlement reconciliation against `Payment` records.
  - Sequential invoice numbering (`EVX-INV-YYYYMM-XXXX`).
- **Implementation Status:** **Implemented with evidence**

---

### Module 11: Finance & Cashflow Management
- **Business Purpose:** Track agency financial health, reconcile payments, log business expenses by category, and report net profit.
- **Route / Path:** `/finance` (`app/(dashboard)/finance/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/finance/finance-stat-cards.tsx`
  - `components/finance/finance-chart.tsx`
  - `components/finance/payment-list-table.tsx`
  - `components/finance/payment-form-modal.tsx`
  - `components/finance/expense-list-table.tsx`
  - `components/finance/expense-form-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/finance/summary` (Real-time aggregates: revenue, expenses, net profit, pending)
  - `GET /api/finance/chart` (Monthly time-series data for chart rendering)
  - `GET /api/finance/payments` (Paginated payment records)
  - `POST /api/finance/payments` (Record incoming client payment)
  - `PATCH /api/finance/payments/[id]` (Update payment reference/notes)
  - `DELETE /api/finance/payments/[id]` (Delete payment record)
  - `GET /api/finance/expenses` (Paginated expense outflow)
  - `POST /api/finance/expenses` (Record business expense)
  - `PATCH /api/finance/expenses/[id]` (Update expense)
  - `DELETE /api/finance/expenses/[id]` (Delete expense)
  - `GET /api/finance/expense-categories` (List predefined and custom expense categories)
  - `POST /api/finance/expense-categories` (Create new category)
- **Database Entities:** `Payment`, `Expense`, `ExpenseCategory`, `Client`, `Project`, `User`
- **Primary Workflows:**
  - Net Profit calculation: `Total Paid Revenue - Total Expenses`.
  - Expense categorization (Domains, Subscriptions, Contractors, Marketing, Equipment, Supplies, Misc).
- **Implementation Status:** **Implemented with evidence**

---

### Module 12: Recurring Deals & Subscriptions
- **Business Purpose:** Manage retainers, recurring SEO/marketing contracts, and automate monthly invoice generation.
- **Route / Path:** `/recurring` (`app/(dashboard)/recurring/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/recurring/recurring-deal-form-modal.tsx`
  - `components/recurring/recurring-details-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/recurring` (List recurring subscription contracts)
  - `POST /api/recurring` (Create subscription contract and generate period schedule)
  - `GET /api/recurring/[id]` (Contract details with billing periods)
  - `POST /api/recurring/[id]/generate-invoices` (Trigger invoice generation for active period)
  - `GET /api/recurring/reminders` (Identify upcoming renewals)
- **Database Entities:** `RecurringContract`, `RecurringBillingPeriod`, `Invoice`, `Client`, `Project`
- **Implementation Status:** **Partially implemented (TypeScript Error in `recurring.service.ts#L283`)**

---

### Module 13: Attendance & Biometric/QR Kiosk
- **Business Purpose:** Employee work hours tracking, office check-in/out, QR kiosk display, and duration logging.
- **Route / Path:** `/attendance`, `/attendance/kiosk`, `/attendance/qr`
- **Allowed Roles:** `CO_FOUNDER`, `INTERN`, `EMPLOYEE`
- **Key UI Components:**
  - `components/attendance/camera-scanner-modal.tsx` (Mobile camera QR scanner)
  - `components/attendance/office-qr-modal.tsx` (Auto-refreshing office token)
- **Backend Endpoints:**
  - `GET /api/attendance` (List team attendance records)
  - `GET /api/attendance/today` (Current user's status for the current shift)
  - `POST /api/attendance/check-in` (Manual or QR check-in)
  - `POST /api/attendance/check-out` (Check-out with duration calculation)
  - `GET /api/attendance/qr-token` (Generate HMAC office QR token)
  - `POST /api/attendance/qr-scan` (Validate scanned QR token and toggle status)
  - `GET /api/attendance/auto-checkout` (Scheduled midnight shift auto-closer)
- **Database Entities:** `Attendance`, `User`
- **Primary Workflows:**
  - Shift date calculation anchored to IST (`Asia/Kolkata`).
  - Duration computation in minutes upon check-out.
- **Implementation Status:** **Implemented with evidence (Auto-checkout security flaw noted)**

---

### Module 14: Team & Staff Management
- **Business Purpose:** Internal directory of founders, interns, and employees with account status and active work allocations.
- **Route / Path:** `/team` (`app/(dashboard)/team/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/team/team-list-table.tsx`
  - `components/team/team-member-details-modal.tsx`
  - `components/team/intern-form-modal.tsx`
  - `components/team/user-edit-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/team` (List team members with active task counts and attendance)
  - `POST /api/team` (Create user account)
  - `GET /api/team/[id]` (User profile, assigned tasks, attendance logs)
  - `PATCH /api/team/[id]` (Update profile, role, status)
- **Database Entities:** `User`, `Attendance`, `Task`, `ProjectMember`
- **Implementation Status:** **Implemented with evidence**

---

### Module 15: Communications & WhatsApp Gateway
- **Business Purpose:** Client communication automation, WhatsApp click-to-chat links, and Baileys multi-device gateway integration.
- **Route / Path:** `/whatsapp` (`app/(dashboard)/whatsapp/page.tsx`)
- **Allowed Roles:** `CO_FOUNDER` strictly
- **Key UI Components:**
  - `components/communications/whatsapp-message-modal.tsx`
- **Backend Endpoints:**
  - `GET /api/whatsapp/overview` (Connection status and message counts)
  - `GET /api/whatsapp/qrcode` (QR code stream for pairing)
  - `POST /api/whatsapp/settings` (Save automation toggles)
  - `POST /api/whatsapp/test-send` (Send test WhatsApp message)
  - `POST /api/communications/prepare` (Render message template with entity variables)
  - `POST /api/communications/send` (Send message via gateway)
  - `POST /api/communications/[id]/mark-sent` (Mark manual send as sent)
  - `GET /api/message-templates` (List communication templates)
- **Database Entities:** `MessageTemplate`, `CommunicationLog`, `Client`, `Lead`, `Project`
- **Implementation Status:** **Partially implemented (TypeScript errors; Baileys dependencies not in package.json; ephemeral disk writes)**

---

### Module 16: Audit Trail, Reports & Backup
- **Business Purpose:** Central system audit logging, activity tracking, executive reports, and complete JSON database backup/restore.
- **Route / Path:** `/activity`, `/reports`, `/backup`
- **Allowed Roles:** `CO_FOUNDER` strictly (Reports view accessible by Interns with operational-only filtering)
- **Key UI Components:**
  - `components/reports/activity-log-view.tsx`
  - `components/reports/founder-reports-view.tsx`
  - `components/reports/intern-reports-view.tsx`
  - `components/backup/backup-dashboard.tsx`
- **Backend Endpoints:**
  - `GET /api/activity` (Audit log stream across 58 action types)
  - `GET /api/reports` (Executive report summaries)
  - `GET /api/backup` (Trigger full database backup download)
  - `POST /api/backup` (Execute backup restore from JSON payload)
  - `GET /api/backup/inspect` (Inspect backup checksum and record counts)
  - `GET /api/backup/stats` (Current record counts across all 28 tables)
- **Database Entities:** `ActivityLog`, `ScheduledJobRun`, and all 28 application tables via `backup.service.ts`
- **Implementation Status:** **Implemented with evidence**

---

## 3. FEATURE-PARITY REQUIREMENT CHECKLIST

During the frontend modernization, the following business behaviors **must not be altered or broken**:

| Feature / Workflow | Source File Reference | Critical Requirement |
|---|---|---|
| **Lead Conversion Transaction** | `lib/services/lead.service.ts#L817` | Must preserve atomic creation of Client and Onboarding, note consolidation, and founder notifications. |
| **Quotation Calculations** | `lib/services/quotation.service.ts#L36` | Subtotal, discount, tax, and total arithmetic must remain exact Decimal arithmetic. |
| **Quotation Print CSS** | `app/globals.css#L86` | `#quotation-print-portal` and `@media print` rules must be preserved for 2-page A4 PDF rendering. |
| **Task Accept/Decline** | `lib/services/task.service.ts#L415, 459` | Mandatory 3-character decline reason and creator notifications must be retained. |
| **Net Profit Formula** | `lib/services/finance.service.ts#L97` | Formula: `Total Paid Revenue - Total Expenses` must remain consistent across dashboards and reports. |
| **IST Shift Date Handling** | `lib/services/attendance.service.ts#L19` | Attendance dates must continue using `Asia/Kolkata` time zone normalization. |
| **Financial Field Stripping** | `lib/services/project.service.ts#L109` | Non-founders must never receive top-level or milestone financial figures. |
| **Sequential Document Identifiers** | `prisma/schema.prisma` | Unique numbering formats (`EVX-Q-...`, `EVX-INV-...`) must not be replaced with raw UUIDs in the UI. |


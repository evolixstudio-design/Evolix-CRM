# Using the connected agency workflow

This guide describes the implementation branch. Production deployment and owner acceptance are separate release steps.

## Sales to delivery

1. Create a lead with a phone number or an email address. Open its contact details to add or correct the email later. Campaign attribution is optional for manual enquiries.
2. Prepare and send a quotation. A private acceptance link shares only that quotation version. The link expires and can be revoked from its history.
3. After acceptance, select the service and required advance, then convert. Link the correct existing business explicitly, or create the business from this quotation. Conversion creates a planning project, its own onboarding checklist, phases, tasks and advance invoice draft. Repeated conversion returns the same records.
4. Open the project. Record money **already received**, with its date, method and reference. Complete the required onboarding items, choose the owner and assign the team. Start delivery when readiness is satisfied. A founder can record a reasoned override.
5. Employees open their assigned tasks, accept or decline the assignment, work on it and submit it for review. Founders review completion. Task progress updates its phase. Project files are available to assigned staff; business and financial attachments remain founder-only.
6. Record delivery approval or obtain it through a private client approval link. Changing delivery tasks clears approval and makes older links unavailable; review the new work and issue a fresh link. Prepare the final invoice, record the remaining receipt, complete handover and close the project. Unfinished work, missing approval, incomplete handover or an uncleared balance prevents closure unless the applicable founder waiver is recorded.

Client onboarding submissions are requests for review. They do not silently mark all required information as verified. Client and internal delays are recorded separately.

For an older active project, use **Confirm reviewed workflow** after checking its agreement and existing receipts. Enter its agreed scope and required advance explicitly. This creates no payment, invoice or historical approval. Closed projects retain their history.

## Returning clients

Open a new request from the client's workspace and choose its path:

- **Included scope:** add an included revision to the existing project. Reopening completed work clears delivery approval and handover completion for a fresh review.
- **Change request:** obtain acceptance of the supplementary quotation before expanding the same project's value and delivery work.
- **New project:** convert the accepted quotation into another planning project for the same business. Previous project onboarding and finances stay separate.
- **Recurring service:** specify the monthly amount, billing frequency and duration. Accept its quotation, then activate the recurring contract. Due billing periods generate invoice drafts; future periods are not silently marked invoiced or paid.
- **Support:** create the linked support request with its warranty or chargeable coverage.

## Individual email

Open **Email Studio → Compose**. Enter any valid recipient address, a subject and a message. A CRM relationship is optional. Marketing/cold outreach uses the marketing allowance and adds an unsubscribe link. Transactional correspondence is for requested service messages, such as invoices and project updates.

Use **Save draft**, or **Review email → Send email**. **Sent and drafts** shows the recorded dispatch state. Provider acceptance means queued, not delivered. Delivery depends on verified provider notifications. An uncertain submission must be checked before sending another copy.

Founders grant selected staff permission under **Sending settings**. Staff see their own individual correspondence. Private CRM linking, mailbox access and bulk approval remain founder controls.

## Inbox and replies

Open **Inbox** to sync the connected mailbox, or use manual refresh. Choose a message and **Open conversation** for its provider conversation. **Reply** preserves the original recipient and subject and uses the provider's native reply command. Start a new conversation if you need another recipient or subject.

The mailbox reply API has no documented retry key. If its response is lost, the CRM records the outcome as uncertain and does not replay the reply automatically. Check the provider conversation before deciding what to send next.

Shared addresses are not treated as proof that several businesses are one record. Ambiguous incoming correspondence stays unlinked for explicit review.

## Outreach and bulk email

1. Open **Outreach and bulk**, create a prospect list, select a CSV and map its columns.
2. Preview valid rows, duplicates and errors. Import only the reviewed rows. Prospects remain separate from active leads until **Qualify as lead** is selected.
3. Choose audience lists and exclusions, write the message, set the campaign allowance and optional schedule, then save a draft.
4. Preview the audience and content. A founder approves that exact revision. Approval freezes its content and audience; launch remains a separate action.
5. Launch, pause, resume or cancel using the campaign controls. Review each recipient's result. **More list members** and **More recipient results** reveal later pages.

The application submits up to five recipients per recovery check. The existing daily check runs at 09:00 IST; **Check pending** provides another check. No continuous worker is promised. Scheduled acceptance is displayed as scheduled with the provider. A quota rejection waits for another allowance check. Recipient suppression is enforced at dispatch.

Pause prevents new submissions. Provider-scheduled emails may still send until cancellation is confirmed. Use **Check pending** to continue checking cancellations, including after cancelling the campaign. Queued immediate emails cannot be recalled.

Provider limits and owner settings bound sending. List size, per-request maximum, campaign allowance and remaining account allowance are separate values. Usage outside the CRM can also cause the provider to reject a submission.

## Hosting and credentials

Open the project → **Hosting & infrastructure**. Register its website or service, then add rows for frontend, backend, database, storage, repository or DNS. Record the provider, account, workspace, environment, dashboard, service identifier, technical owner, account owner, renewal payer, backup reference and handover responsibility.

Create or link an account in **Credentials**. Metadata can be saved before a password/token is available. Save secrets through the encrypted secret panel. Explicit access grants and expiry control who can reveal them; project membership or an infrastructure link does not grant secret access. Reveal requires password confirmation and clears after the permitted display interval. Access history is available in the account.

Mark hosting not applicable for a service that does not need it. Linked resources must be removed or reconciled before marking an existing hosted project not applicable.

## Attendance and payroll

The owners confirmed Monday–Saturday, 10 AM–8 PM IST, Sundays off and two paid leaves per month. These values are prefilled and editable. Approve the effective calendar date when you want to use it; a month with five Sundays counts all five. Shortfalls always need partner review before a deduction. Partner payroll is optional: no salary, joining date, statutory rule or payment is created automatically. Configure a salary profile only when you want payroll for that person.

NFC retains the 60-minute paid lunch, 30-minute cumulative paid breaks, overtime after 22:00 IST and 06:00 workday boundary. Employees request corrections. Founders review missing punches, conflicts and shortfalls, and enter the reviewed paid minutes and deduction units with a reason. Original punches remain available.

Use the global Search control (or Ctrl+K) to open an authorized client, lead, project or task directly. Search is available on phones as an icon. Notifications for linked work open the corresponding record. Closing a linked drawer clears its URL so the same record can be reopened.

Choose the payroll month/year. Review overtime minutes and its explicit hourly rate. Approved overtime may be allocated against reviewed shortfall through **Use approved overtime against reviewed shortfall**. That allocation is removed from overtime pay, so it is not paid twice. Unlocked allocations can be cancelled with an audit reason.

Generate a draft, review it, approve it and lock it. Record payment only after money has actually been paid. The payment creates one linked finance expense, including on retries. The payslip and expense link to one another. Locked history cannot be recalculated or edited; approved corrections go into a later period.

CSV export includes every pay component and safely preserves names containing quotes, commas and Unicode. Print / Save PDF prints only the payslip, including its draft/shadow and payment status.

Employees can view only their permitted payslips. Salary settings, approval and payment recording remain founder controls. A shadow calculation cannot record payments.

## Everyday use — 2 December 2026

**Dashboard:** My tasks contains only tasks assigned to your own account, including founders. Click a task row to open its details. My projects contains projects you own or belong to; agency totals remain a separate founder view.

**Email Studio:** Start on Overview. Choose Write an email, Inbox, Sent & drafts or Bulk outreach. Compose accepts an ordinary email address without creating a CRM record. Use Preview before sending, or save a draft. Switching sections preserves unsent text. Inbox and bulk controls remain founder-only; staff sending still requires an explicit grant. Sending settings contains advanced quotas, grants and delivery-tracking configuration.

**Payroll:** Start on Overview and select the month/year. Step 1 opens Calendar & salaries: save the agency calendar with its actual effective date, and configure only the people you intend to pay. Partner salary profiles are optional. Step 2 opens Attendance review: resolve missing punches, leave, overtime and approved adjustments. Step 3 opens Payroll runs: create a draft, open it, review, approve and lock it. Record a payment only after it has actually been paid; the corresponding expense is linked once. Preview mode never records payment. Tax/deduction controls are optional and collapsed; required live-payroll policies must still be explicitly approved. Errors now remain visible and include Retry.

**Attendance:** Regular work closes automatically at 10 PM IST, with an explicit system-checkout note rather than a claimed physical exit scan. A personal desk scan after 10 PM starts a separate overtime session; the shared exit ends it. The 6 AM safeguard caps unclosed overtime and leaves it for review. Paid lunch (60 minutes), breaks (30 minutes) and the 6 AM workday boundary remain unchanged. Daily server jobs and attendance-page recovery cover missed triggers. On the current Vercel Hobby plan, background invocation can be late; the effective regular checkout remains 10 PM. Locked payroll history is not rewritten.

## Leads, projects, access and documents — 2 December 2026

- **Leads:** opens on All Leads. Use search, open a contact, record the next action and prepare the quotation when ready. Follow-ups, Pipeline and Overview are the main alternate views; campaigns, import and analytics stay under More views. Expand Filters for campaign, owner, stage or dates. List pages show 25 records; use Next/Previous to reach the rest.
- **Projects:** open a project and choose Delivery & readiness, Phases & tasks, Hosting & accounts or Team & details. Hosting loads when opened. Create a project with its client, name, service and owner; expand optional schedule/contract settings only when needed. Accepted quotations retain the connected conversion workflow.
- **Sites:** open a site to identify hosting services, database, domains and the provider account. Link the site to its CRM project. Ownership, renewals and backups stay in the expandable service settings. Summary counts describe loaded records, not a fresh uptime test.
- **Accounts & credentials:** add the account name, provider and login identity; link its projects. Save its actual password/token in the encrypted secret panel. Sharing a project does not grant its secret. Access management remains explicit; the access log is expandable.
- **Quotations and invoices:** open Preview / PDF to use the same A4 format: document number/status, recipient, dates, saved line items/totals and terms. New quotations start blank; an optional service template deliberately replaces line items. Scope, amounts, validity and payment instructions must be reviewed before sending. No bank details, registration numbers, GST applicability or website scope are invented by the format. Invoice payment state still comes from recorded receipts.

### Taikhum’s attendance corrections

Sign in as `taikhum@evolix.io`, open Attendance, and choose Edit Status on the relevant row. The correction dialog contains **Status** and **Checkout, lunch & breaks**.

1. Choose **Undo mistaken checkout** to resume a current regular shift before 10 PM. It cannot reopen a prior workday or a shift with overtime; those need reviewed adjustments.
2. Choose **Add or correct lunch / break**. Select an existing session or Add missed session, enter actual IST start/end times, and choose Lunch or Break. Leave End blank only for a currently ongoing pause.
3. Choose **Remove mistaken lunch / break** to undo an incorrectly recorded pause.
4. Write a documented reason of at least ten words. Save the audited correction. If a newer scan changed the record, refresh and review it before saving again.

The timeline and totals update together. The full original/corrected intervals and reason remain in Correction history; active founders receive an in-app audit notification. Overlapping/future/out-of-shift times are rejected. Locked payroll periods cannot be rewritten, and shifts with an overtime ledger require separate review. No correction automatically authorizes a salary deduction or payment.

## Release acceptance

Synthetic service regressions and selected browser journeys are recorded in `CONNECTED_AGENCY_IMPLEMENTATION.md`. They do not certify every historical record, every device or every legacy screen. Live mailbox delivery, physical NFC acceptance and actual payroll configuration require owner acceptance in the intended environment. WhatsApp and Ollama retain their separately reported readiness.

## Local Ollama and WhatsApp

Reports → Local AI Worker shows recent job activity; an idle worker without a recent job is not proof of a missing model. The local qwen3.5:4b model and a synthetic lead-summary/approval journey passed on 1 December 2026. No production worker connection or automatic customer-data processing was enabled. Keep the laptop worker running with its approved private configuration when you intend it to process CRM jobs; summaries become notes only after founder review.

WhatsApp remains isolated until the official provider account, test number and an approved recipient are available. A simulated-provider status does not mean live delivery has been verified.

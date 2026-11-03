# UI and Zero-Cost Automation Requirements

## Client profile

Add:

- `New Opportunity` primary action
- Businesses/brands section
- Projects section
- Opportunities section
- Recurring contracts section
- Support tickets section
- Financial summary visible only to co-founders
- Timeline combining calls, quotations, approvals, projects, invoices, payments and communications

## New Opportunity wizard

Step 1 — Request:

- Business/brand
- Title and description
- Related project optional
- Service type
- Expected date/value

Step 2 — Classification with guidance:

- Included in existing scope
- Additional scope in existing project
- Separate project
- Recurring service
- Support request

Step 3 — Result preview:

- Records that will be created
- Whether quotation/approval/payment is required
- Effect on project value and target date

Only commit after confirmation.

## Project screen additions

- Original value, approved changes, revised value, paid and outstanding cards
- `Add Client Request` action
- Change Requests tab
- Support tab
- Revision usage indicator
- Scope reference panel linked to accepted quotation
- Handover gate checklist

## WhatsApp template behavior

1. Choose template.
2. Resolve safe variables.
3. Display editable preview.
4. Validate and normalize recipient number.
5. Open encoded click-to-chat URL in a new tab.
6. Save communication as `PREPARED`.
7. Offer manual `Mark as sent` action.

Example templates:

```text
QUOTATION_SENT
Hello {{contactName}}, as discussed, quotation {{quotationNumber}} for {{serviceName}} is ready. The project value is {{amount}} and the quotation is valid until {{validUntil}}. Please review the attached PDF and let us know if you need clarification.

PAYMENT_REMINDER
Hello {{contactName}}, this is a reminder that {{outstandingAmount}} against invoice {{invoiceNumber}} was due on {{dueDate}}. Please share an update when convenient.

CHANGE_REQUEST_APPROVAL
Hello {{contactName}}, the additional request {{changeRequestTitle}} will add {{additionalAmount}} and approximately {{additionalDays}} working days to {{projectName}}. Please review the supplementary quotation before we begin this work.
```

## Internal scheduled jobs

Use a self-hosted worker, OS cron or the current application's scheduler. No third-party scheduler is required.

### Every 15–60 minutes

- Materialize due follow-ups as in-app notifications.
- Flag overdue tasks and approvals.
- Do not send external messages.

### Daily at configured IST times

- Mark invoices overdue based on due date and balance.
- Prepare payment-reminder actions without sending.
- Prepare renewal reminders.
- Generate founder morning/evening summaries.
- Run existing attendance checkout at 9:00 PM IST.

### Monthly/periodic

- Generate missing recurring billing periods idempotently.
- Create invoice drafts for periods due.
- Create recurring service tasks from templates.

## Dashboard work areas

Founder dashboard should include:

- New/uncontacted leads
- Follow-ups due/overdue
- Quotations awaiting decision
- New client opportunities
- Change requests awaiting approval
- Client approvals delayed
- Tasks in review/overdue
- Due and overdue invoices
- Recurring renewals
- Support tickets
- Projects at risk

Intern dashboard must omit commercial amounts and show only permitted assigned work.

## Error and audit behavior

- Show friendly validation errors without losing entered form data.
- Audit every classification, approval, waiver, financial mutation and status transition.
- Cron/job runs need run ID, start/end, result counts and error details.
- Partial failures must be retryable and must not duplicate successful records.


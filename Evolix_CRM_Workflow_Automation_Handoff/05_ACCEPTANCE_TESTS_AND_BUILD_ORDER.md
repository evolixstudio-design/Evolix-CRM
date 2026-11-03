# Build Order and Acceptance Tests

## Build order

### Phase 0 — Repository audit

- Identify reusable models/routes/components.
- Document conflicts and migration risks.
- Confirm existing tests and build commands.

### Phase 1 — Foundation

- Add safe enums/models/migrations.
- Seed editable message and project templates.
- Add audit helpers and transition validation.
- Add RBAC tests.

### Phase 2 — Opportunity classification

- Client `New Opportunity` wizard.
- Included scope, change request, new project, recurring service and support branches.
- Client/project timelines.

### Phase 3 — Commercial conversion

- Supplementary quotation/change approval.
- Idempotent conversion.
- Project totals and revised dates.
- Invoice draft integration.

### Phase 4 — Communication and jobs

- Template preview and click-to-chat.
- Manual sent confirmation.
- Follow-up, overdue, recurring and renewal jobs.
- Job-run visibility and failure handling.

### Phase 5 — Project gates and handover

- Revision tracking.
- Review and approval flow.
- Financial/handover gates.
- Completion follow-ups.

## Required acceptance scenarios

### 1. Included request

Given a website project with one revision remaining, when the founder classifies an image replacement as included scope, then a project task/revision is created, revision usage increments and no quotation/invoice is created.

### 2. Change request

Given a ₹25,000 running website, when a ₹8,000 catalogue request with five additional days is approved, then the original value remains ₹25,000, approved changes equal ₹8,000, revised value equals ₹33,000, revised date moves five working days, supplementary quotation remains linked and new tasks are created once only.

### 3. Separate service

Given an existing website client, when social-media management is approved as a new project, then the same client/business is reused and a separate project/onboarding/billing workflow is created without duplicating the client.

### 4. Another brand

Given one contact who owns two businesses, quotations/invoices/projects for one business must never appear as records of the other business, while the contact can access both associations internally.

### 5. Recurring service

Running the billing-period job twice for the same contract and month creates exactly one period and at most one invoice draft.

### 6. Support request

A warranty ticket creates no invoice. A chargeable ticket cannot enter `IN_PROGRESS` until its required approval is recorded.

### 7. WhatsApp communication

Preparing a message resolves allowed variables, URL-encodes text and opens a valid click-to-chat URL. It records `PREPARED`, not `SENT`, until a user manually confirms sending.

### 8. Financial RBAC

An intern receives 403 or redacted data for commercial endpoints/fields and cannot approve quotation, change request, waiver, invoice or payment.

### 9. Quotation immutability

Once a quotation is accepted, attempts to alter price/items fail. A revision creates a separate version/supplementary record.

### 10. Conversion idempotency

Retrying accepted quotation or opportunity conversion does not duplicate client, project, onboarding, phases, tasks or invoice.

### 11. Payment rules

Partial payment updates outstanding balance correctly. Normal users cannot delete recorded payments or paid invoices.

### 12. Completion gates

A project cannot become completed while mandatory approval, financial clearance or handover items are missing unless a co-founder records an explicit waiver reason.

## Definition of done

- Safe migration applies to a copy of current data.
- No paid API dependency or required API key exists.
- Type check, lint, tests and production build pass.
- Existing CRM workflows continue working.
- New routes have authentication, RBAC, Zod validation and audit logging.
- Scheduled jobs are idempotent and observable.
- Founder and intern UI permissions are verified.
- README/setup instructions explain only local/self-hosted scheduling.
- Final implementation report identifies every changed file and migration.


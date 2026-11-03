# Master Prompt for Antigravity

You are working inside the existing **Evolix OS CRM** repository. Implement the workflow extension described in the attached handoff files.

## Read before coding

Read these files completely and treat them as the feature specification:

- `00_READ_ME_FIRST.md`
- `02_WORKFLOW_AND_BUSINESS_RULES.md`
- `03_DATA_MODEL_AND_API_CHANGES.md`
- `04_UI_AND_AUTOMATION_REQUIREMENTS.md`
- `05_ACCEPTANCE_TESTS_AND_BUILD_ORDER.md`

Also inspect the existing repository structure, Prisma schema, migrations, authentication, RBAC middleware, route handlers, components, design system and tests before making changes.

## Primary goal

Extend the current CRM so one client can have multiple businesses, multiple projects, additional scope inside a running project, recurring services and support requests. Create a connected operational flow:

`Lead → Follow-up → Quotation → Acceptance → Client → Onboarding → Project → Tasks → Client Approval → Invoice → Payment → Handover → Testimonial/Renewal`

For existing clients add a **New Opportunity** action that classifies every incoming request as exactly one of:

1. `INCLUDED_SCOPE`
2. `CHANGE_REQUEST`
3. `NEW_PROJECT`
4. `RECURRING_SERVICE`
5. `SUPPORT_REQUEST`

## Strict technical constraints

- Work incrementally in the existing Next.js 14 + TypeScript + PostgreSQL + Prisma application.
- Do not rebuild working modules, change the stack or introduce a second backend.
- Do not require any paid API or API key.
- Do not integrate OpenAI, Twilio, WhatsApp Cloud API, Meta API, paid SMTP, SMS or external AI.
- WhatsApp buttons must create safe `https://wa.me/<number>?text=<encoded message>` links. The user reviews and manually sends the message.
- Use editable database-backed templates with variables, not AI-generated text.
- Use the existing timezone standard `Asia/Kolkata` and INR formatting.
- Keep founder-only financial permissions and intern financial isolation.
- Never mutate the content of an accepted quotation. Revisions must create a new quotation version or supplementary quotation.
- Never delete paid invoices or recorded payments from the UI.
- All state-changing routes require authentication, authorization, Zod validation, audit logging and transaction-safe mutations.
- Scheduled work must be idempotent: rerunning a job must not create duplicate reminders, invoices, periods or tasks.

## Required implementation behavior

### Existing lead becomes a client

When an accepted quotation is converted, use one database transaction to create or link the client, onboarding, project, project phases, default tasks and advance invoice draft. Do not create duplicates when conversion is retried.

### Existing client requests more work

Add **New Opportunity** to the client and project screens. Require the founder to classify the request.

- Included scope: create a linked task/revision in the existing project; no quotation or invoice.
- Change request: preserve the original scope, create supplementary quotation, additional amount and additional days; after approval add phases/tasks and update revised project value/date.
- New project: create a quotation and, after acceptance, a separate project under the same client.
- Recurring service: create quotation/approval first, then recurring contract and billing periods.
- Support request: create a ticket; classify as warranty/free/chargeable. Chargeable work requires approval before work starts.

### Client with another brand

Support a contact person associated with more than one client business/brand. Keep billing identity, assets, quotations, invoices and projects separated by business.

### Project value

Display all amounts independently:

- Original contract value
- Approved change-request value
- Revised project value
- Paid amount
- Outstanding amount
- Recurring revenue shown separately

### Communication

Provide editable templates for lead acknowledgement, follow-up, quotation, onboarding, payment reminder, approval reminder, handover and testimonial request. Preview the rendered message before opening WhatsApp. Record `preparedAt` and allow the user to manually mark it sent; never claim delivery tracking.

## Execution process

1. Audit current code and write a concise compatibility/gap report.
2. Map existing models and routes to the requested behavior; reuse them wherever safe.
3. Present a file-level implementation plan before large changes.
4. Implement in the build order defined in `05_ACCEPTANCE_TESTS_AND_BUILD_ORDER.md`.
5. Create safe Prisma migrations and seed default templates.
6. Add unit/integration tests for classification, transitions, idempotency, totals and RBAC.
7. Run type checking, linting, tests and production build.
8. Fix failures caused by this implementation.
9. Provide a final report listing changed files, migrations, routes, screens, tests and any manual setup.

Do not invent missing business behavior. If the existing repository conflicts materially with this specification, preserve working data and explain the conflict before performing a destructive change.


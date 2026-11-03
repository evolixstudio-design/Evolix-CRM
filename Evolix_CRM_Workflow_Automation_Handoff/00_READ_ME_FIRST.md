# Evolix OS — Workflow Automation Implementation Handoff

This package tells Antigravity how to extend the existing Evolix OS CRM with connected operational workflows. It is not a replacement specification and must not cause a rewrite of working modules.

## Objective

Connect the existing lead, quotation, client, project, task, invoice, payment and recurring-contract modules into one controlled client lifecycle:

`Lead → Qualification → Quotation → Acceptance → Client → Onboarding → Project → Approval → Billing → Handover → Renewal/Upsell`

It also defines how to handle additional work requested by an existing client:

- Included work → task in the current project
- Additional work for the same outcome → change request
- Different service or deliverable → new project under the same client
- Repeated service → recurring contract
- Minor post-delivery request → support ticket or paid work order

## Non-negotiable constraints

- Do not use any paid API or require any API key.
- Do not use OpenAI, Twilio, WhatsApp Cloud API, Meta Graph API, paid email providers or lead-enrichment APIs.
- WhatsApp communication must use click-to-chat URLs with editable template text; the user sends manually.
- All scheduled automation must run through the application database and self-hosted cron/worker.
- Preserve existing authentication, RBAC, Prisma models, routes, UI style, data and numbering rules.
- Never overwrite an accepted quotation or original project scope.
- Financial approvals and payment confirmation remain founder-only manual actions.
- Add migrations safely; never drop or destructively rename existing tables or fields.

## Files

1. `01_MASTER_ANTIGRAVITY_PROMPT.md` — paste this prompt into Antigravity.
2. `02_WORKFLOW_AND_BUSINESS_RULES.md` — authoritative operational behavior.
3. `03_DATA_MODEL_AND_API_CHANGES.md` — proposed Prisma entities and routes.
4. `04_UI_AND_AUTOMATION_REQUIREMENTS.md` — screens, buttons and zero-cost jobs.
5. `05_ACCEPTANCE_TESTS_AND_BUILD_ORDER.md` — implementation order and completion tests.

## Recommended use

Place this entire folder in the root of the Evolix CRM repository. Then paste `01_MASTER_ANTIGRAVITY_PROMPT.md` into Antigravity and ask it to inspect the repository before changing code.


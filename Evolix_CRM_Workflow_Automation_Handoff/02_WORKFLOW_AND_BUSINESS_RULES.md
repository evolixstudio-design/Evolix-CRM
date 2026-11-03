# Workflow and Business Rules

## 1. New lead workflow

1. Founder or permitted user creates a lead manually.
2. Normalize phone/email and check duplicates.
3. Status starts as `NEW`.
4. Create a first-contact follow-up due within the configured SLA.
5. Every completed contact outcome must create a next action or explicitly close the lead.

### Call outcome rules

| Outcome | System action |
|---|---|
| `NOT_CONNECTED` | Schedule next-business-day retry |
| `BUSY` | Suggest retry in three hours |
| `CALL_BACK` | Require callback date/time |
| `INTERESTED` | Create requirement-gathering task |
| `MEETING_FIXED` | Require meeting date/time and create reminder |
| `NOT_INTERESTED` | Require loss reason |
| `WRONG_NUMBER` | Mark invalid and stop pending follow-ups |
| Proposal requested | Open quotation draft linked to lead |

## 2. Quotation acceptance and conversion

- A sent or accepted quotation is immutable in commercial content.
- Changes produce a new version or supplementary quotation.
- Only a co-founder can mark commercial acceptance or convert.
- Conversion must be transaction-safe and idempotent.
- Conversion creates/links: Client, Onboarding, Project, template phases/tasks and advance invoice draft.

## 3. Existing-client request classification

Every request enters through `New Opportunity` and must have one classification.

### A. Included scope

Use when work is explicitly present in the accepted scope or remaining revision allowance.

- Create task/revision in current project.
- Link opportunity and original quotation scope reference.
- No extra quotation or invoice.
- Record which revision allowance was consumed.

Example: replace two images during an included revision.

### B. Change request

Use when new work changes or expands the same project outcome.

- Preserve original project scope and contract value.
- Record additional amount and additional working days.
- Create supplementary quotation `CRQ-YYYY-XXXX`.
- Work cannot start before founder-recorded client approval.
- On approval, add phases/tasks, update revised value and revised target date.
- Generate additional invoice according to selected terms.

Example: add a 100-product catalogue to a running website.

### C. New project

Use when the service, deliverable, team, schedule or billing is independently manageable.

- Keep same client/business.
- Create opportunity and quotation.
- After approval create a separate project, onboarding and invoices.

Example: website client purchases social-media management.

### D. Recurring service

Use for monthly/quarterly/annual repeated work.

- Approval/quotation precedes activation.
- Create recurring contract, billing periods and recurring project tasks.
- Generate invoice drafts, never silently issue/send them.
- Avoid duplicate billing periods using a unique contract-period key.

Example: monthly social-media management or annual maintenance.

### E. Support request

Use for post-delivery fixes, questions and small modifications.

- Classify `WARRANTY`, `FREE_GOODWILL` or `CHARGEABLE`.
- Warranty requests link to warranty dates and original project.
- Chargeable requests require pricing and approval before work begins.
- Larger support changes may be promoted to change request or new project.

## 4. Multiple businesses owned by one contact

- A person/contact may be associated with multiple client businesses.
- Each business has separate billing name, address, website, logo, documents and financial records.
- Projects, quotations and invoices belong to the selected business.
- Never combine two businesses merely because their owner has the same phone number.

## 5. Project and task rules

- Tasks normally move `TODO → IN_PROGRESS → IN_REVIEW → COMPLETED`.
- Rejected review returns to `IN_PROGRESS` with mandatory comments.
- Completion progress is derived from weighted mandatory tasks where possible.
- A project cannot complete until final approval, financial clearance and handover checklist are complete or explicitly waived by a co-founder with reason.
- Client-caused delay and Evolix-caused delay must be distinguishable.

## 6. Billing rules

- Keep original contract, change-request additions and recurring revenue separate.
- Partial payments are allowed.
- A payment cannot exceed outstanding amount unless a credit-balance design is explicitly implemented.
- Paid invoices and payments are never deleted through normal UI.
- Final handover may be financially blocked according to project terms.
- Payment confirmation is manual and co-founder-only.

## 7. Communication rules

- Templates are editable and variable-based.
- Opening WhatsApp is not equal to sending a message.
- Record only `PREPARED` or manually confirmed `SENT`; never claim delivered/read status.
- Any automatic scheduled reminder creates an internal action item, not an externally sent message.

## 8. Completion workflow

Completion checklist:

- Client approval recorded
- Final payment or approved waiver recorded
- Deployment/delivery completed
- Credentials/source files handed over as applicable
- Backup recorded
- Training/handover recorded
- Support/warranty dates set

After completion create internal reminders for testimonial, referral, maintenance/renewal and case-study review.


# Data Model and API Changes

Adapt names to the existing schema instead of duplicating equivalent models. All new enums require safe migration and validation.

## Recommended entities

### Contact and ClientBusiness

Separate a human contact from the billed business when the current `Client` model cannot represent multiple businesses.

```text
Contact: id, name, email?, normalizedEmail?, phone?, normalizedPhone?
ClientBusiness: id, primaryContactId, businessName, billingName?, address?, website?, logoUrl?, status
ClientBusinessContact: businessId, contactId, role?, isPrimary
```

Migration compatibility option: retain existing `Client` as the business entity and add contact/link tables.

### Opportunity

```text
id
opportunityNumber OPP-YYYY-XXXX
clientId
businessId optional depending on current schema
relatedProjectId optional
title
description
serviceType
classification: INCLUDED_SCOPE | CHANGE_REQUEST | NEW_PROJECT | RECURRING_SERVICE | SUPPORT_REQUEST
status: NEW | REQUIREMENTS | QUOTATION_REQUIRED | QUOTATION_SENT | NEGOTIATION | APPROVED | REJECTED | CONVERTED
estimatedValue
estimatedDays
assignedToId
nextAction
nextActionAt
createdById
createdAt / updatedAt
```

### ChangeRequest

```text
id
changeRequestNumber CRQ-YYYY-XXXX
projectId
opportunityId unique
title / description / reason
additionalAmount
additionalWorkingDays
status: DRAFT | QUOTED | APPROVAL_PENDING | APPROVED | REJECTED | IN_PROGRESS | COMPLETED | CANCELLED
quotationId optional
invoiceId optional
approvedAt / approvedById / completedAt
```

### SupportTicket

```text
id
ticketNumber SUP-YYYY-XXXX
clientId
projectId optional
opportunityId optional
title / description
coverage: WARRANTY | FREE_GOODWILL | CHARGEABLE
priority: LOW | MEDIUM | HIGH | URGENT
status: OPEN | TRIAGED | WAITING_CLIENT | APPROVAL_REQUIRED | IN_PROGRESS | RESOLVED | CLOSED
amount
assignedToId
resolvedAt
```

### MessageTemplate and CommunicationLog

```text
MessageTemplate: id, key unique, channel, title, body, allowedVariables JSON, isActive
CommunicationLog: id, clientId?, leadId?, projectId?, templateId?, channel, renderedBody, status PREPARED|SENT_MANUAL, preparedById, preparedAt, sentAt?
```

### Project additions

Prefer computed totals, but cache only if transactionally maintained:

- `originalContractValue`
- `revisedTargetDate`
- `freeRevisionLimit`
- `freeRevisionsUsed`
- `supportStartDate`
- `supportEndDate`

Derived values:

- Approved change value = sum approved change requests
- Revised project value = original contract value + approved change value
- Paid/outstanding = invoice/payment ledger calculations

## Integrity constraints

- Unique normalized email/phone checks should support duplicate warnings without incorrectly merging contacts.
- Unique opportunity, change-request, ticket, quotation and invoice numbers.
- Unique recurring billing period per contract and period number/date.
- Conversion records must reference created entities or have an idempotency key.
- Use decimal/money types consistently; never use floating point for currency.

## Suggested routes

```text
POST   /api/clients/[id]/opportunities
GET    /api/clients/[id]/opportunities
GET    /api/opportunities/[id]
PATCH  /api/opportunities/[id]
POST   /api/opportunities/[id]/classify
POST   /api/opportunities/[id]/convert

POST   /api/projects/[id]/change-requests
GET    /api/projects/[id]/change-requests
PATCH  /api/change-requests/[id]
POST   /api/change-requests/[id]/approve
POST   /api/change-requests/[id]/convert-to-work

POST   /api/support-tickets
GET    /api/support-tickets
GET    /api/support-tickets/[id]
PATCH  /api/support-tickets/[id]

GET    /api/message-templates
POST   /api/communications/prepare
POST   /api/communications/[id]/mark-sent

POST   /api/internal/jobs/follow-up-reminders
POST   /api/internal/jobs/overdue-invoices
POST   /api/internal/jobs/recurring-periods
POST   /api/internal/jobs/renewal-reminders
POST   /api/internal/jobs/daily-summary
```

Internal job routes must be inaccessible to ordinary users and protected by a locally configured secret or direct worker invocation. They must be idempotent and audited.

## RBAC

### Co-founder

- Classify opportunities
- Approve commercials and changes
- Create/modify quotations and invoices
- Confirm payment
- Waive workflow gates with required reason
- See financial totals and audit logs

### Intern

- View assigned opportunities/projects
- Work assigned tasks/tickets
- Add notes and drafts
- Cannot see hidden financial fields
- Cannot approve scope, quotation, invoice, payment or waiver


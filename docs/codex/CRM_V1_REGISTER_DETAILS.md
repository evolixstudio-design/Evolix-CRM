# CRM v1 — import, leave and search acceptance

This final slice builds on `44a5134`, `85d351a` and `b4825dd` on `codex/crm-v1-implementation-packet`. The 132-ID source map remains authoritative for scope and outstanding acceptance. Profile photos and the direct, split CRM sign-in are documented separately in [CRM_V1_PROFILE_AND_LOGIN.md](CRM_V1_PROFILE_AND_LOGIN.md).

## Objectives and exact changes

| Screen | Files and symbols | Result |
|---|---|---|
| EM-06, EM-11 | `lib/services/email/outreach.service.ts`: `parseOutreachCsv`, `importOutreach`; `app/api/email/outreach/route.ts`: `GET`; `components/communications/outreach-studio.tsx`: `OutreachStudio` | Explicit upload, mapping and review; row errors, actual saved/skipped/invalid counts, suppression reasons and persistent membership. A failed import retains mappings/preview. Concurrent confirmation counts reflect real inserts. Switching lists invalidates the previous preview. A newer file selection supersedes an older asynchronous read. |
| EM-06, EM-11 | `lib/services/email/campaign.service.ts`: `campaignSnapshot`, dispatch suppression check; `lib/services/email/email.service.ts`: `sendEmailMessage`; `lib/services/email/deliverability.service.ts`: `checkEmailSuppression` | Case-insensitive suppression checks cover legacy mixed-case addresses consistently in previews, campaign execution and individual correspondence. Suppressed prospects remain stored without being eligible to send. Promotion to a lead remains explicit and retry-safe. |
| AT-04, AT-11 | `lib/validation/leave.ts`: `leavePreviewSchema`; `lib/services/leave.service.ts`: `previewLeaveRequest`; `app/api/leave/preview/route.ts`: `GET`; `components/attendance/leave-request-preview.tsx`: `LeaveRequestPreview`; `app/(dashboard)/attendance/leave/page.tsx` | Read-only duration, recorded monthly allowance effective at the requested start, overlapping requests, recorded full-day attendance and locked/paid period evidence before submission/review. Half-day evidence respects existing approval rules. The request being reviewed excludes itself. Preview failure retains dates and offers Retry. |
| AT-04, AT-11 | `lib/services/payroll-calculation.service.ts`: `salaryPolicyTimeline` | Reuses the existing full salary-policy snapshot parsing/order without changing arithmetic, effective-date precedence, deductions or rounding. Preview returns only allowance/effective date/source identifier, never salary components. |
| GL-01 | `components/layout/command-palette.tsx`: `CommandPalette` | Record-type filters and actual entity labels; existing scoped search endpoint retained. Employees see Tasks/Projects filters; founders additionally see Businesses/Leads. Enter activates focused filter buttons, result keyboard navigation remains available, and Escape closes the dialog. |
| QT-04, IN-04 | `components/documents/commercial-document.css`: print closing block | Keeps the final callout with its footer so a longer invoice title cannot leave a footer alone on a continuation page. Multi-page records retain their complete saved content. |
| Tests | `scripts/test-crm-v1-register-details.ts`; `scripts/test-connected-email.ts` | Guarded local database integration and intercepted provider execution. The older connected-email test now refuses anything except the explicit loopback fictional database and synthetic test credentials. |

## Policy, data and security

No schema, migration, npm package, production configuration or customer record changes are included. API reads use fresh authentication and private/no-store responses. Employees may preview only their own leave; founders can review staff. Source IDs and date/status evidence are returned without salary amounts or private leave reasons. Previewing performs no writes, approval, salary calculation or automatic deduction. Existing review/finalization checks remain authoritative and run again when saving.

The displayed allowance is the recorded monthly policy as of the requested start date, not a promised remaining balance. Missing historical configuration is shown as unknown. The preview does not invent accrual, carryover, a cross-month quota allocation or an automatic deduction rule. At most 30 overlap/attendance rows and 36 locked periods are returned for a bounded preview; unusually long legacy ranges still require their full history. The saved workflow remains authoritative.

CSV imports preserve opt-outs and do not automatically qualify prospects. A valid blocked address is list metadata, not send eligibility. Counts distinguish validation failures from duplicates; a race lost to another confirmation is a skipped duplicate, not a claimed saved row. Input, row/column limits and confirmation hashes remain validated on the server. Imported values are rendered as text.

## Verification and evidence

All evidence is under `D:/Codex Output/Audit and stabilize Evolix OS/ImplementationPacket/2026-12-03/Checks/`. Only fictional `example.invalid` users and loopback PostgreSQL were used.

- `npx --no-install tsx scripts/test-crm-v1-register-details.ts`: pass. Actual mapped CSV save/refresh/retry/concurrency counts, row errors/limits, retained suppression, case-insensitive individual/campaign rejection, explicit promotion, historical/half-day allowance, overlap/attendance/locked-period evidence, no salary fields and fresh role checks.
- `npx --no-install tsx scripts/test-connected-email.ts`: pass with all provider requests intercepted. Any-address drafts, staff grants, frozen audience/concurrent approval, partial failure and stable retry, webhook replay, scheduling/pause/cancel, quota deferral and opt-out checks. This tests transport contracts and state transitions, not real provider acceptance.
- `npx --no-install tsx scripts/test-crm-v1-payroll-month.ts`: pass on the separate local salary dataset. Mid-month salary change, paid leave/lunch/breaks, missing punch review, Decimal half-even rounding, overtime/backlog, approval/lock and a single finance expense on repeated payment recording remain correct.
- Typecheck, lint, Prisma schema validation and production build: exit 0. Two pre-existing kiosk image warnings remain. No new dependency or migration was generated.
- Built headed browser: four founder checks and three employee/phone checks pass with no page errors. They cover preview error/retry, review evidence, type-filter keyboard behavior, private role filters, mapped CSV failure/retry and membership after refresh. The list selector's accessible label was corrected during this verification. A separate regression first reproduced focused-result ArrowDown/Enter opening the wrong task, then verified the repaired highlighted-result navigation.
- Final built regression results and build fingerprint are recorded in `verification-summary.json` and `certification.json`. Earlier core/photo checks and representative screenshots remain available rather than being silently replaced by a blanket 132-screen acceptance claim.

## Handoff and limits

The branch is for review only. No production deployment, push, production migration, real email/WhatsApp send, money transfer or real document issue occurred. Existing navigation, module colors and logo remain intact. The original repository's unrelated quotation/schema work remains untouched.

Routine remaining screen acceptance, real-provider/hardware verification and owner decisions are listed per ID in [CRM_V1_SCREEN_MAP.json](CRM_V1_SCREEN_MAP.json) and [CRM_V1_IMPLEMENTATION.md](CRM_V1_IMPLEMENTATION.md). All 132 screens are mapped; they are not all declared fully accepted. The source schema was initialized locally rather than replaying every historic migration, so this is not a production migration rehearsal or a claim about the deployed schema.

# Attendance and payroll integration

Status: **scoped synthetic database regressions pass; operational/hardware acceptance incomplete**.

Attendance timestamps remain server-authored UTC; business-date/month calculations use Asia/Kolkata. Checkout finds a recent open punch across 21:00/midnight within one 24-hour pairing window. Older missing punches require correction. Manual/NFC actions serialize per user; duplicate hardware submissions cannot record two successful punches. NFC verification comes from successful linked scan logs, not text entered into notes. Corrections validate chronology/timezone/future times, preserve prior notes and atomically record actor/reason/before/after values.

Legacy NFC URL visits no longer mutate or redirect. The scanner accepts NDEF text and explicitly reports browser support/permission/errors. Typed tokens and desk/exit shortcut buttons were removed from the hardware-scanner interface. The old automatic-checkout endpoint no longer fabricates departure times. The QR endpoint cannot authenticate an account; it requires canonical login and a valid office token.

Payroll now clips/deduplicates monthly leave, uses IST period boundaries and the configured divisor, rounds Decimal amounts explicitly and rejects negative net pay. Zero deduction settings remain zero. Unsupported effective-date/proration/history or incomplete calendar/attendance cases block finalization. Draft/review regeneration, review→approval→lock and live payment recording are serialized; paid/locked history cannot be reopened. Staff cannot read other slips, shadow slips or drafts, and individual slip responses exclude team totals. December 2026 stays shadow/draft by default; no bank transfer is initiated.

An approved run may return to review before locking, clearing approval stamps while recording the prior approval and reopening actor/time. This repairs the dead-end after a legitimate correction makes approved calculations stale. Locked/paid runs remain immutable.

Evidence: access/attendance/task suite 101 assertions; payroll suite 42 assertions; auth suite 14. Tests use synthetic accounts in the schema-only isolated branch. They do not establish NFC hardware compatibility or payroll legal compliance. The owner confirmed Android phone and desk/exit tags are available for the preview test; no physical acceptance has occurred yet.

Outstanding: approved shift and holiday calendars, employment-date proration, full historical component reconstruction, overtime approvals, employee correction-request UI, post-lock adjustment workflow, statutory-policy review and physical desk/exit scans. The inherited 21:00 check-in date boundary also needs explicit schedule approval. Rotate/reprogram exposed URL identifiers through an authorized hardware migration; production tags were not changed.

## Implemented isolated leave workflow (2026-11-21)

The existing `LeaveRequest` model now has scoped request/list/review/cancel APIs and an Attendance-linked page; no schema addition or production rollout is authorized. Employees submit only their own pending requests. Dates are explicit IST calendar dates; full-day geometry includes every date and half-day geometry is limited to one date. The server derives days. Category is explicitly selected, never silently defaulted to a paid entitlement.

Founders must explicitly choose the final category and document/confirm payroll review before approval or cancelling an approval. Self-approval is forbidden. Rejection and pending-owner cancellation do not change payroll. Overlapping active requests are serialized and rejected; locked/paid payroll periods block changes to approved leave. The current payroll reconciliation remains authoritative and requires matching reviewed attendance for half days, recalculation for stale drafts, and separate calendar/entitlement/statutory policy approval. Leave decisions do not write attendance, payslips, salary settings or payments. Sensitive free-text reasons stay in role-scoped leave responses, not the general activity feed.

Executed: 36 validation assertions and 52 real isolated database/API/payroll assertions, exit 0. Native Node coverage of the two new business-logic/validation files reports 100% lines/functions and 97.44% branches; thresholds were 80% for each metric. This is scoped coverage, not a whole-project coverage claim. Real tests cover privacy, revoked/stale actors, malformed identity fields, race/overlap decisions including legacy UTC dates, audit rollback, inactive requesters, stale payroll recalculation, exact Decimal results and concurrent payroll locking.

The local headed journey passed 33 checks, exit 0, on build `Zxp8_nZ26OagcVHZPD7wg`: real employee request → founder approval → employee-visible result, reviewed cancellation, rejection, half days, browser validation and private draft preservation. Chromium covers the complete flow and 390/768/1440px founder layouts; Firefox/WebKit cover scoped staff history at 390px. An initially reproduced stale-review form was fixed: refresh closes it when another device has already decided the request. Review history uses readable actions and India time. The only later product-copy change fixes singular request counts; the target preview build/checks will verify that exact source. The old automatic-checkout promise was removed from the candidate attendance header because that candidate's server does not fabricate departures.

| Source | Contract / symbols |
| --- | --- |
| [leave.service.ts](../../lib/services/leave.service.ts) | `getLeaveRequests`, `createLeaveRequest`, `decideLeaveRequest`; fresh actor checks, serialized decisions, payroll locks, private audit |
| [leave validation](../../lib/validation/leave.ts) | `leaveCreateSchema`, `leaveDecisionSchema`, `leaveListSchema` |
| [collection API](../../app/api/leave/route.ts), [decision API](../../app/api/leave/%5Bid%5D/route.ts) | authenticated GET/POST/PATCH, bounded same-origin mutations and private no-store responses |
| [leave page](../../app/%28dashboard%29/attendance/leave/page.tsx), [attendance link](../../app/%28dashboard%29/attendance/page.tsx) | request/review/cancel UI, keyboard focus and competing-decision handling |
| [DTOs](../../types/leave.ts) | `LeaveRequestItem`, `LeaveRequestList` |
| [validation tests](../../scripts/test-stabilization-leave-validation.ts), [database tests](../../scripts/test-stabilization-leave.ts), [browser tests](../../scripts/test-stabilization-leave-browser.ts) | guarded synthetic fixtures; never point them at production |

Local DNS initialization failed before fixture setup on some attempts; successful runs and incident evidence remain separately recorded. No network-server/hosts setting or TLS weakening was used. Hardware NFC remains deferred. No sub-agents were used for this implementation. The workflow does not decide entitlement, statutory policy, holidays or post-lock adjustments and does not rewrite attendance, salary settings, payslips or payments.

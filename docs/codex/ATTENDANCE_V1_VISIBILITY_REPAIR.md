# Attendance v1 visibility repair — 4 December 2026

## Scope and source

AT-01, AT-02 and MB-11 were explicitly confirmed by the founder in this chat. Production deployment dpl_tdUM6cBv4YZ3bGpJYYV8vAYMNvwm was READY at revision 755241b. Its attendance page retained the older layout; the packet register left these reviewed screens pending. No attendance UI feature flag or cache refresh could expose a layout that had not been implemented.

This branch starts at that exact source revision. Production metadata was inspected read-only. Attendance production GET endpoints were deliberately avoided because they can execute cutoff evaluation. No production data, settings, schema, deployment or messaging changed.

## Screen and role mapping

- AT-01: `/attendance`, `AttendanceWorkspace` + `AttendanceDay`; employees and founders see their own shift, pauses, timeline, scanner and corrections entry.
- AT-02: `/attendance?view=history`; founders see team filters and audit; employees are scoped server-side to themselves and see their own interval timeline. Exact owner permission remains restricted by the existing API to the active cofounder `taikhum@evolix.io`.
- MB-11: same page, responsive two-column metrics and actions, followed by timeline and policy. Existing navigation, header, logo and palette remain.
- AT-03 entry: existing audited correction modal opens on checkout/lunch/break mode, retaining ten-word reason, paid-minute preview and locked-payroll checks.

## Implementation and impact

Existing punch, NFC, audit, correction, leave and overtime APIs are reused. Buttons open the existing NFC scanner rather than fabricating a scan. Completed lunch does not offer another start. Manual web punch remains explicitly marked manual. Automatic cutoff is labelled as a system event, never evidence of physical exit. No schema or migration is needed.

History adds a Zod-validated exception filter to the existing list API and Prisma query. Filters/counts share the same authorization-scoped predicate. List and personal-workday responses explicitly use private/no-store caching. Reference team data, audit, correction/review and overtime screens load on demand; stale requests are aborted. Previous data remains visibly marked on refresh failure.

## Verification evidence

All verification uses `evolix_attendance_ui_test` on loopback PostgreSQL port 65439, cloned solely from earlier fictional fixtures. The isolated seed script refuses any other database. It creates fictional employee/founder accounts plus a local-only unusable-login principal reproducing the existing named-owner authorization rule. Session files remain ignored/private outside source.

- Baseline and changed typecheck: exit 0.
- Baseline and changed lint: exit 0; existing two kiosk image warnings.
- Production build: exit 0.
- Native persisted filters, employee scope rejection, idempotent 10 PM cutoff, explicit automatic timeline and 6 AM boundary: PASS.
- Headed browser: 13 screen checks plus 10 correction/RBAC/recovery checks PASS, employee/founder/owner, desktop and 390px phone, no runtime errors. Includes scoped history, real automatic/flag filters, employee timeline, owner ten-word correction preview and no punch from scanner-opening buttons. A fictional checkout was actually reopened and a missed lunch saved; both survived API reload with audit history. Server-side unauthorized/short-reason attempts were rejected and a simulated refresh failure recovered without replacing the workday with zero values.

Artifacts: `D:/Codex Output/Audit and stabilize Evolix OS/AttendanceGlass/2026-12-04/Checks` and `Preview`. Final combined verification and refreshed screenshots are recorded in the task handoff report.

## Handoff

Ship the attendance commit after explicit founder production approval. No production migration or attendance flag is required. Physical Android NFC scanning and live scheduler execution were not exercised; existing attendance rules were preserved, not changed. The glass experiment and count-ups belong in separate commits and are independently reversible.

# Attendance and payroll integration

Status: **scoped synthetic database regressions pass; operational/hardware acceptance incomplete**.

Attendance timestamps remain server-authored UTC; business-date/month calculations use Asia/Kolkata. Checkout finds a recent open punch across 21:00/midnight within one 24-hour pairing window. Older missing punches require correction. Manual/NFC actions serialize per user; duplicate hardware submissions cannot record two successful punches. NFC verification comes from successful linked scan logs, not text entered into notes. Corrections validate chronology/timezone/future times, preserve prior notes and atomically record actor/reason/before/after values.

Legacy NFC URL visits no longer mutate or redirect. The scanner accepts NDEF text and explicitly reports browser support/permission/errors. Typed tokens and desk/exit shortcut buttons were removed from the hardware-scanner interface. The old automatic-checkout endpoint no longer fabricates departure times. The QR endpoint cannot authenticate an account; it requires canonical login and a valid office token.

Payroll now clips/deduplicates monthly leave, uses IST period boundaries and the configured divisor, rounds Decimal amounts explicitly and rejects negative net pay. Zero deduction settings remain zero. Unsupported effective-date/proration/history or incomplete calendar/attendance cases block finalization. Draft/review regeneration, review→approval→lock and live payment recording are serialized; paid/locked history cannot be reopened. Staff cannot read other slips, shadow slips or drafts, and individual slip responses exclude team totals. December 2026 stays shadow/draft by default; no bank transfer is initiated.

An approved run may return to review before locking, clearing approval stamps while recording the prior approval and reopening actor/time. This repairs the dead-end after a legitimate correction makes approved calculations stale. Locked/paid runs remain immutable.

Evidence: access/attendance/task suite 101 assertions; payroll suite 42 assertions; auth suite 14. Tests use synthetic accounts in the schema-only isolated branch. They do not establish NFC hardware compatibility or payroll legal compliance. The owner confirmed Android phone and desk/exit tags are available for the preview test; no physical acceptance has occurred yet.

Outstanding: approved shift and holiday calendars, employment-date proration, full historical component reconstruction, overtime approvals, employee correction/leave UI, post-lock adjustment workflow, statutory-policy review and physical desk/exit scans. The inherited 21:00 check-in date boundary also needs explicit schedule approval. Rotate/reprogram exposed URL identifiers through an authorized hardware migration; production tags were not changed.

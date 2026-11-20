# Backup and restore implementation

Status: **unsafe application restore contained; native recovery rehearsed; admin adapter implemented, live configuration/operational acceptance pending**.

The old `/backup` page and history were inspected before changes. Settings now links founders to Backup & Restore. Legacy JSON exports remain available as clearly labeled partial data exports, not complete recovery artifacts. They omit password hashes/authentication fields; exported JSON itself is not an encrypted portable database backup.

Both legacy restore modes are blocked in the shared service, API and CLI before database mutation. Inspection rejects malformed, empty, unsupported-version and checksum-invalid payloads. Unsafe restore code and misleading complete-system/100%-integrity claims were removed. Zero-DB regression proves these barriers and export sanitization.

Recovery evidence: preserved native branch `br-tiny-hall-azwmly12`, isolated rehearsal `br-curly-king-az5flgyk`, native restore followed by readable 54-table catalog and zero unvalidated constraints. Exact timestamps, LSN, encrypted source/config archives and procedure: [00_PRECHANGE_BACKUP_VERIFICATION.md](00_PRECHANGE_BACKUP_VERIFICATION.md).

The founder-only native panel and `/api/backup/native` now support module-managed provider history/status, a new no-compute recovery child and preparation of a separate rehearsal child. A fixed Neon origin, server-configured project/source allowlist and server-generated names prevent browser-selected production restore/promotion. Provider-ready and database-catalog-verified remain distinct; the panel never invents a catalog PASS. Streamed provider/request bodies, timeouts, same-origin checks and sanitized metadata limit the interface. The pure adapter suite passed 75 assertions with mocked transport; no live provider acceptance of this new interface is claimed.

Configure server-only `NEON_BACKUP_API_KEY`, `NEON_BACKUP_PROJECT_ID`, `NEON_BACKUP_SOURCE_BRANCH_ID` using a dedicated authorized key. Monitoring is read-only and opt-in through `NEON_BACKUP_MONITOR_ENABLED`, a separate >=32-character `NEON_BACKUP_MONITOR_SECRET` and optional `NEON_BACKUP_MAX_AGE_HOURS`. `/api/cron/backup-monitor` authenticates the runner and reports point age; it does not install a scheduler, create backups, delete retention history or deliver alerts. No production key was configured or reused from the owner's CLI.

Not accepted: live admin-provider operation, scheduled backup creation/retention management, scheduler wiring and alert delivery, encrypted portable download, periodic automated rehearsal, off-device key custody or controlled production promotion. Do not count the partial JSON export as any of those features.

Proposed RPO/RTO require founder approval and measurement. A verified point exists for this engineering session; no continuous backup guarantee or disaster recovery duration is claimed. Production recovery must preserve/reconcile writes newer than the selected point and requires separate explicit founder approval.

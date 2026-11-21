# System discovery and audit — 20 November 2026

This is an evidence-backed stabilization audit, **not a declaration that every acceptance criterion is complete**. The original request remains the acceptance contract. Preserve this inventory and continue from the repair tracker rather than restarting the audit.

## Verified baseline and scope

Original checkout: release/production-release-nov2026 at 3fd18d98cc8800be12d6bfb4a3364f42905d4c3c, clean. Production at the original audit checkpoint: dpl_Ezux9YwyKLuVCnspns8k3ERihh5i from af7a5b1a6409f79a9b08ab41f9199214057fb2e9. Recovery gate and isolated native restore: [00_PRECHANGE_BACKUP_VERIFICATION.md](00_PRECHANGE_BACKUP_VERIFICATION.md). A later founder-approved narrow QR login release is recorded in [12_FINAL_ACCEPTANCE_REPORT.md](12_FINAL_ACCEPTANCE_REPORT.md); it does not deploy this broader candidate.

Baseline inventory: 26 page files, 127 API routes, 44 service files, 60 Prisma models. Current inventory: 26 pages, 131 API routes, 46 services, 61 models; original and final inventory artifacts are retained under the chat evidence folder. Graphify indexed only local `lib/` code: 723 initial nodes/1,581 edges, refreshed to 809 nodes/1,839 edges/43 communities before the final counter-only fix. It is navigation evidence, not proof of behavior; relevant callers were read before changes. No environment files, customer exports, private handoffs or live database were indexed.

The recovered production catalog has 54 tables and no `_prisma_migrations` table. Missing source objects include AI, five HR/payroll tables and the new encrypted-secret table. The complete additive schema upgrade passed an empty isolated rehearsal and full empty Prisma diff. Production data-bearing migration/history/locking acceptance remains outstanding; see [SCHEMA_UPGRADE_REHEARSAL.md](SCHEMA_UPGRADE_REHEARSAL.md).

## Confirmed defects repaired

| Area | Defect | Resulting behavior |
| --- | --- | --- |
| Authentication | Public QR endpoint could issue a session without a password | QR requires an existing authenticated session and valid QR token; canonical login alone creates sessions |
| Authorization | EMPLOYEE lists were unrestricted; task/project searches erased INTERN scope | Lists, searches, detail access and attendance summaries enforce the same role/assignment boundaries |
| Task approval | Assignees could reassign and complete their own work | Staff progress assigned work to submission; founders control reassignment and final approval |
| Backup | Empty/checksum-invalid JSON could trigger committed deletes and partial imports | Unsafe restore blocked at service/API/CLI; exports explicitly partial and omit authentication material |
| NFC | URL GET punched attendance and redirected; late checkout lost its open shift | URL GET is informational; authenticated text scanning and bounded open-shift pairing |
| Attendance | Concurrent scans and corrections could race; notes overwrote correction history | Per-user locking, persisted scan evidence, immutable audit entries and preserved correction stamps |
| Payroll | UTC boundaries, overlapping leave, wrong divisor, state bypasses and stale recalculation | IST reconciliation, exact Decimal calculations, exception review, explicit locked state machine |
| Finance | Payments lost invoice/phase IDs; paid states could exist without receipts | Validated relationships, transactional ledger reconciliation and surfaced legacy discrepancies |
| Quotations | Conversion reported success without creating a project | Persistent, atomic and idempotent conversion with explicit client linking and a real project URL |
| WhatsApp | Optional IDs bypassed ownership; missing consent allowed sends; duplicate dispatch and lost webhooks | Recipient authorization, explicit consent, leased dispatch and transactional webhook receipt/effects |
| Dependencies | Critical Next 14 and other dependency advisories | Next 15/React 19/Zod 4 migration, compatible API changes, omission-preserving PATCH schemas and patched PostCSS override |

## Remaining acceptance gaps

| Module | Present source / connection | Remaining limitation |
| --- | --- | --- |
| Dashboard, leads, clients | Real UI, services, database and founder/assignment guards | Full sales journey and all edit/search/error cases need browser acceptance |
| Quotations, invoices, finance | Real models/services; conversion and receipt regressions | PDFs, foreign-currency ledger, existing-record reconciliation and full sales chain not fully accepted |
| Projects, tasks, submissions | Real persisted workflow; assignment/approval repaired | Full attachment/submission/review browser journey still needs acceptance |
| Sites/domains/hosting | Real record registry and archive/linking paths | Site form simplified; live SSL/uptime/renewal/provider checks not established by manual status fields |
| Credentials | External references plus separate AES-GCM secret material, step-up/grants/audit and versioned keys | Final browser acceptance, production key custody and historical recovery remain unaccepted |
| Backup | Native recovery rehearsed; founder history/point/rehearsal panel and opt-in read-only monitor implemented | New interface live provider acceptance, scheduler/alerts/retention and portable encrypted export remain incomplete |
| WhatsApp | Meta adapter, inbox, outbox, callbacks and consent | Provider approval/templates, media, complete conversation history and real sandbox inbound/outbound remain unverified |
| Attendance | Authenticated punches, text NFC, correction service, exports | Real NFC device/tag tests, tag rotation, approved shift/holiday calendars and employee correction workflow remain outstanding |
| Payroll | Synthetic reconciliation and guarded approval/payment records | Proration/history reconstruction, approved calendars/statutory policy and post-lock adjustment workflow remain incomplete |
| AI/calls | Real local inference, one synthetic English ASR sample and 35-check queue/approval pass | Full review browser, daemon/multilingual call acceptance and production queue rollout remain outstanding |
| Integrations | Existing adapters only; no new AI platform introduced | Actual provider credentials, external scheduling and webhook wiring need owner-controlled checks |

No real customer messages, bank transfers, production migrations, production restores, production key rotation or production deployment were performed.

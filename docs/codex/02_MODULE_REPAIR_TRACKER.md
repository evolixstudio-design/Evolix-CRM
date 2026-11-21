# Module repair tracker

Continue this tracker; do not restart discovery. Tests below are scoped assertions, not whole-product acceptance. Detailed commands/results are in [12_FINAL_ACCEPTANCE_REPORT.md](12_FINAL_ACCEPTANCE_REPORT.md).

| Module | Highest original defect | Files / symbols repaired | Regression | Acceptance / remaining blocker |
| --- | --- | --- | --- | --- |
| Authentication | P0 QR session bypass | `app/api/attendance/qr-scan`, middleware, canonical login/cookies, public health, explicit worker secret | Candidate auth: 14; origin: 13; narrow hotfix: 21 mocked + 22 DB/browser + 15 preview + 12 production | Founder-approved narrow QR repair live on `497c4ad`; old sessions/framework and candidate-only changes remain outside that release |
| Team account creation | Shared initial password / non-atomic account audit | `userCreateSchema`, `createTeamMemberAccount`, team API, `UserCreateModal`, team page | Validation: 14; real DB/API: 24; headed local browser: 25; updated preview: 25 | New passwords explicit and validated; existing hashes/owner preview accounts preserved; local build `vU-IoWapPLFpSbmFu9FuN`; isolated preview source `d35df7b` READY; production unchanged |
| Access / tasks | P1 list/search leaks and self-approval | client/project/task/attendance services, permissions guards, task API/UI | `test-stabilization-access.ts`: 101 | Scoped synthetic DB checks pass; full browser work-delivery journey pending |
| Backup | P1 destructive partial restore | BackupService, backup API/CLI/dashboard, Settings, native recovery adapter/panel/monitor | Backup containment PASS; native adapter: 75 mocked assertions | Native recovery rehearsed; live admin configuration, scheduling/alerts/portable export acceptance incomplete |
| Attendance / NFC | P1 GET mutation, races, late checkout | attendance/NFC services, scanner, legacy URL, tap and auto-checkout routes | Included in access 101 | Software assertions pass; physical NFC and tag rotation not accepted |
| Payroll | P1 incorrect salary and approval bypass | payroll service, validation, APIs, page; approved-run return to review | Payroll: 42 | Synthetic checks pass; December remains shadow/draft; policies/calendars incomplete |
| Finance / invoices | P1 unlinked receipts and incorrect paid states | finance/invoice services, schemas, DTOs, payment and invoice UI | `test-stabilization-finance.ts`: 28 | Synthetic checks pass; legacy mismatches require explicit reconciliation |
| Quotations | Broken conversion workflow / inconsistent rounding | quotation service/API/details/form, project link, additive relation, Decimal totals and cents validation | Quotations: 23 | Synthetic idempotence/rollback pass; complete browser sales chain pending |
| WhatsApp | P1 duplication, consent, ownership and contact-switch defects | platform/consent/recipient/legacy services, adapter/webhook/routes, isolated inbox drafts/requests | Server: 69; focused browser: 26 | Mock-provider + real DB/browser checks pass; Meta sandbox unavailable |
| Sites | Form complexity / unverified health claims | `components/sites/site-form-modal.tsx` | Browser matrix | Manual registry only; live infrastructure checks not accepted |
| Credentials | Missing encrypted storage; provider false positive | metadata validation/UI; separate AES-GCM material, step-up service/route/panel, versioned key custody | Metadata: 20; encrypted DB: 21; headed browser: 17; pure crypto/body bounds PASS | Clipboard/visibility explicitly mocked; real OS/tab and historical recovery unaccepted; production credential rollout pending |
| Framework / validation | Critical dependency advisories and migration semantics | package manifests/lock, async API params/cookies, Next config, `patchSchema` | `test-stabilization-validation.ts`: 23; audit | Latest local audit zero findings; build/type/lint required after edits |
| AI worker | Missing runtime acceptance, unsafe audio fetch and lease expiry | Explicit auth, native guarded audio fetch, UTF-8, lease fencing, founder summary approval | Audio security: 39 mocked; real ASR: 7; real queue/approval: 35 | Full review browser, daemon recovery and multilingual call acceptance not claimed |
| Cleanup | Dead unsafe restore code / unused scanners | Removed unsafe restore, unreferenced NFC redirect and archived unused camera; removed sole camera dependency; upload exclusions | Build and connected regressions | No historical backups, migrations, customer data or evidence removed |

## Next work in priority order

1. Finish browser failures, complete authenticated user journeys and review the resulting evidence.
2. Reconcile production migration history and rehearse data-bearing constraints/rollback. The complete upgrade now passes an empty schema-only rehearsal and full empty Prisma diff (54→61 tables); production schema/data remain unchanged by the separately approved login release.
3. Resume owner physical acceptance later on the READY isolated preview, source `dfa83a07ea31243008fa72aa60785e0c62af6a89`; the owner has signed in but has not run the scanner. Continue independent software repairs. Production approval remains separate and blocked.
4. Validate real Meta sandbox messaging, physical NFC/tag migration, full AI daemon and multilingual call workflows.
5. Accept live backup administration/scheduling/alerts, key custody/historical secret recovery, shift/leave/correction workflows and payroll policy signoff.
6. Extend UI workflows, accessibility and full cross-module acceptance; production stays blocked until required criteria pass.

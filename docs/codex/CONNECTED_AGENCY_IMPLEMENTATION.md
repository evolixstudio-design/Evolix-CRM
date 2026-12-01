# Connected agency implementation

Base: verified production source `442b0c6457c04b6a459c446391b29be1280de68f`.
Branch: `codex/connected-agency-workflows`. Original quotation work remains in its original worktree.

## Accepted decisions

Keep the warm palette. Advance plus onboarding essentials gate delivery, with audited founder overrides. Outreach lists stay separate from active leads. Store secrets encrypted in the CRM. Use one effective-dated agency calendar with employee exceptions and reviewed salary adjustments. Retain 60-minute paid lunch, 30-minute paid breaks, 22:00 overtime and the 06:00 workday boundary. Clients use scoped links. Granted staff may send individual emails; founders approve bulk launches. No extra paid background service. Follow-up sequences follow the single/bulk release.

## Release acceptance ledger

| Release | Required acceptance | State |
| --- | --- | --- |
| 1 | Lead email edit; phone-or-email create; working project/account selectors and relationship navigation | Core repairs passed database and headed browser checks; wider action inventory remains in release 6 |
| 2 | Idempotent accepted quote → client, project, onboarding, phases/tasks and invoice; readiness and completion gates | Concurrent conversion/receipt/invoice tests, client link expiry/revocation, returning-client paths, legacy initialization and browser delivery-to-handover passed |
| 3 | Any-address mail, prospect lists, approved campaigns, provider scheduling, quota/retry/suppression and replies | Mocked transport regressions and browser draft/import/approval passed; real test-environment dispatch remained blocked |
| 4 | Project hosting/account workspace; encrypted scoped secret access and account ownership | Database permissions/encryption/file-access tests and browser infrastructure creation/account persistence passed |
| 5 | Calendar, attendance correction/reconciliation, salary history, reviewed payroll and unique expense linkage | Complete synthetic month, salary change, corrections, overtime/backlog, locked-month/NFC safeguards, payment retries and finance links passed |
| 6 | Consistent role-based UI, purposeful actions, measured performance and complete browser journeys | Core browser, responsive and keyboard journeys passed; 598 actions have structural purposes. Project-list performance passed. Exhaustive legacy-screen/action acceptance remains open |

## Impact and controls

Reuse existing Prisma models, services, AES-GCM encryption and UI components. Extend existing interfaces compatibly. Add project onboarding, outreach execution, calendar/correction and payroll linkage records only where existing models cannot represent the agreed workflow. Business mutations validate inputs and fresh authorization; financial/secret payloads stay private. No migration, seed, tests or configuration changes against production. Synthetic test database only, with guarded targets and an encrypted archive whose contents and encryption round trip are verified. Source recovery and a portable database restore with all seven migrations passed. A current production recovery point and owner approval remain required before rollout. Provider calls are mocked during regressions; real sending needs an expressly approved recipient/action.

Conversion operations must be transactional and idempotent. Unknown historical relationships require explicit reconciliation, never guessed merges. Preserve accepted scope, paid/locked history and encryption key versions. Client links are revocable, expiring and limited to their intended record/version. Deployments require release acceptance and production approval separately.

## Verification

Implementation date: 1 December 2026 (IST). The original worktree was preserved. Source is isolated under `D:/Codex Output/Audit and stabilize Evolix OS/ConnectedAgency/Source`. Production remains unchanged; automatic deployment of the feature branch is disabled in `vercel.json`.

Guarded runner: `D:/Codex Output/Audit and stabilize Evolix OS/Verification/Run-ConnectedAgency.ps1`. It refuses a different source branch or database target. The synthetic Neon branch is `br-noisy-wildflower-azosc1ga`. Credentials are decrypted only into child-process environments and are not printed. Evidence is under `ConnectedAgency/Evidence/2026-12-01` in the existing chat output folder.

| Check | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Exit 0; equivalent to `npx tsc --noEmit` |
| `npm run lint -- --no-cache` | Exit 0; three pre-existing image warnings |
| Prisma `validate` and `generate` | Exit 0 |
| Next production build after Prisma generation | Exit 0; browser acceptance uses production mode through temporary loopback HTTPS |
| `test-connected-lead-validation.ts` / `test-connected-readiness.ts` | 13 lead validation and 5 readiness/Decimal assertions passed |
| `test-connected-leads.ts` | Lead create/update persistence passed |
| `test-connected-workflows.ts` | Concurrent activation, partial receipts/retries, completion gates, included revisions, second projects, accepted quarterly retainers, due-invoice deduplication, support links, legacy initialization, stale approval rejection and cancelled-project guards passed |
| `test-connected-email.ts` | Mocked CSV/approval/launch, uncertain-outcome recovery, webhook replay, scheduling, pause/cancel, provider quota deferral and suppression passed |
| `test-connected-mailbox-replies.ts` | Native replies/conversation IDs, encrypted mailbox token, recipient checks, concurrent retries and no replay after an uncertain acknowledgement passed |
| `test-connected-hosting.ts` | Hosting/account persistence, explicit secret grants/expiry/revocation, scoped attachments and wildcard-search/count consistency passed |
| `test-connected-payroll.ts` | Effective salary, leave, paid lunch/breaks, reviewed deductions, overtime/backlog/cancellation, locking, cross-month checkout, unique finance expense and later corrections passed |
| `test-connected-nfc.ts` | Unknown/wrong-user tags, duplicate taps, lunch/break allowances, midnight overtime, 06:00 boundary and overnight safeguard passed |
| Headed browser | Founder/employee/client journey, lead/site/account persistence, any-address drafts, CSV approval, hosting setup, payroll controls and phone/tablet layouts passed |
| Keyboard | Focus wraps in a nested dialog; Escape closes only the nested dialog, then returns focus after closing its parent |
| Source review | 598 visible actions inventoried, zero structurally unwired actions; changed-source secret-pattern scan and `git diff --check` passed |

Intermediate failures were investigated and corrected; final checks supersede earlier runs. A payment concurrency test may emit a serialization-conflict diagnostic before its protected retry succeeds. Browser failures are redacted. Temporary synthetic accounts are removed after acceptance to invalidate their sessions.

## Implementation details

Seven additive migrations cover project scope/onboarding/client links, outreach execution/grants/policy, resume attempts, infrastructure context, calendars/corrections/payroll expense linkage, receipt retry keys and unique recurring-opportunity linkage. No historical email, identity merge, receipt, approval or attendance punch was inferred.

Task assignment responses and delivery changes check fresh roles within project transactions. Closed work requires a returning-client path before it can change. Task progress updates its phase. Native mailbox replies use the provider conversation operation rather than an unsupported custom header. Uncertain native replies are not automatically replayed. Bulk approval freezes audience/content; quota rejection is deferred, and scheduled cancellation remains pending until the provider confirms it. The existing daily cron has a bounded recovery budget and no new paid worker.

Hosting rows carry business/project, provider, account, workspace, environment, technical/account/billing owners, renewal, backup and handover context. Membership does not grant secret access. File lists return scoped download links instead of embedding file bodies. Executable URL schemes and embedded credentials are rejected; health checks retain the existing SSRF guard. Client scope excludes private commercial notes. Delivery approval links are bound to the accepted scope and current task revision; delivery edits clear recorded approval. Cancelled projects reject client submissions and workflow edits.

Accepted recurring terms are visible in the quotation. Conversion uses accepted amount, frequency and duration, preserves the business, and links the resulting contract to its source opportunity. Locked due billing periods prevent duplicate invoice drafts. Future periods are not marked invoiced or paid automatically.

Payroll uses `Prisma.Decimal` and explicit half-even rounding. Missing policy is a blocker. Calendar, attendance, NFC and automatic cutoffs respect locked periods, including a checkout carried into the next month. Paid retries return the original finance expense even after the run is marked paid. Corrections use approved later-period adjustments. Payslips and their expenses have direct navigation.

## Performance

The production-mode measurement used 20 warm samples per endpoint and a separate first request, with 100 synthetic projects, 400 phases and 2,000 tasks.

| Measurement | Detailed project response | Summary response / interaction |
| --- | --- | --- |
| Payload for 25 projects | 140,735 bytes | 33,660 bytes |
| Latest warm p95 | 2,594 ms | 300 ms; target <750 ms |
| First summary request | Separate from warm samples | 661 ms |
| Useful project-list content | — | 1,199 ms; target <2,000 ms |
| Local email-tab interaction | — | 57 ms; target <200 ms |

The list uses a bounded parameterized relational read instead of loading detail ledgers. These are laptop-to-synthetic-Neon measurements through local HTTPS, not hosted-production telemetry or certification of every route. Earlier measurements are retained separately. No shared financial/credential cache was introduced.

## Recovery and rollout

The encrypted pre-change synthetic archive was restored into a separate loopback PostgreSQL cluster. All seven additive migrations and a transaction rollback probe passed. Neon-only `pg_attver` column metadata was removed for portable PostgreSQL compatibility; rows and schema constraints were preserved. The rehearsal cluster was stopped. Evidence: `ConnectedAgency/Recovery Rehearsal/2026-12-01-final/restore-manifest.json`.

Before production rollout:

1. Founder reviews this branch, [usage guide](CONNECTED_AGENCY_USER_GUIDE.md) and evidence. Review unfinished quotation changes in the original worktree separately before integrating them.
2. Refresh/restore-test a current production recovery point and rehearse migrations against the intended snapshot. The synthetic rehearsal is not a replacement for that recovery point.
3. Run `scripts/report-connected-reconciliation.ts` against the intended snapshot with `CONNECTED_RECONCILIATION_OUTPUT` under `D:/Codex Output/`. Its read-only transaction reports legacy workflows, unlinked conversions, mismatched site/client links and missing salary configuration. Review evidence before editing historical relationships; no automatic backfill is applied.
4. Configure and approve actual workdays, shifts, holidays, leave, employment and deduction/proration rules. Missing configuration remains a blocker.
5. Complete owner acceptance in the intended environment: physical NFC, real mailbox conversation/callback, expressly approved outside-CRM recipient/campaign, and founder/employee journeys.
6. Obtain explicit production approval. Keep provider switches controlled, verify callback/account limits and retain compatible schema additions during application rollback. Do not drop the new tables for routine rollback.

## Remaining acceptance limits

All six release areas have implementation and focused acceptance evidence. Whole-CRM final acceptance remains open: structural wiring does not prove behavior for every legacy action. Wider route performance, remaining design/export/filter journeys, exhaustive roles/devices, physical NFC and live provider behavior still require their acceptance results. Historical reconciliation and actual payroll settings are owner decisions. WhatsApp/Meta and Ollama retain separate external readiness; follow-up sequences remain deferred as agreed.

Provider references: [send/idempotency](https://docs.sendcorex.com/api-reference/email/send), [limits](https://docs.sendcorex.com/api-reference/errors), [scheduling](https://docs.sendcorex.com/api-reference/email/schedule), [native replies](https://docs.sendcorex.com/api-reference/receive-emails/send-trust/reply), [header restrictions](https://docs.sendcorex.com/api-reference/email/custom-headers).

## Pending-completion follow-up — 1 December 2026

Owner-confirmed agency defaults: Monday–Saturday, 10:00–20:00 IST, Sundays off and two paid leaves per month. These are editable setup values; saving a calendar, creating partner salary profiles or enabling live payroll remains explicit. Shortfall deductions still require review. No production configuration was changed.

### Performance and unused-code cleanup — 1 December 2026

The follow-up performance branch starts from production `75634e9`. Dashboard and paginated client-list summaries each use one parameterized SQL snapshot instead of repeated relationship queries and whole task/receipt lists. Financial branches remain founder-only; SQL aggregates use PostgreSQL numeric and dashboard calculations use `Prisma.Decimal`/half-even rounding. Valid partial receipts match reports, employee assignment fields are both respected, archived staff work is excluded and owned/member projects count once. Boundaries use IST. The client-list API retains its contact/edit fields, onboarding, progress and founder totals; staff SQL contains no financial tables.

Session lookup deduplication uses React's server-render-scoped `cache`, never a global user cache. Explicit request authentication stays fresh. Private dashboard/client-list responses use `private, no-store`. Dashboard next actions and totals render independently; the route has an immediate loading state. Twenty-one interaction-only forms, drawers and tab views load on demand across leads, projects, clients, quotations, invoices, finance and email. Client team choices load when the form opens, with abort and retry guidance.

The focused form check also identified missing dialog semantics in the existing lead-create and quotation forms. Both now reuse `useDialogFocus` for keyboard containment, Escape and focus restoration; their data and submit contracts are unchanged.

A TypeScript AST import/re-export/dynamic-import/require audit plus direct path/symbol checks identified eleven orphan files: the old lead screens, two unused meeting screens, an unused QR modal and their orphan lead-source helper. Their 161,397 source bytes were removed. Active routes, migrations, tests, recovery material, external-provider adapters and the original quotation work were preserved. The remaining tracked application modules are reachable from framework, script, worker or test entry points; this does not assert that every exported symbol is used. Graphify refreshed the 134-file `lib` corpus locally, with no semantic extraction or uploads.

On the same synthetic dataset (100 projects, 400 phases and 2,000 tasks), the local production-build benchmark measured dashboard API warm p95 from 1,562 to 230 ms, dashboard page median from 2,065 to 1,058 ms and client-list page median from 2,204 to 1,178 ms. Initial decoded JavaScript fell 21.0% on Leads, 11.4% on Projects, 9.0% on Clients and 3.1% on Email. Project-list page timing was effectively unchanged. Leads/Email timing criteria measure initial controls, while project/client criteria wait for their tables; no complete inbox sync timing is implied. These are local results with a remote synthetic database, not measured production percentiles. Vercel route-level observability is unavailable; the owner chose free analysis.

`scripts/test-connected-dashboard.ts` checks one-statement dashboards/client pages, ORM/detail parity, financial-table exclusion for staff, project deduplication, notification scope, empty pagination and inactive-user denial. The existing connected sales, email, mailbox, hosting, NFC, payroll, legacy, browser and keyboard suites remain release requirements. Evidence and rollout state: `D:/Codex Output/Audit and stabilize Evolix OS/Performance/2026-12-01/`. This cleanup requires no schema migration, new package, paid service or live business-data change. Keep the prior READY application deployment for rollback.

The follow-up repairs global authorized search and record URLs, same-page drawer navigation, task/project/payment notifications, synchronized theme actions, employee reports, report/client valid-receipt totals, Decimal phase payment status, finance lookups and expense/project consistency, full CSV/payslip printing, nested-dialog recovery and truthful Ollama activity. The report summary query replaces whole-ledger loading with one consistent aggregate statement.

Focused regressions in `scripts/test-connected-legacy.ts` cover both staff assignment fields, stale-role denial, archived/reversed finance exclusions, partial payments, client totals, fractional paid status, expense business consistency, Sunday counts, editable policy defaults, CSV escaping and notification ownership. `scripts/test-connected-integrations.ts` covers actual loopback Ollama inference on a synthetic enquiry, unknown-budget preservation, fenced completion, no automatic note and concurrent founder-only note approval. Provider send tests remain mocked; no customer messages are sent.

Detailed follow-up browser evidence, final verification and remaining external acceptance are recorded separately under `ConnectedAgency/Evidence/2026-12-01/PendingCompletion`. All-route page/data checks and targeted actions are distinguished from exhaustive testing of every historic button. The preserved combined-quotation work was reviewed at its contract/schema boundaries; blindly replacing the connected conversion service would remove readiness outputs, so the six original dirty files remain preserved.

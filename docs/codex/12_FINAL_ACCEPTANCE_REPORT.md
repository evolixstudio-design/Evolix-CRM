# Acceptance status — stabilization in progress

**The broader candidate is NOT production ready. A separately approved narrow QR login repair is live.** On 2026-11-21 the owner reported that the existing NFC tags work after rewriting them. This resolves the reported unrecognized-tag incident; it is owner-reported operational confirmation, not a new automated or full isolated hardware acceptance run. WhatsApp and Ollama AI remain the owner's requested follow-up areas. The broader release prerequisites below still apply; Meta sandbox/test recipient is unavailable.

Main candidate branch: `codex/final-crm-stabilization`. Preserved original HEAD: `3fd18d98cc8800be12d6bfb4a3364f42905d4c3c`. On 2026-11-21 the founder explicitly approved only the narrow login repair. Production now runs `497c4adb43c48ffcdbf2700337fab28a082b95dc`, branch `codex/production-qr-auth-hotfix`, deployment `dpl_2HSbexhYxVNVWzSgFa8djfKzaLBW`. It is a fresh production build using existing provider settings, not a promoted synthetic preview. No database migration/restore, provider-setting change, secret rotation or customer messaging was performed.

Original isolated candidate: `dfa83a07ea31243008fa72aa60785e0c62af6a89`. Preview: [evolix-k3nsnx7q7-evolix-studio.vercel.app](https://evolix-k3nsnx7q7-evolix-studio.vercel.app), deployment `dpl_7oxcicDg7nAxjktfGhjKEeYEk1dk`, provider READY, target preview, matching source/isolation metadata. The preview uses only `br-noisy-wildflower-azosc1ga`, synthetic accounts/random secrets and disabled live messaging. It remains available for the deferred phone test. No Git push occurred. Later preview and narrow production evidence appear below.

## Executed checks

| Check | Result |
| --- | --- |
| All-ref encrypted source archive, clone and fsck | PASS |
| Native Neon isolated restore + catalog/constraint read | PASS |
| `npx tsc --noEmit` / final typecheck | PASS at latest recorded run |
| `npm run lint` | PASS; three existing image warnings |
| `prisma validate` | PASS |
| `npm run build` with isolated environment | PASS, exit 0 on q5pDGnXXuDlIhEqppME5x; subsequent counter-only fix verified by targeted DB checks and READY Vercel build/live preview |
| Dependency audit | PASS, zero known vulnerabilities |
| Auth / public errors | 14 scoped assertions PASS; canonical origin 13 PASS |
| Access / tasks / attendance / corrections | 101 scoped database assertions PASS |
| Payroll | 42 scoped database assertions PASS |
| Finance | 28 scoped database assertions PASS |
| Quotation conversion / money | 23 scoped database assertions PASS |
| WhatsApp | 69 scoped assertions PASS; provider explicitly mocked; inbound/send-date counter regression included |
| PATCH migration semantics | 23 zero-database assertions PASS |
| Credentials | Metadata 20; encrypted DB 21; crypto/body bounds PASS; browser 17 PASS (clipboard/visibility mocked) |
| Backup containment / inspection | PASS; zero database access |
| Native backup admin | 75 adapter assertions PASS; transport mocked; live configuration pending |
| Schema upgrade rehearsal | Complete additive SQL PASS on empty schema-only branch; full post-upgrade Prisma diff empty, exit 0 |
| Full migration history | BLOCKED: production baseline/data-bearing rollout not accepted |
| Browser matrix | 454 PASS, zero failures/errors on q5pDGnXXuDlIhEqppME5x; later counter change separately tested |
| Focused WhatsApp browser | 26 PASS; zero outbound sends |
| Real AI | Real queue/approval 35 PASS, real JSON inference PASS, synthetic English ASR 7 PASS; security 39 mocked PASS |
| Real Meta sandbox / physical NFC / multilingual human calls | NOT RUN; sandbox unavailable, NFC hardware available |
| Vercel Preview | READY; 19 headed live HTTPS checks PASS, exit 0, certificate verification enabled |
| Narrow production QR login repair | Founder-authorized fresh build READY, source `497c4ad`; production alias/source independently verified; 12 public headed HTTPS checks PASS, exit 0; broader candidate not released |

Retained logs and screenshots: `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-20/`. Build, browser runtime and initial database-connectivity failures were investigated; only executed successful checks receive PASS. Expected unique-key/serialization errors appear in race-test logs and are asserted, not suppressed.

## Remaining release blockers

- Complete sales/delivery/PDF/upload/accessibility browser journeys beyond responsive smoke and focused workflows.
- Production schema baseline and seven missing source tables; empty-branch upgrade passed, data-bearing constraints/history/locking/rollback remain unaccepted.
- Owner-controlled encryption key custody, historical secret recovery and real OS clipboard/tab privacy acceptance.
- Live backup admin configuration/provider acceptance, scheduling/alerts/retention/portable encryption and controlled promotion.
- Real approved Meta test flow, physical NFC/tag migration, full AI daemon recovery and multilingual call/human-approval acceptance.
- Approved shifts/holidays/proration/statutory policies, employee attendance-correction flows and post-lock payroll adjustments; the new leave workflow is verified only in isolation.
- No complete security-audit/penetration-test coverage claim; historical secrets and session revocation need owner-controlled handling.

Physical testing can resume later using [NFC_PREVIEW_ACCEPTANCE.md](NFC_PREVIEW_ACCEPTANCE.md), spare tags and synthetic accounts; it does not block independent software repairs. Existing production tags and the owner's signed-in preview session are unchanged. `Copy-PreviewPassword.ps1` in the chat output copies a selected owner-encrypted test password; passwords are not in Git/reports. Live recovery administration needs a dedicated provider key and capacity: an additional schema-only branch request hit the provider root-branch limit; no recovery branch was deleted or paid plan changed. Follow [11_PRODUCTION_RELEASE_RUNBOOK.md](11_PRODUCTION_RELEASE_RUNBOOK.md) before any production decision.

## 2026-11-21 team-account follow-up

The original immutable preview above predates this follow-up and stays available for the owner's deferred phone test. The updated preview is [evolix-ocstzs4n9-evolix-studio.vercel.app](https://evolix-ocstzs4n9-evolix-studio.vercel.app), deployment `dpl_29ef2TxNQExAvGtrVRbsfhysRK49`, source `d35df7b148e9c9c39f81b3ee873ab96a7d7391d6`. Provider READY and matching source/isolation metadata were independently verified. Its 25 headed browser checks passed, exit 0, with normally verified HTTPS; new cases cover empty/masked mobile team form, missing-password rejection, origin checks and employee creation denial. The test browser closed slowly; a subsequent task-owned cleanup attempt found it had already exited. No owner browser was stopped. Production alias was independently rechecked unchanged before the later explicitly approved login repair.

New team accounts now require an explicitly entered password; no form, API or service fallback supplies a shared password. New-password validation requires at least 15 Unicode code points and at most 72 UTF-8 bytes, rejecting silent bcrypt truncation. Existing account hashes are untouched. Email normalization, strict employee/intern roles, bounded same-origin JSON, fresh active-founder authorization inside the transaction, and atomic account/audit creation protect the connected boundary. Accessible field errors preserve rejected drafts; closing the form clears the password.

Focused executable evidence: 14 validation assertions, 24 isolated database/API assertions and 25 headed browser checks PASS, exit 0. Browser build ID: `vU-IoWapPLFpSbmFu9FuN`. The browser used real application APIs and synthetic database accounts, including a real new-employee login, mobile form reachability, Unicode rejection/correction and employee/cross-origin denial. Owner preview account timestamps were preserved; only test-owned fixtures were removed. Final `tsc --noEmit --incremental false`, `npm run lint -- --no-cache`, `prisma validate` and the production build passed, exit 0; lint retains the same three existing image warnings. Retained evidence: `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-21/`. This is scoped engineering verification, not completed formal security certification or production acceptance.

## 2026-11-21 approved production containment

The narrow production-baseline patch requires canonical active-session authentication and a mandatory valid QR token, removes the QR API middleware exemption, and continues QR sign-in through the real login endpoint. The QR endpoint cannot mint sessions or select an actor from submitted email/user ID. Only four application files, packaging exclusions, tests and documentation differ from the previous live source. Dependencies, schema, attendance calculation and other business modules are inherited.

Exact-source verification: 21 mocked handler assertions, 22 real isolated DB/API/browser checks and 15 public-preview checks PASS. Typecheck, lint, Prisma validation and build each exited 0; the old baseline retains four preexisting lint warnings. After founder approval, production alias/source/target were verified and 12 public browser checks passed, exit 0, with normal HTTPS certificate validation. Checks used empty anonymous credentials and invalid synthetic tokens; no real account was looked up or punched in. Founder-controlled legitimate production sign-in has not been observed.

Production URL: [crm.evolix-studio.in](https://crm.evolix-studio.in). Previous deployment `dpl_Ezux9YwyKLuVCnspns8k3ERihh5i` remains the code rollback reference; reverting reopens the defect. Previously issued sessions are not revoked. The old framework, static QR presence limitations and all other candidate-only fixes remain outside this release. Evidence/release review: `D:/Codex Output/Audit and stabilize Evolix OS/Hotfix/Evidence/2026-11-21/` and `Security/QR_HOTFIX_RELEASE_REVIEW.md` in the chat output. All-ref source archive encryption round-trip, clone and full Git integrity check passed on 2026-11-21. Sub-agent work is disabled following the owner's explicit request.

## 2026-11-21 isolated leave workflow

Implemented employee requests, private paginated lists, founder review/rejection and controlled cancellation using the existing model. The [implementation and source map](06_ATTENDANCE_PAYROLL_INTEGRATION.md) records contracts and exact files. No schema or dependency was added. Dates/day counts are server-authored IST calendar geometry, categories require explicit selection, self-review is denied, current roles are refreshed, and request/audit mutations commit together. Overlapping active requests, ambiguous legacy allocations and full-day attendance conflicts are blocked. Review locks overlapping payroll runs, refuses locked/paid periods and preserves the existing stale-draft recalculation guard. No attendance, salary, payslip or payment record is silently rewritten.

Executed: 36 validation and 52 real isolated DB/API/payroll assertions; Native Node test coverage of `leave.service.ts` and `validation/leave.ts` is 100% lines/functions and 97.44% branches, with explicit 80% thresholds. The headed local workflow passed 33 checks on `Zxp8_nZ26OagcVHZPD7wg`, including Chromium mobile founder/employee transitions, competing-decision cleanup, preserved rejected drafts, readable India-time history, 390/768/1440px founder layouts and Firefox/WebKit mobile history. Final explicit typecheck/lint/schema checks and the local build passed, exit 0; lint retains three preexisting image warnings. The only later product-copy change corrects singular request counts and will be checked in the exact committed preview build. Earlier failing/stale/resize evidence is preserved, not relabeled as a pass.

Some fixture-startup attempts hit local Prisma/DNS initialization failures before application assertions; the accepted runs completed fixture cleanup and owner preview accounts remained unchanged. No DNS-server/hosts configuration or TLS weakening was used. The local structural graph was refreshed without semantic calls: 88 library files, 830 nodes, 1,905 edges, 35 communities. Full-product acceptance and production deployment of this leave feature remain unapproved; entitlement, holiday and statutory policies are separate decisions.

The application commit is `b0673f585987282cdcbb0683678c902b7474c191`. Its final local build `vvm9FRghI1qm_eSbXu2si` passed, exit 0, after the singular-count correction. The first preview was BLOCKED by Vercel with `TEAM_ACCESS_REQUIRED`; its failed gate remains in `Evidence/2026-11-21/LeavePreview/provider-block.json`, and no tests are counted against it.

The owner requested a retry. Documentation-only successor `5fe7c8d7467e9726b795324bf6b8e9a21801ef03` has identical application code and deployed successfully: [latest isolated preview](https://evolix-1n3bv5wvm-evolix-studio.vercel.app), deployment `dpl_8g7exVCjAAnpg4utUjsJWTbkaWnn`, READY. Source/project/isolated-branch metadata were verified. **25 core plus 33 leave hosted checks passed**, exit 0, with normal HTTPS certificate validation across Chromium/Firefox/WebKit; fixtures were cleaned. No account, Git attribution, seat, plan or deployment-check bypass was changed. No further identity confirmation is needed to accept this preview; the underlying reason for the different provider result is not established.

Production remains on the separately approved QR-only source `497c4ad`; its alias and normal HTTPS login response were rechecked after the leave work. The original phone-test preview and production tags remain unchanged. This broader candidate still requires the remaining release gates and a separate production decision; its test database/configuration must never be promoted.

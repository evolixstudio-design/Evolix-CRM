# Acceptance status — stabilization in progress

**Isolated preview accepted for the scoped software checks; NOT production ready.** The full founder acceptance contract remains incomplete. Physical NFC acceptance is deferred: the owner reached the dashboard but has not started the scanner. Meta sandbox/test recipient is unavailable.

Branch: `codex/final-crm-stabilization`. Preserved original HEAD: `3fd18d98cc8800be12d6bfb4a3364f42905d4c3c`. Production remains on `af7a5b1a6409f79a9b08ab41f9199214057fb2e9`; no production mutation or deployment occurred.

Deployed candidate: `dfa83a07ea31243008fa72aa60785e0c62af6a89`. Preview: [evolix-k3nsnx7q7-evolix-studio.vercel.app](https://evolix-k3nsnx7q7-evolix-studio.vercel.app), deployment `dpl_7oxcicDg7nAxjktfGhjKEeYEk1dk`, provider READY, target preview, matching source/isolation metadata. The preview uses only `br-noisy-wildflower-azosc1ga`, synthetic accounts/random secrets and disabled live messaging. No Git push occurred. Production deployment ID was rechecked after preview and is unchanged.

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
| Production deployment | NOT PERFORMED; original deployment independently rechecked unchanged |

Retained logs and screenshots: `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-20/`. Build, browser runtime and initial database-connectivity failures were investigated; only executed successful checks receive PASS. Expected unique-key/serialization errors appear in race-test logs and are asserted, not suppressed.

## Remaining release blockers

- Complete sales/delivery/PDF/upload/accessibility browser journeys beyond responsive smoke and focused workflows.
- Production schema baseline and seven missing source tables; empty-branch upgrade passed, data-bearing constraints/history/locking/rollback remain unaccepted.
- Owner-controlled encryption key custody, historical secret recovery and real OS clipboard/tab privacy acceptance.
- Live backup admin configuration/provider acceptance, scheduling/alerts/retention/portable encryption and controlled promotion.
- Real approved Meta test flow, physical NFC/tag migration, full AI daemon recovery and multilingual call/human-approval acceptance.
- Approved shifts/holidays/proration/statutory policies, employee leave/correction flows and post-lock payroll adjustments.
- No complete security-audit/penetration-test coverage claim; historical secrets and session revocation need owner-controlled handling.

Physical testing can resume later using [NFC_PREVIEW_ACCEPTANCE.md](NFC_PREVIEW_ACCEPTANCE.md), spare tags and synthetic accounts; it does not block independent software repairs. Existing production tags and the owner's signed-in preview session are unchanged. `Copy-PreviewPassword.ps1` in the chat output copies a selected owner-encrypted test password; passwords are not in Git/reports. Live recovery administration needs a dedicated provider key and capacity: an additional schema-only branch request hit the provider root-branch limit; no recovery branch was deleted or paid plan changed. Follow [11_PRODUCTION_RELEASE_RUNBOOK.md](11_PRODUCTION_RELEASE_RUNBOOK.md) before any production decision.

## 2026-11-21 team-account follow-up

The original immutable preview above predates this follow-up and stays available for the owner's deferred phone test. The updated preview is [evolix-ocstzs4n9-evolix-studio.vercel.app](https://evolix-ocstzs4n9-evolix-studio.vercel.app), deployment `dpl_29ef2TxNQExAvGtrVRbsfhysRK49`, source `d35df7b148e9c9c39f81b3ee873ab96a7d7391d6`. Provider READY and matching source/isolation metadata were independently verified. Its 25 headed browser checks passed, exit 0, with normally verified HTTPS; new cases cover empty/masked mobile team form, missing-password rejection, origin checks and employee creation denial. The test browser closed slowly; a subsequent task-owned cleanup attempt found it had already exited. No owner browser was stopped. Production alias was independently rechecked unchanged on 2026-11-21.

New team accounts now require an explicitly entered password; no form, API or service fallback supplies a shared password. New-password validation requires at least 15 Unicode code points and at most 72 UTF-8 bytes, rejecting silent bcrypt truncation. Existing account hashes are untouched. Email normalization, strict employee/intern roles, bounded same-origin JSON, fresh active-founder authorization inside the transaction, and atomic account/audit creation protect the connected boundary. Accessible field errors preserve rejected drafts; closing the form clears the password.

Focused executable evidence: 14 validation assertions, 24 isolated database/API assertions and 25 headed browser checks PASS, exit 0. Browser build ID: `vU-IoWapPLFpSbmFu9FuN`. The browser used real application APIs and synthetic database accounts, including a real new-employee login, mobile form reachability, Unicode rejection/correction and employee/cross-origin denial. Owner preview account timestamps were preserved; only test-owned fixtures were removed. Final `tsc --noEmit --incremental false`, `npm run lint -- --no-cache`, `prisma validate` and the production build passed, exit 0; lint retains the same three existing image warnings. Retained evidence: `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-21/`. This is scoped engineering verification, not completed formal security certification or production acceptance.

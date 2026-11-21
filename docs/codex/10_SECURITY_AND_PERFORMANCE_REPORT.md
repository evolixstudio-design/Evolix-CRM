# Security and performance report

## Executed scope

Source/caller review, independent cross-review, synthetic database regression, authentication negatives, dependency audit, schema validation, typecheck, lint, build and prior browser attempts. Final browser acceptance is recorded separately by build ID and must not be inferred from this scope. This is **not a completed full penetration test or complete coverage claim**. External provider controls and all deployment modes have not been independently validated; no hostile live-production probing occurred.

Highest-impact repaired boundaries: QR login bypass; list/search role isolation; staff self-approval/reassignment; unsafe restore; payroll approval/payment/immutability; cross-client money links; consent/recipient ownership; duplicate/unknown message dispatch; atomic webhook replay; malformed HMAC handling; raw public health/webhook errors. Founders remain the privileged administrative role. Ordinary employees/interns retain only scoped access.

Dependencies moved from Next 14.2.3/React 18/Zod 3 to pinned Next 15.5.29, React/ReactDOM 19.3.1 and Zod 4.6.7 with matching types and compatible Lucide. Promise route params and async cookies were migrated. `patchSchema` plus 23 zero-DB assertions protects PATCH omission semantics. PostCSS 8.5.26 is a compatible-major override; the production build is the required compatibility check.

Initial npm audit: 13 vulnerable packages (1 critical, 11 high, 1 moderate). Final retained audit: zero known vulnerabilities, exit 0. An audit database result is not proof that the application has no vulnerabilities. Primary migration references: [Next 15 guide](https://nextjs.org/docs/15/app/guides/upgrading/version-15), [Next 15.5.29 release](https://github.com/vercel/next.js/releases/tag/v15.5.29), [Zod 4 migration](https://zod.dev/v4/changelog).

Production received only the separately founder-approved QR login containment on 2026-11-21, source `497c4adb43c48ffcdbf2700337fab28a082b95dc`. It retains the older framework and other defects repaired only in this main candidate. The broader rollout, session-secret rotation/revocation decision, historical secret review and appropriate provider/key controls remain release actions. Existing sessions were not revoked. Do not print or commit recovered secrets.

## Performance limits

Build reports approximately 103 kB shared first-load JS. No before/after latency or production-load improvement is claimed. Three existing image lint warnings remain; the unused camera component/dependency was archived/removed after caller checks. Browser overflow and runtime errors are recorded separately. Neon test connectivity intermittently failed with P1001 and DNS REFUSED; public-resolver preflights and certificate-verified read-only connections established later successful checks without system DNS changes. This infrastructure issue must not be hidden by build success.

The full security-audit skill's sandboxed hunting/schema/coverage-verifier pipeline has not completed. Its status is explicitly incomplete in the chat output's `Security/run-metadata.json` and `Security/REPORT.md`; the scoped evidence must not be represented as that certification. Distributed login-abuse protections and complete route-by-route coverage are not accepted.

New boundaries include isolated AES-GCM credential material, password step-up, actor-scoped persistent failure lockout, no-store reveal, bounded request parsing, explicit canonical-origin checks for TLS proxies, AI worker configuration without known default secrets, expired lease rejection, job request/actor idempotency isolation, audited founder summary approval, and native audio DNS/redirect/size/deadline guards. Their focused regressions remain distinct from production provider/configuration acceptance.

## 2026-11-21 account-creation follow-up

Removed the shared password from the team form and service; the API and service both validate an explicitly supplied password. New accounts require 15 Unicode code points, consistent with [OWASP's no-MFA guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), and reject values exceeding bcrypt's [72-byte limit](https://github.com/dcodeIO/bcrypt.js) rather than silently truncating them. Existing passwords and login compatibility are unchanged. This does not add breached-password screening, MFA or distributed login throttling.

`createTeamMemberAccount` normalizes identities, accepts only employee/intern roles, rechecks the founder's current active role inside a serializable transaction, and commits the account and metadata audit together. The API limits JSON to 16 KiB and checks canonical origin. The form starts empty, clears password on close, and exposes accessible field errors while preserving rejected drafts. Tests cover Unicode boundaries, hash/role injection, revoked founder authorization, duplicate/racing email, rollback on audit failure, new-employee login, employee denial and real mobile form submission. Evidence: 14 validation, 24 real isolated DB/API and 25 headed browser checks passed; local build `vU-IoWapPLFpSbmFu9FuN`. Updated isolated preview source `d35df7b148e9c9c39f81b3ee873ab96a7d7391d6` is READY with 25 further live HTTPS browser checks, exit 0; production remains unchanged. Original phone-test preview stays available separately.

# Email Studio final provider acceptance

Updated November 30, 2026. This report supersedes earlier pending-provider statements.

For the subsequent CRM v3 lead-drawer repair, encrypted inbox implementation and updated release checks, see [integration release](EMAIL_CRM_INTEGRATION_RELEASE.md). The results below remain attributed to the original outbound acceptance revision.

## Result and release decision

Real outbound sending, signed delivery callbacks and correct CRM lead activity passed on isolated staging. Exactly one approved email was sent to the founder-controlled mailbox. The owner confirmed receipt in Gmail Inbox, not Spam, and supplied a screenshot showing the matching subject and sender. The original outbound revision had reply import blocked; the subsequent [real incoming and renewal acceptance](EMAIL_INBOUND_LIVE_ACCEPTANCE.md) completed it on staging. Production remains NO-GO pending its separate release review and approval.

Test site: https://evolix-email-test-aa17-evolix-studio.vercel.app/email

## Source, isolation and authorization

- Branch: codex/sendcorex-provider-acceptance, isolated worktree under D:/Codex Output/Audit and stabilize Evolix OS/EmailAcceptance/Source.
- Deployed source: dda2fbe8bdfa8ec776a75376088c677e69da0931. Application behavior commit: 1e5a2b9c84dbdd2cea5d3c9db95ed8052af16ad5. This report's documentation commit is recorded externally in email-release-record.json to avoid a self-referencing hash.
- Synthetic database: br-noisy-wildflower-azosc1ga. No production database, root workspace or DNS changes.
- Owner approved staging and the single recipient. No campaigns, cold outreach or customer messages were sent.
- Temporary sending deployment dpl_EwnxgHfM6HmUiBYw5yqKQzE12U4T was retired after acceptance. Current READY deployment dpl_DwyXf4TBesNCf2o5MrXM1SBByLkh has sending disabled and the actual signing secret configured.
- Production alias crm.evolix-studio.in remained at dpl_EHGix6ajp5TqqKkJzukpjpsM6kiF. No Git push or production promotion occurred.

## Actual provider and CRM evidence

The headed browser opened the synthetic lead's Send Email modal, composed the message, previewed it and confirmed one dispatch. Stable intent/key were retained before submission; no new-key resend occurred.

- Subject: Evolix Email Studio integration check 3b439cb4.
- Actual provider message ID: 4fa28a0f-2c86-4fff-830f-fa6990e03637.
- CRM message ID: ed660dc1-176a-4061-8939-657485137b86.
- Sendcorex accepted the submission; CRM persisted its provider ID and QUEUED state, then processed real queued, processing and delivered callbacks.
- Delivered timestamp: 2026-11-30T12:48:26.826Z, or 18:18:26 IST.
- Three callbacks were stored as PROCESSED for the same provider ID. HMAC-SHA256 verification used the raw request body and owner-saved signing secret.
- The correct lead's activity metadata and visible timeline show DELIVERED. Screenshot single-email-delivered-lead.png was inspected.
- Sendcorex's dashboard independently showed Active, 3 delivered callbacks, 0 pending and 0 failed.
- A controlled, freshly signed replay of the stored delivery payload was acknowledged without adding an event/activity or updating status. This was a duplicate test, not another provider-originated delivery. Incorrect signature returned 401; unsigned requests were also rejected.

## Implementation and changed files

Earlier repair commits cover lib/services/email/{sendcorex.client,email,webhook,deliverability}.ts, email routes, public webhook middleware handling, composer/dashboard/template UI and acceptance scripts. The client uses the documented endpoint/payload, bounded retries and stable idempotency. The service enforces fresh founder authorization, lead-recipient matching, one server-approved recipient, serialized reservations and a one-email quota. Unknown outcomes remain for review. Webhooks serialize duplicates/races and discard unrelated recipients before database access.

This continuation changes only these acceptance/handoff documents in the isolated repository. External helper changes: Deploy-EmailAcceptancePreview.ps1 adds explicit approved single-send activation while build sending stays off; email-hosted-acceptance.cjs adds real dispatch/delivery/activity/replay checks using Run-EmailHosted.ps1; Run-EmailAcceptance.ps1 corrects validate-mode routing. No application logic, schema or dependency changes. Secrets remain outside Git, protected by CurrentUser DPAPI locally and configured server-side on staging.

## Verification

| Check | Result |
| --- | --- |
| TypeScript: tsc --noEmit --incremental false | Exit 0 |
| npm run lint -- --no-cache | Exit 0; three inherited image warnings |
| Prisma schema validation | Exit 0 |
| Recipient-boundary tests | 6 assertions, exit 0; no database/provider access |
| Sending and final disabled preview builds | Both READY |
| Hosted safeguards and responsive widths 390/768/1440 | 13 checks, exit 0, before send and after disabling |
| Actual browser/provider dispatch | 9 checks, exit 0; one email |
| Delivery/activity/replay/signature/browser checks | 12 checks, exit 0 |

Historical evidence is separate: 33 isolated database assertions and prior 12-check local/hosted runs passed at their recorded revisions. The broader database rerun after the recipient guard could not start from this laptop; no fresh 35-check pass is claimed. A runner routing error initially invoked a database check instead of Prisma validation; the failed startup was retained, routing corrected, and actual schema validation passed. Generated Next.js type-config changes were restored. No coverage percentage is claimed.

Evidence folder: D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-30/. Key files: EmailGuardedPreview/hosted-send-results.json, hosted-status-results.json, hosted-verify-results.json, single-email-delivery.json and single-email-delivered-lead.png; email-single-send-preview-verified.json; email-guarded-preview-verified.json; email-after-single-send.json; email-dns-current.json.

## Deliverability and incoming replies

Public DNS checked read-only: MX 0 bounce.emailsbit.com; SPF v=spf1 include:smtp.emailsbit.com ~all; DKIM key at sendcorex._domainkey; DMARC p=none. No DNS changes. Owner confirmation and the supplied Gmail screenshot establish Inbox placement for this message. Received-message SPF/DKIM/DMARC alignment remains unverified without authentication headers. An older spam-placement observation is not attributed to this message.

At the original outbound revision, incoming reply import was blocked by missing mailbox credentials and import/rotation code. It is now verified on staging in the linked incoming-acceptance report. No active email-sequence engine exists, so reply-triggered sequence cancellation is not claimed. Developer API keys cannot substitute for mailbox tokens.

Setup: in Sendcorex Webmail select hello@outreach.evolix-studio.in, then mailbox Settings to generate separate access/refresh tokens. Save through server-side secret configuration without chat/Git exposure. Keep primary-domain MX unchanged. Implement encrypted token storage, serialized refresh rotation, fetch and deduplicated CRM conversation mapping before enabling import. Then have the founder reply to this existing message; verify it in Webmail and CRM, including applicable follow-up cancellation. Do not send another acceptance email automatically.

Remaining: message authentication headers, inbound implementation and separate production review/approval. Campaigns, sequences, CSV/media and full historical pagination are not accepted. No broad CRM-recovery-complete claim.

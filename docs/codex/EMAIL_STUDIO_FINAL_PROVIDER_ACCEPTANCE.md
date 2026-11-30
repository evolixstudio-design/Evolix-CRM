# Email Studio final provider acceptance — 2026-11-24

**Production NO-GO. Real outbound/delivery/reply acceptance is not yet complete.**

Base inspected: `646ecdd152c5f75dab9b32bb11245196f6fe7217`; implementation continues on `codex/sendcorex-provider-acceptance`. Existing interfaces/services/models were reused. No production operation or Git identity change is authorized by this report.

## Implemented repairs

- `lib/services/email/sendcorex.client.ts`: documented `from`, `senderName`, `body`, `replyTo` contract; fixed provider endpoint/no redirects; stable idempotency keys, bounded transient retries, rate-limit delay, no invented message IDs or raw provider errors.
- `lib/services/email/email.service.ts`: fresh active-founder authorization, CRM recipient matching, server-only sending flag, exactly one allowlisted test recipient, cold/campaign prohibition, serialized send reservations, atomic queued message/lead activity persistence and honest unknown outcomes. Caller `isTest` cannot enable sending. Drafts do not dispatch.
- `lib/services/email/webhook.service.ts`: strict fail-closed raw-body HMAC, documented `emailId`/`data.recipientEmail` event parsing, transactional event deduplication/status/suppression/lead-activity updates, older-event protection and pending-event reconciliation. Invalid signatures do not write database records.
- `app/api/webhooks/sendcorex/route.ts` and `middleware.ts`: exact public signature-protected webhook path, bounded raw body, sanitized errors.
- Existing email routes: founder authorization, bounded same-origin mutations; fixed message-list DTO; template GET no longer seeds data.
- Existing composers: template field names, stable retry keys, preview/confirmation, functional draft control and truthful draft/status feedback.
- `lib/services/email/deliverability.service.ts`: actual DNS lookup replaces fixed PASS records. DNS publication is distinguished from message alignment; warm-up/account limits and inbox placement are not certified.
- `scripts/test-email-provider-acceptance.ts`: guarded synthetic database, mocked provider contract/security/state checks and headed browser acceptance; no actual customer records or unsolicited mail.

## Recovery and schema

Verified complete source bundle at `D:/Codex Output/Audit and stabilize Evolix OS/Recovery/2026-11-24/pre-email-acceptance.bundle`. Existing independent native database recovery branch `br-tiny-hall-azwmly12` was verified READY. No production restore or migration performed.

Applied only the existing `20261124000000_add_sendcorex_email_studio` migration, atomically, on the guarded schema-only synthetic branch `br-noisy-wildflower-azosc1ga`, after confirming zero existing email tables. The first attempt split the migration's DO block incorrectly; the transaction rolled back. The corrected complete-block execution passed. No new Prisma model or migration was added.

## Configuration and provider evidence

Founder approved one recipient privately in the session. Developer API key was entered through a masked desktop field and saved with Windows CurrentUser DPAPI under restricted owner/SYSTEM permissions; no credentials in Git/chat/reports. Server sending remains disabled until controlled acceptance configuration is used. Never inherit production settings into a preview.

Read-only Sendcorex counters request: HTTP 200, command SUCCESS; no send performed. This verifies key access, not delivery or remaining account quota. Existing plan limits are not assumed permanent.

DNS lookup observed DKIM key publication, DMARC `p=none`, and MX `0 bounce.emailsbit.com`. Public resolver separately observed SPF `v=spf1 include:smtp.emailsbit.com ~all`; one local resolver TXT lookup returned no SPF, so authentication alignment remains unverified. No DNS modification performed. A delivered event means receiving-server acceptance, not inbox placement.

## Executed verification

- Baseline typecheck: exit 0. Changed-source typecheck passed before the final test additions; final rerun pending.
- Prisma schema validation: exit 0. Local client regeneration encountered an existing Windows engine DLL lock; no unrelated owner process was terminated.
- First production-style isolated Next build: exit 0. Further source changes require final build verification.
- Focused server/client/database acceptance: **31 assertions PASS**, exit 0; provider mocked, database real and isolated. Includes signatures, contract, key/input rejection, timeouts, retry keys, founder/lead mapping, draft isolation, duplicate send, delivery/CRM update, out-of-order events and suppression.
- Headed Chromium local browser: **10 functional checks observed**, with real synthetic login, standalone draft, 390/768/1440 layouts/screenshots, lead composer/preview, cross-origin denial, unsigned public webhook denial and no runtime errors. The earlier run then failed test-account cleanup on an activity-log foreign key, so it is not a complete passing browser run. Cleanup was corrected on 2026-11-30 and two leftover owned fixtures were removed successfully. Local loopback login cookie uses a local-test-only secure-flag adjustment; hosted verification must use normal HTTPS.
- Lint: exit 0 at initial repair run; three inherited image warnings and an existing composer dependency warning (subsequently corrected).
- Earlier fixture/schema/timeout failures are retained in local execution history; they are not provider acceptance.

Evidence folder: `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-24/`.

## Live acceptance status

| Required outcome | Current status |
| --- | --- |
| Isolated staging deployment with exact source/environment verification | Pending |
| Real browser lead → Sendcorex → provider message ID → QUEUED | Pending; no acceptance email sent yet |
| Founder mailbox receipt and Inbox/Spam placement | Pending owner observation |
| Registered staging webhook and real verified delivered event | Pending provider configuration and acceptance |
| Correct real-test CRM activity | Pending; deterministic isolated mapping passed |
| Incoming reply in Sendcorex Webmail and CRM | BLOCKED: no mailbox access/refresh tokens configured; no inbox fetch/import/rotation implemented |
| Campaigns, sequences, CSV, media, full historical pagination | Not accepted; bulk/cold sends disabled |

## Inbound setup and remaining founder actions

The MX target is now present; do not add the old handoff's `g.sendcorex.com` target. Leave primary-domain MX unchanged. In Sendcorex Webmail, select the registered sender, then Settings → generate a mailbox access/refresh pair. Those are separate from the Developer API key; keep them out of chat. Tokens must be stored encrypted and refresh-token rotation serialized before enabling mailbox import. Until implemented/tested, show “Inbox setup required”; no claim of reply import or follow-up cancellation is valid.

Register only the isolated staging `/api/webhooks/sendcorex` endpoint through the Sendcorex dashboard, using its server-managed webhook secret. Subscribe to queued, processing, delivered, retrying, failed, bounced, spam, fbl_complaint, unsubscribe, email_opened and email_clicked as needed. Do not redirect an existing live webhook without owner authorization.

Official references: [Send API](https://docs.sendcorex.com/api-reference/email/send), [webhook verification/events](https://docs.sendcorex.com/api-reference/webhooks/setup-events), [inbound mailbox/MX/tokens](https://docs.sendcorex.com/api-reference/receive-emails). Real email, receipt and webhook outcomes must be recorded before claiming the definition of done.

## 2026-11-30 continuation and recovery

The root workspace now contains a separate `feat/crm-v3-erp` effort and unfinished quotation edits. Email files are absent on that branch. Recovered only the Email Studio repairs from preserved snapshot `0d3a61d` onto the original email base `646ecdd`, in the separate worktree `D:/Codex Output/Audit and stabilize Evolix OS/EmailAcceptance/Source`, branch `codex/sendcorex-provider-acceptance`. The root workspace was not switched, reset, cleaned or edited. Dependencies are installed from the existing lockfile in the isolated worktree; no dependency versions changed.

Fresh checks: Prisma Client generation, schema validation, typecheck and lint exited 0 (three inherited image warnings). The isolated database suite passed 33 assertions, adding early-event persistence/reconciliation cases. A transient database-startup failure is retained as an incident, not counted as a pass. Read-only provider authentication succeeded again (HTTP 200 / command SUCCESS); no email sent. Current DNS lookup found SPF, DKIM key, DMARC monitoring policy and the documented inbound MX. These do not verify received-message authentication alignment or placement.

The implementation also synchronizes provider-ID persistence and webhook processing with the same advisory-lock key, preventing a callback from being missed between send completion and pending-event replay. The UI now explicitly labels bulk sending disabled and Inbox setup required, and unresolved duplicate submissions produce a conflict instead of a green success response.

Final changed-source build and browser cleanup acceptance are being recorded in `Evidence/2026-11-30`. The exact source commit will be recorded in the external release record after review. Deployment remains pending founder approval, as required by the final integration request; no real-send, delivered-webhook or inbound-reply PASS is claimed.

## Final local verification — 2026-11-30

Verified application commit: `10e0967126e293956b515a3befd5955239843732`. Final isolated build `t7ZOi6PIJwb99UXbMFMLo` passed (exit 0), including type/lint validation. Explicit Prisma generation, Prisma validation, typecheck and lint all passed (exit 0); lint retains three inherited image warnings. A staged credential-pattern check found no new matching credentials; this is not a complete security certification.

The direct endpoint was active and its credentials matched, but Windows' default resolver returned “No such host”; clearing its cache did not repair resolution. The provider-issued pooled endpoint for the **same** schema-only branch resolved correctly. Retrieved its current connection privately with the authenticated Neon CLI, protected it with DPAPI, and used it only in the task-local QA runner. No DNS-server, hosts, production configuration or recovery-reference change. The fixture guard allows only the two explicit direct/pooled hostnames belonging to this fixed branch. **33 server assertions and 12 headed Chromium browser checks passed again**, exits 0, using the pooler. Browser checks now include honest bulk/inbound labels. Final test-account cleanup succeeded; two earlier owned synthetic fixtures were separately removed. Failed pre-fixture direct-endpoint starts remain recorded and are not passing tests.

Reviewed the mobile screenshot. Browser artifacts are `email-390.png`, `email-768.png`, `email-1440.png` and `email-browser-results.json` under `D:/Codex Output/Audit and stabilize Evolix OS/Evidence/2026-11-30/`. The final review/test-guard documentation commit is recorded in `email-release-record.json` there; it changes no application behavior relative to the verified application commit above.

**Local candidate ready for isolated staging review; production NO-GO.** Staging deployment is not yet performed because the final integration request explicitly keeps deployment approval-gated. Real send, provider message ID, mailbox receipt/placement, real signed delivery callback, real-test lead activity and reply import remain unverified. Mailbox tokens/import/refresh rotation remain blocked as described above. An approval-enforcing draft-only preview deployment script is prepared; it has not been executed. No cold campaign, production deployment, DNS change, Git push or real acceptance email occurred.

## Founder-approved isolated deployment — 2026-11-30

Founder approval received: “yes deplo the test version”, following the explicit explanation of a separate test site and one previously approved founder-recipient email. Deployed exact reviewed commit `dc208ee5fa452642a54df35c84fe73800e0244fb` via CLI without Git push or production promotion.

- Preview: https://evolix-2f3yp19pk-evolix-studio.vercel.app
- Provider deployment: `dpl_5CrgEkMaPjhQ6MqcAAZPEbS53MHw`; READY, expected project/source and schema-only branch metadata verified.
- Server-only Sendcorex configuration; sending remains disabled; actual provider dispatch has not occurred.
- **12 headed hosted browser checks passed, exit 0**, normal HTTPS certificate verification, including real synthetic login, lead composer/preview, draft persistence, 390/768/1440 widths, cross-origin denial, public unsigned-webhook rejection and zero runtime errors. Fixture cleanup completed. Evidence: `Evidence/2026-11-30/EmailPreview/` in the chat output.
- The first CLI submission was rejected locally because the encrypted settings contained a null webhook secret. Preserved that encrypted file, generated the missing test-only secret privately, and retried; no API-key rotation or provider-account change occurred. The successful preview now has its signing secret configured server-side, but it is not yet registered in Sendcorex.
- Live alias independently rechecked: unchanged at `dpl_EHGix6ajp5TqqKkJzukpjpsM6kiF` before/after this deployment. The current live version was observed, not assumed to be the old November 21 hotfix.

Real-provider acceptance remains pending Sendcorex dashboard sign-in and webhook setup. The dashboard is open at its login page for owner authentication. No staging callback was registered, no real acceptance email was sent, and no delivery, mailbox receipt or reply import is claimed. Before enabling account-wide callbacks, ensure unrelated recipients' events cannot be imported into the synthetic test database. Do not replace an existing live webhook or change primary-domain DNS. Incoming mailbox access/refresh tokens and CRM import/rotation remain separately blocked. Production remains NO-GO.

## Account-wide callback privacy guard

The authenticated Sendcorex form offers account-wide event subscriptions, with no recipient filter in that form. Before registering it, `processSendcorexWebhook` now acknowledges and discards events outside the one configured approved recipient, before any database access. Missing/multiple recipient configuration disables imports. Six isolated boundary assertions passed without database/provider access, and fresh typecheck/lint passed. The broader real-database rerun hit a local connection-startup failure before assertions; it is not counted as a pass. Previous 33 server and 12 hosted browser results remain attributed to their original source. A guarded follow-up staging build will verify the exact updated source; no provider webhook has been created yet.

## Signed-in provider setup and guarded staging follow-up

Owner completed Sendcorex dashboard sign-in. The authenticated dashboard currently shows the registered sender with warm-up active and free-plan limits of 100/day and 30 marketing/cold recipients/day; these are current observations, not permanent hardcoded sending allowances. Bulk remains disabled in CRM.

Guarded application commit: `1e5a2b9c84dbdd2cea5d3c9db95ed8052af16ad5`; deployment `dpl_6R8SmemHwSeeo56w3txRvgjmDr5P`, provider READY and exact project/source/non-production branch metadata verified. Dedicated test-only alias: https://evolix-email-test-aa17-evolix-studio.vercel.app (never the production alias). The alias points at https://evolix-no02ve2g3-evolix-studio.vercel.app. Sending remains disabled.

Six no-database recipient-boundary assertions passed. Hosted verification via the existing configured synthetic founder passed **12 checks**, exit 0, using normal HTTPS, including authenticated configuration health, signed unrelated-recipient rejection with unchanged event count, unsigned-webhook rejection and responsive layouts. This avoids the laptop's intermittent database-host lookup problem; the hosted application uses its actual isolated database. A separate 5-check preparation run passed and created the one synthetic acceptance lead linked to the approved recipient. Its retained private single-send intent is PREPARED; no send started. An initial prepare request was rejected before writes because the old leads API required explicit `assignedToId:null`; the harness was corrected and preparation then succeeded.

The provider form is prepared with the dedicated test alias `/api/webhooks/sendcorex`, selected delivery/failure/unsubscribe/complaint events (9 of 13); opens/clicks tracking was not selected. No Create webhook submission has been made. The final provider creation/credential step is handed to the owner so the new signing secret is kept private. A masked desktop entry window saves it with DPAPI and clears the clipboard. After the owner saves that secret, verify the new endpoint, update only the test deployment's server-side signing secret, then perform the one previously authorized email and real-event checks. Before any automatic resubmission inspect the persistent single-send intent; SEND_STARTED must never be retried with a new key.

Evidence: `EmailGuardedPreview/hosted-verify-results.json`, `hosted-prepare-results.json`, and `email-guarded-preview-verified.json` under the chat's `Evidence/2026-11-30/`. No real message ID, delivered callback, mailbox receipt or incoming reply has been claimed. Production and wider inbox/sequence acceptance remain NO-GO.

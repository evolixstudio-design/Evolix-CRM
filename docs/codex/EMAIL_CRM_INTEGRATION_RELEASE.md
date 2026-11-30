# Email inbox and current CRM integration

November 30, 2026. Branch: codex/email-inbox-lead-details. This combines the verified Sendcorex feature with the committed CRM v3 baseline 9dcd02f; the owner's uncommitted quotation work remains untouched in its original worktree. Exact commit/deployment metadata is recorded outside Git in the chat output. No production release is performed by this change.

Latest result: [real incoming and renewal acceptance](EMAIL_INBOUND_LIVE_ACCEPTANCE.md). The owner supplied the matching refresh token privately; real reply import, repeat-sync deduplication and encrypted paired-credential storage are now verified. Setup steps below remain for future connections.

## Lead details

The current lead drawer previously tied profile loading to catalogue length: completing that unrelated request could reload the profile and reset the selected tab. Failed profile requests were swallowed and stale requests were not cancelled. The drawer now separates catalogue loading, cancels obsolete profile requests, shows a recoverable error, and offers Retry. Names are explicit keyboard-accessible buttons. A body portal keeps the drawer outside ancestor clipping/stacking contexts; dialog semantics, focus handling and Escape are included.

The drawer reuses LeadEmailModal for composing and previewing, and adds Email conversation for CRM outbound records and imported incoming mail. The older modal remains compatible. Email Studio has a Received emails tab and masked Mailbox settings form.

## Inbox implementation

- Fixed Sendcorex mailbox host, bounded JSON responses, timeouts, no redirects, documented commands and response validation.
- Existing AES-256-GCM credential encryption reused with per-mailbox binding. Token pairs are never returned in API responses. The legacy EmailConfig plaintext token fields are not used.
- The provider token-generation screen offers Read only. A live whoami check proved the generated access token expires after one hour, so the matching access/refresh pair is the default connection method. Incomplete expiring or unclassified single credentials are rejected. An explicitly non-expiring token (provider reports expires_at=null) can connect without refresh. Pair connection verifies mailbox identity, rotates/verifies once, and later renewal uses a durable database lease. The single-use provider refresh is never retried; only persistence of its returned encrypted pair can retry. Interrupted/uncertain refresh requires reconnection. Explicit owner reconnection can replace an interrupted lease after its request deadline.
- Founder-only status/connect/list/sync APIs. Same-origin checks on writes, bounded request bodies and strict schemas. Sync is manual, server-gated and paginated. Staging searches only the approved test correspondent and refuses unrelated imports.
- Incoming messages and one lead activity are committed atomically under a per-message lock and unique mailbox/UID constraint. Only one unarchived lead with the exact sender email is linked; ambiguous addresses stay unlinked. Bodies are displayed as text, never executed as provider HTML. Attachments and external images are not fetched.
- No active email-sequence enrollment/dispatch engine exists in this source. This change does not mark ordinary sales follow-ups complete or claim automatic sequence cancellation.

## Outbound operation

Default behavior remains controlled, disabled sending. Customer transactional sending requires APP_ENV=production, SENDCOREX_TRANSACTIONAL_ENABLED=true and SENDCOREX_SEND_ENABLED=true. It also requires a matching CRM lead/client/contact record, active founder role, suppression checks and the explicitly configured SENDCOREX_DAILY_LIMIT (default 1, maximum 100). Bulk/cold campaigns remain disabled. Production webhooks ignore unrelated provider messages, while retaining reconciliation for callbacks racing an active submission. Staging cannot enable broad customer sending with the transactional flag alone.

## Database, release and rollback

New migration: 20261130130000_email_mailbox_inbox. It creates only email_mailboxes and email_inbox_messages with their indexes/foreign keys. Existing CRM v2/v3 and original Email Studio migrations are prerequisites. Review the actual production migration history before applying this branch; do not blindly db-push a live database.

Neon refused another test branch because the project branch limit was reached. Before updating the existing synthetic-only branch br-noisy-wildflower-azosc1ga, its custom-format pg_dump archive was created and its contents validated. The reviewed test schema delta added no table/column drops, row deletion or truncation. The existing client conversion unique index was removed to match committed CRM v3's one-to-many relation; email UUID defaults were aligned with Prisma-generated IDs. Production was not modified.

Source recovery bundle is verified. Temporary local Prisma connections use Neon's documented endpoint-routing option plus a fresh resolved address to avoid the laptop's DNS problem; hosted previews use the normal pooler hostname. No system DNS/hosts changes.

Git automatic deployment is disabled specifically for this feature branch in vercel.json. GitHub push is authorized; production promotion is separate. Roll back application code to the previous deployment if required, retaining added tables and imported records. Do not drop inbox tables or reset token pairs to perform a code rollback. Preserve encryption-key versions while records still use them.

## Verification and acceptance limits

Typecheck, lint, Prisma validation and the full production build passed. Lint retains three inherited image warnings. All 35 existing mocked-provider/real-test-database assertions passed. New mailbox client/service tests cover encryption, response validation, staging restriction, duplicate import, ambiguous matching, refresh leases, interrupted-refresh behavior and production quota gates. Real-database tests verify the current CRM profile, concurrent deduplication, correct activity mapping and fixture cleanup. Headed browser tests verify tab stability after delayed catalogue data, lead opening, retry, stale-response isolation, composer/preview/draft, responsive widths, inbox setup, inert message rendering and cross-origin rejection. Exact final counts and hosted results are in the external release record.

The earlier single real outbound message reached Gmail Inbox and returned signed delivery callbacks. On November 30 the owner connected an access token and replied to that message. Ten real incoming checks passed at source 950fcb2: one actual reply imported into the accepted lead's conversation and timeline, and repeat sync created no duplicate reply/activity. No additional outgoing email was sent. The subsequent token-lifetime check identified one-hour expiry without a stored refresh token; saving the matching pair remains required for automatic renewal. Mocked/database checks remain separate from this real provider evidence.

## Owner setup after preview review

1. In Sendcorex Webmail, select hello@outreach.evolix-studio.in, then Settings → Mailbox security & API → Open in dashboard. In that mailbox's API tokens form, name it Evolix CRM inbox, select Read only and generate credentials. Save both access and refresh tokens from the same pair privately. If the one-time popup was closed without retaining both, generate a fresh pair. Do not send either through chat. The screen's singular Generate token label does not establish that its access token never expires.
2. In the test CRM, open Email Studio → Received emails → Mailbox settings; leave Use access and refresh tokens enabled and paste each into its matching field, then Connect mailbox. The private desktop pair connector is an equivalent owner-entry path. The deployment needs CREDENTIAL_ENCRYPTION_KEYS and CREDENTIAL_ENCRYPTION_ACTIVE_KEY configured server-side. Staging uses its own protected key; production must use a retained production key set.
3. Reply to the existing founder test email from its approved Gmail recipient, then click Sync mailbox. Verify the reply under Received emails and the same lead's Email conversation/Timeline. Repeat sync and confirm no duplicates.
4. Before production approval, validate live schema compatibility, recovery, production-only environment settings and the exact reviewed commit. Keep bulk/cold sends off. Received-message authentication headers remain a separate deliverability check.

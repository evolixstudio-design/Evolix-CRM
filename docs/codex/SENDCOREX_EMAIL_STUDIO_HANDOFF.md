# Sendcorex Email Studio handoff

Updated November 30, 2026. Isolated staging acceptance only; production NO-GO. See [final acceptance](EMAIL_STUDIO_FINAL_PROVIDER_ACCEPTANCE.md) for exact tests, evidence and limits. Earlier production-ready and simulated DNS claims are superseded.

Current CRM v3/inbox continuation: see [integration release](EMAIL_CRM_INTEGRATION_RELEASE.md) and [real incoming acceptance](EMAIL_INBOUND_LIVE_ACCEPTANCE.md). The owner connected the matching credential pair privately; real reply import, correct lead activity, duplicate prevention and provider rotation are verified on staging. Historical outbound revision details below remain attributed to that revision.

## Working now

One founder-approved email traveled from a synthetic CRM lead's real composer, preview and confirmation through Sendcorex. Its actual provider ID was persisted. Three signed queued/processing/delivered callbacks updated the correct lead activity to DELIVERED. Duplicate replay and invalid-signature checks passed.

Test site: https://evolix-email-test-aa17-evolix-studio.vercel.app/email

Sending is disabled again. The temporary sending-enabled deployment was retired. The public staging /api/webhooks/sendcorex remains active with the actual signing secret, nine subscriptions and a one-recipient import guard. No production/customer messaging or promotion occurred.

## Provider configuration and recovery

- Sender: hello@outreach.evolix-studio.in; display name EVOLIX STUDIO.
- Send API: POST https://mail.sendcorex.com/v3.0/send, server-only Developer key and stable Idempotency-Key; documented from/senderName/body/replyTo payload.
- Inbound MX: bounce.emailsbit.com. Do not use the old g.sendcorex.com MX/receive address.
- Local configuration uses CurrentUser DPAPI in protected recovery storage; no secrets belong in Git, reports or chat. The mailbox credential pair is stored encrypted server-side; its raw values are not included here.
- Application behavior commit 1e5a2b9c84dbdd2cea5d3c9db95ed8052af16ad5; deployed source dda2fbe8bdfa8ec776a75376088c677e69da0931. Branch codex/sendcorex-provider-acceptance stays separate from the owner's feat/crm-v3-erp work. Final documentation head/recovery result is recorded in external email-release-record.json.
- Source bundles and restore checks remain in the chat output Recovery folder. DPAPI credentials require the same Windows profile.
- Never reset the single-send intent for a new-key retry: it reached PROVIDER_ACCEPTED / DELIVERED. Founder checks, suppression, recipient matching, one-email quota and campaign/cold-send blocking remain enforced.

## Remaining

1. Owner confirmed Gmail Inbox receipt with a matching screenshot. Inspect received-message headers before claiming authentication alignment.
2. Real reply import and duplicate checks now pass. The matching access/refresh pair is configured for renewal. No active sequence-enrollment engine exists, so automatic email-sequence cancellation is not claimed.
3. Review integration with the independently changing CRM v3 branch and obtain separate production approval. Keep bulk/cold sending disabled. This acceptance does not cover campaigns, sequences, CSV/media or full mailbox history.

No primary-domain DNS change, dependency addition, schema migration, Git push or production deployment occurred in this continuation.

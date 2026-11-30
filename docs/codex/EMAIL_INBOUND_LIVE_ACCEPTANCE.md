# Real incoming email and credential-renewal acceptance

November 30, 2026. Isolated staging only; production remains unchanged.

## Observed outcome

The owner replied “CRM reply test” from the approved founder mailbox to the existing accepted email, Evolix Email Studio integration check 3b439cb4. The real provider sync imported exactly one matching reply into lead 26b2c14b-d68b-4cdc-9560-cd9a4a30400f. Its inbox record is 9805f2ea-b3fb-4b0b-83e0-3de076b747f0. The correct lead's Email conversation and Timeline show the incoming message. Repeated real sync added neither a duplicate message nor duplicate activity. No additional outgoing acceptance email was sent.

Initial and post-renewal live checks passed at application source 950fcb29c971aff145f7214cff433ca50b6caa51. The subsequent expiration guard and default paired-credential form are application commit 252363f3171adcc371b187274f7cc48ff40d85f4. Exact documentation head, final deployed source, remote verification and final check counts are recorded in the external release record.

## Renewal correction and proof

The provider's singular Generate token screen did not establish credential lifetime. Read-only whoami verification proved that the access token expires in one hour. The initial access-only setup was therefore incomplete for renewal, and the owner supplied both matching credentials privately.

The real connection path consumed the refresh token once, verified the new access token's mailbox identity and stored the returned pair encrypted. A subsequent private metadata check confirmed the registered mailbox, a later expiry and hasRefreshToken=true; no token value was printed or written to a plaintext artifact. Repeated mailbox sync succeeded after that rotation. Expiry-triggered automatic refresh is covered by deterministic tests; an hour-long timer was not awaited.

New connections now require a matching refresh token for expiring or unknown-lifetime credentials. Single-token mode is accepted only when the provider explicitly reports no expiry. The paired form is the default. Existing durable refresh leases and failed/uncertain refresh handling remain enforced.

## Verification and scope

- Real sync, matching lead/activity, browser conversation/timeline and duplicate checks passed. Final evidence also checks the owner's exact reply phrase.
- Fresh mailbox unit and real synthetic-database tests passed, including refusal of expiring single credentials and successful paired connection/rotation. Typecheck and lint passed; three inherited image warnings remain.
- Final hosted build for 252363f is READY; 25 hosted browser checks passed, with no runtime errors and owned fixtures removed. One initial draft-response check exceeded its 25-second test deadline; its log was preserved. The runner was aligned with the existing 60-second remote-response budget and rerun successfully.
- The original 35 email regression checks remain attributed to the unchanged dispatch/provider/webhook code. No schema/dependency changes in this renewal correction.
- No credentials were committed. Source recovery and GitHub hash checks are retained outside the repository. Staging sending remains off; inbox sync is limited to the approved correspondent. No production data/configuration or primary DNS changes.

Evidence folder: D:/Codex Output/Audit and stabilize Evolix OS/EmailCrmIntegration/IncomingAcceptance/. It contains real-incoming-results.json, real-reply-conversation.png, credential-before-renewal.json and credential-lifetime.json. The credential files contain only identity/expiry/boolean metadata. Detailed rollout, migration prerequisites and limitations are in [the integration release](EMAIL_CRM_INTEGRATION_RELEASE.md).

Incoming reply import is now verified on staging. Production still needs its own migration/environment/recovery review and explicit deployment approval. No active email sequence engine exists, so automatic sequence cancellation is not claimed. Attachments and unrestricted historical mailbox import remain outside this acceptance.

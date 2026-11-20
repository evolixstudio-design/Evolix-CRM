# WhatsApp Studio verification

Status: **69 scoped server assertions and 26 focused browser checks pass; real provider acceptance NOT RUN**.

One leased dispatch path now handles direct text and templates. Attempts persist template language/parameters; nested writes prevent orphan logs on idempotency races. Workers recheck consent, provider identity and session-window policy before submission. Ambiguous provider or post-acceptance persistence failures become `UNKNOWN_OUTCOME`, which is not automatically resent. Provider acceptance and communication-log state commit together.

Missing consent evidence blocks sends. Employees must select an assigned CRM record whose normalized phone matches; optional IDs cannot bypass recipient authorization. GET filtering preserves search and role restrictions together. Consent changes require entered evidence. UI labels unknown consent and mocked sends accurately and reuses an idempotency key after an uncertain retry.

Webhook signature verification rejects malformed hex/length safely. Missing verification-token configuration fails closed. Event receipt, consent keywords, inbound persistence and status updates commit in one transaction. Exact valid normalized numbers replace suffix matching/recent-50 guessing; ambiguous ownership remains unlinked. Verified callbacks synchronize attempt and communication identity/status. Public errors do not expose raw Prisma details.

`scripts/test-stabilization-whatsapp.ts`: 69 assertions against the isolated database with an explicitly mocked provider/parser. Includes duplicate dispatch/events, invalid signature before writes, older contacts, ambiguity, rollback/replay, persisted template retry, opt-out at retry and post-acceptance persistence failure. Legacy prepare/send/mark-sent callers recheck the active actor and each linked CRM resource. Manual confirmation cannot overwrite provider/unknown outcomes; concurrent manual/provider delivery produces one coherent history. Synthetic-key real HMAC checks use no network.

Inbox changes isolate requests, drafts and send/consent completions by selected phone and request generation. History matches exact normalized/e164 numbers, including overlapping variable-length numbers. The focused headed browser script passed 26 checks against build `q5pDGnXXuDlIhEqppME5x`: real message/consent APIs with controlled response delays, contact draft clearing, A→B→A race handling, retry, keyboard selection, mobile inbox/thread/back controls and accurate mock/provider labels. It made zero outbound send requests and created no outbound records. Delivery through Meta is not implied.

Not accepted: real Meta account connectivity, approved template/language inventory, approved test-recipient delivery, actual inbound callbacks, read receipts, attachments/media, complete historical inbox pagination, external cron wiring or live rate limits. No real customer was contacted. Before integration acceptance, configure a sandbox/test account and explicitly approved recipient through the provider; keep secrets out of chat/logs and retain the actual provider/webhook evidence.

Additive migration: `20261120100000_persist_whatsapp_template_payload`; old queued templates lacking payload are held for review. Production application/schema rollout remains blocked by the wider migration-history gap.

Screenshot review exposed inbound logs being counted as sent. The counter now filters outbound records by actual send time within the IST business day, and the total label says logged messages. Two real-database counter assertions bring the server suite to 69. The READY preview build and live browser check verify the corrected labels and zero clean counters; the earlier broad browser run is not relabeled as having included this later fix.

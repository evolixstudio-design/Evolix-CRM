# Encrypted credential material

Existing external-vault references remain unchanged. Optional encrypted secret material lives only in `credential_secrets`, outside registry metadata, list/detail responses and legacy JSON exports. Full native database recovery must include this table. JSON export is not a recovery mechanism for secrets.

## Server configuration

- `CREDENTIAL_ENCRYPTION_KEYS`: private JSON object mapping version names to canonical base64-encoded 32-byte random keys.
- `CREDENTIAL_ENCRYPTION_ACTIVE_KEY`: the version used for new or replaced values, such as `v1`.

Generate keys privately with a cryptographically secure generator. Do not print them in shared terminals, commit them, put them in browser configuration, or store them beside database backups. The founder configures production secrets through the deployment provider's protected settings. Missing or malformed configuration fails closed; external-vault references remain usable.

AES-256-GCM uses a fresh 12-byte nonce per value and authenticates the credential UUID and key version. Each stored row retains its version. Add a new version and select it as active to rotate future writes; **retain every old key while records or recoverable backups still reference it**. Existing rows are not silently re-encrypted. A founder can replace a value after password verification. Losing the relevant key makes that ciphertext unrecoverable.

## Authorization and handling

Only active co-founders may add or replace material. Active employees require an existing explicit credential grant to reveal; interns and archived records are denied. Each store/reveal requires the actor's current account password, freshly checks database state, and commits an audit record before returning success or plaintext. Five failed verifications within fifteen minutes temporarily block further secret operations for that actor. Failed verifications contain no submitted password or secret in audit metadata.

The dedicated route uses `private, no-store` response headers. Plaintext is returned only to an authorized reveal request. The UI starts masked, clears password inputs after submission, and removes revealed values after thirty seconds or on tab hiding, window blur, close or credential change. Copy requires an already revealed value; the operating-system clipboard remains under the user's control. Do not capture screenshots while real values are revealed.

## Rollout and recovery

Apply the additive `20261120120000_encrypted_credential_secrets` migration in isolation, generate Prisma Client, configure only synthetic test keys, then run the focused crypto, database and headed browser tests. Production migration/configuration and deployment require the release authorization process. Older application code ignores the separate table; retain the table and all key versions during rollback. Do not drop secret material or rewrite production values as part of rollback.

For recovery, restore a native database recovery point into an isolated branch, supply the matching key versions from separately protected custody, and verify decryption using synthetic or expressly authorized records. Never log recovered values. Retain key custody and database recovery evidence separately.

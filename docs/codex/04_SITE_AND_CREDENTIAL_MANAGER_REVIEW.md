# Site and Credentials Manager review

## Sites

The existing record registry was retained. The creation form now shows name, website URL, client, recorded verification and notes. Optional internal/category/project/health-endpoint fields sit under native Advanced settings. Defaults and existing values remain intact. Manual verification explicitly does not establish SSL, uptime or endpoint health.

Real hosting/SSL/renewal checks, complete archive/link/activity journeys and provider configuration have not been accepted. No site records or database columns were removed.

## Credentials

Existing external-vault references remain intact. Provider labels such as 1Password now work, username-free API/recovery references use the existing empty-compatible String column, and registry metadata rejects raw-secret payload fields. The form exposes name/provider/category, optional username, vault reference, client/site links and notes; advanced operational fields remain available.

`scripts/test-stabilization-credentials.ts`: 20 zero-database validation assertions. Pattern guards are heuristic; they do not prove that arbitrary text cannot contain secrets.

Optional in-app secret material now lives in a separate `credential_secrets` table using native AES-256-GCM with fresh nonces and credential/version-bound authentication. Versioned keys remain server-only. List/detail/partial export responses never load ciphertext or plaintext. Active founders store/replace; active explicitly granted employees may reveal; interns and archived records are denied. Each operation verifies the account password and commits metadata-only audit evidence. Five failed verifications within fifteen minutes lock the actor across records. Actual streamed request bytes are capped at 128 KiB before parsing; secret routes use no-store headers.

The synthetic database suite passed 21 assertions, including concurrency, grant revocation, audit rollback and secret exclusion. Pure crypto tests verify old-version decryption and tamper rejection. The headed browser passed 17 checks on build `q5pDGnXXuDlIhEqppME5x`, using real login/storage/reveal, default masking, password clearing, timed expiry, close/record switching and delayed-response isolation. Clipboard API and the hidden-page event are explicitly mocked; Playwright's focus emulation prevented real tab-visibility acceptance. Real OS clipboard/tab behavior and historical production-secret recovery remain unaccepted. Production has no secret table/key configuration changes. See [CREDENTIAL_SECRET_RECOVERY.md](CREDENTIAL_SECRET_RECOVERY.md) for custody, rotation and recovery. Never paste a secret into reference/notes fields.

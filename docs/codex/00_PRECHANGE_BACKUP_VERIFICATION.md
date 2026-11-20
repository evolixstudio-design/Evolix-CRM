# Pre-change recovery verification — 20 November 2026

Status: **PASS for isolated source stabilization. Production changes remain prohibited.**

## Preserved baseline

- Repository: `D:/evolix/Evolix-CRM`; remote: `git@github.com:evolixstudio-design/Evolix-CRM.git`.
- Original branch: `release/production-release-nov2026`.
- Original HEAD: `3fd18d98cc8800be12d6bfb4a3364f42905d4c3c`; working tree clean, no untracked project files.
- Source archive: `D:/Codex Output/Audit and stabilize Evolix OS/Recovery/2026-11-20/prechange-source.bundle.dpapi`.
- Complete all-ref bundle: 25 refs, 43,084,149 bytes before encryption. SHA-256 (base64): `nn0XRUSlaGtICqFJ9He8gG9FWNTJYj/AY+mVjCpc9ls=`.
- `git bundle verify`, encryption/decryption hash comparison, isolated bare clone, and `git fsck --full`: exit 0.
- Existing local environment, Neon/Vercel linkage and Git configuration preserved separately in `local-config.json.dpapi`. Five files; encryption round trip passed. Values were not added to Git or reports.
- Backups use Windows DPAPI CurrentUser and an ACL restricted to the current Windows owner and SYSTEM. Existing historical Git objects may contain sensitive material; do not publish the archive. Recovery requires this Windows identity/profile; an independently managed encrypted off-device recovery copy remains an operational follow-up.

## Database recovery and rehearsal

Verified Neon project: `orange-haze-00538224`.

| Purpose | Branch | Evidence |
| --- | --- | --- |
| Production | `br-wild-scene-azg8zxe5` (`production`) | Listed from authenticated Neon CLI; default branch |
| Existing staging | `br-rapid-star-az8ajg9p` (`staging`) | Listed from authenticated Neon CLI |
| Preserved recovery point | `br-tiny-hall-azwmly12` (`codex-prechange-20261120`) | Created `2026-11-20T08:23:26Z`; parent production; fixed parent LSN `0/6ABA050`; no compute |
| Restore rehearsal | `br-curly-king-az5flgyk` | Separate child of recovery point; native restore executed at `2026-11-20T08:27:27Z` |

The recovery branch reports parent timestamp `2026-11-20T07:37:01Z`; that is the provider's source data timestamp, distinct from backup branch creation time. The rehearsal restored **only the isolated rehearsal branch**, never production or existing staging. Post-restore branch state: ready. Read-only PostgreSQL checks succeeded: 54 public base tables, zero unvalidated constraints, readable catalog. No `_prisma_migrations` table exists in this snapshot. This is a successful native recovery/readability check, not application acceptance or a portable dump rehearsal.

Provider metadata and post-restore checks are retained in the protected Recovery folder as `neon-recovery-verified.json`, `neon-rehearsal-verified.json`, `neon-restore-rehearsal-result.json`, `recovery-tables.txt`, and `post-restore-health.txt`. No raw production dump was created. The 60-model source schema differs from the recovered 54-table catalog; investigate in isolation before any migration.

## Deployment baseline

- Verified production: `https://crm.evolix-studio.in` → `dpl_Ezux9YwyKLuVCnspns8k3ERihh5i`, READY, URL `evolix-e4rnixpq7-evolix-studio.vercel.app`.
- Production source: `af7a5b1a6409f79a9b08ab41f9199214057fb2e9`; local HEAD is one commit ahead.
- Previous READY deployment: `evolix-959hlnxs3-evolix-studio.vercel.app`, commit `7a9f1df61dd2bec06f06ab669ffcd086d20c8eaa`. READY describes provider deployment state; business health was not independently tested.
- Production environment variable names inspected without retrieving secret values: `DATABASE_URL`, `AUTH_SECRET`, `SESSION_SECRET`, `CRON_SECRET`, `WHATSAPP_PROVIDER`, `WHATSAPP_LIVE_ENABLED`. Existing local configuration has an encrypted snapshot; provider secret-value recovery was not independently exported.
- Repository Vercel configuration selects `sin1`; no cron schedules are declared there. Actual external schedulers/provider webhook configuration remain unverified. Source has WhatsApp webhook and cron handlers; their deployed wiring is separate acceptance work.

## Recovery procedure

1. Recover the source bundle using Windows `System.Security.Cryptography.ProtectedData.Unprotect` with `CurrentUser`; write plaintext only inside the protected recovery directory. Run `git bundle verify`, clone into a new directory, and verify the intended branch/commit before switching traffic.
2. Leave the preserved Neon recovery branch untouched. Create another isolated branch from `br-tiny-hall-azwmly12`, or restore an explicitly named isolated target from it with `neon branches restore TARGET br-tiny-hall-azwmly12 --project-id orange-haze-00538224`.
3. Verify branch identity, catalog, relationships, record counts, schema compatibility and application journeys before considering promotion. Do not use the legacy JSON restore as a full-system recovery mechanism.
4. Production rollback requires explicit founder authorization and a plan to reconcile newer writes. A Vercel rollback changes application code only; it does not restore the database. Never point production at an old snapshot without protecting/reconciling post-snapshot data.

## Baseline checks and authorized next work

- `npx --no-install tsc --noEmit --incremental false`: exit 0.
- `npm run lint -- --no-cache`: exit 0; four pre-existing warnings (three image warnings, one scanner effect dependency warning).
- Stabilization branch created after successful native restore/readability verification: `codex/final-crm-stabilization`.
- Use a new schema-only isolated database and synthetic identities for repair tests. Existing scripts that select real founders/interns or mutate the ambient database must not run unchanged.
- Production data, production environment, customer messaging, salary approvals and bank transfers have not been changed.

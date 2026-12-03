# CRM v1 production release — 3 December 2026

The founder explicitly requested production deployment after the tested implementation handoff. This supersedes the earlier implementation-only deployment restriction; customer messages, money transfers and production data/schema migrations remain outside this release.

## Release and exact changes

The reviewed application is `b49c17b`, built on the previously live `4631863`. Packaging-only commit `23721a3` adds `.playwright-cli` to `.vercelignore` to exclude local browser traces. GitHub `main` was fast-forwarded without changing the original worktree's unfinished quotation/schema edits. Vercel's existing Git integration built the production release, with the existing project/environment settings.

The initial deployment was `dpl_GhEpRifG9imUdmnmwLnz4z59sS9P`, aliased to `https://crm.evolix-studio.in`. Live verification found that private pages omitted from the middleware route list could render a signed-out shell; their protected APIs already rejected access. The follow-up changes `app/(dashboard)/layout.tsx`, `DashboardLayout`, to redirect when its existing fresh `getCurrentUser()` check returns no active user. This covers every page in the private route group without changing public client links, NFC entry pages, permissions or API contracts. No additional database query is introduced.

## Verification

- Original application: typecheck, lint, Prisma validation and build passed; 41 headed browser checks plus the documented native workflow, import, payroll, permission and photo suites passed.
- Follow-up layout guard: `npx --no-install tsc --noEmit`, `npm run lint` and `npx --no-install next build`: exit 0. The same two existing kiosk image warnings remain.
- Follow-up local browser: 12 signed-out route/login checks, 15 authenticated founder/core workflow checks and eight employee/access checks passed with no page errors. All local records are fictional.
- Hosted health was `OK`/database `HEALTHY` before and during rollout. Final Vercel deployment ID, commit, alias and live check results are recorded under the chat output folder's `ProductionRelease/` evidence, rather than guessed before the follow-up deployment completes.
- No schema, historical migration, dependency, production environment, sender, salary-policy or encryption-key changes were applied.

## Recovery and limits

The prior live deployment remains `dpl_66wD2pSNA4dDn4uQJEVmXcR6JQti` (`4631863`); the initial CRM v1 deployment above is another retained code rollback target. A code rollback preserves database writes. Database restoration is a separate operation and must reconcile later writes.

Neon rejected an extra branch and snapshot because their account limits were reached. Existing recovery copies were preserved; no old branch/snapshot was deleted or reset. The provider reports a six-hour history window. Direct production catalog inspection could not run from this computer because the endpoint would not resolve, while the hosted application successfully reached its database. Therefore this release claims unchanged source schema and hosted health, not a newly verified production catalog, new persistent database backup or fresh restore rehearsal.

Authenticated production CRUD, real messaging, financial actions and actual profile uploads were not used as rollout tests. The original 132-screen register and its explicit remaining acceptance remain applicable; deployment does not turn targeted evidence into full screen acceptance.

# Dependency-aware cleanup

Removed the unsafe legacy JSON restore implementation after inspecting its callers and preserving full Git history externally. Shared/API/CLI restore entry points remain present and fail closed with an explanation. Removed the unreferenced NFC auto-redirect component after checking references; the replacement legacy page is informational.

Simplified the NFC scanner and backup dashboard around supported behavior. Reused existing components, services, Prisma and platform crypto; no new direct product dependency was introduced. Existing packages were upgraded to address security advisories; PostCSS is pinned/overridden within its compatible major and verified by build/audit.

The unused `camera-scanner-modal.tsx` was archived under the chat output's `Archives/2026-11-20/` after repository caller/dynamic-import searches found no application use. Its stale callback/startup cleanup risks therefore cannot be accidentally reused. Its sole `html5-qrcode` dependency was removed with the lockfile updated; active NFC scanning uses Web NFC. Three existing image lint warnings remain.

No production rows, old backups, migrations, personal files, audit history or historical evidence were deleted. No broad dependency purge was attempted. Generated graph/build/test evidence lives under the chat's D: output folder; a verified build junction avoids a dependency copy. Legacy destructive test scripts now refuse implicit/production/non-synthetic databases. `.vercelignore` excludes local credentials, backups, dumps, private documentation, audio fixtures, worker tools and engineering outputs from web deployment uploads; these files remain local.

Further deletions require caller/dynamic-import/job checks and connected regressions. Repository-wide unused-code and archived-artifact cleanup remains NOT RUN.

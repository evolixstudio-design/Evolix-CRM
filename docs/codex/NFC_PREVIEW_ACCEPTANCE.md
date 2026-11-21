# Physical NFC preview acceptance

Status update, 2026-11-21: the owner reported that existing NFC tags work after rewriting them, resolving the reported unrecognized-tag incident. No assistant tag rewrite, registration change or attendance write was performed. The website, Android/Chrome versions and individual desk/exit/duplicate results were not separately supplied, so this does not certify the full isolated acceptance procedure below.

For a separate candidate hardware acceptance run, use the isolated preview, never the production URL. The preview uses synthetic accounts and mock messaging.

1. Sign in as the synthetic preview founder. Passwords are kept in the owner's DPAPI-encrypted access file; the local `Copy-PreviewPassword.ps1` helper copies the selected test password without printing it. Keep it out of chat/screenshots and clear the clipboard after use.
2. In Attendance → NFC Desk Tags, create a personal desk tag assigned to the synthetic NFC employee and a shared exit tag. Use spare writable tags. Do not rewrite existing production tags or rotate their identifiers as part of staging acceptance.
3. Write each generated identifier as one **NDEF Text** record using the in-app writer or a trusted NFC writing app. The identifier is not a URL. Leave tags rewritable during testing.
4. On Android Chrome over the preview's HTTPS URL, sign in as the synthetic employee. Open Attendance, start NFC scanning and handle browser/hardware permissions yourself. Tap the assigned desk tag once. Verify one successful check-in, a scan log and the same server timestamp in founder view.
5. Stop/restart scanning and tap the shared exit. Verify one checkout and elapsed duration. Repeated taps must not produce duplicate successful punches. An unrelated employee's desk tag must be rejected; an unknown or URL record must not navigate or authenticate.
6. Reload and check persistence, then test a second browser/session cannot read another employee's attendance or payroll. Record Android/Chrome version, tag type, timestamps, observed outcomes and any permission/read failures without capturing identifiers or real personal data.

The browser automation validates API/scanner software only. Hardware/NDEF compatibility, real desk placement, midnight/21:00 schedule policy and production-tag migration require separate physical evidence and founder authorization. No production attendance/payroll mutation is authorized by this preview check.

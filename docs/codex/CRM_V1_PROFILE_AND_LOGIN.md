# Profile photos and direct CRM sign-in

Owner-requested additions after the CRM workflow milestone `85d351a`. Implemented on `codex/crm-v1-implementation-packet`; no production rollout.

## Behavior and use

Founders and employees open the profile menu in the header, choose **My profile photo**, select a photo and choose **Save photo**. The same dialog replaces or removes the current photo. A preview is shown before saving, failed saves retain that preview, and closing returns keyboard focus to the profile trigger. Photos appear in the header, team list and team member details. Initials remain the fallback.

The CRM root now sends an anonymous visitor to `/login` and an authenticated active user to `/dashboard`. The old public marketing page and “Return to Public Website” action are removed. Private client links retain their existing routes.

The desktop sign-in form sits on the right; the existing logo and an original Evolix Studio message sit on the charcoal left panel. The message is not a client testimonial or attributed quotation. On phones, the form comes first. Light/dark themes, visible labels, password-manager attributes and pending/error behavior are retained. The callback helper now checks the normalized URL origin, including backslashes, before redirecting.

## Exact files and symbols

| File | Change |
|---|---|
| `lib/services/profile-photo.service.ts` | `setOwnProfilePhoto`, `removeOwnProfilePhoto`, `getProfilePhotoContent`: current-user writes, fresh active-role checks, row locking, bounded image decoding, normalization and atomic image/profile/audit updates. |
| `lib/validation/profile-photo.ts` | Strict processed-PNG request contract; bounded encoded/decoded sizes. |
| `app/api/profile/photo/route.ts` | Authenticated, same-origin, bounded POST/DELETE; no target user ID accepted. |
| `app/api/profile/photos/[id]/route.ts` | Authenticated current-version image read; PNG, no-sniff, same-origin resource policy and private/no-store headers. |
| `components/profile/profile-photo-dialog.tsx` | Native file choice, center-square 256px preview, retryable save, replacement/removal and progress/error states. |
| `components/ui/user-avatar.tsx` | Managed photo URL with initials/error fallback and lazy image loading. |
| `components/layout/header.tsx` | Lazy-loaded photo dialog, own avatar display and focus restoration; existing navigation/header layout retained. |
| `components/team/team-list-table.tsx`, `team-member-details-modal.tsx` | Display stored team avatars. |
| `app/(auth)/login/page.tsx` | Responsive split sign-in layout; old public-site action removed. |
| `app/(public)/page.tsx`, `app/layout.tsx` | Direct workspace/sign-in entry and workspace metadata. |
| `lib/auth/safe-login-redirect.ts` | `safeLoginRedirect`: preserves same-origin paths/query/hash and rejects external or normalized-backslash destinations. |
| `scripts/test-crm-v1-profile-photo.ts` | Guarded local persistence, image validation, roles, version replacement, cleanup and redirect regressions. |

## Data and security

Existing `User.avatarUrl` and `NoteAttachment` storage are reused. Normal staff/API responses contain a short image URL, not inline photo bytes. Only the tagged current profile image is served. Replacement/removal deletes the previous owned profile image bytes; the audit contains operation metadata, never image data. An active authenticated staff account can view current profile photos; only founders/employees can change their own. Inactive users and intern writes are rejected. Extra target IDs, external image URLs, SVG/spoofed images, oversized images and excessive pixel dimensions are rejected.

The chooser accepts PNG/JPEG/WebP up to 8 MB and prepares a 256px PNG in the browser. The server independently decodes and re-encodes it, strips metadata and enforces encoded-byte/pixel limits. Its image processor loads only for uploads. Image reads use an indexed attachment/current-owner query. No filesystem upload directory, external storage account, paid service, schema migration or package installation is needed. The already installed, locked Sharp dependency supplied with Next.js is used; package and lock files are unchanged.

## Verification

- Standalone typecheck and lint: exit 0; the same two existing attendance-kiosk image warnings remain.
- Prisma validation against explicit local environment: exit 0. No schema/migration change.
- Production build: exit 0, including lint/types.
- Guarded native photo suite: pass for founder/employee save, replacement, removal, persistence, 256px metadata-stripped output, current-version reads, invalid/remote/spoofed/oversized/large-pixel inputs, extra target rejection, inactive/intern denial, concurrent replacement, image-free audit and safe callback redirects.
- Built headed browser: 18 checks pass across desktop/phone layout, light/dark, keyboard navigation, both roles’ upload/retry/refresh/replacement/removal, unauthenticated image denial and foreign-origin rejection. JPEG and WebP selections are converted by the real browser path; PNG is exercised on replacement.
- Connected regression on the new build: 15 core CRM journeys, six document/security checks and eight employee/sign-in checks pass with no JavaScript page errors.
- Light/dark desktop, phone login and both photo dialogs were visually inspected. Evidence is in `D:/Codex Output/Audit and stabilize Evolix OS/ImplementationPacket/2026-12-03/Checks/` (`login-*.png`, `profile-*.png`, `profile-*.log`). All images/accounts are fictional; no personal photo or real credential was used.

## State and limits

These additions are locally tested and ready for branch review. Production deployment, actual Android/iOS camera/file-picker acceptance and real personal-photo upload are not performed. The original 132-screen register remains separate and is not being marked fully accepted by these additional checks. Its remaining items are recorded in `CRM_V1_IMPLEMENTATION.md` and `CRM_V1_SCREEN_MAP.json`.

The login message follows the studio's design/development/marketing context, reviewed from the [official Evolix Studio website](https://evolix-studio.in/). Image limits and metadata behavior were checked against the [Sharp constructor](https://sharp.pixelplumbing.com/api-constructor/) and [output documentation](https://sharp.pixelplumbing.com/api-output/).

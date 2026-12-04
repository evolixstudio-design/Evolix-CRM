# Glass surface experiment

Opt-in only: `APP_ENV=staging`, `VERCEL_ENV` must not equal `production`, and `EVOLIX_GLASS_PREVIEW=true`. The local preview toolbar stores only the selected appearance in browser localStorage. Default CRM appearance is unchanged, including on production. Remove the flag or choose Original surfaces to disable it. Reverting this commit removes the experiment.

Shared surface hooks cover shell/sidebar/header, Card/BentoCard, Modal/Drawer and attendance panels. Existing white rounded module panels receive the same translucent treatment; explicit hero/peach/charcoal cards keep their brand colours. Real backdrop blur is limited to shell navigation/header, with existing dialog backdrop blur. Cards do not each create a blur layer. Forms/tables/dialogs have solid, high-opacity surfaces. Print documents are outside the screen-only rules.

Reduced-transparency and unsupported-backdrop browsers receive solid fallbacks. Keyboard focus has an explicit contrasting outline; reduced-motion disables surface transitions. No external dependency, API, data mutation or production setting was added.

Typecheck, lint and the combined optimized build pass. Nineteen headed preview checks passed across Attendance, Dashboard, Leads, Sites, Credentials and Reports, including 1440px desktop, 768px tablet and 390px phone views, preserved navigation/module colours, solid tables, shared dialogs, keyboard focus and mobile Escape handling. Targeted integration checks also verify dark headings/native date controls and the absence of per-card blur layers. The combined task handoff contains screenshots, timings and verification limits. This is a visual experiment awaiting founder review, not an approved production appearance.

## Production approval

The founder approved the attendance v1 and glass designs and requested production deployment on 4 December 2026. The approved glass appearance now defaults on in DashboardShell when the staging review toolbar is absent. The toolbar remains staging-only. No environment setting or database change is required.

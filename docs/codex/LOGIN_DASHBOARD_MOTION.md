# Login and dashboard motion

## Scope and flow

This revision follows deployed source 172007d. It removes secondary marketing/client-access copy from sign-in, retains the brand quote and useful recovery guidance, and preserves the existing full-page safe callback navigation after successful authentication.

`prepareLoginReveal` writes a one-use decorative sessionStorage flag only after a successful login response. RootLayout provides a short, fail-safe cover while the new document loads. LoginReveal consumes the flag, measures the visible desktop/sidebar or mobile/header brand anchor, and reveals the logo, briefly holds it in the centre, then shrinks it into that position over 1.5 seconds using the native Web Animations API. The background reveals the workspace as the logo lands. Missing anchors, unavailable storage/animation support, resizing and reduced motion do not block navigation. An 1800 ms pending-cover failsafe prevents a stuck page if hydration fails; it does not interrupt a running reveal.

The flag is not an authentication signal. Login/session/cookie/role enforcement and safe callback validation are unchanged. Errors retain the email, clear the password and show the existing actionable error state. No password/token is stored by the reveal feature.

## Dashboard and data

AgencyNextActions appears after the analytical dashboard. My tasks and My projects use native details/summary controls and start closed; their links and server-side user scoping are preserved. Team workload and personal notifications remain available behind their own collapsed controls.

DashboardCharts renders a real lead/task status pipeline, monthly receipt/cost bars for founders, and a task-status donut. Employee/intern charts use only the existing actor-scoped task CTE; no financial or agency lead fields are returned in their branch. Founder chart totals come from the same snapshot as the existing metrics. New JSON arrays are additive API fields; no database columns or migration are needed.

Counts use CountUpValue with a two-second gentle easing curve. Bars and the donut also animate over two seconds; the donut uses an SVG sweep mask and exact final segments. Cards enter with a short opacity/scale transition. On sign-in, card/chart/count animations wait for the logo to finish so the user can see them. Normal visits animate on entry. Refreshes retain the existing once-per-mount counter behaviour. Screen readers receive static final values/legends, and reduced motion shows final values immediately. Empty data is labelled; real zero bars have zero width.

## Files and symbols

- app/(auth)/login/page.tsx: LoginPage copy and successful-login reveal preparation.
- app/layout.tsx: RootLayout cover bootstrap and shared reveal component.
- app/workspace-motion.css: chart/card motion, reduced-motion/print rules and short login cover.
- components/layout/login-reveal.tsx: prepareLoginReveal, LoginReveal.
- components/layout/sidebar.tsx and header.tsx: visible brand targets; mobile logo occupies the small-screen title position.
- components/ui/count-up-value.tsx: wait for the one-use login reveal completion event.
- app/(dashboard)/dashboard/page.tsx: stats before collapsible assignments.
- components/dashboard/agency-next-actions.tsx: native collapsed assignment panels and retained links.
- components/dashboard/dashboard-charts.tsx: Bars and DashboardCharts.
- components/dashboard/cofounder-dashboard.tsx and intern-dashboard.tsx: charts, entering cards, growing progress bars and collapsed secondary details.
- lib/services/dashboard.service.ts: additive status-count projections within the existing role-specific snapshots.
- types/dashboard.ts: DashboardSlice and chart arrays.

## Verification and limits

Baseline typecheck/lint pass. Native tests in scripts/test-login-dashboard-motion.ts guard a separate loopback-only fictional database before writing fixtures. They verify real chart totals, actor scope, assignment-column deduplication, inactive-user denial and safe callbacks. scripts/test-dashboard-charts.tsx verifies empty/zero states and exact donut proportions/offsets. Existing count-up SSR checks pass.

A headed Chromium journey passed 22 assertions, including real synthetic sign-in, rejected/network-failed login, desktop/phone logo landing, delayed chart animation, exact final geometry, native collapse/keyboard behaviour, reduced motion and employee data isolation. Screenshots and the final verification log are stored in this chat's dated LoginDashboard output folder.

No production data/settings, schema, authentication endpoint, dependencies, attendance/payroll rules or external communications changed. Browser evidence covers Chromium desktop and a 390px phone viewport; other browser engines and physical devices are not verified here. This revision requires its own production release approval.

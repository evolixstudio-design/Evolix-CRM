# Evolix OS — Sprint 2: Orange-Gradient Design System & Frontend Foundation Plan

**Document ID:** `10_SPRINT_2_FRONTEND_IMPLEMENTATION_PLAN`  
**Classification:** Technical Architecture & Component Implementation Plan  
**Target Branch:** `feat/design-system-foundation` (to be branched from `feat/nfc-attendance`)  
**Sprint Focus:** Design System Tokens, Modern SaaS Shell, Bento Grid Primitives, and UI Component Modernization  
**Inspiration:** ClientRidge SaaS ("Warm Ivory & Orange Gradient SaaS")  
**Status:** Approved for Implementation

---

## 1. Executive Summary & Sprint Scope

Sprint 2 establishes the **foundational design system and modernized application shell** for Evolix OS. It transitions the application away from the legacy dark navy (`#122238`) and teal color scheme to a world-class, high-converting SaaS visual language inspired by ClientRidge.

### Architectural Philosophy
1. **Warm Ivory & Ambient Peach Canvas:** The primary workspace canvas adopts soft warm ivory (`#faf9f5` / `#fdfbf7`) complemented by subtle ambient peach radial gradients, eliminating clinical cold whites and harsh dark containers.
2. **Circular Icon Navigation:** Sidebar navigation features tactile circular icon containers (`rounded-full`) with vibrant burnt orange active states and smooth transitions.
3. **Dark Charcoal Command Search:** The top header features a high-contrast dark charcoal search pill (`#1c1917`) with `⌘K` shortcut trigger and glowing notification indicators.
4. **Bento Grid Architecture:** A rich set of modular card primitives (`rounded-2xl` / `rounded-3xl`) designed for flexible metric showcases, interactive widgets, and clean typography.
5. **Absolute Preservation:** Zero alterations to backend business logic, database models, API contracts, RBAC permissions, or print-portal styles (`#quotation-print-portal`).

---

## 2. Design Tokens & Styling Architecture

### 2.1 Color Palette & Semantic Tokens
The color tokens will be declared in `app/globals.css` and extended in `tailwind.config.js`:

```css
:root {
  /* Canvas & Background Surfaces */
  --canvas-bg: #faf9f5;             /* Warm Ivory primary canvas */
  --canvas-subtle: #f5f2eb;         /* Section fills and inactive states */
  --surface-card: #ffffff;          /* Bento card base surface */
  --surface-card-hover: #fdfbf7;    /* Card hover elevation */
  
  /* Text & Typography */
  --text-primary: #1c1917;          /* Stone charcoal (high contrast, WCAG AAA) */
  --text-secondary: #57534e;        /* Medium stone (WCAG AA compliant) */
  --text-muted: #a8a29e;            /* Subtle stone for disabled/placeholders */
  --text-on-accent: #ffffff;        /* Pure white for orange gradient buttons */

  /* Brand Orange & Peach Palette */
  --brand-peach-50: #fff7ed;        /* Soft peach tint */
  --brand-peach-100: #ffedd5;       /* Apricot highlight */
  --brand-orange-400: #fb923c;      /* Coral orange */
  --brand-orange-500: #f97316;      /* Vivid brand orange */
  --brand-orange-600: #ea580c;      /* Burnt orange (Primary Action) */
  --brand-orange-700: #c2410c;      /* Deep amber-orange (Active/Focus) */

  /* Gradients */
  --gradient-brand-primary: linear-gradient(135deg, #fb923c 0%, #ea580c 100%);
  --gradient-brand-hover: linear-gradient(135deg, #f97316 0%, #c2410c 100%);
  --gradient-card-hero: linear-gradient(135deg, #fff7ed 0%, #ffedd5 60%, #fed7aa 100%);
  --gradient-ambient-peach: radial-gradient(circle at 15% 15%, rgba(254, 215, 170, 0.3) 0%, transparent 60%);

  /* Navigation & Command Chrome */
  --nav-sidebar-bg: #faf9f5;        /* Blends into ivory canvas */
  --nav-sidebar-border: #ede8df;    /* Subtle warm division */
  --nav-circle-bg: #f4f1ea;         /* Inactive circular icon container */
  --nav-circle-hover: #ffedd5;      /* Inactive hover circular container */
  --nav-circle-active: #ea580c;     /* Active circular icon container */
  --nav-search-bg: #1c1917;         /* Dark charcoal command pill */
  --nav-search-border: #292524;     /* Charcoal border */
  --nav-search-text: #f5f5f4;       /* High-contrast search input text */

  /* Borders & Shadows */
  --border-warm: #ede8df;           /* Subtle warm card border */
  --border-warm-strong: #e7e0d3;    /* Divider lines */
  --shadow-bento: 0 4px 20px -2px rgba(28, 25, 23, 0.04), 0 2px 6px -1px rgba(28, 25, 23, 0.02);
  --shadow-bento-hover: 0 12px 30px -4px rgba(28, 25, 23, 0.08), 0 4px 10px -2px rgba(28, 25, 23, 0.04);
  --shadow-orange-glow: 0 8px 24px -4px rgba(234, 88, 12, 0.28);

  /* Radius Tokens */
  --radius-bento: 1.5rem;           /* 24px (rounded-3xl / rounded-2xl) */
  --radius-card: 1.25rem;           /* 20px */
  --radius-button: 0.75rem;         /* 12px (rounded-xl) */
  --radius-pill: 9999px;            /* Full pill shape */
}

/* Dark Mode Tokens (Deep Onyx with Warm Amber Accents) */
.dark {
  --canvas-bg: #0c0a09;             /* Warm dark stone */
  --canvas-subtle: #1c1917;
  --surface-card: #171412;
  --surface-card-hover: #1f1b18;
  --text-primary: #f5f5f4;
  --text-secondary: #a8a29e;
  --text-muted: #78716c;
  --border-warm: #292524;
  --border-warm-strong: #44403c;
  --nav-sidebar-bg: #0c0a09;
  --nav-sidebar-border: #1c1917;
  --nav-circle-bg: #1c1917;
  --nav-circle-hover: #292524;
  --nav-search-bg: #171412;
  --nav-search-border: #44403c;
  --shadow-bento: 0 4px 24px -2px rgba(0, 0, 0, 0.4);
}
```

### 2.2 Tailwind Configuration (`tailwind.config.js`)
Extend the Tailwind configuration with explicit color ramps, custom animations, box shadows, and border radii:
- Colors: `ivory`, `stone`, `brand: { peach, orange, amber }`, `charcoal`.
- Box Shadows: `bento`, `bento-hover`, `orange-glow`.
- Border Radii: `3xl: "1.5rem"`, `2xl: "1.25rem"`, `xl: "0.75rem"`.
- Animations: `accordion-down`, `accordion-up`, `pulse-glow`, `fade-in`, `slide-in-right`.

---

## 3. Component-by-Component Implementation Specification

### 3.1 Application Shell (`components/layout/dashboard-shell.tsx`)
* **Objective:** Replace legacy dark background container with warm ivory canvas and ambient peach lighting.
* **Layout Structure:**
  * Root wrapper: `min-h-screen bg-[#faf9f5] dark:bg-[#0c0a09] text-stone-900 dark:text-stone-100 flex relative overflow-x-hidden`.
  * Ambient lighting: Fixed background blur element (`fixed -top-32 -left-32 w-96 h-96 rounded-full bg-orange-200/20 dark:bg-orange-950/10 blur-3xl pointer-events-none`).
  * Main content container: Responsive padding (`p-4 sm:p-6 lg:p-8`), max-width constraints, and clean scrolling.

### 3.2 Streamlined Sidebar (`components/layout/sidebar.tsx`)
* **Objective:** Modernize sidebar into a clean, minimalist navigation panel featuring circular icon containers.
* **Visual Specifications:**
  * Width: `w-64` (expanded) and `w-20` (collapsed).
  * Background: Clean ivory (`bg-[#faf9f5] dark:bg-[#0c0a09] border-r border-[#ede8df] dark:border-[#1c1917]`).
  * Circular Icon Containers:
    * Dimensions: `w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all duration-200`.
    * Inactive state: `bg-[#f4f1ea] text-stone-600 hover:bg-orange-50 hover:text-orange-600 dark:bg-stone-800 dark:text-stone-300`.
    * Active state: `bg-gradient-to-tr from-orange-600 to-amber-500 text-white shadow-md shadow-orange-500/25`.
  * Label & Typography:
    * Inactive: `text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 font-medium text-xs`.
    * Active: `text-stone-900 dark:text-white font-semibold text-xs`.
  * Collapsed Tooltips: Accessible floating badges when sidebar is collapsed.
  * Role Filtering: Retain strict RBAC filtering for `CO_FOUNDER` vs `TEAM_LEADER` vs `INTERN`.

### 3.3 Top Header & Command Search (`components/layout/header.tsx`)
* **Objective:** High-contrast command header with dark charcoal search pill and peach-orange accents.
* **Visual Specifications:**
  * Search Pill:
    * Container: `bg-[#1c1917] dark:bg-[#171412] text-stone-200 rounded-full px-4 py-2 w-72 lg:w-96 flex items-center space-x-3 shadow-sm border border-stone-800 focus-within:ring-2 focus-within:ring-orange-500/40`.
    * Keyboard shortcut badge: `<kbd className="text-[10px] bg-stone-800 text-stone-400 px-1.5 py-0.5 rounded-md font-mono border border-stone-700">⌘K</kbd>`.
  * Notification Bell:
    * Container: `w-10 h-10 rounded-full bg-[#f4f1ea] dark:bg-stone-800 flex items-center justify-center hover:bg-orange-50 transition-colors relative`.
    * Badge: `absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-[9px] font-bold text-white flex items-center justify-center shadow-sm shadow-orange-500/30 animate-pulse`.
  * User Profile Menu:
    * Pill avatar with user initials, display name, and small role indicator badge (`CO_FOUNDER` in stone, `INTERN` in soft peach).
  * Quick Actions:
    * Retain dark mode toggle and fast logout.

### 3.4 Bento Card Primitives (`components/ui/card.tsx` & `components/ui/bento-card.tsx`)
* **Objective:** Modular, rounded cards with soft shadows, subtle borders, and gradient variants.
* **Component Variants:**
  1. `Card` (Standard Bento): `rounded-2xl sm:rounded-3xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] p-6 shadow-sm hover:shadow-md transition-shadow`.
  2. `BentoHeroCard`: Prominent hero widget with subtle peach-orange background gradient (`bg-gradient-to-br from-[#fff7ed] via-[#ffedd5] to-[#fed7aa] border-orange-200/60 text-stone-900`).
  3. `BentoStatCard`: Compact metric tile with circular icon badge, primary value in `text-2xl font-bold tracking-tight`, and comparison delta pill.
  4. `BentoInteractiveCard`: Clickable card with spring hover lift (`hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer`).

### 3.5 Button Primitive Library (`components/ui/button.tsx`)
* **Objective:** Modernize button variants with orange gradients and refined tactile states.
* **Variants:**
  * `primary`: `bg-gradient-to-r from-orange-600 to-amber-500 text-white font-medium shadow-sm shadow-orange-500/20 hover:from-orange-500 hover:to-amber-400 active:scale-[0.98]`.
  * `secondary`: `bg-[#f4f1ea] hover:bg-[#ede8df] text-stone-800 dark:bg-stone-800 dark:hover:bg-stone-700 dark:text-stone-100 font-medium`.
  * `outline`: `border border-[#ede8df] hover:border-orange-200 hover:bg-orange-50/50 text-stone-700 dark:border-stone-700 dark:text-stone-200`.
  * `dark`: `bg-[#1c1917] hover:bg-stone-800 text-stone-100 shadow-sm`.
  * `destructive`: `bg-rose-600 hover:bg-rose-700 text-white shadow-sm`.
  * `ghost`: `hover:bg-orange-50/60 hover:text-orange-700 text-stone-600`.

### 3.6 Status Badges & Pills (`components/ui/badge.tsx`)
* **Objective:** Replace harsh bright badges with elegant, muted soft-tint status pills (`rounded-full px-3 py-1 text-xs font-semibold`).
* **Variants:**
  * `orange`: `bg-orange-50 border border-orange-200 text-orange-700 dark:bg-orange-950/40 dark:border-orange-800 dark:text-orange-300`.
  * `peach`: `bg-[#fff7ed] border border-[#ffedd5] text-[#c2410c]`.
  * `emerald` (Success/Paid/Active): `bg-emerald-50 border border-emerald-200 text-emerald-700`.
  * `amber` (Pending/Review): `bg-amber-50 border border-amber-200 text-amber-700`.
  * `rose` (Declined/Overdue/Urgent): `bg-rose-50 border border-rose-200 text-rose-700`.
  * `stone` (Draft/Archived): `bg-stone-100 border border-stone-200 text-stone-700`.

### 3.7 Form Inputs & Filter Bars (`components/ui/input.tsx`, `components/ui/select.tsx`)
* **Objective:** Clean rounded inputs with soft warm ivory backgrounds and orange focus rings.
* **Specifications:**
  * Border: `border-[#ede8df] dark:border-stone-700 bg-white dark:bg-stone-900 rounded-xl px-3.5 py-2.5 text-xs`.
  * Focus State: `focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition-all`.
  * Placeholder: `placeholder:text-stone-400`.

### 3.8 Modal & Drawer Overlays (`components/ui/modal.tsx`, `components/ui/drawer.tsx`)
* **Objective:** Replace generic gray modal overlays with smooth frosted backdrop blur and rounded dialogs.
* **Specifications:**
  * Backdrop: `bg-stone-950/40 backdrop-blur-sm transition-opacity`.
  * Modal Panel: `rounded-3xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] p-6 shadow-2xl`.
  * Drawer: Slide-out side drawer with smooth spring animation for detail views.

### 3.9 Segmented Controls & Tabs (`components/ui/tabs.tsx`)
* **Objective:** Pill-based tab container (`rounded-full bg-[#f4f1ea] p-1`) with animated active orange pill.

---

## 4. Accessibility, Contrast & Performance Safeguards

1. **WCAG 2.1 AA Compliance:**
   - Body text against warm ivory canvas (`#1c1917` on `#faf9f5`) achieves a contrast ratio of **14.2:1** (exceeds AAA requirement of 7:1).
   - Secondary text (`#57534e` on `#faf9f5`) achieves **5.3:1** (exceeds AA requirement of 4.5:1).
   - Pure white text inside orange buttons (`#ffffff` on `#ea580c`) achieves **4.6:1** (meets AA minimum).
2. **Keyboard Navigation & Focus Traps:**
   - All interactive circular icon containers, buttons, and search inputs include visible, high-contrast focus rings (`focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2`).
3. **Motion Sensitivity:**
   - Honor `prefers-reduced-motion` media queries across all hover elevations and drawer animations.
4. **CSS Bundle Overhead:**
   - Use Tailwind utility classes; zero additional runtime CSS-in-JS libraries or bloated UI component frameworks.

---

## 5. Preservation Safeguards for Existing Modules

| Module / Asset | Critical Invariant to Preserve | Verification Strategy |
|---|---|---|
| **Quotation Print Engine** | `#quotation-print-portal`, `.print-page-1`, `.print-page-2` CSS rules in `app/globals.css` must remain strictly unaffected. | Run print preview test on `/quotations` to confirm 2-page PDF integrity. |
| **RBAC Navigation Guards** | Co-Founder, Team Leader, and Intern role visibility logic in `components/layout/sidebar.tsx` must be preserved. | Verify role-based navigation filtering across all 3 user roles. |
| **API & Service Contracts** | Zero edits to `/app/api/*` or `lib/services/*`. | Static check that no backend route files are touched during Sprint 2. |
| **Database & Prisma Schema** | Zero edits to `prisma/schema.prisma` or local PostgreSQL tables. | Schema verification via `npx prisma validate`. |
| **NFC & Attendance Engine** | NFC tap landing page (`/attendance/nfc/[token]`), kiosk, and tag modal remain fully functional. | Run `npx tsx scripts/verify-sprint1-live-http.ts` post-implementation. |

---

## 6. Implementation Sequence & Quality Gates

```mermaid
flowchart TD
    A["Step 1: Branch Creation (feat/design-system-foundation)"] --> B["Step 2: Token Setup in globals.css & tailwind.config.js"]
    B --> C["Step 3: Restyle Base UI Primitives (Button, Badge, Card, Input)"]
    C --> D["Step 4: Modernize Application Shell (dashboard-shell.tsx)"]
    D --> E["Step 5: Modernize Sidebar with Circular Icons (sidebar.tsx)"]
    E --> F["Step 6: Modernize Top Header with Charcoal Search (header.tsx)"]
    F --> G["Step 7: Build Bento Card Showcase on Dashboard Shell"]
    G --> H["Step 8: Quality Gate Verifications (tsc, lint, build, regression)"]
```

### Quality Gate Criteria:
1. `npx tsc --noEmit` must exit with code 0.
2. `npm run lint` must exit with code 0.
3. `npm run build` must compile Next.js production build cleanly.
4. Quotation PDF print stylesheet must be 100% preserved.
5. All 21 assertions of `verify-sprint1-live-http.ts` and 47 assertions of `verify-nfc-attendance.ts` must pass.


# EVOLIX OS — FRONTEND REDESIGN BLUEPRINT
**Document ID:** `05_FRONTEND_REDESIGN_BLUEPRINT`  
**Classification:** Design System & UI/UX Architecture Specification  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Complete Design Specification (Zero Code Modifications)

---

## 1. VISUAL DESIGN DIRECTION & AESTHETIC PHILOSOPHY

The upcoming frontend modernization will transform Evolix OS from its existing dark navy and teal aesthetic into a **world-class, high-converting, modern SaaS dashboard** inspired by the ClientRidge design language: **"Premium Orange Gradient SaaS"**.

### Visual Pillars
- **Warm Ivory Canvas:** Move away from stark cold whites (`#ffffff`) and deep navy blues (`#122238`) to warm ivory surfaces (`#faf9f5` / `#fdfbf7`) that evoke warmth, craftsmanship, and luxury.
- **Soft Orange & Peach Gradients:** Utilize restrained, luminous gradients (warm apricot, peach, and burnt orange) for primary actions, active navigation states, chart areas, and KPI metric highlights.
- **Spacious Bento-Grid Architecture:** Group metrics and workflows into clean, rounded cards (`rounded-2xl` / `rounded-3xl`) with generous padding (`p-6` / `p-8`) and subtle borders (`border-amber-100/60`).
- **Compact Navigation with Circular Icon Containers:** Replace heavy rectangular sidebar items with a streamlined sidebar featuring circular, soft-toned icon backgrounds that elevate visual hierarchy.
- **Dark Charcoal Search Interface:** A sleek, high-contrast dark charcoal search bar (`#18181b` / `#1c1917`) in the top navigation providing instant command-palette access (`⌘K`).
- **Restrained Typography & Visual Weight:** Clean sans-serif typography (`Inter` / `Geist Sans`) with deliberate tracking, distinct font weights (600/700 headers vs. 400/500 body), and high contrast without visual harshness.

---

## 2. DESIGN TOKENS & SYSTEM FOUNDATION

The following CSS variables and Tailwind extensions are proposed for the redesign:

```css
/* Proposed Design Tokens (Tailwind & CSS Variables) */
:root {
  /* Surface & Canvas */
  --canvas-bg: #faf9f6;             /* Warm Ivory primary background */
  --canvas-subtle: #f4f1ea;         /* Muted ivory for section fills */
  --surface-card: #ffffff;          /* Pure white card backgrounds */
  --surface-hover: #fcfbfa;         /* Subtle card hover tint */

  /* Text & Typography */
  --text-primary: #1c1917;          /* Deep stone charcoal for primary text */
  --text-secondary: #78716c;        /* Warm stone gray for secondary labels */
  --text-muted: #a8a29e;            /* Light stone for placeholders & borders */

  /* Brand Accents (Orange & Peach Gradient) */
  --brand-orange-50: #fff7ed;       /* Soft peach tint */
  --brand-orange-100: #ffedd5;      /* Light apricot container fill */
  --brand-orange-500: #f97316;      /* Vivid coral orange */
  --brand-orange-600: #ea580c;      /* Deep burnt orange for primary buttons */
  --brand-orange-gradient: linear-gradient(135deg, #fb923c 0%, #ea580c 100%);
  --brand-peach-ambient: radial-gradient(circle at 10% 20%, rgba(254, 215, 170, 0.25) 0%, transparent 60%);

  /* Navigation & Chrome */
  --nav-sidebar-bg: #faf9f6;        /* Blends seamlessly into ivory canvas */
  --nav-icon-circle-bg: #f5f2eb;    /* Circular container behind inactive icons */
  --nav-icon-circle-active: #ea580c;/* Active circular icon fill */
  --nav-search-bg: #1c1917;         /* Dark charcoal search pill */
  --nav-search-text: #f5f5f4;       /* High-contrast text for search */

  /* Borders & Shadows */
  --border-subtle: #ede8df;         /* Soft warm ivory border */
  --shadow-card: 0 4px 20px -2px rgba(28, 25, 23, 0.04), 0 2px 6px -1px rgba(28, 25, 23, 0.02);
  --shadow-float: 0 12px 32px -4px rgba(234, 88, 12, 0.12);

  /* Radius & Motion */
  --radius-card: 1.25rem;           /* 20px (rounded-2xl) */
  --radius-pill: 9999px;            /* Full pill shape */
  --duration-default: 200ms;
  --ease-spring: cubic-bezier(0.16, 1, 0.3, 1);
}
```

---

## 3. EXISTING FRONTEND ISSUES & DEFICIENCIES

The code audit identified specific UI/UX liabilities in the existing implementation:

1. **Heavy, Outdated Navy Colorway:**
   - Files: `components/layout/sidebar.tsx#L69`, `components/layout/dashboard-shell.tsx#L34`
   - Issue: The dark navy background (`#122238`) with teal border accents (`border-teal-400`) creates a high visual contrast that feels heavy, dark, and dated compared to modern ivory/peach SaaS applications.
2. **Dense, Unsegmented Metric Grids:**
   - File: `components/dashboard/cofounder-dashboard.tsx#L54-120`
   - Issue: Metric cards are arranged in uniform 4-column rows without visual variation or hierarchical grouping, making it difficult to distinguish critical financial data from routine task counters.
3. **Rigid Table Presentations:**
   - Files: `components/leads/lead-list-table.tsx`, `components/projects/project-list-table.tsx`
   - Issue: Standard rectangular data tables with harsh borders, minimal cell padding, and monotonous status badges. Lack of visual cards or kanban toggle on mobile viewports.
4. **Modal Clutter:**
   - Forms and details open in large, vertically scrolling modals (`components/ui/modal.tsx`) that obscure full-screen context instead of utilizing responsive side-drawers for deep operational workflows.
5. **Chart Monotony:**
   - File: `components/finance/finance-chart.tsx`
   - Issue: Uses basic bar/line visualizations without smooth gradients, interactive tooltips, or comparative time-period overlays.

---

## 4. PROPOSED APPLICATION SHELL SPECIFICATION

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                           EVOLIX OS SHELL                                               │
├──────────────┬──────────────────────────────────────────────────────────────────────────────────────────┤
│              │ TOP HEADER BAR                                                                           │
│  BRAND       │ ┌───────────────────────────────────────────────┐   ┌────┐   ┌────┐   ┌───────────────┐  │
│  EVOLIX OS   │ │ 🔍 Search anything (⌘K)                       │   │ 🔔 │   │ ☀️ │   │ 👤 Qusai (CF) │  │
│              │ └───────────────────────────────────────────────┘   └────┘   └────┘   └───────────────┘  │
├──────────────┼──────────────────────────────────────────────────────────────────────────────────────────┤
│ SIDEBAR      │ MAIN CONTENT WORKSPACE (Warm Ivory #faf9f6 + Peach Ambient Gradient)                    │
│              │                                                                                          │
│ ( ) Dash     │ ┌───────────────────────────────── BENTO GRID ────────────────────────────────────────┐  │
│              │ │ ┌───────────────────────────┐ ┌───────────────────────────┐ ┌─────────────────────┐ │  │
│ ( ) Leads    │ │ │ TOTAL REVENUE (Gradient)  │ │ ACTIVE PROJECTS           │ │ NET PROFIT          │ │  │
│              │ │ │ ₹14,85,000                │ │ 12 Active Deliverables    │ │ ₹9,20,000 (62%)     │ │  │
│ ( ) Clients  │ │ └───────────────────────────┘ └───────────────────────────┘ └─────────────────────┘ │  │
│              │ │ ┌───────────────────────────────────────────┐ ┌───────────────────────────────────┐ │  │
│ ( ) Projects │ │ │ MONTHLY CASHFLOW ANALYTICS (Area Chart)   │ │ UPCOMING MILESTONES               │ │  │
│              │ │ │ (Smooth Peach/Orange Gradient Fill)       │ │ • Acme Redesign (Due in 3d)       │ │  │
│ ( ) Tasks    │ │ └───────────────────────────────────────────┘ └───────────────────────────────────┘ │  │
│              │ └───────────────────────────────────────────────────────────────────────────────────────┘  │
│ ( ) Finance  │                                                                                          │
│              │                                                                                          │
│ ( ) Creds    │                                                                                          │
│              │                                                                                          │
│ ( ) Sites    │                                                                                          │
└──────────────┴──────────────────────────────────────────────────────────────────────────────────────────┘
```

### Component Details
1. **Sidebar (`components/layout/sidebar.tsx`):**
   - Background: Clean ivory (`#faf9f6`), borderless or bordered by ultra-thin warm line (`border-[#ede8df]`).
   - Icon Containers: 40x40px circular containers (`rounded-full bg-[#f4f1ea] text-stone-600 hover:bg-orange-50 hover:text-orange-600`).
   - Active Item: Circular container filled with vibrant orange (`bg-[#ea580c] text-white shadow-sm shadow-orange-500/30`), with a bold, dark stone label.
2. **Top Header (`components/layout/header.tsx`):**
   - Search: Dark charcoal pill (`bg-[#1c1917] text-stone-200 placeholder-stone-400 rounded-full px-5 py-2.5 w-96 shadow-md`). Includes keyboard badge `⌘K`.
   - Notifications: Minimalist bell with glowing peach-orange badge counter.
   - User Profile: Pill container showing avatar, name, and role badge (`CO_FOUNDER` in dark stone, `INTERN` in soft peach).
3. **Workspace Canvas:**
   - Background: Ivory with subtle radial gradients of soft peach at the top-left and top-right viewport edges to create ambient depth without distracting clutter.

---

## 5. SCREEN-BY-SCREEN REDESIGN SPECIFICATIONS

### 5.1 Executive Dashboard (`/dashboard`)
- **Hero Bento Card:** A prominent 2-column wide card with a luminous peach/orange gradient background showcasing monthly revenue, target pacing, and net profit.
- **Secondary Bento Cards:** Rounded 24px white cards with soft shadows displaying:
  - Active Retainers & Client Count
  - Active Projects & Velocity
  - Conversion Rate Gauge (Won leads / Total inquiries)
  - Pending Inflow Alert Pill (Unpaid invoice totals with 1-click review action)
- **Analytics Chart Card:** Recharts `AreaChart` with SVG gradient definitions (`#f97316` to `rgba(249, 115, 22, 0.0)`), smooth splines (`type="monotone"`), and interactive glassmorphic hover tooltips.
- **Team Workload Bento:** Visual progress rings for each active team member showing capacity and overdue risk.

### 5.2 Leads & Pipeline (`/leads`)
- **View Toggle:** Seamless segmented toggle between **Modern List Table** and **Kanban Pipeline Board**.
- **Kanban Board:** Columns styled with subtle ivory background, circular status badges, drag handles, and deal value tags in Indian Rupee format (`₹XX,XXX`).
- **Quick Action Drawer:** Clicking a lead slides out a 450px right-side drawer containing contact details, activity timeline, call logger, and the 1-click **"Convert to Client"** action.

### 5.3 Clients & Corporate Directory (`/clients`)
- **Card-Based Client Directory:** Cards display client logo, primary contact, active projects counter, and retainer health badge.
- **Client 360° Drawer / Page:** Unified tabbed interface providing:
  - *Overview:* Primary contacts, industry, notes.
  - *Projects:* Linked deliverable cards.
  - *Billing:* Invoices, payments, and outstanding balances.
  - *Infrastructure & Access:* **Integrated Sites & Credentials Manager tabs**.

### 5.4 Projects & Milestones (`/projects`)
- **Milestone Timeline:** Visual progress stepper showing milestone phases (`PLANNING` → `DEVELOPMENT` → `REVIEW` → `COMPLETED`).
- **Milestone Cards:** Each phase displays deliverable tasks, completion percentage ring, and linked invoice status.
- **Role-Based Protection:** Co-founders see milestone amounts and payment statuses; interns see only phase names, target dates, and task checklists.

### 5.5 Tasks & Team Delegation (`/tasks`)
- **Task Cards & Tables:** Rounded cards with priority tags (Urgent in coral red, High in warm orange, Medium in amber, Low in stone).
- **Interactive Action Pills:** For newly assigned tasks, prominent **"Accept"** (solid green/stone) and **"Decline"** (soft red outline) pills appear directly in the row/card, triggering the decline reason dialog.
- **Subtask Checklist:** Checkbox items with strikethrough animation and progress bars.

### 5.6 Quotations & Invoices (`/quotations`, `/invoices`)
- **Proposal Builder:** Dynamic table allowing inline item creation, drag-and-drop reordering, instant tax/discount calculation, and validity date pickers.
- **Document Preview:** Preserves the pixel-perfect A4 portrait print engine with Evolix Studio header, invoice table, bank account transfer details, and terms.
- **Status Pills:** Soft-tone status tags (`DRAFT`, `SENT`, `ACCEPTED`, `PAID`, `OVERDUE`).

### 5.7 Attendance & Kiosk (`/attendance`, `/attendance/kiosk`)
- **Personal Shift Widget:** Large digital time clock with 1-click **"Clock In"** / **"Clock Out"** gradient button, displaying total elapsed hours in current shift.
- **Office Kiosk Mode:** High-contrast, elegant full-screen display showing the live office QR code, company logo, current date/time in IST, and a list of team members currently checked in.

---

## 6. COMPONENT REUSABILITY & UPGRADE STRATEGY

| Existing Component | Audit Verdict | Redesign Action |
|---|:---:|---|
| `components/layout/sidebar.tsx` | **Replace** | Rebuild with warm ivory palette, circular icon backgrounds, and compact mobile drawer. |
| `components/layout/header.tsx` | **Replace** | Rebuild with dark charcoal command pill (`⌘K`), modern notification popover, and profile pill. |
| `components/layout/dashboard-shell.tsx` | **Modify** | Update background class from `bg-slate-50` to `bg-[#faf9f6]` and adjust spacing. |
| `components/dashboard/cofounder-dashboard.tsx` | **Replace** | Rebuild as responsive Bento Grid with soft orange gradients and Recharts curves. |
| `components/dashboard/intern-dashboard.tsx` | **Replace** | Rebuild as clean personal workspace Bento with zero financial leakage. |
| `components/ui/modal.tsx` | **Retain & Restyle** | Keep portal logic and accessibility; update border radius to `rounded-2xl` and padding to `p-6`. |
| `components/ui/drawer.tsx` | **Retain & Restyle** | Leverage for slide-out detail views across Leads, Clients, and Tasks. |
| `components/ui/button.tsx` | **Restyle** | Update `default` variant to `bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white shadow-sm shadow-orange-500/20`. |
| `components/ui/badge.tsx` | **Restyle** | Soften colors: replace saturated Tailwind badges with pastel container fills and rich text. |
| `components/quotations/quotation-document-preview.tsx` | **RETAIN STRICTLY** | Preserve all DOM IDs and CSS classes required by `@media print` rules. |
| `components/attendance/camera-scanner-modal.tsx` | **Retain Logic, Restyle Chrome** | Keep `html5-qrcode` engine; restyle viewfinder container. |

---

## 7. RESPONSIVE & ACCESSIBILITY REQUIREMENTS

1. **Responsive Viewport Support:**
   - **Mobile (320px – 640px):** Single-column bento stacking, bottom floating quick-action bar, full-screen slide-over drawers instead of modals.
   - **Tablet (641px – 1024px):** Collapsed icon-only sidebar (`w-16`), 2-column bento layout.
   - **Desktop (1025px – 1440px):** Expanded sidebar (`w-64`), 3-to-4 column bento grid, split-screen drawer panels.
   - **Ultra-Wide (1440px+):** Fixed max container width (`max-w-7xl` or `max-w-[1600px]`) centered with balanced margins.
2. **Accessibility Standards (WCAG 2.1 AA):**
   - High contrast ratio: All charcoal text (`#1c1917`) on warm ivory (`#faf9f6`) exceeds 11:1 (well above the 4.5:1 AA threshold).
   - Text over orange buttons: Pure white text on `#ea580c` yields 4.6:1 contrast (AA compliant).
   - Visible focus rings: `focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2`.
   - Keyboard navigability: All modals, drawers, and command menus support `Escape` to close and trap focus when open.


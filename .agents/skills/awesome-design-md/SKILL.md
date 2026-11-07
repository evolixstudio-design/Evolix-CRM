---
name: awesome-design-md
description: >-
  Curated collection of 84 production DESIGN.md specifications extracted from world-class tech companies and developer platforms (Linear, Stripe, Vercel, Supabase, Apple, Raycast, Notion, OpenAI, Figma, Resend, etc.).
  Use when designing, building, styling, or reviewing UI components, landing pages, dashboards, or design systems, or when asked to adopt a specific brand's aesthetic, color tokens, typography, borders, shadows, or component design patterns.
---

# Awesome DESIGN.md — Production Design Systems

This skill gives Antigravity direct access to 84 comprehensive `DESIGN.md` design system specifications extracted from top-tier tech companies, developer tools, and design-led products.

## Overview

Each entry under `./design-md/<brand>/DESIGN.md` contains a complete breakdown of:
- **Color Palette:** Canvas, background surfaces (`surface-1`, `surface-2`), hairline borders, brand accents, and semantic text colors (`ink`, `ink-muted`, `ink-subtle`).
- **Typography Hierarchy:** Font families, display/headline/body scales, font weights, and letter-spacing (e.g. negative tracking for modern high-end headings).
- **Borders, Radii & Hairlines:** Specific radius scales (e.g., `8px`, `12px`, `24px`) and hairline border styles.
- **Shadows, Glows & Elevation:** Diffused multi-layer elevation, ambient glows, and dark mode contrast cards.
- **Component Patterns:** High-fidelity layouts for hero sections, data tables, metric stat cards, navigation bars, modal dialogs, and button states.

---

## Catalog of 84 Available Design Systems

All specifications are stored in `./design-md/<brand>/DESIGN.md`:

| Category | Available Brands |
| :--- | :--- |
| **Developer & AI Tools** | `linear.app`, `vercel`, `supabase`, `cursor`, `raycast`, `resend`, `posthog`, `warp`, `replicate`, `claude`, `openai`, `cohere`, `clickhouse`, `mintlify`, `ollama`, `opencode.ai`, `together.ai` |
| **Fintech, Payments & Crypto** | `stripe`, `mercury`, `revolut`, `wise`, `coinbase`, `binance`, `kraken`, `mastercard`, `1win` |
| **Design, Workspace & Productivity** | `figma`, `notion`, `framer`, `webflow`, `slack`, `airtable`, `cal`, `intercom`, `sanity`, `zapier`, `clay`, `jobright`, `composio` |
| **Tech Giants & Consumer Brands** | `apple`, `airbnb`, `spotify`, `uber`, `shopify`, `tesla`, `spacex`, `starbucks`, `nike`, `dell-1996`, `hp`, `ibm`, `meta`, `oracle`, `sap`, `vodafone` |
| **Automotive & Hardware** | `ferrari`, `bugatti`, `lamborghini`, `bmw`, `bmw-m`, `dji`, `playstation`, `nintendo-2001`, `renault`, `oura` |
| **Media & Publishing** | `theverge`, `wired`, `aljazeera`, `pinterest` |

---

## How to Use in Coding Tasks

When generating or refactoring UI components in React, Next.js, and Tailwind CSS:

1. **Locate the Target System:**
   - If the user specifies a style (e.g., *"give this dashboard a Linear dark aesthetic"*, *"style our pricing cards like Stripe"*, *"use Vercel clean monochrome"*), read the corresponding file:
     `./design-md/<brand>/DESIGN.md`
   - If general modern design is requested without a specific brand, default to `linear.app`, `resend`, or `vercel` for high-craft developer aesthetics.

2. **Extract Design Tokens:**
   - Read the exact hex codes, contrast levels, and border styles from the `DESIGN.md`.
   - Convert tokens into Tailwind CSS classes or CSS variables (e.g., `#010102` for ultra-dark canvas, `border-[#23252a]` for subtle hairlines, `#5e6ad2` for Linear lavender accent).

3. **Implement Consistent Component Architecture:**
   - **Contrast & Hierarchy:** Maintain strict readability and WCAG AA contrast for text layers (`ink` vs `ink-muted`).
   - **Surface Layering:** Nest surface colors (`canvas` -> `surface-1` -> `surface-2`) instead of flat grey boxes.
   - **Interactive States:** Apply the exact hover, active, and focus rings defined in the design spec.

# Evolix OS Development & Workflow Rules

## 1. Workflow & Response Protocol

1. **Detailed Post-Task Reporting (Mandatory):**
   - For every user prompt and task performed, once all actions, code edits, analyses, or verifications are completed, the assistant MUST provide a comprehensive, structured, and detailed report at the very end of the response.
   - The report must detail:
     - **Objectives Addressed:** Summary of what was requested.
     - **Exact Changes Made:** Specific files created, modified, or verified with exact file links and symbol references.
     - **Technical Implementation Details:** Key logic, schema updates, edge-case handlings, and architectural adherence.
     - **Verification & Test Results:** Commands run (e.g., `npx tsc --noEmit`, `npm run lint`, test scripts), exit codes, and output summaries.
     - **Current State & Next Steps:** Status of the branch/working tree, remaining tasks or blockers, and readiness for subsequent milestones.

2. **Core Operational Constraints:**
   - Always verify and test changes (`npx tsc --noEmit`, `npm run lint`) before concluding a task.
   - Maintain Git branch isolation (e.g., feature/sprint branches) and never mutate production data or configuration.
   - Keep external systems (e.g., WhatsGateway, Exotel, Meta Cloud API) decoupled and isolated.
   - Strictly protect financial data and role-based access control (Founder/Co-Founder vs. Intern/Employee).

---

## 2. Persistent Multi-Agent Engineering Workflow

Every engineering task must systematically transition through the seven lifecycle stages:

```
[1. UNDERSTAND] ──► [2. PLAN] ──► [3. SECURITY CHECK] ──► [4. IMPLEMENT] ──► [5. TEST] ──► [6. REVIEW] ──► [7. DOCUMENT]
```

### Stage 1: UNDERSTAND
- Read and inspect existing code, schemas, and callers before proposing modifications.
- Check baseline test/typecheck status to understand preexisting state.
- Delegate to Antigravity `research` subagent for broad multi-file or dependency investigations.

### Stage 2: PLAN
- Leverage **ECC Plan Canvas** (`ecc-plan-canvas` and `ecc-context-and-decisions`).
- Formulate explicit, minimal changes adhering to the decision ladder:
  1. *Does it need to exist?* Skip unrequested features (YAGNI).
  2. *Already in codebase?* Reuse existing components, services, database utilities.
  3. *Native platform feature?* Prefer native Web API / Next.js capabilities.
  4. *Zero new dependencies:* Never install npm packages for tasks solvable with native APIs.

### Stage 3: SECURITY CHECK
- Consult the **Cloudflare Security Audit Skill** (`security-audit` skill).
- Enforce strict validation:
  - Input parsing at trust boundaries via Zod schemas.
  - Zero-Plaintext Secret Policy: Raw passwords, API secrets, and tokens are prohibited in DB/code.
  - SSRF Protection: All outgoing webhook or URL fetches must pass SSRF IP/DNS guards.
  - RBAC Enforcement: Strict `requireCoFounder()` vs `requireIntern()` authorization gates.

### Stage 4: IMPLEMENT
- Apply **Ponytail Pragmatism (Lazy Senior Dev Mode)**:
  - The cleanest, minimum implementation that completely solves the problem.
  - No speculative flexibility, no multi-level indirection.
  - Label intentional shortcuts: `shortcut: <the limit>, <when to upgrade>`.

### Stage 5: TEST
- Execute end-to-end typecheck and linting: `npx tsc --noEmit` and `npm run lint`.
- For database or schema changes: `npx prisma validate`.
- Verify API contracts and client exception resilience against live regression suites.

### Stage 6: REVIEW
- Run **Ponytail Review** (`ponytail-review`): Ensure no redundant abstractions or performance bloat.
- Run **ECC Verification Loop** (`ecc-verification-loop`): Verify regression safety across connected pages.

### Stage 7: DOCUMENT
- Maintain documentation integrity in `docs/` and `AGENTS.md`.
- Conclude every turn with the mandatory structured post-task report.

---

## 3. Engineering Philosophy & Ponytail Pragmatism (Lazy Senior Dev Mode)

The best code is the code that was never written. Solve the whole problem with the least new code without sacrificing robustness, security, or accessibility.

1. **Before Writing Code:**
   - Understand the task and the connected callers, tests, fixtures, and configs.
   - Stop at the first rung of the decision ladder:
     1. *Does it need to exist?* Skip unrequested features, options, and speculative flexibility (YAGNI).
     2. *Already in this codebase?* Reuse existing components, services, database utilities, and helpers.
     3. *Standard library / platform feature?* Prefer native platform capabilities over extra abstraction.
     4. *Installed dependency?* Never install a new npm package for a task solvable with existing packages or native APIs.
     5. *Can it be one clear line?* Keep it concise and readable.
     6. *Otherwise:* The minimum, cleanest implementation that completely solves the problem.

2. **Non-Negotiables (Never Cut):**
   - Validation at trust boundaries and Zod schemas.
   - Error handling that prevents data loss or unhandled rejections.
   - Security, authentication, session integrity, and RBAC guards.
   - Accessibility (WCAG contrast, touch targets, screen reader tags).
   - Mandatory post-task reporting protocol specified in Section 1.

3. **Technical Debt & Shortcuts:**
   - If a deliberate shortcut or temporary compromise is made, label it explicitly: `shortcut: <the limit>, <when to upgrade>`.

---

## 4. Installed Tooling & Specialist Agent Profiles

1. **Everything Claude Code (ECC):**
   - Location: `.agents/skills/ecc-*` (14 targeted modular skills: `ecc-plan-canvas`, `ecc-backend-patterns`, `ecc-api-design`, `ecc-frontend-patterns`, `ecc-nextjs-turbopack`, `ecc-security-review`, `ecc-tdd-workflow`, etc.).
   - Activation: Activated dynamically for architecture, design, and verification tasks.

2. **Cloudflare Security Audit Skill:**
   - Location: `.agents/skills/security-audit/` (includes protocols for auth, RBAC, API security, secrets management, and cloud deployment).
   - Activation: Triggered during security reviews and whenever auth, webhook, or credential logic is touched.

3. **Ponytail:**
   - Location: `.agents/skills/ponytail/` (includes `ponytail-audit`, `ponytail-review`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`).
   - Activation: Code simplification and maintainability reviews.

4. **Ruflo:**
   - Evaluation Status: Evaluated (v3.72.2). Isolated from project root to prevent Windows hook conflicts, port collisions, and memory daemon overlaps with Antigravity native tooling. Native Antigravity subagents (`research`, `self`) are prioritized for orchestration.

---

## 5. Sprint 11.2 — Smart NFC, Paid Breaks, Lunch & Overtime Architecture

1. **Tag Topology & Hardware Standards:**
   - **Desk Tag:** `CHECK_IN_ONLY`, personal desk check-in before 10 PM IST; overtime trigger after 10 PM IST. Single-user bound.
   - **Shared Exit Door:** `CHECK_OUT_ONLY`, office exit door. Closes open intervals, aggregates regular/break/lunch/overtime minutes, sets `CHECKED_OUT`.
   - **Shared Lunch Tag:** `LUNCH_TOGGLE`, cafeteria. 60-minute paid daily lunch allowance. Tap-to-start / tap-to-end; resumes `WORKING`.
   - **Shared Break Tag:** `BREAK_TOGGLE`, pantry/break room. 30-minute cumulative daily allowance. Preserves unused minutes; flags overages for review.
   - **Hardware Format:** Plain NDEF Text (opaque UUID token) to prevent Android OS Chrome auto-launch redirects.

2. **Attendance & Overtime Ledgers:**
   - **Ledger A (Attendance Shortfall):** Tracks unworked hours against the standard working day baseline.
   - **Ledger B (Overtime Entries):** Tracks post-10 PM verified extra work sessions initiated via desk tags.
   - **Ledger C (Backlog Adjustments):** Enables founders to offset Ledger A shortfalls using approved Ledger B overtime hours to protect against unjustified salary deductions.

3. **Payroll Engine Integration:**
   - All monetary calculations execute with `Prisma.Decimal` and banker's rounding (`roundDecimal`). Zero IEEE-754 floating point arithmetic.
   - Payslips account for gross earnings, overtime pay, lunch/break minutes, backlog adjustment credits, and statutory deductions (PF, PT, TDS).





# Evolix OS Development & Workflow Rules

## Workflow & Response Protocol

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
   - Keep external systems (e.g., WhatsGateway) decoupled and isolated.
   - Strictly protect financial data and role-based access control.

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



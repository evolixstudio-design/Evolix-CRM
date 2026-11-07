# Evolix OS — Agent Setup & Tooling Configuration

## 1. Installed Specialized Development Tools

### 1.1 Everything Claude Code (ECC)
- **Upstream Repository:** `affaan-m/ECC` (Everything Claude Code)
- **Installed Location:** `.agents/skills/ecc-*`
- **Installation Method:** Antigravity adapter installation with namespaced modular skills.
- **Capabilities Configured:**
  - `ecc-plan-canvas`: Project planning & architectural roadmapping
  - `ecc-context-and-decisions`: Design trade-off & decision logging
  - `ecc-backend-patterns`: Node.js, Next.js route handlers, Prisma best practices
  - `ecc-api-design`: REST API contracts & pagination patterns
  - `ecc-coding-standards`: Strict TypeScript conventions
  - `ecc-frontend-patterns`: React 18 & Tailwind design consistency
  - `ecc-nextjs-turbopack`: Next.js 14 App Router performance
  - `ecc-change-impact`: Blast radius analysis for multi-file edits
  - `ecc-verification-loop`: Automated quality gates & regression checks
  - `ecc-security-review`: Trust boundary & input validation auditing
  - `ecc-tdd-workflow`: Test-driven development workflows
  - `ecc-module-regression`: Regression suites across connected domains
  - `ecc-e2e-testing`: End-to-end integration testing
  - `ecc-docs-governance`: Audit & documentation maintenance
- **Health Check:** Verified and active in `.agents/skills/`.

---

### 1.2 Cloudflare Security Audit Skill
- **Upstream Repository:** `cloudflare/security-audit-skill`
- **Installed Location:** `.agents/skills/security-audit/`
- **Installation Method:** Antigravity Skills CLI compatible installation.
- **Capabilities Configured:**
  - Authentication and session validation audits
  - Role-based access control (RBAC) integrity
  - API endpoint security & input boundary validation
  - Webhook HMAC signature verification (Meta WhatsApp)
  - SSRF protection auditing & IP filtering
  - Zero-plaintext secrets and vault pointer verification
  - Cloud deployment & serverless runtime isolation
- **Health Check:** Verified and active with full reference manuals (`AI-AND-LLM.md`, `ATTACK-CLASSES.md`, `WEB-PROTOCOL-AND-AUTH.md`, `CLOUD-AND-DEPLOYMENT.md`).

---

### 1.3 Ponytail (Lazy Senior Dev Mode)
- **Upstream Repository:** `DietrichGebert/ponytail`
- **Installed Location:** `.agents/skills/ponytail/`
- **Installation Method:** Native Antigravity skill bundle.
- **Capabilities Configured:**
  - `ponytail`: Pragmatic, minimal implementation mode (YAGNI, standard library preference, zero redundant npm packages).
  - `ponytail-audit`: Whole-codebase quality, dead code, and bloat audit.
  - `ponytail-review`: Pre-commit / post-implementation diff review.
  - `ponytail-debt`: Technical debt ledger tracking `shortcut:` markers.
  - `ponytail-gain`: Measured code and complexity savings.
- **Health Check:** Verified and active.

---

### 1.4 Ruflo (Multi-Agent Orchestration Evaluation)
- **Upstream Repository:** `ruvnet/ruflo` (Evaluated package v3.72.2)
- **Compatibility Assessment:**
  - **Tool Conflict Evaluation:** Full CLI `ruflo init` creates `.claude/` hooks, memory daemons, and background port listeners that directly collide with Antigravity native hooks, memory systems, and Windows port bindings.
  - **Selected Approach:** Isolated evaluation without injecting conflicting background daemons into the Evolix OS root directory.
  - **Orchestration Strategy:** Antigravity native subagents (`self`, `research`) and multi-stage workflow defined in `AGENTS.md` are prioritized. Ruflo's multi-agent swarm patterns are reflected in the modular skill separation without runtime conflicts.
- **Health Check:** Safely isolated per security and stability requirements.

---

## 2. Activation & Usage Guidelines

- **General Coding & Refactoring:** Default to **Ponytail Pragmatism** (`UNDERSTAND -> PLAN -> IMPLEMENT`). Write the minimum clean code that completely solves the requirement.
- **Security-Sensitive Changes:** Trigger **Cloudflare Security Audit** before modifying auth, session, webhooks, or credential handling.
- **Architectural & Complex Changes:** Use **ECC Plan Canvas** to outline blast radius and verify regression safety across callers.


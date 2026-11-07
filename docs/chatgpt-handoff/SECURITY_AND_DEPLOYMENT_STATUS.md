# Evolix OS — Security & Deployment Status Report

## 1. Critical Security Notice: Git History Credentials

> [!CAUTION]
> **UNRESOLVED CRITICAL SECURITY ISSUE IN GIT HISTORY**
> Historical commits in the repository (`5b17ac4fa` and `629d2fd1` committed in August 2026) contain tracked `.env` and `.env.local` files, as well as `.whatsapp_auth/creds.json`.
> - **Current Working Tree:** Safe. `.gitignore` strictly ignores `.env*`, `.whatsapp_auth/**`, and credentials.
> - **Git History:** The legacy commits still contain historical credentials in git commit objects.
> - **Operational Directive:**
>   - Do NOT push, publish, or synchronize this repository to public or untrusted remotes.
>   - Do NOT force-push or execute history rewriting tools (e.g. `git filter-repo`, BFG Repo-Cleaner) without a separately approved and scheduled migration protocol to avoid disrupting active development branches.
>   - Ensure all third-party API credentials committed historically (e.g., legacy database URLs, old auth secrets) are rotated in production.

---

## 2. Security Controls & Protections Active

1. **Zero-Plaintext Credential Vault:**
   - The `/credentials` registry strictly forbids plaintext passwords and API keys.
   - Enforced by dual-layer Zod regular expression filters on both frontend and backend.
2. **SSRF Guard:**
   - Outgoing HTTP fetches to user-supplied endpoints pass through `lib/utils/ssrf-guard.ts`.
   - Blocks private subnets (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8) and cloud metadata services (`169.254.169.254`).
3. **Role-Based Access Control (RBAC):**
   - Strictly enforced at both Route Handler API layer and React Server / Client layer.
   - Co-Founders have full access; Employees have scoped client/task access; Interns are restricted from all financial data, quotations, invoices, and credentials.
4. **Session Integrity:**
   - HTTP-only encrypted session cookies with expiration checks.
   - Unauthenticated API calls return HTTP 401; unauthorized role access returns HTTP 403.
5. **Database Protection:**
   - Database operations run via Prisma ORM parameterized queries, preventing SQL injection.
   - Destructive DDL actions are blocked in normal application runtime.

---

## 3. Production Deployment Status
- **Production URL:** `https://crm.evolix-studio.in` (Custom domain on Vercel).
- **Vercel Project:** `evolix-studio/evolix-crm`.
- **Region Placement:** Edge functions and serverless compute colocated in `sin1` (Singapore) to ensure ultra-low latency with Neon PostgreSQL (`aws-ap-southeast-1`).
- **Database Status:** Healthy. Active branch `main` on project `orange-haze-00538224` (PostgreSQL 18).
- **Build & Verification Status:** Clean builds passing with zero TypeScript errors and zero ESLint errors.


# EVOLIX OS — DEPLOYMENT & SECURITY AUDIT
**Document ID:** `04_DEPLOYMENT_AND_SECURITY_AUDIT`  
**Classification:** DevOps, Infrastructure & Cyber Security Audit  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Complete Audit Report

---

## 1. INFRASTRUCTURE & DEPLOYMENT TOPOLOGY

Evolix OS utilizes a modern serverless deployment topology. The diagram below illustrates the hosting boundaries and service integrations verified through repository evidence:

```mermaid
flowchart TB
    subgraph Internet["Public Internet"]
        Users["Evolix Team & Interns (Browser / Mobile)"]
        CronTrigger["Scheduled Job Worker / External Cron"]
    end

    subgraph HostingPlatform["Netlify Cloud Platform (netlify.toml)"]
        CDN["Netlify Edge CDN (Global Cache & SSL Termination)"]
        NextServerless["Netlify Next.js Serverless Functions (Node.js 18)"]
        StaticAssets["Static Asset Storage (.next/static, public/logo.jpg)"]
    end

    subgraph DatabaseCloud["Neon Serverless PostgreSQL (.neon)"]
        NeonProxy["Neon Connection Pooler (PgBouncer)"]
        PostgresEngine[("PostgreSQL 16 Instance\n(Project: orange-haze-00538224)\n(Org: org-holy-moon-81405806)")]
    end

    subgraph PersistentDaemon["Standalone Daemon (scripts/whatsapp-gateway.ts)"]
        BaileysSocket["Baileys Multi-Device Engine (Port 8085)"]
        WhatsAppAuth[".whatsapp_auth/ Session Files"]
        WhatsAppServer["WhatsApp Multi-Device Servers"]
    end

    Users -->|HTTPS (TLS 1.3)| CDN
    CronTrigger -->|HTTP GET /api/attendance/auto-checkout| CDN
    CDN --> NextServerless
    CDN --> StaticAssets
    NextServerless -->|Pooled Connection / TLS| NeonProxy
    NeonProxy --> PostgresEngine
    NextServerless -.->|HTTP localhost:8085 / Webhook| BaileysSocket
    BaileysSocket <-->|Encrypted Noise Socket| WhatsAppServer
```

### Verified Infrastructure Evidence

| Component | Provider / Configuration | Repository Evidence | Notes |
|---|---|---|---|
| **Frontend & API Hosting** | Netlify | `netlify.toml#L1-9` | Uses `@netlify/plugin-nextjs`, `NODE_VERSION = "18"`, build command: `npx prisma generate && npm run build`. |
| **Database Engine** | PostgreSQL 16 (Serverless) | `prisma/schema.prisma#L6` | Configured for PostgreSQL dialect. |
| **Database Host** | Neon Cloud | `.neon#L1-4` | Org ID: `org-holy-moon-81405806`, Project ID: `orange-haze-00538224`. |
| **Edge Interceptor** | Next.js Edge / Node Middleware | `middleware.ts#L1-160` | Evaluates JWT session cookie on every request matcher. |
| **Static Storage** | Local Next.js Public Directory | `public/` | Logos and static branding stored on disk. |
| **WhatsApp Daemon** | Custom Baileys Process | `scripts/whatsapp-gateway.ts#L1-60` | Listens on port 8085; requires persistent Node.js process (incompatible with pure serverless). |

---

## 2. ENVIRONMENT VARIABLE CATALOG

The following environment variables were identified across application code, `.env.example`, and configuration scripts.

> **CRITICAL SECURITY NOTE:** All secret values have been redacted (`[REDACTED]`). Never commit or output actual credentials.

| Variable Name | Purpose | Sensitivity Level | Default in Code / Example | Production Requirement |
|---|---|:---:|---|---|
| `DATABASE_URL` | PostgreSQL connection string with pooling parameters. | **CRITICAL** | `postgresql://postgres:[REDACTED]@localhost:5432/evolix_os?schema=public` | **Mandatory** (Neon pooled connection string) |
| `AUTH_SECRET` | Secret key used to sign and verify session JWTs (HS256). | **CRITICAL** | `"evolix-os-super-secret-development-key-32-chars"` | **Mandatory** (Must be >= 32 cryptographically random chars) |
| `NEXTAUTH_SECRET` | Legacy NextAuth compatibility variable. | **HIGH** | Same as `AUTH_SECRET` | Optional (Not consumed by active jose auth) |
| `NEXTAUTH_URL` | Application root URL. | **LOW** | `"http://localhost:3000"` | Optional in App Router |
| `NODE_ENV` | Application environment state (`development` vs `production`). | **LOW** | `"development"` | **Mandatory** (`production`) |
| `COOKIE_SECURE` | Flag to force `Secure` attribute on cookies (`"true"`). | **MEDIUM** | Falsy / unset | **Mandatory** (`"true"` on HTTPS production) |
| `CRON_SECRET` | Bearer token authenticating internal cron requests. | **HIGH** | Unset | **Mandatory** (Secures `/api/attendance/auto-checkout`) |
| `WHATSAPP_GATEWAY_PORT` | Port for the standalone Baileys WhatsApp process. | **LOW** | `8085` | Optional (defaults to 8085) |
| `EVOLUTION_GO_SENDER_NUMBER` | Default sender phone number for agency messages. | **LOW** | `"+91 75660 35253"` | Optional |

---

## 3. AUTHENTICATION & RBAC PERMISSION MATRIX

### Authentication Details
- **Token Delivery:** JWT stored in an HTTP-only cookie (`evolix_session`).
- **Signature Algorithm:** HMAC-SHA256 (`HS256`) via `jose` library.
- **Session Duration:** 7 days (`7d` expiration).
- **Password Security:** Salted and hashed using `bcryptjs` with 10 salt rounds (`bcrypt.hash(password, 10)`).
- **User Validation:** On sensitive queries, `getCurrentUser()` reads the database to confirm `isActive: true` and resolves the latest assigned role.

### Verified Role-Based Access Control (RBAC) Matrix

| Resource / Action | Co-Founder (`CO_FOUNDER`) | Employee (`EMPLOYEE`) | Intern (`INTERN`) | Verification Mechanism |
|---|:---:|:---:|:---:|---|
| **Access `/dashboard`** | ✅ Executive View | ❌ Forbidden (Bug) | ✅ Workspace View | Handled in `dashboard.service.ts` |
| **Access `/finance`** | ✅ Full Access | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Query Financial Summary** | ✅ Full Metrics | ❌ 403 Forbidden | ❌ 403 Forbidden | `requireCoFounder` in `finance.service.ts` |
| **Record Client Payment** | ✅ Full Access | ❌ 403 Forbidden | ❌ 403 Forbidden | `requireCoFounder` in `finance.service.ts` |
| **Record Business Expense** | ✅ Full Access | ❌ 403 Forbidden | ❌ 403 Forbidden | `requireCoFounder` in `finance.service.ts` |
| **Access `/invoices`** | ✅ Full Access | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Access `/leads`** | ✅ Full Access | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Convert Lead to Client** | ✅ Allowed | ❌ 403 Forbidden | ❌ 403 Forbidden | `requireCoFounder` in `lead.service.ts` |
| **Access `/quotations`** | ✅ Full Access | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Access `/projects`** | ✅ All Projects | ⚠️ Member Projects | ⚠️ Member Projects | `requireProjectAccess` guard |
| **View Project Financials** | ✅ Total Contract | ⚠️ **LEAKED** | ⚠️ **LEAKED** | `formatProject` leaks milestone amounts |
| **Access `/tasks`** | ✅ All Tasks | ⚠️ Assigned Tasks | ⚠️ Assigned Tasks | Filtered in `task.service.ts` |
| **Accept / Decline Task** | ✅ Allowed | ✅ Assigned Only | ✅ Assigned Only | Assigned user check in `task.service.ts` |
| **Access `/attendance`** | ✅ All Team Logs | ⚠️ Self Only | ⚠️ Self Only | Filtered in `attendance.service.ts` |
| **Kiosk Display Mode** | ✅ Full Access | ✅ Full Access | ✅ Full Access | Open display view |
| **Access `/team`** | ✅ Full Management | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Access `/activity` (Audit)** | ✅ Full Stream | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |
| **Access `/backup`** | ✅ Full Export/Restore | ❌ 403 Redirect | ❌ 403 Redirect | `middleware.ts` + `requireCoFounder` |

---

## 4. SECURITY AUDIT FINDINGS & VULNERABILITY REGISTER

### Finding 1: Financial Information Exposure via Milestone Phase Payloads
- **Severity:** **HIGH**
- **OWASP Category:** A01:2021 — Broken Access Control
- **Location:** `lib/services/project.service.ts` (lines 27–66 and 109–112)
- **Vulnerability Description:**  
  When an intern accesses a project they are assigned to, the top-level financial field `contractValue` is stripped:
  ```ts
  contractValue: userRole === "CO_FOUNDER" && project.contractValue ? Number(project.contractValue) : undefined,
  ```
  However, in lines 52, 57, and 58, milestone phase objects are mapped without checking `userRole`:
  ```ts
  amount: phAmountNum,
  amountReceived: phPaidNum,
  amountPending: phPendingNum,
  ```
  An intern can inspect the browser Network tab, open the response payload for `/api/projects/[id]`, and see exact rupee values for every project milestone. Summing these values reveals the total project contract value.
- **Proposed Remediation:**
  Update `formatProject` to strip `amount`, `amountReceived`, and `amountPending` from `ProjectPhaseItem` if `userRole !== "CO_FOUNDER"`.

---

### Finding 2: Unauthenticated Bulk Auto-Checkout Execution
- **Severity:** **HIGH**
- **OWASP Category:** A07:2021 — Identification and Authentication Failures
- **Location:** `app/api/attendance/auto-checkout/route.ts` (lines 8–12)
- **Vulnerability Description:**  
  The endpoint is designed to be triggered by an automated scheduler to check out employees at midnight. The authentication check is implemented as:
  ```ts
  const authHeader = request.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  ```
  If `CRON_SECRET` is not explicitly declared in production environment variables, `process.env.CRON_SECRET` evaluates to `undefined` (falsy). The condition short-circuits to `false`, bypassing the check entirely. Any external user can issue a `GET /api/attendance/auto-checkout` and prematurely close all active attendance shifts.
- **Proposed Remediation:**
  Change the validation to reject the request if the secret is missing or does not match:
  ```ts
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  ```

---

### Finding 3: Development JWT Fallback Secret in Production Pathways
- **Severity:** **MEDIUM**
- **OWASP Category:** A05:2021 — Security Misconfiguration
- **Location:** `middleware.ts` (line 11) and `lib/auth/jwt.ts` (line 7)
- **Vulnerability Description:**  
  Both files define a fallback string if `AUTH_SECRET` is absent:
  ```ts
  const secret = process.env.AUTH_SECRET || "evolix-os-super-secret-development-key-32-chars";
  ```
  While `lib/auth/jwt.ts` throws an error in production if `AUTH_SECRET` is under 32 chars, `middleware.ts` does **not** throw and silently falls back to the hardcoded secret. If `AUTH_SECRET` were ever omitted, an attacker knowing the fallback string could forge valid `CO_FOUNDER` JWTs and gain administrative access.
- **Proposed Remediation:**
  Remove the fallback string in production; throw an immediate startup error if `AUTH_SECRET` is undefined or shorter than 32 characters.

---

### Finding 4: Inconsistent Cookie `Secure` Flag Enforcement
- **Severity:** **MEDIUM**
- **OWASP Category:** A05:2021 — Security Misconfiguration
- **Location:** `app/api/auth/login/route.ts` (line 53)
- **Vulnerability Description:**  
  Session cookies are configured with:
  ```ts
  const isSecure = process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "true";
  ```
  If a developer sets `NODE_ENV=production` on Netlify or Vercel but forgets to define `COOKIE_SECURE="true"`, the session cookie will be issued without the `Secure` flag, making it vulnerable to interception over unencrypted HTTP channels.
- **Proposed Remediation:**
  Tie the `Secure` attribute directly to production mode:
  ```ts
  const isSecure = process.env.NODE_ENV === "production";
  ```

---

### Finding 5: Unhandled `EMPLOYEE` Role in Dashboard Service
- **Severity:** **LOW** (Functional / Availability)
- **Location:** `lib/services/dashboard.service.ts` (lines 23–29)
- **Vulnerability Description:**  
  The dashboard router checks:
  ```ts
  if (user.role === "CO_FOUNDER") {
    return await getCoFounderDashboardData();
  } else if (user.role === "INTERN") {
    return await getInternDashboardData(user.id);
  } else {
    throw AppError.forbidden("Unrecognized user role.");
  }
  ```
  Users created with role `EMPLOYEE` are blocked from viewing the dashboard entirely.
- **Proposed Remediation:**
  Include `EMPLOYEE` alongside `INTERN` in `getInternDashboardData` (or introduce dedicated team-leader metrics).

---

## 5. DIRECT API VULNERABILITY ASSESSMENT

A manual review of API parameter handling confirmed:
1. **SQL Injection:** **ELIMINATED.** All queries utilize Prisma ORM parameterized statements (`prisma.model.findMany`, etc.). No raw SQL template literals (`$queryRawUnsafe`) exist in the application code.
2. **Cross-Tenant Data Exposure:** **NOT APPLICABLE.** Evolix OS is a single-tenant agency operating system. Multi-tenant partitioning is not required.
3. **Mass Assignment:** **PROTECTED.** All POST and PATCH endpoints parse payloads through Zod schemas with `.strict()` or explicit field extraction, preventing prototype pollution or unauthorized role escalation via request bodies.
4. **Rate Limiting:** **NOT IMPLEMENTED.** Neither route handlers nor `middleware.ts` enforce rate limiting. Brute-force attacks against `/api/auth/login` must be mitigated at the edge CDN layer (e.g. Cloudflare or Netlify Rate Limiting rules).


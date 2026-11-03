# EVOLIX OS — SPRINT 4 ARCHITECTURAL IMPLEMENTATION PLAN: CREDENTIALS & SITES INFRASTRUCTURE REGISTRY

**Document ID:** `13_SPRINT_4_CREDENTIALS_AND_SITES_PLAN`  
**Classification:** Engineering Architecture & Implementation Blueprint  
**Sprint:** Sprint 4 (Credentials Manager & Sites/Access Infrastructure Registry)  
**Target Branch:** `feat/credentials-and-sites`  
**Base Branch:** `feat/crm-module-modernization` (hardened & verified)  
**Status:** Implemented & Formally Verified (Sprint 4 Complete)  
**Implementation Report:** `docs/evolix-audit/14_SPRINT_4_IMPLEMENTATION_REPORT.md`  

---

## 1. EXECUTIVE SUMMARY & OBJECTIVES

Sprint 4 introduces two critical infrastructure and security primitives to Evolix OS:
1. **Credentials Manager (Vault Registry):** A secure, structured registry for internal agency and client credentials. In strict compliance with the Evolix Security Directive, the initial release operates as a **metadata registry with external vault pointers** (Bitwarden, 1Password, Google Password Manager, KeePass) rather than storing plain-text credentials or unmanaged symmetric ciphertexts directly in PostgreSQL.
2. **Sites & Access Manager:** A centralized inventory of all agency products, client websites, web services, deployment environments (`PRODUCTION`, `STAGING`, `DEVELOPMENT`), DNS records, SSL certifications, and cloud hosting infrastructure. It explicitly supports internal products, shared provider accounts, and explicitly marks newly registered infrastructure as `UNVERIFIED` until validated.

---

## 2. SECURITY ARCHITECTURE & DATA FLOW

### 2.1 Credentials Manager: Zero Plain-Text Vault Pattern

```mermaid
flowchart TD
    subgraph Browser["Evolix OS UI (Orange-Gradient Bento Card)"]
        UserAction["Co-Founder Clicks 'Open Vault Item'"]
        DeepLink["Deep link / Web Vault trigger\n(bitwarden:// or https://vault...)"]
        CopyUser["Copy Username / Account Email"]
    end

    subgraph Backend["Evolix OS API & Service Layer"]
        RbacGuard["requireCoFounder() Guard\n(403 for Interns)"]
        AuditLog["ActivityLog.create(CREDENTIAL_ACCESSED)"]
        DbQuery["prisma.credentialRegistry.findMany()"]
    end

    subgraph Database["Neon PostgreSQL 16"]
        CredTable[("credential_registries\n(NO Plain-Text Passwords)")]
        AuditTable[("activity_logs\n(Access History)")]
    end

    subgraph ExternalVault["External Password Vault (Bitwarden / 1Password)"]
        VaultApp["Bitwarden / 1Password Client Extension"]
        MasterPass["Master Password / Biometric Unlock"]
        SecureSecret["Encrypted Secret Value (Stored in Vault)"]
    end

    UserAction --> RbacGuard
    RbacGuard --> DbQuery
    DbQuery --> CredTable
    RbacGuard --> AuditLog
    AuditLog --> AuditTable
    DbQuery --> UserAction
    UserAction --> DeepLink
    DeepLink --> VaultApp
    VaultApp --> MasterPass
    MasterPass --> SecureSecret
```

### 2.2 Security Directives
1. **No Password In Database:** Fields like `password`, `secretKey`, `token` MUST NOT exist on the database table. Only `vaultReferenceId`, `vaultItemUri`, `vaultType`, and `usernameOrEmail` are retained.
2. **Strict RBAC Isolation:**
   - `CO_FOUNDER`: Full access to view, create, edit, archive, and link credentials.
   - `EMPLOYEE`: Access only to credentials where `accessLevel = "ALL_MEMBERS"` or explicitly assigned via project team membership.
   - `INTERN`: Strict 403 Forbidden on `/api/credentials` and all credential metadata endpoints.
3. **Audit Logging:** Every read of a credential registry entry records an authoritative `CREDENTIAL_ACCESSED` activity log with IP address, user agent, and timestamp.

---

## 3. DATABASE SCHEMA SPECIFICATION

The following additive Prisma schema additions will be applied to `prisma/schema.prisma`:

```prisma
enum CredentialCategory {
  HOSTING_CLOUD       // Hetzner, AWS, GCP, Vercel, DigitalOcean
  DOMAIN_DNS          // Cloudflare, Namecheap, GoDaddy
  DATABASE            // Neon, Supabase, Redis Cloud
  PAYMENT_GATEWAY     // Razorpay, Stripe, Cashfree
  COMMUNICATION_API   // WhatsGateway, Resend, Twilio
  CLIENT_PORTAL       // Client WordPress admin, Shopify, Custom App
  INTERNAL_TOOL       // GitHub, Linear, Figma
  OTHER
}

enum VaultType {
  BITWARDEN
  ONEPASSWORD
  GOOGLE_PASSWORDS
  KEEPASS
  EXTERNAL_URL
  MANUAL_REFERENCE
}

enum CredentialAccessLevel {
  CO_FOUNDER_ONLY
  TEAM_LEADS
  ALL_MEMBERS
}

enum EnvironmentType {
  PRODUCTION
  STAGING
  DEVELOPMENT
  PREVIEW
}

enum InfrastructureStatus {
  HEALTHY
  DEGRADED
  DOWN
  MAINTENANCE
  UNVERIFIED
}

model CredentialRegistry {
  id                    String                @id @default(cuid())
  title                 String                // e.g. "Cloudflare Production DNS"
  category              CredentialCategory
  serviceUrl            String?               // e.g. "https://dash.cloudflare.com"
  usernameOrEmail       String                // e.g. "tech@evolix.io"
  vaultType             VaultType             @default(BITWARDEN)
  vaultReferenceId      String?               // UUID in Bitwarden / 1Password
  vaultItemUri          String?               // Deep link (bitwarden:// or https://vault...)
  notes                 String?               // Usage instructions / OTP policy
  accessLevel           CredentialAccessLevel @default(CO_FOUNDER_ONLY)
  lastRotatedAt         DateTime?
  rotationScheduleDays  Int?                  // e.g. 90 days
  isArchived            Boolean               @default(false)

  // Relationships
  clientId              String?
  client                Client?               @relation(fields: [clientId], references: [id], onDelete: SetNull)
  projectId             String?
  project               Project?              @relation(fields: [projectId], references: [id], onDelete: SetNull)
  sites                 Site[]                @relation("SiteCredentials")

  createdById           String
  createdBy             User                  @relation("CreatedCredentials", fields: [createdById], references: [id])
  createdAt             DateTime              @default(now())
  updatedAt             DateTime              @updatedAt

  @@index([category])
  @@index([clientId])
  @@index([accessLevel])
  @@map("credential_registries")
}

model Site {
  id                    String                @id @default(cuid())
  name                  String                // e.g. "Evolix OS Main Portal" or "Singhania Logistics ERP"
  primaryDomain         String                // e.g. "crm.evolix.io"
  isInternalProduct     Boolean               @default(false)
  clientFacing          Boolean               @default(true)
  
  // Shared Provider & Infrastructure
  providerName          String                // e.g. "Hetzner Cloud + Cloudflare"
  serverIp              String?               // e.g. "159.69.x.x"
  dnsProvider           String?               // e.g. "Cloudflare"
  nameservers           String[]              @default([])
  sslStatus             String                @default("MANAGED_CLOUDFLARE")
  sslExpiresAt          DateTime?
  
  // Overall Health Status (Defaults to UNVERIFIED)
  status                InfrastructureStatus  @default(UNVERIFIED)
  healthCheckUrl        String?               // e.g. "https://crm.evolix.io/api/health"
  lastCheckedAt         DateTime?
  statusMessage         String?

  // Relations
  clientId              String?
  client                Client?               @relation(fields: [clientId], references: [id], onDelete: SetNull)
  projectId             String?
  project               Project?              @relation(fields: [projectId], references: [id], onDelete: SetNull)
  environments          SiteEnvironment[]
  credentials           CredentialRegistry[]  @relation("SiteCredentials")

  createdById           String
  createdBy             User                  @relation("CreatedSites", fields: [createdById], references: [id])
  createdAt             DateTime              @default(now())
  updatedAt             DateTime              @updatedAt

  @@index([isInternalProduct])
  @@index([status])
  @@index([clientId])
  @@map("sites")
}

model SiteEnvironment {
  id                    String                @id @default(cuid())
  siteId                String
  site                  Site                  @relation(fields: [siteId], references: [id], onDelete: Cascade)
  type                  EnvironmentType       @default(PRODUCTION)
  url                   String                // e.g. "https://staging.evolix.io"
  branchName            String?               // e.g. "main" or "staging"
  deployHookUrl         String?               // Optional deployment webhook
  status                InfrastructureStatus  @default(UNVERIFIED)
  lastDeployedAt        DateTime?
  createdAt             DateTime              @default(now())
  updatedAt             DateTime              @updatedAt

  @@unique([siteId, type])
  @@map("site_environments")
}
```

---

## 4. REST API SPECIFICATIONS

### 4.1 Credentials Registry Endpoints
- `GET /api/credentials`: List paginated credentials with category & client filters (Co-Founder & authorized roles).
- `POST /api/credentials`: Register new credential metadata with vault reference.
- `GET /api/credentials/:id`: Fetch single credential metadata (triggers audit log).
- `PATCH /api/credentials/:id`: Update credential metadata or mark rotated (`lastRotatedAt = new Date()`).
- `DELETE /api/credentials/:id`: Archive / soft delete credential registry item.

### 4.2 Sites & Access Endpoints
- `GET /api/sites`: List sites with environment summaries, provider groupings, and health status.
- `POST /api/sites`: Create new site with primary environment and DNS metadata (`status = UNVERIFIED`).
- `GET /api/sites/:id`: Fetch comprehensive site dossier with environments and linked credentials.
- `PATCH /api/sites/:id`: Update infrastructure metadata, domain details, or health check configuration.
- `POST /api/sites/:id/ping`: On-demand health verification ping to transition status from `UNVERIFIED` to `HEALTHY` or `DEGRADED`.
- `DELETE /api/sites/:id`: Archive site.

---

## 5. UI/UX SPECIFICATIONS (CLIENTRIDGE ORANGE-GRADIENT AESTHETIC)

### 5.1 Credentials Manager Page (`/credentials`)
- **Header:** Title, search input, category select pills, "Add Credential Registry" primary button (`bg-gradient-to-r from-[#c2410c] to-[#9a3412]`).
- **Bento Grid / Table:**
  - Card view showing Service Icon, Title, Category Badge, Username with 1-click copy, Vault Provider Badge with deep-link button.
  - Rotation indicator: Days since last rotation; highlight if `> 90 days`.
  - Sensitive action protections: Co-Founder only view with direct vault deep links.

### 5.2 Sites & Infrastructure Manager Page (`/sites`)
- **Metric Cards (Top Bento Bar):**
  - Total Active Sites
  - Internal Products (Evolix OS, WhatsGateway, Landing Page)
  - Client Websites
  - Unverified / Needs Attention Counter
- **Site Bento Card:**
  - Status Indicator: Dot badge (`UNVERIFIED` in stone-400, `HEALTHY` in emerald-500, `DEGRADED` in amber-500, `DOWN` in rose-500).
  - Environment Tabs: `[Prod: https://...]` `[Staging: https://...]`
  - DNS & SSL Quick View: Provider tag, expiration countdown.
  - Quick Actions: Ping Health, Open Site, View Linked Vault Credentials.

---

## 6. SPRINT 4 ACCEPTANCE CRITERIA & VERIFICATION GATES

| Test ID | Scenario | Acceptance Criteria |
|---|---|---|
| **S4-T01** | Zero Plain-Text Passwords | Database schema and API payloads contain zero password or symmetric ciphertext fields; vault pointers only. |
| **S4-T02** | Intern RBAC Isolation | Authenticated requests as `INTERN` to `/api/credentials` return strict HTTP 403 Forbidden. |
| **S4-T03** | Vault Pointer Deep-Linking | Valid Bitwarden / 1Password URIs generated and launchable without CRM secret exposure. |
| **S4-T04** | Site Unverified Baseline | Newly created sites initialize with status `UNVERIFIED`; manual or automated ping updates status accurately. |
| **S4-T05** | Shared Provider Grouping | Multiple sites sharing the same provider (e.g. Hetzner server or Cloudflare account) correctly group and link. |
| **S4-T06** | Multi-Environment Support | Sites cleanly support independent `PRODUCTION`, `STAGING`, and `DEVELOPMENT` URLs and branches. |
| **S4-T07** | Quality Gates Pass | `npx tsc --noEmit` = 0 errors, `npm run lint` = 0 errors, `npm run build` = 0 errors. |

---

## 7. VERIFICATION OUTCOMES & SIGNOFF

- **Verification Suite Execution:** `scripts/verify-sprint4-credentials-and-sites.ts` passed 44/44 assertions with zero failures.
- **Concurrent Numbering Suite:** `scripts/verify-concurrent-numbering.ts` passed 9/9 assertions with zero collisions.
- **Financial RBAC Suite:** `scripts/verify-financial-rbac.ts` passed 20/20 assertions.
- **NFC Attendance Suite:** `scripts/verify-nfc-attendance.ts` passed 47/47 assertions.
- **Quotation Print & PDF Engine:** `scripts/verify-quotation-pdf.ts` verified exact 2-page print document generation.
- **Static Quality Gates:** TypeScript typecheck: 0 errors; Next.js ESLint: 0 errors; Production Build: 0 errors.
- **Formal Status:** Signed off and delivered on branch `feat/credentials-and-sites`.

---

*Architectural Plan authored and verified by Principal Software Architect. Approved and verified in Sprint 4.*


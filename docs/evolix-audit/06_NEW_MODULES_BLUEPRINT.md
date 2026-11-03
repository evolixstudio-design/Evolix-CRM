# EVOLIX OS — NEW OPERATIONAL MODULES BLUEPRINT
**Document ID:** `06_NEW_MODULES_BLUEPRINT`  
**Classification:** Product Specification & System Architecture Blueprint  
**Product:** Evolix OS (Agency Operating System / CRM & ERP)  
**Parent Document:** `01_MASTER_AUDIT.md`  
**Status:** Complete Technical Specification (Zero Code Modifications)

---

# PART A: CREDENTIALS MANAGER MODULE

## 1. PROBLEM STATEMENT & BUSINESS NEED

Evolix Studio manages dozens of client digital properties across multiple third-party vendors:
- Cloud hosting platforms: Render, Netlify, Vercel, Hostinger, AWS
- Domain registrars & DNS: Cloudflare, GoDaddy, Namecheap, Hostinger
- Database providers: Neon, Supabase, MongoDB Atlas, Firebase
- Saas & Communication: Google Workspace, GitHub, Meta Business Suite, Stripe, Razorpay
- Client-specific CMS & portals: WordPress, Shopify, custom admin consoles

Currently, account ownership, recovery details, and access references are scattered across chat threads, local notes, or personal browser password managers. This creates significant operational risks:
1. **Offboarding Friction:** When an intern or developer leaves, determining which external accounts they accessed is impossible.
2. **Access Bottlenecks:** Developers waste hours asking founders for login URLs, usernames, or vault references.
3. **Security Vulnerability:** Plaintext credentials shared in Slack/WhatsApp risk unauthorized interception or permanent loss.

The **Credentials Manager** will establish a secure, organized, permission-controlled registry of external accounts and access references without weakening Evolix OS.

---

## 2. SECURITY ARCHITECTURE EVALUATION

We evaluated two architectural approaches for managing credentials:

```mermaid
flowchart TD
    subgraph OptionA["Option A: External Vault Referencing (Recommended Baseline)"]
        A_UI["Evolix OS Credentials Registry"]
        A_Meta["Store Metadata in DB\n(Provider, Username, URLs, MFA status, Client/Project ID)"]
        A_Vault["External Enterprise Vault\n(Bitwarden / 1Password)"]
        A_URI["Deep Link Scheme\n(bitwarden://vault?id=... or onepassword://...)"]
        
        A_UI --> A_Meta
        A_UI -->|1-Click Launch| A_URI
        A_URI --> A_Vault
    end

    subgraph OptionB["Option B: Native Encrypted In-Database Vault"]
        B_UI["Evolix OS Credentials Registry"]
        B_KMS["External Key Management (AWS KMS / GCP KMS / Master Key Env)"]
        B_DB["Encrypted DB Columns (AES-256-GCM + IV + Auth Tag)"]
        B_Reprompt["User Re-authentication (Master Password / Passkey)"]
        
        B_UI --> B_Reprompt
        B_Reprompt --> B_KMS
        B_KMS -->|Data Encryption Key| B_DB
    end
```

### Comparative Analysis

| Evaluation Dimension | Option A: External Vault Linking | Option B: Native Encrypted Vault |
|---|---|---|
| **Primary Mechanism** | Evolix stores metadata + vault item URI (`bitwarden://...`). Secrets stay in Bitwarden/1Password. | Evolix stores ciphertext in Postgres; decrypts on-demand using an application master key. |
| **Security Risk Profile** | **Minimal.** Evolix OS database compromise reveals zero passwords or API keys. | **High.** A database breach + compromised master key exposes all client credentials. |
| **Operational Overhead** | **Low.** Leverages battle-tested password managers with native MFA, biometrics, and browser autofill. | **Extremely High.** Evolix team must maintain encryption key rotation, backup security, and zero-knowledge audits. |
| **Implementation Speed** | **Fast.** Clean database schema, standard REST APIs, zero cryptographic complexity. | **Slow.** Requires KMS integration, key derivation (Argon2id/PBKDF2), and client-side encryption. |
| **Developer Usability** | High. One-click opens the exact credential entry inside the developer's desktop vault app. | Moderate. Requires in-app reveal/copy modals with mandatory audit log entries. |

### Architectural Recommendation: The Hybrid Architecture (Option A-Prime)
1. **Primary Standard (Immediate Release):** Implement **Option A** as the authoritative default. Evolix OS serves as the single source of truth for **which accounts exist, who owns them, which client/project they belong to, and the direct deep-link reference into Bitwarden or 1Password**.
2. **Controlled In-App Secret Storage (Optional Extension):** For non-critical credentials (e.g. shared staging credentials or read-only service tokens), provide an optional in-database AES-256-GCM encrypted field protected by founder re-authentication. Raw production database passwords and master root credentials must remain strictly inside external vaults.

---

## 3. DATA MODEL: CREDENTIALS MANAGER

The following models are designed to integrate seamlessly into `prisma/schema.prisma` without modifying existing tables:

```prisma
enum CredentialCategory {
  HOSTING
  DOMAIN_DNS
  DATABASE
  GIT_REPOSITORY
  EMAIL_SERVICE
  PAYMENT_GATEWAY
  SAAS_TOOL
  CMS_ADMIN
  OTHER
}

enum CredentialAccessLevel {
  CO_FOUNDERS_ONLY
  ASSIGNED_TEAM_LEADS
  ASSIGNED_DEVELOPERS
}

model CredentialAccount {
  id                  String                @id @default(uuid()) @db.Uuid
  clientId            String?               @db.Uuid
  projectId           String?               @db.Uuid
  title               String                // e.g. "Acme Corp Production Vercel"
  category            CredentialCategory    @default(HOSTING)
  providerName        String                // e.g. "Vercel", "Cloudflare", "Hostinger"
  loginUrl            String?               // Direct login URL
  usernameOrEmail     String                // Account identifier / login email
  
  // Vault & Secret Storage References
  vaultType           String?               @default("BITWARDEN") // "BITWARDEN", "ONE_PASSWORD", "NATIVE"
  vaultItemReference  String?               // Deep link URI or Vault Item UUID
  encryptedSecret     String?               // Optional AES-256 ciphertext (Base64)
  encryptionIv        String?               // IV / Nonce for AES-GCM
  authTag             String?               // Authentication tag for AES-GCM
  
  // Security & Operational Metadata
  mfaEnabled          Boolean               @default(false)
  mfaMethod           String?               // "APP_AUTHENTICATOR", "SMS", "HARDWARE_KEY"
  recoveryEmail       String?
  recoveryNotes       String?               // Guidance on where recovery codes are kept
  accessLevel         CredentialAccessLevel @default(CO_FOUNDERS_ONLY)
  notes               String?
  
  // Ownership & Auditing
  internalOwnerId     String?               @db.Uuid
  lastVerifiedAt      DateTime?
  createdAt           DateTime              @default(now())
  updatedAt           DateTime              @updatedAt

  // Relations to existing CRM models
  client              Client?               @relation("ClientCredentials", fields: [clientId], references: [id], onDelete: SetNull)
  project             Project?              @relation("ProjectCredentials", fields: [projectId], references: [id], onDelete: SetNull)
  internalOwner       User?                 @relation("CredentialOwner", fields: [internalOwnerId], references: [id], onDelete: SetNull)
  accessLogs          CredentialAccessLog[]
  linkedComponents    SiteComponent[]       @relation("ComponentCredentials")

  @@index([clientId])
  @@index([projectId])
  @@index([category])
  @@index([accessLevel])
  @@map("credential_accounts")
}

model CredentialAccessLog {
  id                  String             @id @default(uuid()) @db.Uuid
  credentialId        String             @db.Uuid
  userId              String             @db.Uuid
  action              String             // "VIEW_METADATA", "OPEN_VAULT", "REVEAL_SECRET", "COPY_PASSWORD"
  ipAddress           String?
  userAgent           String?
  createdAt           DateTime           @default(now())

  credential          CredentialAccount  @relation(fields: [credentialId], references: [id], onDelete: Cascade)
  user                User               @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@index([credentialId, createdAt])
  @@index([userId, createdAt])
  @@map("credential_access_logs")
}
```

---

## 4. API SPECIFICATIONS: CREDENTIALS MANAGER

1. `GET /api/credentials`
   - *Purpose:* List credential accounts with client and project filters.
   - *Auth:* Requires active session. Co-founders see all records; interns/employees only see records with `accessLevel == ASSIGNED_DEVELOPERS` for projects they are assigned to.
   - *Security:* Payloads NEVER include `encryptedSecret`, `encryptionIv`, or `authTag`.
2. `POST /api/credentials`
   - *Purpose:* Create a new credential entry.
   - *Auth:* `requireCoFounder()`.
3. `GET /api/credentials/[id]`
   - *Purpose:* Fetch full metadata and log `VIEW_METADATA` audit entry.
4. `POST /api/credentials/[id]/reveal`
   - *Purpose:* Reveal or copy secret. Requires re-authenticating with founder session password.
   - *Audit:* Automatically writes immutable audit entry to `CredentialAccessLog`.
5. `PATCH /api/credentials/[id]`
   - *Purpose:* Update metadata, mark verified, or update vault item URI.
6. `DELETE /api/credentials/[id]`
   - *Purpose:* Soft delete or archive account.

---

# PART B: SITES & ACCESS MANAGER MODULE

## 1. PROBLEM STATEMENT & BUSINESS NEED

Evolix Studio manages dozens of live websites, web applications, and digital platforms. For any given client project, infrastructure components are distributed across different providers:
- Frontend hosted on Vercel or Netlify.
- Backend API running on Render or DigitalOcean.
- Database provisioned on Neon, Supabase, or AWS RDS.
- Custom domain purchased on GoDaddy, with DNS managed through Cloudflare.
- Source code in a GitHub private repository.

When a client reports an issue, an SSL certificate expires, or a domain renewal is due, the agency currently lacks a central dashboard to answer:
1. *Where is this component deployed?*
2. *Which provider account controls the DNS?*
3. *Which branch is deployed to production?*
4. *When does the domain renew, and who is responsible for paying (Evolix or the Client)?*
5. *Which credentials are required to access the hosting dashboard?*

The **Sites & Access Manager** will serve as the single source of truth for all client digital infrastructure.

---

## 2. DATA MODEL: SITES & ACCESS MANAGER

```mermaid
erDiagram
    Client ||--o{ ManagedSite : "owns"
    Project ||--o{ ManagedSite : "delivers"
    ManagedSite ||--o{ SiteComponent : "composed of"
    ManagedSite ||--o{ DomainRecord : "connected to"
    CredentialAccount ||--o{ SiteComponent : "provides access to"

    ManagedSite {
        uuid id PK
        uuid clientId FK
        uuid projectId FK
        string siteName
        string primaryUrl
        string siteType
        string status
    }

    SiteComponent {
        uuid id PK
        uuid siteId FK
        uuid credentialId FK
        string componentType
        string providerName
        string environment
        string deploymentUrl
        string repositoryUrl
        string branchName
    }

    DomainRecord {
        uuid id PK
        uuid siteId FK
        string domainName
        string registrarName
        string dnsProvider
        date expirationDate
        string renewalResponsibility
    }
```

### Prisma Schema Definitions

```prisma
enum SiteType {
  MARKETING_WEBSITE
  WEB_APPLICATION
  MOBILE_BACKEND
  ECOMMERCE_STORE
  LANDING_PAGE
  INTERNAL_PORTAL
  OTHER
}

enum SiteEnvironment {
  PRODUCTION
  STAGING
  DEVELOPMENT
  PREVIEW
}

enum InfrastructureVerificationStatus {
  UNVERIFIED
  VERIFIED_ACTIVE
  DRIFT_DETECTED
  STALE
  DECOMMISSIONED
}

enum SiteStatus {
  IN_DEVELOPMENT
  STAGING
  LIVE_PRODUCTION
  MAINTENANCE
  DECOMMISSIONED
}

enum ComponentType {
  FRONTEND
  BACKEND_API
  DATABASE
  STORAGE_BUCKET
  HEADLESS_CMS
  THIRD_PARTY_SERVICE
}

enum RenewalBillingParty {
  EVOLIX_STUDIO
  CLIENT_DIRECT
  INCLUDED_IN_RETAINER
}

model ManagedSite {
  id                    String              @id @default(uuid()) @db.Uuid
  clientId              String?             @db.Uuid // Optional: NULL for Evolix internal products
  isInternalProduct     Boolean             @default(false) // TRUE for internal tools, CRM, agency sites
  projectId             String?             @db.Uuid
  siteName              String              // e.g. "Acme Corp Web Platform"
  primaryUrl            String              // e.g. "https://acmecorp.com"
  siteType              SiteType            @default(WEB_APPLICATION)
  status                SiteStatus          @default(LIVE_PRODUCTION)
  environment           SiteEnvironment     @default(PRODUCTION)
  verificationStatus    InfrastructureVerificationStatus @default(UNVERIFIED)
  
  // Leadership & Team
  projectManagerId      String?             @db.Uuid
  leadDeveloperId       String?             @db.Uuid
  
  // Operations & Health
  uptimeStatus          String?             @default("HEALTHY") // "HEALTHY", "DEGRADED", "DOWN"
  lastHealthCheckAt     DateTime?
  launchDate            DateTime?
  notes                 String?
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  // Relations
  client                Client?             @relation("ClientManagedSites", fields: [clientId], references: [id], onDelete: Restrict)
  project               Project?            @relation("ProjectManagedSites", fields: [projectId], references: [id], onDelete: SetNull)
  projectManager        User?               @relation("SiteProjectManager", fields: [projectManagerId], references: [id], onDelete: SetNull)
  leadDeveloper         User?               @relation("SiteLeadDeveloper", fields: [leadDeveloperId], references: [id], onDelete: SetNull)
  
  components            SiteComponent[]
  domains               DomainRecord[]

  @@index([clientId])
  @@index([isInternalProduct])
  @@index([environment])
  @@index([verificationStatus])
  @@map("managed_sites")
}

model SiteComponent {
  id                    String              @id @default(uuid()) @db.Uuid
  siteId                String              @db.Uuid
  credentialAccountId   String?             @db.Uuid
  componentType         ComponentType       @default(FRONTEND)
  providerName          String              // "Vercel", "Render", "Neon", "Netlify", "AWS"
  environment           SiteEnvironment     @default(PRODUCTION)
  isSharedAgencyAccount Boolean             @default(true) // Shared agency team account vs Client personal account
  verificationStatus    InfrastructureVerificationStatus @default(UNVERIFIED)
  
  // Deployment & Hosting References
  serviceIdentifier     String?             // Provider project / service ID
  deploymentUrl         String?             // e.g. "https://acme-backend.onrender.com"
  dashboardUrl          String?             // Direct link to provider console
  
  // Repository & Source Code
  gitProvider           String?             @default("GITHUB") // "GITHUB", "GITLAB", "BITBUCKET"
  repositoryUrl         String?             // e.g. "https://github.com/evolix/acme-backend"
  branchName            String?             @default("main")
  buildFramework        String?             // "Next.js", "Express", "FastAPI"
  
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  // Relations
  site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)
  credentialAccount     CredentialAccount?  @relation("ComponentCredentials", fields: [credentialAccountId], references: [id], onDelete: SetNull)

  @@index([siteId])
  @@index([componentType])
  @@index([verificationStatus])
  @@map("site_components")
}

model DomainRecord {
  id                    String              @id @default(uuid()) @db.Uuid
  siteId                String              @db.Uuid
  domainName            String              // e.g. "acmecorp.com"
  registrarName         String              // "GoDaddy", "Namecheap", "Cloudflare"
  dnsProvider           String              // "Cloudflare", "GoDaddy", "Hostinger"
  dnsDashboardUrl       String?
  
  // Expiration & SSL
  expirationDate        DateTime?
  autoRenewEnabled      Boolean             @default(true)
  sslStatus             String?             @default("ACTIVE") // "ACTIVE", "EXPIRING_SOON", "EXPIRED"
  sslExpiryDate         DateTime?
  
  // Commercial Responsibility
  renewalParty          RenewalBillingParty @default(CLIENT_DIRECT)
  renewalCostEstimated  Decimal?            @db.Decimal(10, 2)
  currency              String              @default("INR")
  notes                 String?
  createdAt             DateTime            @default(now())
  updatedAt             DateTime            @updatedAt

  // Relations
  site                  ManagedSite         @relation(fields: [siteId], references: [id], onDelete: Cascade)

  @@index([siteId])
  @@index([domainName])
  @@index([expirationDate])
  @@map("domain_records")
}
```

---

## 3. USER EXPERIENCE & INTERCONNECTED WORKFLOW

### The 1-Click Infrastructure Map Experience
When an authorized developer or founder opens:
`Clients` → `Acme Corporation` → `Websites` → `Acme Web Platform`:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  🌐 Acme Web Platform (Production)                     Status: 🟢 LIVE (Healthy)        │
│  Client: Acme Corp Alpha | Deliverable: Acme Corporate Website                         │
├────────────────────────────────────────────────────────────────────────────────────────┤
│  INFRASTRUCTURE TOPOLOGY                                                               │
│                                                                                        │
│  [ FRONTEND ]             [ BACKEND API ]           [ DATABASE ]                       │
│  Provider: Vercel         Provider: Render          Provider: Neon Cloud               │
│  Env: Production          Env: Production           Engine: PostgreSQL 16              │
│  Branch: main             Branch: main              Region: ap-southeast-1             │
│  Framework: Next.js       Framework: Express/TS     Backup: Daily Automated            │
│  🔗 Console Dashboard     🔗 Console Dashboard      🔗 Console Dashboard               │
│  🔑 [View Access Key]     🔑 [View Access Key]      🔑 [View Access Key]               │
├────────────────────────────────────────────────────────────────────────────────────────┤
│  DOMAINS & DNS                                                                         │
│  • acmecorp.com (Primary) ── Registrar: Cloudflare ── Expires: 2027-04-15 (Auto-Renew)  │
│  • api.acmecorp.com       ── DNS: Cloudflare Proxy ── SSL: Active (Let's Encrypt)      │
│  Billing: Managed by Evolix (Billed annually to client)                                │
├────────────────────────────────────────────────────────────────────────────────────────┤
│  REPOSITORY & REVISION HISTORY                                                         │
│  • GitHub: https://github.com/evolix-studio/acme-platform (Private)                    │
│  • Lead Developer: Huzefa (Intern) | Project Manager: Saifuddin (Founder)               │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. PHASED ROLLOUT PLAN

1. **Phase 1: Manual Registry & Relational Linking (Zero External API Cost)**
   - Ship the `ManagedSite`, `SiteComponent`, and `DomainRecord` Prisma models.
   - Build responsive bento cards displaying frontend, backend, database, and DNS mappings.
   - Enable 1-click console launch buttons and credential cross-links.
2. **Phase 2: Automated Health Pings & Expiration Reminders**
   - Self-hosted cron job queries domain expiration dates and triggers Evolix OS notifications 30, 14, and 7 days prior to expiry.
   - Automated HTTP status checks ping primary URLs and record uptime status (`HEALTHY` vs `DOWN`).
3. **Phase 3: Optional Cloud Provider Synchronizations**
   - GitHub webhook integration to display last commit hash and deployment timestamp.
   - Cloudflare API integration to verify DNS proxy status and SSL certificate validity automatically.


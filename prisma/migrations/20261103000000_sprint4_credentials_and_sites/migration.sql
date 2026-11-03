-- Sprint 4: Credentials Manager & Sites Access Manager Migration
-- Enums
CREATE TYPE "CredentialCategory" AS ENUM ('API_KEY', 'DATABASE', 'SERVER', 'HOSTING', 'DOMAIN', 'PAYMENT_GATEWAY', 'EMAIL_SERVICE', 'THIRD_PARTY_APP', 'ADMIN_PORTAL', 'OTHER');
CREATE TYPE "SiteEnvironment" AS ENUM ('DEVELOPMENT', 'STAGING', 'PRODUCTION', 'TESTING', 'DEMO');
CREATE TYPE "SiteStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'ARCHIVED', 'DECOMMISSIONED');
CREATE TYPE "ContactRole" AS ENUM ('PRIMARY', 'BILLING', 'TECHNICAL', 'EXECUTIVE', 'OTHER');

-- Credential Registries (Zero Plaintext Secrets)
CREATE TABLE "credential_registries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "category" "CredentialCategory" NOT NULL,
    "systemUrl" TEXT,
    "usernameEncrypted" TEXT,
    "passwordSecretRef" TEXT,
    "totpSecretRef" TEXT,
    "notesEncrypted" TEXT,
    "customFieldsEncrypted" TEXT,
    "rotationIntervalDays" INTEGER,
    "lastRotatedAt" TIMESTAMP(3),
    "nextRotationDueAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credential_registries_pkey" PRIMARY KEY ("id")
);

-- Credential Audit Logs
CREATE TABLE "credential_audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_audit_logs_pkey" PRIMARY KEY ("id")
);

-- Client Business Contacts
CREATE TABLE "client_business_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "clientId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "role" "ContactRole" NOT NULL DEFAULT 'PRIMARY',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_business_contacts_pkey" PRIMARY KEY ("id")
);

-- Sites
CREATE TABLE "sites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "status" "SiteStatus" NOT NULL DEFAULT 'ACTIVE',
    "clientId" UUID,
    "projectId" UUID,
    "createdById" UUID NOT NULL,
    "isHealthMonitoringEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastHealthCheckAt" TIMESTAMP(3),
    "healthStatus" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

-- Site Members
CREATE TABLE "site_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "siteId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_members_pkey" PRIMARY KEY ("id")
);

-- Site Environments
CREATE TABLE "site_environments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "siteId" UUID NOT NULL,
    "environment" "SiteEnvironment" NOT NULL DEFAULT 'PRODUCTION',
    "url" TEXT NOT NULL,
    "branchName" TEXT,
    "deployedCommit" TEXT,
    "lastDeployedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_environments_pkey" PRIMARY KEY ("id")
);

-- Site Components
CREATE TABLE "site_components" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "siteId" UUID NOT NULL,
    "environmentId" UUID,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "healthCheckUrl" TEXT,
    "responsibleOwnerId" UUID,
    "linkedCredentialId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_components_pkey" PRIMARY KEY ("id")
);

-- Domain Records
CREATE TABLE "domain_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "domainName" TEXT NOT NULL,
    "registrar" TEXT,
    "expiresAt" TIMESTAMP(3),
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "nameservers" TEXT[],
    "createdById" UUID NOT NULL,
    "linkedCredentialId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "domain_records_pkey" PRIMARY KEY ("id")
);

-- Site Domains Junction
CREATE TABLE "site_domains" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "siteId" UUID NOT NULL,
    "domainId" UUID NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_domains_pkey" PRIMARY KEY ("id")
);

-- Junction Tables for Credentials
CREATE TABLE "credential_clients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_clients_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credential_projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credential_sites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_sites_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credential_components" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_components_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credential_access_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "credentialId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "grantedById" UUID NOT NULL,
    "accessLevel" TEXT NOT NULL DEFAULT 'READ',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_access_members_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "sites_slug_key" ON "sites"("slug");
CREATE UNIQUE INDEX "domain_records_domainName_key" ON "domain_records"("domainName");
CREATE UNIQUE INDEX "site_members_siteId_userId_key" ON "site_members"("siteId", "userId");
CREATE UNIQUE INDEX "site_domains_siteId_domainId_key" ON "site_domains"("siteId", "domainId");
CREATE UNIQUE INDEX "credential_clients_credentialId_clientId_key" ON "credential_clients"("credentialId", "clientId");
CREATE UNIQUE INDEX "credential_projects_credentialId_projectId_key" ON "credential_projects"("credentialId", "projectId");
CREATE UNIQUE INDEX "credential_sites_credentialId_siteId_key" ON "credential_sites"("credentialId", "siteId");
CREATE UNIQUE INDEX "credential_components_credentialId_componentId_key" ON "credential_components"("credentialId", "componentId");
CREATE UNIQUE INDEX "credential_access_members_credentialId_userId_key" ON "credential_access_members"("credentialId", "userId");

-- Foreign Keys
ALTER TABLE "credential_registries" ADD CONSTRAINT "credential_registries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credential_audit_logs" ADD CONSTRAINT "credential_audit_logs_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_audit_logs" ADD CONSTRAINT "credential_audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_business_contacts" ADD CONSTRAINT "client_business_contacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sites" ADD CONSTRAINT "sites_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sites" ADD CONSTRAINT "sites_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sites" ADD CONSTRAINT "sites_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "site_members" ADD CONSTRAINT "site_members_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_members" ADD CONSTRAINT "site_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_environments" ADD CONSTRAINT "site_environments_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_components" ADD CONSTRAINT "site_components_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_components" ADD CONSTRAINT "site_components_environmentId_fkey" FOREIGN KEY ("environmentId") REFERENCES "site_environments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "site_components" ADD CONSTRAINT "site_components_responsibleOwnerId_fkey" FOREIGN KEY ("responsibleOwnerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "site_components" ADD CONSTRAINT "site_components_linkedCredentialId_fkey" FOREIGN KEY ("linkedCredentialId") REFERENCES "credential_registries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "domain_records" ADD CONSTRAINT "domain_records_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "domain_records" ADD CONSTRAINT "domain_records_linkedCredentialId_fkey" FOREIGN KEY ("linkedCredentialId") REFERENCES "credential_registries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "site_domains" ADD CONSTRAINT "site_domains_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "site_domains" ADD CONSTRAINT "site_domains_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "domain_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_clients" ADD CONSTRAINT "credential_clients_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_clients" ADD CONSTRAINT "credential_clients_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_projects" ADD CONSTRAINT "credential_projects_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_projects" ADD CONSTRAINT "credential_projects_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_sites" ADD CONSTRAINT "credential_sites_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_sites" ADD CONSTRAINT "credential_sites_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_components" ADD CONSTRAINT "credential_components_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_components" ADD CONSTRAINT "credential_components_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "site_components"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_access_members" ADD CONSTRAINT "credential_access_members_credentialId_fkey" FOREIGN KEY ("credentialId") REFERENCES "credential_registries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_access_members" ADD CONSTRAINT "credential_access_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "credential_access_members" ADD CONSTRAINT "credential_access_members_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


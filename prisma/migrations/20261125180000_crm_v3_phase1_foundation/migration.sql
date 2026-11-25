-- CreateEnum
-- CREATE TYPE "CoFounderTrack" AS ENUM
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CoFounderTrack') THEN CREATE TYPE "CoFounderTrack" AS ENUM ('BUSINESS_FINANCE', 'TECH_DELIVERY', 'CREATIVE_MARKETING', 'GENERAL_OPERATIONS'); END IF; END $do$;

-- CreateEnum
-- CREATE TYPE "ArchiveEntryStatus" AS ENUM
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ArchiveEntryStatus') THEN CREATE TYPE "ArchiveEntryStatus" AS ENUM ('ARCHIVED', 'RESTORED'); END IF; END $do$;

-- CreateEnum
-- CREATE TYPE "TaxClassification" AS ENUM
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TaxClassification') THEN CREATE TYPE "TaxClassification" AS ENUM ('EXEMPT_NONE', 'STANDARD_GST_18', 'REDUCED_GST_12', 'REDUCED_GST_5', 'PASS_THROUGH_NON_TAXABLE', 'CUSTOM'); END IF; END $do$;

-- CreateEnum
-- CREATE TYPE "ServiceBillingModel" AS ENUM
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ServiceBillingModel') THEN CREATE TYPE "ServiceBillingModel" AS ENUM ('ONE_TIME', 'MILESTONE', 'MONTHLY_SUBSCRIPTION', 'ANNUAL_SUBSCRIPTION', 'RETAINER', 'THIRD_PARTY_PASS_THROUGH', 'THIRD_PARTY_MANAGED', 'AD_FUND_RECHARGE'); END IF; END $do$;

-- AlterEnum

-- This migration adds more than one value to an enum.

-- With PostgreSQL versions 11 and earlier, this is not possible

-- in a single migration. This can be worked around by creating

-- multiple migrations, each migration adding only one value to

-- the enum.


ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'RECORD_ARCHIVED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'RECORD_RESTORED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'RECORD_REVERSED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'SETTINGS_UPDATED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'DEPARTMENT_UPDATED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'SERVICE_CATALOGUE_UPDATED';

-- AlterEnum

-- This migration adds more than one value to an enum.

-- With PostgreSQL versions 11 and earlier, this is not possible

-- in a single migration. This can be worked around by creating

-- multiple migrations, each migration adding only one value to

-- the enum.


ALTER TYPE "EntityType" ADD VALUE IF NOT EXISTS 'SETTINGS';
ALTER TYPE "EntityType" ADD VALUE IF NOT EXISTS 'DEPARTMENT';
ALTER TYPE "EntityType" ADD VALUE IF NOT EXISTS 'SERVICE_CATALOGUE';
ALTER TYPE "EntityType" ADD VALUE IF NOT EXISTS 'THIRD_PARTY_ITEM';
ALTER TYPE "EntityType" ADD VALUE IF NOT EXISTS 'ARCHIVE_ENTRY';

-- DropIndex
DROP INDEX IF EXISTS "clients_convertedFromLeadId_key";

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isReferralEndClient" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "referralPartnerLeadId" UUID;

-- AlterTable
ALTER TABLE "credential_registries" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID;

-- AlterTable
ALTER TABLE "domain_records" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isReversed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" UUID;

-- AlterTable
ALTER TABLE "import_batches" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isReversed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" UUID;

-- AlterTable
ALTER TABLE "lead_follow_ups" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "opportunityId" UUID;

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isSyntheticTest" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "note_attachments" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "opportunities" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "serviceItemId" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isReversed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversalReferenceNumber" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" UUID;

-- AlterTable
ALTER TABLE "project_phases" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "quotations" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isReversed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" UUID;

-- AlterTable
ALTER TABLE "recurring_contracts" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "sites" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID;

-- AlterTable
ALTER TABLE "subtasks" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" UUID,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "designation" TEXT,
ADD COLUMN     "operatingTrack" "CoFounderTrack";

-- CreateTable
CREATE TABLE "company_settings" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT 'EVOLIX_DEFAULT',
    "companyName" TEXT NOT NULL DEFAULT 'Evolix Studio',
    "legalName" TEXT NOT NULL DEFAULT 'Evolix Studio',
    "tagline" TEXT DEFAULT 'Software, Websites, Branding & Digital Growth',
    "website" TEXT DEFAULT 'https://evolix-studio.in',
    "email" TEXT DEFAULT 'hello@evolix.io',
    "phone" TEXT,
    "address" TEXT,
    "cityStateCountry" TEXT DEFAULT 'India',
    "gstin" TEXT,
    "pan" TEXT,
    "isGstRegistered" BOOLEAN NOT NULL DEFAULT false,
    "defaultTaxClassification" "TaxClassification" NOT NULL DEFAULT 'EXEMPT_NONE',
    "defaultTaxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "defaultCurrency" TEXT NOT NULL DEFAULT 'INR',
    "quotationPrefix" TEXT NOT NULL DEFAULT 'QT',
    "invoicePrefix" TEXT NOT NULL DEFAULT 'INV',
    "authorizedSignatoryName" TEXT NOT NULL DEFAULT 'Qusai',
    "authorizedSignatoryTitle" TEXT DEFAULT 'Co-Founder — Business, Sales & Finance',
    "bankName" TEXT,
    "bankAccountName" TEXT,
    "bankAccountNumber" TEXT,
    "bankIfsc" TEXT,
    "upiId" TEXT,
    "defaultQuotationTerms" TEXT,
    "defaultInvoiceTerms" TEXT,
    "soloAmendmentMaxPercent" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "soloAmendmentMaxAmountInr" DECIMAL(12,2) NOT NULL DEFAULT 15000,
    "requireDualCofounderAboveLimit" BOOLEAN NOT NULL DEFAULT true,
    "procurementOverrunTolerancePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "dailyDigestTimeIst" TEXT NOT NULL DEFAULT '09:00',
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "defaultTrack" "CoFounderTrack" NOT NULL DEFAULT 'GENERAL_OPERATIONS',
    "leadOwnerId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "department_members" (
    "id" UUID NOT NULL,
    "departmentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleLabel" TEXT NOT NULL DEFAULT 'Specialist',
    "isLead" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "department_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_catalogue_items" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "primaryDepartmentId" UUID NOT NULL,
    "supportingDepartmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "projectTemplateCode" TEXT NOT NULL DEFAULT 'DEV_STANDARD',
    "supportedBillingModels" "ServiceBillingModel"[] DEFAULT ARRAY['ONE_TIME']::"ServiceBillingModel"[],
    "defaultAdvancePercent" DECIMAL(5,2) NOT NULL DEFAULT 50,
    "defaultTaxClassification" "TaxClassification" NOT NULL DEFAULT 'EXEMPT_NONE',
    "defaultTaxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "defaultBasePriceInr" DECIMAL(12,2),
    "defaultEstimatedDays" INTEGER,
    "defaultOnboardingChecklist" JSONB,
    "defaultDeliverableStages" JSONB,
    "suggestedFollowUpDays" INTEGER NOT NULL DEFAULT 3,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_catalogue_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "third_party_service_items" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "providerExamples" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "responsibleTrack" "CoFounderTrack" NOT NULL DEFAULT 'TECH_DELIVERY',
    "defaultBillingMode" "ServiceBillingModel" NOT NULL DEFAULT 'THIRD_PARTY_PASS_THROUGH',
    "isClientBilledDirectly" BOOLEAN NOT NULL DEFAULT false,
    "requiresAdvancePurchase" BOOLEAN NOT NULL DEFAULT true,
    "defaultTaxClassification" "TaxClassification" NOT NULL DEFAULT 'PASS_THROUGH_NON_TAXABLE',
    "defaultTaxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "defaultEstimatedCostInr" DECIMAL(12,2),
    "defaultClientChargeInr" DECIMAL(12,2),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "third_party_service_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opportunity_third_party_requirements" (
    "id" UUID NOT NULL,
    "opportunityId" UUID NOT NULL,
    "thirdPartyItemId" UUID,
    "customName" TEXT,
    "billingMode" "ServiceBillingModel" NOT NULL DEFAULT 'THIRD_PARTY_PASS_THROUGH',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "estimatedInternalCost" DECIMAL(12,2),
    "estimatedClientCharge" DECIMAL(12,2),
    "taxClassification" "TaxClassification" NOT NULL DEFAULT 'PASS_THROUGH_NON_TAXABLE',
    "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "responsibleTrack" "CoFounderTrack",
    "notes" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "archivedById" UUID,
    "archiveReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "opportunity_third_party_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "archive_entries" (
    "id" UUID NOT NULL,
    "entityType" "EntityType" NOT NULL,
    "entityId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "reason" TEXT NOT NULL,
    "snapshotSummary" JSONB,
    "status" "ArchiveEntryStatus" NOT NULL DEFAULT 'ARCHIVED',
    "archivedById" UUID NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredById" UUID,
    "restoredAt" TIMESTAMP(3),
    "restoreReason" TEXT,

    CONSTRAINT "archive_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_settings_code_key" ON "company_settings"("code");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE INDEX "departments_defaultTrack_idx" ON "departments"("defaultTrack");

-- CreateIndex
CREATE INDEX "departments_isActive_idx" ON "departments"("isActive");

-- CreateIndex
CREATE INDEX "department_members_userId_idx" ON "department_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "department_members_departmentId_userId_key" ON "department_members"("departmentId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "service_catalogue_items_code_key" ON "service_catalogue_items"("code");

-- CreateIndex
CREATE INDEX "service_catalogue_items_category_idx" ON "service_catalogue_items"("category");

-- CreateIndex
CREATE INDEX "service_catalogue_items_primaryDepartmentId_idx" ON "service_catalogue_items"("primaryDepartmentId");

-- CreateIndex
CREATE INDEX "service_catalogue_items_isActive_idx" ON "service_catalogue_items"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "third_party_service_items_code_key" ON "third_party_service_items"("code");

-- CreateIndex
CREATE INDEX "third_party_service_items_category_idx" ON "third_party_service_items"("category");

-- CreateIndex
CREATE INDEX "third_party_service_items_responsibleTrack_idx" ON "third_party_service_items"("responsibleTrack");

-- CreateIndex
CREATE INDEX "third_party_service_items_isActive_idx" ON "third_party_service_items"("isActive");

-- CreateIndex
CREATE INDEX "opportunity_third_party_requirements_opportunityId_idx" ON "opportunity_third_party_requirements"("opportunityId");

-- CreateIndex
CREATE INDEX "opportunity_third_party_requirements_thirdPartyItemId_idx" ON "opportunity_third_party_requirements"("thirdPartyItemId");

-- CreateIndex
CREATE INDEX "opportunity_third_party_requirements_isArchived_idx" ON "opportunity_third_party_requirements"("isArchived");

-- CreateIndex
CREATE INDEX "archive_entries_entityType_entityId_idx" ON "archive_entries"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "archive_entries_status_archivedAt_idx" ON "archive_entries"("status", "archivedAt");

-- CreateIndex
CREATE INDEX "campaigns_isArchived_idx" ON "campaigns"("isArchived");

-- CreateIndex
CREATE INDEX "clients_convertedFromLeadId_idx" ON "clients"("convertedFromLeadId");

-- CreateIndex
CREATE INDEX "clients_referralPartnerLeadId_idx" ON "clients"("referralPartnerLeadId");

-- CreateIndex
CREATE INDEX "clients_isArchived_idx" ON "clients"("isArchived");

-- CreateIndex
CREATE INDEX "domain_records_isArchived_idx" ON "domain_records"("isArchived");

-- CreateIndex
CREATE INDEX "expenses_isArchived_idx" ON "expenses"("isArchived");

-- CreateIndex
CREATE INDEX "import_batches_isArchived_idx" ON "import_batches"("isArchived");

-- CreateIndex
CREATE INDEX "invoices_isArchived_idx" ON "invoices"("isArchived");

-- CreateIndex
CREATE INDEX "lead_follow_ups_opportunityId_idx" ON "lead_follow_ups"("opportunityId");

-- CreateIndex
CREATE INDEX "lead_follow_ups_isArchived_idx" ON "lead_follow_ups"("isArchived");

-- CreateIndex
CREATE INDEX "leads_isArchived_idx" ON "leads"("isArchived");

-- CreateIndex
CREATE INDEX "note_attachments_isArchived_idx" ON "note_attachments"("isArchived");

-- CreateIndex
CREATE INDEX "opportunities_serviceItemId_idx" ON "opportunities"("serviceItemId");

-- CreateIndex
CREATE INDEX "opportunities_isArchived_idx" ON "opportunities"("isArchived");

-- CreateIndex
CREATE INDEX "payments_isArchived_idx" ON "payments"("isArchived");

-- CreateIndex
CREATE INDEX "project_phases_isArchived_idx" ON "project_phases"("isArchived");

-- CreateIndex
CREATE INDEX "projects_isArchived_idx" ON "projects"("isArchived");

-- CreateIndex
CREATE INDEX "quotations_isArchived_idx" ON "quotations"("isArchived");

-- CreateIndex
CREATE INDEX "recurring_contracts_isArchived_idx" ON "recurring_contracts"("isArchived");

-- CreateIndex
CREATE INDEX "tasks_isArchived_idx" ON "tasks"("isArchived");

-- AddForeignKey
ALTER TABLE "lead_follow_ups" ADD CONSTRAINT "lead_follow_ups_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_referralPartnerLeadId_fkey" FOREIGN KEY ("referralPartnerLeadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_serviceItemId_fkey" FOREIGN KEY ("serviceItemId") REFERENCES "service_catalogue_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_leadOwnerId_fkey" FOREIGN KEY ("leadOwnerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_members" ADD CONSTRAINT "department_members_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_members" ADD CONSTRAINT "department_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_catalogue_items" ADD CONSTRAINT "service_catalogue_items_primaryDepartmentId_fkey" FOREIGN KEY ("primaryDepartmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_third_party_requirements" ADD CONSTRAINT "opportunity_third_party_requirements_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opportunity_third_party_requirements" ADD CONSTRAINT "opportunity_third_party_requirements_thirdPartyItemId_fkey" FOREIGN KEY ("thirdPartyItemId") REFERENCES "third_party_service_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archive_entries" ADD CONSTRAINT "archive_entries_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archive_entries" ADD CONSTRAINT "archive_entries_restoredById_fkey" FOREIGN KEY ("restoredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

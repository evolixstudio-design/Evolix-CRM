-- AlterTable
ALTER TABLE "quotations" ADD COLUMN     "parentQuotationId" UUID,
ADD COLUMN     "revisionNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "quotation_scope_snapshots" (
    "quotationId" UUID NOT NULL,
    "scope" JSONB NOT NULL,
    "scopeHash" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotation_scope_snapshots_pkey" PRIMARY KEY ("quotationId")
);

-- CreateTable
CREATE TABLE "project_onboardings" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "quotationId" UUID,
    "advanceInvoiceId" UUID,
    "finalInvoiceId" UUID,
    "requiredAdvance" DECIMAL(12,2) NOT NULL,
    "acceptedScope" JSONB NOT NULL,
    "checklist" JSONB NOT NULL,
    "handoverChecklist" JSONB NOT NULL,
    "clientSubmission" JSONB,
    "overrideReason" TEXT,
    "overrideById" UUID,
    "overrideAt" TIMESTAMP(3),
    "deliveryApprovedAt" TIMESTAMP(3),
    "deliveryApprovedById" UUID,
    "financialWaiverReason" TEXT,
    "delayCause" TEXT,
    "delayReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_onboardings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_action_links" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quotationId" UUID,
    "projectId" UUID,
    "scopeHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_action_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_onboardings_projectId_key" ON "project_onboardings"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "project_onboardings_quotationId_key" ON "project_onboardings"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "project_onboardings_advanceInvoiceId_key" ON "project_onboardings"("advanceInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "project_onboardings_finalInvoiceId_key" ON "project_onboardings"("finalInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "client_action_links_tokenHash_key" ON "client_action_links"("tokenHash");

-- CreateIndex
CREATE INDEX "client_action_links_quotationId_idx" ON "client_action_links"("quotationId");

-- CreateIndex
CREATE INDEX "client_action_links_projectId_idx" ON "client_action_links"("projectId");

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_parentQuotationId_fkey" FOREIGN KEY ("parentQuotationId") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotation_scope_snapshots" ADD CONSTRAINT "quotation_scope_snapshots_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_onboardings" ADD CONSTRAINT "project_onboardings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_onboardings" ADD CONSTRAINT "project_onboardings_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_onboardings" ADD CONSTRAINT "project_onboardings_advanceInvoiceId_fkey" FOREIGN KEY ("advanceInvoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_onboardings" ADD CONSTRAINT "project_onboardings_finalInvoiceId_fkey" FOREIGN KEY ("finalInvoiceId") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_action_links" ADD CONSTRAINT "client_action_links_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_action_links" ADD CONSTRAINT "client_action_links_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

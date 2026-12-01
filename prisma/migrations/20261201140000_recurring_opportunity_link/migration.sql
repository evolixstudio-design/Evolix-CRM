-- AlterTable
ALTER TABLE "recurring_contracts" ADD COLUMN     "sourceOpportunityId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "recurring_contracts_sourceOpportunityId_key" ON "recurring_contracts"("sourceOpportunityId");

-- AddForeignKey
ALTER TABLE "recurring_contracts" ADD CONSTRAINT "recurring_contracts_sourceOpportunityId_fkey" FOREIGN KEY ("sourceOpportunityId") REFERENCES "opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

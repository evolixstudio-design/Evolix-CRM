-- Additive only: legacy CONVERTED quotations remain unlinked for explicit reconciliation.
ALTER TABLE "quotations" ADD COLUMN "convertedProjectId" UUID;
CREATE UNIQUE INDEX "quotations_convertedProjectId_key" ON "quotations"("convertedProjectId");
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_convertedProjectId_fkey"
  FOREIGN KEY ("convertedProjectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

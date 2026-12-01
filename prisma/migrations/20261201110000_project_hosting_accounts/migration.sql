-- AlterTable
ALTER TABLE "credential_access_members" ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "infrastructureNotApplicable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "site_components" ADD COLUMN     "accountOwner" TEXT,
ADD COLUMN     "backupLocation" TEXT,
ADD COLUMN     "billingOwner" TEXT,
ADD COLUMN     "handoverResponsibility" TEXT,
ADD COLUMN     "renewalDate" TIMESTAMP(3),
ADD COLUMN     "workspaceName" TEXT;

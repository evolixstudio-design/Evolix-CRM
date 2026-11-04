-- Sprint 6 Release Hardening: Outbox Delivery Safety, Worker Leases & State Distinctions
-- AlterEnum
ALTER TYPE "WhatsAppDeliveryStatus" ADD VALUE IF NOT EXISTS 'CLAIMED';
ALTER TYPE "WhatsAppDeliveryStatus" ADD VALUE IF NOT EXISTS 'SUBMITTING';
ALTER TYPE "WhatsAppDeliveryStatus" ADD VALUE IF NOT EXISTS 'FAILED_PRE_SUBMISSION';
ALTER TYPE "WhatsAppDeliveryStatus" ADD VALUE IF NOT EXISTS 'UNKNOWN_OUTCOME';
ALTER TYPE "WhatsAppDeliveryStatus" ADD VALUE IF NOT EXISTS 'PERMANENTLY_FAILED';

-- AlterTable
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "confirmedCost" DOUBLE PRECISION;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "maxRetries" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "claimedByWorkerId" TEXT;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "claimedAt" TIMESTAMP(3);
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "leaseExpiresAt" TIMESTAMP(3);
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "submissionStartedAt" TIMESTAMP(3);
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "isDeadLetter" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "deadLetterReason" TEXT;

-- AlterTable attemptCount default to 0
ALTER TABLE "whatsapp_message_attempts" ALTER COLUMN "attemptCount" SET DEFAULT 0;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "whatsapp_message_attempts_leaseExpiresAt_idx" ON "whatsapp_message_attempts"("leaseExpiresAt");
CREATE INDEX IF NOT EXISTS "whatsapp_message_attempts_isDeadLetter_idx" ON "whatsapp_message_attempts"("isDeadLetter");


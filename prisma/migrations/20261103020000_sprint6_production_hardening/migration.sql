-- Sprint 6: Production Hardening, Meta Cloud API v26.0 & Billing Telemetry
-- Add Meta billing and durable queueing fields to whatsapp_message_attempts
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "costEstimate" DOUBLE PRECISION;
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "currency" TEXT DEFAULT 'USD';
ALTER TABLE "whatsapp_message_attempts" ADD COLUMN IF NOT EXISTS "nextRetryAt" TIMESTAMP(3);

-- Add index on nextRetryAt for high-throughput durable outbox querying
CREATE INDEX IF NOT EXISTS "whatsapp_message_attempts_nextRetryAt_idx" ON "whatsapp_message_attempts"("nextRetryAt");
CREATE INDEX IF NOT EXISTS "whatsapp_message_attempts_category_idx" ON "whatsapp_message_attempts"("category");


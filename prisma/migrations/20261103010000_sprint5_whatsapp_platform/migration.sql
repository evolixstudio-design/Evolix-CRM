-- Sprint 5: WhatsApp Communications Platform Migration
-- Enums
CREATE TYPE "WhatsAppProviderType" AS ENUM ('META_CLOUD_API', 'WEBOTAPP_GATEWAY', 'MOCK_SANDBOX');
CREATE TYPE "WhatsAppConsentStatus" AS ENUM ('OPTED_IN', 'OPTED_OUT', 'TRANSACTIONAL_ONLY');
CREATE TYPE "WhatsAppDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- WhatsApp Configs (Sanitized credentials, single active provider)
CREATE TABLE "whatsapp_configs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "provider" "WhatsAppProviderType" NOT NULL DEFAULT 'META_CLOUD_API',
    "senderPhoneNumber" TEXT NOT NULL DEFAULT '7566035253',
    "senderPhoneId" TEXT,
    "wabaId" TEXT,
    "apiVersion" TEXT NOT NULL DEFAULT 'v26.0',
    "gatewayBaseUrl" TEXT,
    "webhookUrl" TEXT,
    "webhookSecretHash" TEXT,
    "isLiveSendingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "automationRules" JSONB,
    "lastSyncAt" TIMESTAMP(3),
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_configs_pkey" PRIMARY KEY ("id")
);

-- WhatsApp Consents (Audit-compliant opt-in/opt-out)
CREATE TABLE "whatsapp_consents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phoneNumber" TEXT NOT NULL,
    "status" "WhatsAppConsentStatus" NOT NULL DEFAULT 'OPTED_IN',
    "consentSource" TEXT NOT NULL DEFAULT 'INQUIRY_FORM',
    "optedOutAt" TIMESTAMP(3),
    "notes" TEXT,
    "clientId" UUID,
    "leadId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_consents_pkey" PRIMARY KEY ("id")
);

-- WhatsApp Webhook Events (Replay protection)
CREATE TABLE "whatsapp_webhook_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "provider" "WhatsAppProviderType" NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_webhook_events_pkey" PRIMARY KEY ("id")
);

-- WhatsApp Message Attempts (Idempotency and delivery receipts)
CREATE TABLE "whatsapp_message_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "idempotencyKey" TEXT NOT NULL,
    "communicationLogId" UUID,
    "providerMessageId" TEXT,
    "provider" "WhatsAppProviderType" NOT NULL,
    "status" "WhatsAppDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "recipientPhone" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'OUTBOUND',
    "messageBody" TEXT NOT NULL,
    "templateName" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 1,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_message_attempts_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "whatsapp_consents_phoneNumber_key" ON "whatsapp_consents"("phoneNumber");
CREATE INDEX "whatsapp_consents_phoneNumber_idx" ON "whatsapp_consents"("phoneNumber");
CREATE INDEX "whatsapp_consents_status_idx" ON "whatsapp_consents"("status");

CREATE UNIQUE INDEX "whatsapp_webhook_events_eventId_key" ON "whatsapp_webhook_events"("eventId");
CREATE INDEX "whatsapp_webhook_events_eventId_idx" ON "whatsapp_webhook_events"("eventId");
CREATE INDEX "whatsapp_webhook_events_eventType_idx" ON "whatsapp_webhook_events"("eventType");
CREATE INDEX "whatsapp_webhook_events_status_idx" ON "whatsapp_webhook_events"("status");

CREATE UNIQUE INDEX "whatsapp_message_attempts_idempotencyKey_key" ON "whatsapp_message_attempts"("idempotencyKey");
CREATE UNIQUE INDEX "whatsapp_message_attempts_providerMessageId_key" ON "whatsapp_message_attempts"("providerMessageId");
CREATE INDEX "whatsapp_message_attempts_idempotencyKey_idx" ON "whatsapp_message_attempts"("idempotencyKey");
CREATE INDEX "whatsapp_message_attempts_providerMessageId_idx" ON "whatsapp_message_attempts"("providerMessageId");
CREATE INDEX "whatsapp_message_attempts_recipientPhone_idx" ON "whatsapp_message_attempts"("recipientPhone");
CREATE INDEX "whatsapp_message_attempts_status_idx" ON "whatsapp_message_attempts"("status");

-- Foreign Keys
ALTER TABLE "whatsapp_configs" ADD CONSTRAINT "whatsapp_configs_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "whatsapp_consents" ADD CONSTRAINT "whatsapp_consents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "whatsapp_consents" ADD CONSTRAINT "whatsapp_consents_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "whatsapp_message_attempts" ADD CONSTRAINT "whatsapp_message_attempts_communicationLogId_fkey" FOREIGN KEY ("communicationLogId") REFERENCES "communication_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;


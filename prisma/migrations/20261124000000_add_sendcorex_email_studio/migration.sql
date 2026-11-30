-- CreateEnum
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('DRAFT', 'QUEUED', 'PROCESSING', 'SENT', 'DELIVERED', 'BOUNCED', 'FAILED', 'COMPLAINED', 'RETRYING');

-- CreateEnum
CREATE TYPE "EmailCampaignStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EmailSuppressionReason" AS ENUM ('UNSUBSCRIBED', 'BOUNCED', 'SPAM_COMPLAINT', 'MANUAL');

-- CreateTable email_configs
CREATE TABLE IF NOT EXISTS "email_configs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "provider" TEXT NOT NULL DEFAULT 'SENDCOREX',
    "senderEmail" TEXT NOT NULL DEFAULT 'hello@outreach.evolix-studio.in',
    "senderName" TEXT NOT NULL DEFAULT 'EVOLIX STUDIO',
    "replyToEmail" TEXT NOT NULL DEFAULT 'hello@outreach.evolix-studio.in',
    "isLiveSendingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "isWarmupActive" BOOLEAN NOT NULL DEFAULT true,
    "dailyLimit" INTEGER NOT NULL DEFAULT 100,
    "coldDailyLimit" INTEGER NOT NULL DEFAULT 30,
    "monthlyLimit" INTEGER NOT NULL DEFAULT 3000,
    "webhookSecretHash" TEXT,
    "inboundEnabled" BOOLEAN NOT NULL DEFAULT false,
    "inboundAccessToken" TEXT,
    "inboundRefreshToken" TEXT,
    "inboundTokenExpiresAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_suppressions
CREATE TABLE IF NOT EXISTS "email_suppressions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "reason" "EmailSuppressionReason" NOT NULL DEFAULT 'UNSUBSCRIBED',
    "leadId" UUID,
    "clientId" UUID,
    "providerMessageId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_templates
CREATE TABLE IF NOT EXISTS "email_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "htmlContent" TEXT NOT NULL,
    "textContent" TEXT,
    "category" TEXT NOT NULL DEFAULT 'OUTREACH',
    "allowedVariables" JSONB,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_campaigns
CREATE TABLE IF NOT EXISTS "email_campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL DEFAULT 'hello@outreach.evolix-studio.in',
    "fromName" TEXT NOT NULL DEFAULT 'EVOLIX STUDIO',
    "replyToEmail" TEXT,
    "htmlContent" TEXT NOT NULL,
    "textContent" TEXT,
    "templateId" UUID,
    "status" "EmailCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "audienceType" TEXT NOT NULL DEFAULT 'ALL_LEADS',
    "audienceFilter" JSONB,
    "dailyCap" INTEGER NOT NULL DEFAULT 30,
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "totalRecipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredCount" INTEGER NOT NULL DEFAULT 0,
    "bouncedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "openedCount" INTEGER NOT NULL DEFAULT 0,
    "clickedCount" INTEGER NOT NULL DEFAULT 0,
    "unsubscribedCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_messages
CREATE TABLE IF NOT EXISTS "email_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "idempotencyKey" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'SENDCOREX',
    "leadId" UUID,
    "clientId" UUID,
    "contactId" UUID,
    "campaignId" UUID,
    "templateId" UUID,
    "communicationLogId" UUID,
    "fromEmail" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "toName" TEXT,
    "replyTo" TEXT,
    "subject" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "textBody" TEXT,
    "status" "EmailDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "direction" TEXT NOT NULL DEFAULT 'OUTBOUND',
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "errorCode" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "nextRetryAt" TIMESTAMP(3),
    "metadata" JSONB,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "complainedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_webhook_events
CREATE TABLE IF NOT EXISTS "email_webhook_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'SENDCOREX',
    "providerMessageId" TEXT,
    "recipient" TEXT,
    "emailMessageId" UUID,
    "payload" JSONB NOT NULL,
    "signature" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_sequences
CREATE TABLE IF NOT EXISTS "email_sequences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "stopOnReply" BOOLEAN NOT NULL DEFAULT true,
    "stopOnLeadWon" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable email_sequence_steps
CREATE TABLE IF NOT EXISTS "email_sequence_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sequenceId" UUID NOT NULL,
    "stepNumber" INTEGER NOT NULL DEFAULT 1,
    "delayDays" INTEGER NOT NULL DEFAULT 0,
    "subject" TEXT NOT NULL,
    "htmlContent" TEXT NOT NULL,
    "textContent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_sequence_steps_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE UNIQUE INDEX IF NOT EXISTS "email_suppressions_email_key" ON "email_suppressions"("email");
CREATE INDEX IF NOT EXISTS "email_suppressions_email_idx" ON "email_suppressions"("email");
CREATE INDEX IF NOT EXISTS "email_suppressions_reason_idx" ON "email_suppressions"("reason");

CREATE UNIQUE INDEX IF NOT EXISTS "email_templates_key_key" ON "email_templates"("key");
CREATE INDEX IF NOT EXISTS "email_templates_key_idx" ON "email_templates"("key");
CREATE INDEX IF NOT EXISTS "email_templates_category_idx" ON "email_templates"("category");

CREATE INDEX IF NOT EXISTS "email_campaigns_status_idx" ON "email_campaigns"("status");
CREATE INDEX IF NOT EXISTS "email_campaigns_createdById_idx" ON "email_campaigns"("createdById");

CREATE UNIQUE INDEX IF NOT EXISTS "email_messages_idempotencyKey_key" ON "email_messages"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "email_messages_providerMessageId_key" ON "email_messages"("providerMessageId");
CREATE INDEX IF NOT EXISTS "email_messages_leadId_idx" ON "email_messages"("leadId");
CREATE INDEX IF NOT EXISTS "email_messages_clientId_idx" ON "email_messages"("clientId");
CREATE INDEX IF NOT EXISTS "email_messages_campaignId_idx" ON "email_messages"("campaignId");
CREATE INDEX IF NOT EXISTS "email_messages_status_idx" ON "email_messages"("status");
CREATE INDEX IF NOT EXISTS "email_messages_toEmail_idx" ON "email_messages"("toEmail");
CREATE INDEX IF NOT EXISTS "email_messages_providerMessageId_idx" ON "email_messages"("providerMessageId");

CREATE UNIQUE INDEX IF NOT EXISTS "email_webhook_events_eventId_key" ON "email_webhook_events"("eventId");
CREATE INDEX IF NOT EXISTS "email_webhook_events_eventId_idx" ON "email_webhook_events"("eventId");
CREATE INDEX IF NOT EXISTS "email_webhook_events_eventType_idx" ON "email_webhook_events"("eventType");
CREATE INDEX IF NOT EXISTS "email_webhook_events_providerMessageId_idx" ON "email_webhook_events"("providerMessageId");
CREATE INDEX IF NOT EXISTS "email_webhook_events_processedAt_idx" ON "email_webhook_events"("processedAt");

CREATE INDEX IF NOT EXISTS "email_sequence_steps_sequenceId_stepNumber_idx" ON "email_sequence_steps"("sequenceId", "stepNumber");

-- AddForeignKeys
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_configs_updatedById_fkey') THEN
        ALTER TABLE "email_configs" ADD CONSTRAINT "email_configs_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_suppressions_leadId_fkey') THEN
        ALTER TABLE "email_suppressions" ADD CONSTRAINT "email_suppressions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_suppressions_clientId_fkey') THEN
        ALTER TABLE "email_suppressions" ADD CONSTRAINT "email_suppressions_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_templates_createdById_fkey') THEN
        ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_campaigns_templateId_fkey') THEN
        ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "email_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_campaigns_createdById_fkey') THEN
        ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_leadId_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_clientId_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_contactId_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_campaignId_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "email_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_templateId_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "email_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_messages_createdById_fkey') THEN
        ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_webhook_events_emailMessageId_fkey') THEN
        ALTER TABLE "email_webhook_events" ADD CONSTRAINT "email_webhook_events_emailMessageId_fkey" FOREIGN KEY ("emailMessageId") REFERENCES "email_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_sequences_createdById_fkey') THEN
        ALTER TABLE "email_sequences" ADD CONSTRAINT "email_sequences_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_sequence_steps_sequenceId_fkey') THEN
        ALTER TABLE "email_sequence_steps" ADD CONSTRAINT "email_sequence_steps_sequenceId_fkey" FOREIGN KEY ("sequenceId") REFERENCES "email_sequences"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

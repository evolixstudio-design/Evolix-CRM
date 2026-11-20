-- Additive only. Rehearse against the isolated database before any production migration.
ALTER TABLE "whatsapp_message_attempts"
  ADD COLUMN "templateLanguageCode" TEXT,
  ADD COLUMN "templateParameters" JSONB;

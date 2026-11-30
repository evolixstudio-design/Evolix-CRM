CREATE TABLE "email_mailboxes" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "encryptedTokens" JSONB NOT NULL,
  "connectionState" TEXT NOT NULL DEFAULT 'CONNECTED',
  "refreshNonce" UUID,
  "cursor" TEXT,
  "lastSyncAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "email_mailboxes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "email_mailboxes_email_key" ON "email_mailboxes"("email");

CREATE TABLE "email_inbox_messages" (
  "id" UUID NOT NULL,
  "mailboxId" UUID NOT NULL,
  "providerUid" TEXT NOT NULL,
  "providerThreadId" TEXT NOT NULL,
  "internetMessageId" TEXT,
  "fromEmail" TEXT NOT NULL,
  "fromName" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "textBody" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "leadId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_inbox_messages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "email_inbox_messages_mailboxId_providerUid_key" ON "email_inbox_messages"("mailboxId", "providerUid");
CREATE INDEX "email_inbox_messages_leadId_receivedAt_id_idx" ON "email_inbox_messages"("leadId", "receivedAt", "id");
CREATE INDEX "email_inbox_messages_receivedAt_id_idx" ON "email_inbox_messages"("receivedAt", "id");
ALTER TABLE "email_inbox_messages" ADD CONSTRAINT "email_inbox_messages_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "email_mailboxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "email_inbox_messages" ADD CONSTRAINT "email_inbox_messages_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

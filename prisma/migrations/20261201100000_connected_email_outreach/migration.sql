-- AlterTable
ALTER TABLE "email_campaigns" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "approvedHash" TEXT,
ADD COLUMN     "approvedSnapshot" JSONB,
ADD COLUMN     "lastRecoveryAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "email_messages" ADD COLUMN     "inReplyTo" TEXT,
ADD COLUMN     "internetMessageId" TEXT,
ADD COLUMN     "isMarketing" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "providerThreadId" TEXT,
ADD COLUMN     "reservedAt" TIMESTAMP(3),
ADD COLUMN     "scheduledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "outreach_lists" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outreach_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_list_members" (
    "id" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "company" TEXT,
    "source" TEXT,
    "promotedLeadId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_list_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_campaign_recipients" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "company" TEXT,
    "messageId" UUID,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "scheduledFor" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_campaign_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_sending_policy" (
    "id" TEXT NOT NULL DEFAULT 'agency',
    "totalDaily" INTEGER NOT NULL DEFAULT 100,
    "marketingRolling" INTEGER NOT NULL DEFAULT 30,
    "updatedById" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_sending_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_send_grants" (
    "userId" UUID NOT NULL,
    "grantedById" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_send_grants_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "outreach_list_members_email_idx" ON "outreach_list_members"("email");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_list_members_listId_email_key" ON "outreach_list_members"("listId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "email_campaign_recipients_messageId_key" ON "email_campaign_recipients"("messageId");

-- CreateIndex
CREATE INDEX "email_campaign_recipients_state_scheduledFor_idx" ON "email_campaign_recipients"("state", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "email_campaign_recipients_campaignId_email_key" ON "email_campaign_recipients"("campaignId", "email");

-- AddForeignKey
ALTER TABLE "outreach_list_members" ADD CONSTRAINT "outreach_list_members_listId_fkey" FOREIGN KEY ("listId") REFERENCES "outreach_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_campaign_recipients" ADD CONSTRAINT "email_campaign_recipients_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "email_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_campaign_recipients" ADD CONSTRAINT "email_campaign_recipients_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "email_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

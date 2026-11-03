-- CreateEnum
CREATE TYPE "NfcTagAction" AS ENUM ('CHECK_IN_ONLY', 'CHECK_OUT_ONLY');

-- CreateEnum
CREATE TYPE "NfcScanStatus" AS ENUM ('SUCCESS', 'FAILED', 'REJECTED', 'DUPLICATE');

-- CreateTable
CREATE TABLE "nfc_tags" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "action" "NfcTagAction" NOT NULL,
    "assignedUserId" UUID,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "lastScannedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "nfc_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nfc_scan_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tagId" UUID,
    "userId" UUID NOT NULL,
    "action" "NfcTagAction" NOT NULL,
    "status" "NfcScanStatus" NOT NULL,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "attendanceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nfc_scan_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nfc_tags_token_key" ON "nfc_tags"("token");

-- CreateIndex
CREATE INDEX "nfc_tags_token_idx" ON "nfc_tags"("token");

-- CreateIndex
CREATE INDEX "nfc_tags_assignedUserId_idx" ON "nfc_tags"("assignedUserId");

-- CreateIndex
CREATE INDEX "nfc_tags_action_idx" ON "nfc_tags"("action");

-- CreateIndex
CREATE INDEX "nfc_tags_isActive_idx" ON "nfc_tags"("isActive");

-- CreateIndex
CREATE INDEX "nfc_scan_logs_tagId_idx" ON "nfc_scan_logs"("tagId");

-- CreateIndex
CREATE INDEX "nfc_scan_logs_userId_idx" ON "nfc_scan_logs"("userId");

-- CreateIndex
CREATE INDEX "nfc_scan_logs_createdAt_idx" ON "nfc_scan_logs"("createdAt");

-- CreateIndex
CREATE INDEX "nfc_scan_logs_status_idx" ON "nfc_scan_logs"("status");

-- AddForeignKey
ALTER TABLE "nfc_tags" ADD CONSTRAINT "nfc_tags_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nfc_scan_logs" ADD CONSTRAINT "nfc_scan_logs_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "nfc_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nfc_scan_logs" ADD CONSTRAINT "nfc_scan_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nfc_scan_logs" ADD CONSTRAINT "nfc_scan_logs_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Sprint 7: Local Ollama AI Worker Queue & State Machine
-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "AiJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "AiTaskType" AS ENUM ('LEAD_SUMMARY', 'MEETING_SUMMARY', 'PROPOSAL_DRAFT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ai_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "taskType" "AiTaskType" NOT NULL,
    "status" "AiJobStatus" NOT NULL DEFAULT 'QUEUED',
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "leaseOwner" TEXT,
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "lastHeartbeatAt" TIMESTAMP(3),
    "idempotencyKey" TEXT,

    CONSTRAINT "ai_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ai_jobs_idempotencyKey_key" ON "ai_jobs"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "ai_jobs_status_availableAt_idx" ON "ai_jobs"("status", "availableAt");
CREATE INDEX IF NOT EXISTS "ai_jobs_leaseExpiresAt_idx" ON "ai_jobs"("leaseExpiresAt");
CREATE INDEX IF NOT EXISTS "ai_jobs_taskType_status_idx" ON "ai_jobs"("taskType", "status");
CREATE INDEX IF NOT EXISTS "ai_jobs_createdById_idx" ON "ai_jobs"("createdById");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;


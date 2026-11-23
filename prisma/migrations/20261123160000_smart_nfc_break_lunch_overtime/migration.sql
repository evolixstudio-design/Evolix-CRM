-- EVOLIX OS — SPRINT 11.2 SMART NFC ATTENDANCE, BREAKS, LUNCH, OVERTIME & BACKLOG RECONCILIATION

-- 1. Extend NfcTagAction enum
ALTER TYPE "NfcTagAction" ADD VALUE IF NOT EXISTS 'LUNCH_TOGGLE';
ALTER TYPE "NfcTagAction" ADD VALUE IF NOT EXISTS 'BREAK_TOGGLE';

-- 2. Create AttendanceState enum
DO $$ BEGIN
  CREATE TYPE "AttendanceState" AS ENUM (
    'NOT_CHECKED_IN',
    'WORKING',
    'ON_LUNCH',
    'ON_BREAK',
    'REGULAR_SHIFT_CLOSED',
    'OVERTIME_WORKING',
    'CHECKED_OUT',
    'EXCEPTION_REQUIRES_REVIEW'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 3. Create AttendanceIntervalType enum
DO $$ BEGIN
  CREATE TYPE "AttendanceIntervalType" AS ENUM (
    'REGULAR_WORK',
    'LUNCH',
    'BREAK',
    'OVERTIME'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 4. Create OvertimeApprovalStatus enum
DO $$ BEGIN
  CREATE TYPE "OvertimeApprovalStatus" AS ENUM (
    'PENDING_APPROVAL',
    'APPROVED',
    'REJECTED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 5. Extend nfc_tags table
ALTER TABLE "nfc_tags" ADD COLUMN IF NOT EXISTS "location" TEXT;

-- 6. Extend attendance table
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "currentState" "AttendanceState" NOT NULL DEFAULT 'NOT_CHECKED_IN';
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "regularMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "lunchMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "breakMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "overtimeMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "cutoffProcessedAt" TIMESTAMP(3);
ALTER TABLE "attendance" ADD COLUMN IF NOT EXISTS "isCutoffProcessed" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "attendance_currentState_idx" ON "attendance"("currentState");

-- 7. Create attendance_intervals table
CREATE TABLE IF NOT EXISTS "attendance_intervals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attendanceId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "type" "AttendanceIntervalType" NOT NULL,
  "startTime" TIMESTAMP(3) NOT NULL,
  "endTime" TIMESTAMP(3),
  "durationMins" INTEGER,
  "isPaid" BOOLEAN NOT NULL DEFAULT true,
  "isFlagged" BOOLEAN NOT NULL DEFAULT false,
  "flagReason" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_intervals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "attendance_intervals_attendanceId_idx" ON "attendance_intervals"("attendanceId");
CREATE INDEX IF NOT EXISTS "attendance_intervals_userId_idx" ON "attendance_intervals"("userId");
CREATE INDEX IF NOT EXISTS "attendance_intervals_type_idx" ON "attendance_intervals"("type");
CREATE INDEX IF NOT EXISTS "attendance_intervals_startTime_idx" ON "attendance_intervals"("startTime");

DO $$ BEGIN
  ALTER TABLE "attendance_intervals" ADD CONSTRAINT "attendance_intervals_attendanceId_fkey"
    FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "attendance_intervals" ADD CONSTRAINT "attendance_intervals_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 8. Create overtime_entries table (Ledger B)
CREATE TABLE IF NOT EXISTS "overtime_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attendanceId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "startTime" TIMESTAMP(3) NOT NULL,
  "endTime" TIMESTAMP(3),
  "durationMins" INTEGER NOT NULL DEFAULT 0,
  "source" TEXT NOT NULL DEFAULT 'NFC',
  "approvalStatus" "OvertimeApprovalStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "approvedById" UUID,
  "approvedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "hourlyRate" DECIMAL(10,2),
  "overtimePay" DECIMAL(10,2),
  "creditedToBacklogMins" INTEGER NOT NULL DEFAULT 0,
  "isPaid" BOOLEAN NOT NULL DEFAULT false,
  "payrollRunId" UUID,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "overtime_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "overtime_entries_userId_idx" ON "overtime_entries"("userId");
CREATE INDEX IF NOT EXISTS "overtime_entries_attendanceId_idx" ON "overtime_entries"("attendanceId");
CREATE INDEX IF NOT EXISTS "overtime_entries_date_idx" ON "overtime_entries"("date");
CREATE INDEX IF NOT EXISTS "overtime_entries_approvalStatus_idx" ON "overtime_entries"("approvalStatus");

DO $$ BEGIN
  ALTER TABLE "overtime_entries" ADD CONSTRAINT "overtime_entries_attendanceId_fkey"
    FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "overtime_entries" ADD CONSTRAINT "overtime_entries_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "overtime_entries" ADD CONSTRAINT "overtime_entries_approvedById_fkey"
    FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "overtime_entries" ADD CONSTRAINT "overtime_entries_payrollRunId_fkey"
    FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 9. Create attendance_backlog_adjustments table (Ledger A & C)
CREATE TABLE IF NOT EXISTS "attendance_backlog_adjustments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "attendanceId" UUID,
  "overtimeEntryId" UUID,
  "month" INTEGER NOT NULL,
  "year" INTEGER NOT NULL,
  "backlogMinutes" INTEGER NOT NULL,
  "creditedMinutes" INTEGER NOT NULL,
  "remainingBacklogMins" INTEGER NOT NULL,
  "hourlyRate" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "adjustedDeduction" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "reason" TEXT NOT NULL,
  "approvedById" UUID,
  "approvedAt" TIMESTAMP(3),
  "payrollRunId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_backlog_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "attendance_backlog_adjustments_userId_idx" ON "attendance_backlog_adjustments"("userId");
CREATE INDEX IF NOT EXISTS "attendance_backlog_adjustments_month_year_idx" ON "attendance_backlog_adjustments"("month", "year");

DO $$ BEGIN
  ALTER TABLE "attendance_backlog_adjustments" ADD CONSTRAINT "attendance_backlog_adjustments_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "attendance_backlog_adjustments" ADD CONSTRAINT "attendance_backlog_adjustments_attendanceId_fkey"
    FOREIGN KEY ("attendanceId") REFERENCES "attendance"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "attendance_backlog_adjustments" ADD CONSTRAINT "attendance_backlog_adjustments_approvedById_fkey"
    FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "attendance_backlog_adjustments" ADD CONSTRAINT "attendance_backlog_adjustments_payrollRunId_fkey"
    FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 10. Extend payslips table
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "overtimeHours" DECIMAL(8,2) NOT NULL DEFAULT 0;
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "overtimePay" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "paidBreakMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "paidLunchMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payslips" ADD COLUMN IF NOT EXISTS "backlogAdjustmentAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

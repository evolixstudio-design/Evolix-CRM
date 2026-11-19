-- Migration: 20261118000000_add_payroll_and_leave_management
-- Description: Adds Employee Salary Settings, Salary Revisions, Payroll Runs, Payslips, and Leave Requests

-- Enums
DO $$ BEGIN
    CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'PAID');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "PayrollPaymentStatus" AS ENUM ('UNPAID', 'PROCESSING', 'PAID');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "PayrollCalculationBasis" AS ENUM ('CALENDAR_DAYS', 'FIXED_26_DAYS', 'WORKING_DAYS');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "LeaveType" AS ENUM ('PAID', 'UNPAID', 'CASUAL', 'SICK');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 1. Employee Salary Settings
CREATE TABLE IF NOT EXISTS "employee_salary_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "baseSalary" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "hra" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "specialAllowance" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "otherAllowances" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "effectiveDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calculationBasis" "PayrollCalculationBasis" NOT NULL DEFAULT 'FIXED_26_DAYS',
    "scheduledDaysBasis" INTEGER NOT NULL DEFAULT 26,
    "paidLeaveMonthlyQuota" DECIMAL(4, 1) NOT NULL DEFAULT 1.5,
    "pfDeduction" BOOLEAN NOT NULL DEFAULT false,
    "pfEmployeeRate" DECIMAL(5, 2) NOT NULL DEFAULT 12.0,
    "ptDeduction" BOOLEAN NOT NULL DEFAULT false,
    "ptMonthlyAmount" DECIMAL(10, 2) NOT NULL DEFAULT 200.0,
    "tdsMonthlyAmount" DECIMAL(10, 2) NOT NULL DEFAULT 0,
    "isShadowMode" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_salary_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "employee_salary_settings_userId_key" ON "employee_salary_settings"("userId");

-- 2. Salary Revision History
CREATE TABLE IF NOT EXISTS "salary_revision_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "salarySettingId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "changedById" UUID NOT NULL,
    "previousBase" DECIMAL(12, 2) NOT NULL,
    "newBase" DECIMAL(12, 2) NOT NULL,
    "previousGross" DECIMAL(12, 2) NOT NULL,
    "newGross" DECIMAL(12, 2) NOT NULL,
    "reason" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_revision_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "salary_revision_history_userId_idx" ON "salary_revision_history"("userId");
CREATE INDEX IF NOT EXISTS "salary_revision_history_salarySettingId_idx" ON "salary_revision_history"("salarySettingId");

-- 3. Payroll Runs
CREATE TABLE IF NOT EXISTS "payroll_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "isShadowMode" BOOLEAN NOT NULL DEFAULT true,
    "totalGross" DECIMAL(14, 2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(14, 2) NOT NULL DEFAULT 0,
    "totalNet" DECIMAL(14, 2) NOT NULL DEFAULT 0,
    "totalEmployees" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "lockedById" UUID,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payroll_runs_month_year_key" ON "payroll_runs"("month", "year");
CREATE INDEX IF NOT EXISTS "payroll_runs_year_month_idx" ON "payroll_runs"("year", "month");
CREATE INDEX IF NOT EXISTS "payroll_runs_status_idx" ON "payroll_runs"("status");

-- 4. Payslips
CREATE TABLE IF NOT EXISTS "payslips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payrollRunId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "baseSalary" DECIMAL(12, 2) NOT NULL,
    "hra" DECIMAL(12, 2) NOT NULL,
    "specialAllowance" DECIMAL(12, 2) NOT NULL,
    "otherAllowances" DECIMAL(12, 2) NOT NULL,
    "grossEarnings" DECIMAL(12, 2) NOT NULL,
    "calculationBasis" "PayrollCalculationBasis" NOT NULL DEFAULT 'FIXED_26_DAYS',
    "scheduledDays" INTEGER NOT NULL DEFAULT 26,
    "presentDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "halfDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "paidLeaveDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "unpaidLeaveDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "weeklyOffDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "publicHolidayDays" DECIMAL(5, 1) NOT NULL DEFAULT 0,
    "lateDays" INTEGER NOT NULL DEFAULT 0,
    "payableDays" DECIMAL(5, 2) NOT NULL,
    "unpaidAbsenceDeduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "pfDeduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "ptDeduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "tdsDeduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "otherDeductions" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "netSalary" DECIMAL(12, 2) NOT NULL,
    "paymentStatus" "PayrollPaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "paymentMethod" TEXT,
    "paymentReference" TEXT,
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,
    "pdfGeneratedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payslips_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payslips_payrollRunId_userId_key" ON "payslips"("payrollRunId", "userId");
CREATE INDEX IF NOT EXISTS "payslips_userId_idx" ON "payslips"("userId");
CREATE INDEX IF NOT EXISTS "payslips_payrollRunId_idx" ON "payslips"("payrollRunId");
CREATE INDEX IF NOT EXISTS "payslips_paymentStatus_idx" ON "payslips"("paymentStatus");

-- 5. Leave Requests
CREATE TABLE IF NOT EXISTS "leave_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "days" DECIMAL(4, 1) NOT NULL DEFAULT 1.0,
    "type" "LeaveType" NOT NULL DEFAULT 'PAID',
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "leave_requests_userId_status_idx" ON "leave_requests"("userId", "status");
CREATE INDEX IF NOT EXISTS "leave_requests_startDate_endDate_idx" ON "leave_requests"("startDate", "endDate");

-- Foreign Keys
DO $$ BEGIN
    ALTER TABLE "employee_salary_settings" ADD CONSTRAINT "employee_salary_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "salary_revision_history" ADD CONSTRAINT "salary_revision_history_salarySettingId_fkey" FOREIGN KEY ("salarySettingId") REFERENCES "employee_salary_settings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "salary_revision_history" ADD CONSTRAINT "salary_revision_history_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "salary_revision_history" ADD CONSTRAINT "salary_revision_history_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_lockedById_fkey" FOREIGN KEY ("lockedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "payslips" ADD CONSTRAINT "payslips_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "payslips" ADD CONSTRAINT "payslips_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

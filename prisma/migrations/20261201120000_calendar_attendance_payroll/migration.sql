-- AlterTable
ALTER TABLE "attendance_backlog_adjustments" ADD COLUMN     "allocations" JSONB,
ADD COLUMN     "isCancelled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "employee_salary_settings" ADD COLUMN     "deductionProration" TEXT NOT NULL DEFAULT 'UNCONFIGURED',
ADD COLUMN     "employmentEndDate" DATE,
ADD COLUMN     "employmentStartDate" DATE,
ADD COLUMN     "salaryProration" TEXT NOT NULL DEFAULT 'UNCONFIGURED';

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "payrollPayslipId" UUID;

-- AlterTable
ALTER TABLE "payslips" ADD COLUMN     "sourceDetails" JSONB;

-- AlterTable
ALTER TABLE "salary_revision_history" ADD COLUMN     "newPolicy" JSONB,
ADD COLUMN     "previousPolicy" JSONB;

-- CreateTable
CREATE TABLE "work_calendar_versions" (
    "id" UUID NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "rules" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "approvedById" UUID NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_calendar_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_calendar_exceptions" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "userId" UUID,
    "kind" TEXT NOT NULL,
    "shiftStart" TEXT,
    "shiftEnd" TEXT,
    "reason" TEXT NOT NULL,
    "approvedById" UUID NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_calendar_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_correction_requests" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "requestedCheckIn" TIMESTAMP(3),
    "requestedCheckOut" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewReason" TEXT,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_correction_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_day_reviews" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "requiredMinutes" INTEGER NOT NULL,
    "creditedMinutes" INTEGER NOT NULL,
    "shortfallMinutes" INTEGER NOT NULL,
    "deductionUnits" DECIMAL(3,1) NOT NULL,
    "correctionId" UUID,
    "notes" TEXT NOT NULL,
    "reviewedById" UUID NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_day_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_adjustments" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sourcePayslipId" UUID NOT NULL,
    "targetMonth" INTEGER NOT NULL,
    "targetYear" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMP(3),
    "payrollRunId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "work_calendar_versions_effectiveFrom_key" ON "work_calendar_versions"("effectiveFrom");

-- CreateIndex
CREATE INDEX "work_calendar_exceptions_date_userId_idx" ON "work_calendar_exceptions"("date", "userId");

-- CreateIndex
CREATE INDEX "attendance_correction_requests_userId_date_status_idx" ON "attendance_correction_requests"("userId", "date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_day_reviews_userId_date_key" ON "attendance_day_reviews"("userId", "date");

-- CreateIndex
CREATE INDEX "payroll_adjustments_targetYear_targetMonth_status_idx" ON "payroll_adjustments"("targetYear", "targetMonth", "status");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_payrollPayslipId_key" ON "expenses"("payrollPayslipId");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_payrollPayslipId_fkey" FOREIGN KEY ("payrollPayslipId") REFERENCES "payslips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_correction_requests" ADD CONSTRAINT "attendance_correction_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_day_reviews" ADD CONSTRAINT "attendance_day_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_sourcePayslipId_fkey" FOREIGN KEY ("sourcePayslipId") REFERENCES "payslips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

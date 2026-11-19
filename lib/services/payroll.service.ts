import { prisma } from "@/lib/db/prisma";
import { Prisma, PayrollRunStatus, PayrollPaymentStatus, PayrollCalculationBasis, LeaveType, LeaveStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { requireCoFounder, requireAuth } from "@/lib/permissions";
import { AuthUser } from "@/types";

export interface SalarySettingInput {
  userId: string;
  baseSalary: number | string;
  hra?: number | string;
  specialAllowance?: number | string;
  otherAllowances?: number | string;
  effectiveDate?: string | Date;
  calculationBasis?: PayrollCalculationBasis;
  scheduledDaysBasis?: number;
  paidLeaveMonthlyQuota?: number;
  pfDeduction?: boolean;
  pfEmployeeRate?: number;
  ptDeduction?: boolean;
  ptMonthlyAmount?: number;
  tdsMonthlyAmount?: number;
  isShadowMode?: boolean;
  notes?: string | null;
  reason?: string | null;
}

export interface PayrollRunGenerateInput {
  month: number; // 1 - 12
  year: number;  // e.g. 2026
  notes?: string;
  isShadowMode?: boolean;
}

export interface AttendanceReconciliationSummary {
  userId: string;
  userName: string;
  email: string;
  scheduledDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  weeklyOffDays: number;
  publicHolidayDays: number;
  lateDays: number;
  missingPunches: number;
  effectivePayableDays: number;
  unresolvedExceptions: string[];
}

/**
 * Decimal round to 2 decimal places (Banker's / Financial rounding)
 */
export function roundDecimal(val: Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(val.toFixed(2));
}

/**
 * Configure or Update Employee Salary Settings (Founders only)
 * Tracks historical revisions if base or gross salary changes.
 */
export async function upsertEmployeeSalarySetting(
  actor: AuthUser,
  input: SalarySettingInput
) {
  await requireCoFounder(actor);

  const targetUser = await prisma.user.findUnique({
    where: { id: input.userId },
  });
  if (!targetUser) {
    throw AppError.notFound("Target employee not found.");
  }

  const baseSalary = new Prisma.Decimal(input.baseSalary || 0);
  const hra = new Prisma.Decimal(input.hra || 0);
  const specialAllowance = new Prisma.Decimal(input.specialAllowance || 0);
  const otherAllowances = new Prisma.Decimal(input.otherAllowances || 0);
  const newGross = baseSalary.plus(hra).plus(specialAllowance).plus(otherAllowances);

  const existing = await prisma.employeeSalarySetting.findUnique({
    where: { userId: input.userId },
  });

  const effectiveDate = input.effectiveDate ? new Date(input.effectiveDate) : new Date();

  const setting = await prisma.$transaction(async (tx) => {
    let result;
    if (existing) {
      const prevGross = existing.baseSalary
        .plus(existing.hra)
        .plus(existing.specialAllowance)
        .plus(existing.otherAllowances);

      result = await tx.employeeSalarySetting.update({
        where: { id: existing.id },
        data: {
          baseSalary,
          hra,
          specialAllowance,
          otherAllowances,
          effectiveDate,
          calculationBasis: input.calculationBasis || existing.calculationBasis,
          scheduledDaysBasis: input.scheduledDaysBasis ?? existing.scheduledDaysBasis,
          paidLeaveMonthlyQuota: input.paidLeaveMonthlyQuota ?? existing.paidLeaveMonthlyQuota,
          pfDeduction: input.pfDeduction ?? existing.pfDeduction,
          pfEmployeeRate: input.pfEmployeeRate ? new Prisma.Decimal(input.pfEmployeeRate) : existing.pfEmployeeRate,
          ptDeduction: input.ptDeduction ?? existing.ptDeduction,
          ptMonthlyAmount: input.ptMonthlyAmount ? new Prisma.Decimal(input.ptMonthlyAmount) : existing.ptMonthlyAmount,
          tdsMonthlyAmount: input.tdsMonthlyAmount ? new Prisma.Decimal(input.tdsMonthlyAmount) : existing.tdsMonthlyAmount,
          isShadowMode: input.isShadowMode ?? existing.isShadowMode,
          notes: input.notes !== undefined ? input.notes : existing.notes,
        },
      });

      // Record revision if salary changed
      if (!existing.baseSalary.equals(baseSalary) || !prevGross.equals(newGross)) {
        await tx.salaryRevisionHistory.create({
          data: {
            salarySettingId: existing.id,
            userId: input.userId,
            changedById: actor.id,
            previousBase: existing.baseSalary,
            newBase: baseSalary,
            previousGross: prevGross,
            newGross,
            reason: input.reason || "Scheduled compensation revision",
            effectiveDate,
          },
        });
      }
    } else {
      result = await tx.employeeSalarySetting.create({
        data: {
          userId: input.userId,
          baseSalary,
          hra,
          specialAllowance,
          otherAllowances,
          effectiveDate,
          calculationBasis: input.calculationBasis || PayrollCalculationBasis.FIXED_26_DAYS,
          scheduledDaysBasis: input.scheduledDaysBasis ?? 26,
          paidLeaveMonthlyQuota: input.paidLeaveMonthlyQuota ?? 1.5,
          pfDeduction: input.pfDeduction ?? false,
          pfEmployeeRate: input.pfEmployeeRate ? new Prisma.Decimal(input.pfEmployeeRate) : 12.0,
          ptDeduction: input.ptDeduction ?? false,
          ptMonthlyAmount: input.ptMonthlyAmount ? new Prisma.Decimal(input.ptMonthlyAmount) : 200.0,
          tdsMonthlyAmount: input.tdsMonthlyAmount ? new Prisma.Decimal(input.tdsMonthlyAmount) : 0,
          isShadowMode: input.isShadowMode ?? true,
          notes: input.notes || null,
        },
      });

      await tx.salaryRevisionHistory.create({
        data: {
          salarySettingId: result.id,
          userId: input.userId,
          changedById: actor.id,
          previousBase: new Prisma.Decimal(0),
          newBase: baseSalary,
          previousGross: new Prisma.Decimal(0),
          newGross,
          reason: input.reason || "Initial salary structure configuration",
          effectiveDate,
        },
      });
    }

    return result;
  });

  return setting;
}

/**
 * List all employee salary settings (Founders only)
 */
export async function getEmployeeSalarySettings(actor: AuthUser) {
  await requireCoFounder(actor);

  return await prisma.employeeSalarySetting.findMany({
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          department: true,
          isActive: true,
        },
      },
      revisions: {
        orderBy: { createdAt: "desc" },
        take: 5,
        include: {
          changedBy: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Reconcile monthly attendance and leave records for a specific month and year
 */
export async function reconcileMonthlyAttendance(
  month: number, // 1 - 12
  year: number
): Promise<{
  periodStart: Date;
  periodEnd: Date;
  totalDaysInMonth: number;
  reconciliations: AttendanceReconciliationSummary[];
}> {
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const totalDaysInMonth = new Date(year, month, 0).getDate();

  // Get all active users with salary settings or active team members
  const users = await prisma.user.findMany({
    where: { isActive: true },
    include: { salarySetting: true },
    orderBy: { name: "asc" },
  });

  // Fetch all attendance records in this period
  const attendances = await prisma.attendance.findMany({
    where: {
      date: {
        gte: periodStart,
        lte: periodEnd,
      },
    },
  });

  // Fetch approved leave requests in this period
  const leaves = await prisma.leaveRequest.findMany({
    where: {
      status: LeaveStatus.APPROVED,
      startDate: { lte: periodEnd },
      endDate: { gte: periodStart },
    },
  });

  const reconciliations: AttendanceReconciliationSummary[] = users.map((u) => {
    const userAtts = attendances.filter((a) => a.userId === u.id);
    const userLeaves = leaves.filter((l) => l.userId === u.id);

    const setting = u.salarySetting;
    let scheduledDays = setting?.scheduledDaysBasis || 26;
    if (setting?.calculationBasis === PayrollCalculationBasis.CALENDAR_DAYS) {
      scheduledDays = totalDaysInMonth;
    } else if (setting?.calculationBasis === PayrollCalculationBasis.WORKING_DAYS) {
      scheduledDays = Math.max(1, totalDaysInMonth - 4); // Standard weekly off exclusion
    }

    let presentDays = 0;
    let halfDays = 0;
    let lateDays = 0;
    let missingPunches = 0;
    const unresolvedExceptions: string[] = [];

    userAtts.forEach((att) => {
      if (att.checkIn && att.checkOut) {
        if (att.status === "HALF_DAY") {
          halfDays += 1;
        } else if (att.durationMinutes && att.durationMinutes < 240) {
          unresolvedExceptions.push(`Shift under 4h on ${att.date.toISOString().split("T")[0]} (${att.durationMinutes} mins) - Flagged for Founder Review`);
          // Founder safety: Do not automatically dock salary without human review
          presentDays += 1;
        } else {
          presentDays += 1;
        }
      } else if (att.checkIn && !att.checkOut) {
        missingPunches += 1;
        unresolvedExceptions.push(`Missing checkout on ${att.date.toISOString().split("T")[0]}`);
        halfDays += 1; // provisional default until regularized
      } else if (att.status === "HALF_DAY") {
        halfDays += 1;
      }
    });

    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;

    userLeaves.forEach((lv) => {
      const daysCount = Number(lv.days);
      if (lv.type === "PAID" || lv.type === "CASUAL" || lv.type === "SICK") {
        paidLeaveDays += daysCount;
      } else {
        unpaidLeaveDays += daysCount;
      }
    });

    // Count explicit unpaid absence attendance records
    userAtts.forEach((att) => {
      if (att.status === "ABSENT") {
        unpaidLeaveDays += 1;
      }
    });

    // Approximate weekly offs (4 Sundays)
    const weeklyOffDays = 4;
    const publicHolidayDays = 0;

    // Calculate effective payable days
    let effectivePayableDays = presentDays + halfDays * 0.5 + paidLeaveDays;
    if (setting?.calculationBasis === PayrollCalculationBasis.CALENDAR_DAYS) {
      effectivePayableDays += weeklyOffDays + publicHolidayDays;
    }

    // Cap at scheduled days
    effectivePayableDays = Math.min(scheduledDays, Math.max(0, effectivePayableDays));

    return {
      userId: u.id,
      userName: u.name,
      email: u.email,
      scheduledDays,
      presentDays,
      halfDays,
      paidLeaveDays,
      unpaidLeaveDays,
      weeklyOffDays,
      publicHolidayDays,
      lateDays,
      missingPunches,
      effectivePayableDays,
      unresolvedExceptions,
    };
  });

  return {
    periodStart,
    periodEnd,
    totalDaysInMonth,
    reconciliations,
  };
}

/**
 * Generate or Recalculate Draft Payroll for a Given Month & Year (Founders only)
 * Idempotent: Overwrites existing DRAFT or UNDER_REVIEW runs cleanly; prevents mutating LOCKED/PAID runs.
 */
export async function generateDraftPayrollRun(
  actor: AuthUser,
  input: PayrollRunGenerateInput
) {
  await requireCoFounder(actor);

  const { month, year } = input;
  if (month < 1 || month > 12) {
    throw AppError.badRequest("Month must be between 1 and 12.");
  }

  // Check if a locked or paid run already exists
  const existingRun = await prisma.payrollRun.findUnique({
    where: { month_year: { month, year } },
    include: { payslips: true },
  });

  if (existingRun && (existingRun.status === PayrollRunStatus.LOCKED || existingRun.status === PayrollRunStatus.PAID)) {
    throw AppError.badRequest(`Payroll run for ${month}/${year} is locked/paid and cannot be regenerated.`);
  }

  const reconciliationData = await reconcileMonthlyAttendance(month, year);
  const { periodStart, periodEnd, reconciliations } = reconciliationData;

  const users = await prisma.user.findMany({
    where: { isActive: true },
    include: { salarySetting: true },
  });

  // Calculate payslip for each employee with exact Decimal arithmetic
  const payslipDrafts: any[] = [];
  let totalGross = new Prisma.Decimal(0);
  let totalDeductions = new Prisma.Decimal(0);
  let totalNet = new Prisma.Decimal(0);

  for (const user of users) {
    const setting = user.salarySetting;
    if (!setting) continue; // Skip users without configured salary structure

    const recon = reconciliations.find((r) => r.userId === user.id) || {
      scheduledDays: setting.scheduledDaysBasis,
      presentDays: setting.scheduledDaysBasis,
      halfDays: 0,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      weeklyOffDays: 4,
      publicHolidayDays: 0,
      lateDays: 0,
      effectivePayableDays: setting.scheduledDaysBasis,
      unresolvedExceptions: [],
    };

    const scheduledDays = setting.scheduledDaysBasis || 26;
    const baseSalary = setting.baseSalary;
    const hra = setting.hra;
    const specialAllowance = setting.specialAllowance;
    const otherAllowances = setting.otherAllowances;
    const grossEarnings = baseSalary.plus(hra).plus(specialAllowance).plus(otherAllowances);

    // Calculate unpaid absence deduction:
    // Formula: Gross * UnpaidDays / ScheduledDays
    const unpaidDays = new Prisma.Decimal(recon.unpaidLeaveDays);
    let unpaidDeduction = new Prisma.Decimal(0);
    if (unpaidDays.greaterThan(0) && scheduledDays > 0) {
      unpaidDeduction = roundDecimal(
        grossEarnings.times(unpaidDays).dividedBy(new Prisma.Decimal(scheduledDays))
      );
    }

    // Statutory deductions
    let pfDeduction = new Prisma.Decimal(0);
    if (setting.pfDeduction) {
      // 12% of basic
      pfDeduction = roundDecimal(baseSalary.times(setting.pfEmployeeRate).dividedBy(new Prisma.Decimal(100)));
    }

    let ptDeduction = new Prisma.Decimal(0);
    if (setting.ptDeduction) {
      ptDeduction = setting.ptMonthlyAmount;
    }

    let tdsDeduction = setting.tdsMonthlyAmount;

    const empTotalDeductions = unpaidDeduction.plus(pfDeduction).plus(ptDeduction).plus(tdsDeduction);
    const netSalary = roundDecimal(grossEarnings.minus(empTotalDeductions));

    totalGross = totalGross.plus(grossEarnings);
    totalDeductions = totalDeductions.plus(empTotalDeductions);
    totalNet = totalNet.plus(netSalary);

    payslipDrafts.push({
      userId: user.id,
      baseSalary,
      hra,
      specialAllowance,
      otherAllowances,
      grossEarnings,
      calculationBasis: setting.calculationBasis,
      scheduledDays,
      presentDays: new Prisma.Decimal(recon.presentDays),
      halfDays: new Prisma.Decimal(recon.halfDays),
      paidLeaveDays: new Prisma.Decimal(recon.paidLeaveDays),
      unpaidLeaveDays: unpaidDays,
      weeklyOffDays: new Prisma.Decimal(recon.weeklyOffDays),
      publicHolidayDays: new Prisma.Decimal(recon.publicHolidayDays),
      lateDays: recon.lateDays,
      payableDays: new Prisma.Decimal(recon.effectivePayableDays),
      unpaidAbsenceDeduction: unpaidDeduction,
      pfDeduction,
      ptDeduction,
      tdsDeduction,
      otherDeductions: new Prisma.Decimal(0),
      totalDeductions: empTotalDeductions,
      netSalary,
      paymentStatus: PayrollPaymentStatus.UNPAID,
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    let run;
    if (existingRun) {
      // Delete previous draft payslips to maintain clean idempotency
      await tx.payslip.deleteMany({
        where: { payrollRunId: existingRun.id },
      });

      run = await tx.payrollRun.update({
        where: { id: existingRun.id },
        data: {
          periodStart,
          periodEnd,
          status: PayrollRunStatus.DRAFT,
          isShadowMode: input.isShadowMode ?? existingRun.isShadowMode,
          totalGross,
          totalDeductions,
          totalNet,
          totalEmployees: payslipDrafts.length,
          notes: input.notes ?? existingRun.notes,
        },
      });
    } else {
      run = await tx.payrollRun.create({
        data: {
          month,
          year,
          periodStart,
          periodEnd,
          status: PayrollRunStatus.DRAFT,
          isShadowMode: input.isShadowMode ?? true,
          totalGross,
          totalDeductions,
          totalNet,
          totalEmployees: payslipDrafts.length,
          notes: input.notes || "Automated draft calculation",
          createdById: actor.id,
        },
      });
    }

    // Insert new payslip records
    for (const draft of payslipDrafts) {
      await tx.payslip.create({
        data: {
          ...draft,
          payrollRunId: run.id,
        },
      });
    }

    return await tx.payrollRun.findUnique({
      where: { id: run.id },
      include: {
        payslips: {
          include: {
            user: { select: { id: true, name: true, email: true, department: true } },
          },
        },
        createdBy: { select: { id: true, name: true } },
      },
    });
  });

  return result;
}

/**
 * List all payroll runs
 */
export async function getPayrollRuns(actor: AuthUser) {
  await requireCoFounder(actor);

  return await prisma.payrollRun.findMany({
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: {
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      lockedBy: { select: { id: true, name: true } },
      _count: { select: { payslips: true } },
    },
  });
}

/**
 * Get detailed payroll run with all payslips (Founders only)
 */
export async function getPayrollRunDetails(actor: AuthUser, id: string) {
  await requireCoFounder(actor);

  const run = await prisma.payrollRun.findUnique({
    where: { id },
    include: {
      payslips: {
        include: {
          user: { select: { id: true, name: true, email: true, department: true, role: true } },
        },
        orderBy: { user: { name: "asc" } },
      },
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      lockedBy: { select: { id: true, name: true } },
    },
  });

  if (!run) {
    throw AppError.notFound("Payroll run not found.");
  }

  return run;
}

/**
 * Update Payroll Run Status (Review, Approve, Lock)
 */
export async function updatePayrollRunStatus(
  actor: AuthUser,
  id: string,
  targetStatus: PayrollRunStatus
) {
  await requireCoFounder(actor);

  const existing = await prisma.payrollRun.findUnique({
    where: { id },
  });
  if (!existing) {
    throw AppError.notFound("Payroll run not found.");
  }

  if (existing.status === PayrollRunStatus.LOCKED && targetStatus !== PayrollRunStatus.PAID) {
    throw AppError.badRequest("Locked payroll runs cannot be modified or unlocked.");
  }

  // Prevent marking shadow mode runs as PAID without explicit compliance graduation
  if (existing.isShadowMode && targetStatus === PayrollRunStatus.PAID) {
    throw AppError.badRequest(
      "Shadow-mode payroll runs cannot be marked as PAID. Explicit founder compliance approval is required to graduate from shadow mode."
    );
  }

  const updateData: any = { status: targetStatus };

  if (targetStatus === PayrollRunStatus.APPROVED) {
    updateData.approvedById = actor.id;
    updateData.approvedAt = new Date();
  } else if (targetStatus === PayrollRunStatus.LOCKED) {
    updateData.lockedById = actor.id;
    updateData.lockedAt = new Date();
  }

  return await prisma.payrollRun.update({
    where: { id },
    data: updateData,
    include: {
      approvedBy: { select: { id: true, name: true } },
      lockedBy: { select: { id: true, name: true } },
    },
  });
}

/**
 * Record Payment Status for a specific payslip (Founders only)
 */
export async function recordPayslipPayment(
  actor: AuthUser,
  payslipId: string,
  paymentData: {
    status: PayrollPaymentStatus;
    paymentMethod?: string;
    paymentReference?: string;
    paidAt?: Date | string;
    notes?: string;
  }
) {
  await requireCoFounder(actor);

  const payslip = await prisma.payslip.findUnique({
    where: { id: payslipId },
    include: { payrollRun: true },
  });
  if (!payslip) {
    throw AppError.notFound("Payslip not found.");
  }

  // Guarantee zero automated or unapproved bank payouts while run is in shadow mode
  if (payslip.payrollRun.isShadowMode && paymentData.status === PayrollPaymentStatus.PAID) {
    throw AppError.badRequest(
      "Cannot record bank disbursement on a shadow-mode payroll run. Formal compliance and founder signoff required."
    );
  }

  return await prisma.payslip.update({
    where: { id: payslipId },
    data: {
      paymentStatus: paymentData.status,
      paymentMethod: paymentData.paymentMethod || null,
      paymentReference: paymentData.paymentReference || null,
      paidAt: paymentData.paidAt ? new Date(paymentData.paidAt) : new Date(),
      notes: paymentData.notes || null,
    },
  });
}

/**
 * Get individual payslip by ID (Accessible by target employee or Founder)
 */
export async function getPayslipById(actor: AuthUser, id: string) {
  await requireAuth(actor);

  const payslip = await prisma.payslip.findUnique({
    where: { id },
    include: {
      payrollRun: true,
      user: { select: { id: true, name: true, email: true, department: true, role: true } },
    },
  });

  if (!payslip) {
    throw AppError.notFound("Payslip not found.");
  }

  // Authorization: Non-founders can only view their own payslip
  if (actor.role !== "CO_FOUNDER" && payslip.userId !== actor.id) {
    throw AppError.forbidden("Access denied: You can only view your own payslip.");
  }

  return payslip;
}

/**
 * Get current user's personal payslips history
 */
export async function getMyPayslips(actor: AuthUser) {
  await requireAuth(actor);

  return await prisma.payslip.findMany({
    where: { userId: actor.id },
    include: {
      payrollRun: {
        select: {
          id: true,
          month: true,
          year: true,
          status: true,
          periodStart: true,
          periodEnd: true,
        },
      },
    },
    orderBy: [{ payrollRun: { year: "desc" } }, { payrollRun: { month: "desc" } }],
  });
}

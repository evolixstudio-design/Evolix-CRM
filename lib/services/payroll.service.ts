import { prisma } from "@/lib/db/prisma";
import { Prisma, PayrollRunStatus, PayrollPaymentStatus, PayrollCalculationBasis, LeaveStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { requireCoFounder, requireAuth } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { parsePayrollInput, salarySettingSchema, payrollGenerateSchema, payrollPeriodSchema, payrollPaymentSchema, payrollStatusSchema } from "@/lib/validation/payroll";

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
  ptMonthlyAmount?: number | string;
  tdsMonthlyAmount?: number | string;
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
 * Round payroll currency to two decimal places using explicit half-up rounding.
 */
export function roundDecimal(val: Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(val.toFixed(2, Prisma.Decimal.ROUND_HALF_UP));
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
  input = parsePayrollInput(salarySettingSchema, input);

  const targetUser = await prisma.user.findUnique({
    where: { id: input.userId },
  });
  if (!targetUser) {
    throw AppError.notFound("Target employee not found.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.employeeSalarySetting.findUnique({ where: { userId: input.userId } });
    const baseSalary = new Prisma.Decimal(input.baseSalary);
    const hra = new Prisma.Decimal(input.hra ?? existing?.hra ?? 0);
    const specialAllowance = new Prisma.Decimal(input.specialAllowance ?? existing?.specialAllowance ?? 0);
    const otherAllowances = new Prisma.Decimal(input.otherAllowances ?? existing?.otherAllowances ?? 0);
    const newGross = baseSalary.plus(hra).plus(specialAllowance).plus(otherAllowances);

    const compensationChanged = existing && (!existing.baseSalary.equals(baseSalary) || !existing.hra.equals(hra) || !existing.specialAllowance.equals(specialAllowance) || !existing.otherAllowances.equals(otherAllowances));
    const effectiveDate = input.effectiveDate ? new Date(input.effectiveDate) : compensationChanged || !existing ? new Date() : existing.effectiveDate;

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
          pfEmployeeRate: input.pfEmployeeRate !== undefined ? new Prisma.Decimal(input.pfEmployeeRate) : existing.pfEmployeeRate,
          ptDeduction: input.ptDeduction ?? existing.ptDeduction,
          ptMonthlyAmount: input.ptMonthlyAmount !== undefined ? new Prisma.Decimal(input.ptMonthlyAmount) : existing.ptMonthlyAmount,
          tdsMonthlyAmount: input.tdsMonthlyAmount !== undefined ? new Prisma.Decimal(input.tdsMonthlyAmount) : existing.tdsMonthlyAmount,
          isShadowMode: input.isShadowMode ?? existing.isShadowMode,
          notes: input.notes !== undefined ? input.notes : existing.notes,
        },
      });

      // Record revision if salary changed
      if (compensationChanged) {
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
          pfEmployeeRate: input.pfEmployeeRate !== undefined ? new Prisma.Decimal(input.pfEmployeeRate) : 12.0,
          ptDeduction: input.ptDeduction ?? false,
          ptMonthlyAmount: input.ptMonthlyAmount !== undefined ? new Prisma.Decimal(input.ptMonthlyAmount) : 200.0,
          tdsMonthlyAmount: input.tdsMonthlyAmount !== undefined ? new Prisma.Decimal(input.tdsMonthlyAmount) : 0,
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
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 });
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
  month: number,
  year: number,
  db: Prisma.TransactionClient = prisma
): Promise<{
  periodStart: Date;
  periodEnd: Date;
  totalDaysInMonth: number;
  reconciliations: AttendanceReconciliationSummary[];
}> {
  parsePayrollInput(payrollPeriodSchema, { month, year });
  const offset = 330 * 60_000;
  const periodStart = new Date(Date.UTC(year, month - 1, 1) - offset);
  const nextMonth = new Date(Date.UTC(year, month, 1) - offset);
  const periodEnd = new Date(nextMonth.getTime() - 1);
  const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dayKey = (date: Date) => new Date(date.getTime() + offset).toISOString().slice(0, 10);
  const [users, attendances, leaves] = await Promise.all([
    db.user.findMany({ where: { isActive: true }, include: { salarySetting: true }, orderBy: { name: "asc" } }),
    db.attendance.findMany({ where: { date: { gte: periodStart, lt: nextMonth } }, orderBy: { date: "asc" } }),
    db.leaveRequest.findMany({ where: { status: LeaveStatus.APPROVED, startDate: { lt: nextMonth }, endDate: { gte: periodStart } }, orderBy: { startDate: "asc" } }),
  ]);
  const reconciliations = users.map((user): AttendanceReconciliationSummary => {
    const setting = user.salarySetting;
    const scheduledDays = setting?.calculationBasis === PayrollCalculationBasis.CALENDAR_DAYS ? totalDaysInMonth : setting?.scheduledDaysBasis ?? 26;
    const unresolvedExceptions: string[] = [];
    const attendanceByDay = new Map<string, typeof attendances[number]>();
    for (const attendance of attendances.filter((a) => a.userId === user.id)) {
      const key = dayKey(attendance.date);
      if (attendanceByDay.has(key)) unresolvedExceptions.push(`Multiple attendance records on ${key}; reconcile before payroll.`);
      attendanceByDay.set(key, attendance);
    }
    const leaveByDay = new Map<string, { paid: boolean; days: number }>();
    for (const leave of leaves.filter((l) => l.userId === user.id)) {
      const start = dayKey(leave.startDate);
      const end = dayKey(leave.endDate);
      const span = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
      const days = Number(leave.days);
      // Without a work calendar, fractional multi-day leave cannot be allocated safely.
      if (span < 1 || (span > 1 && days !== span) || (span === 1 && days !== 0.5 && days !== 1)) {
        unresolvedExceptions.push(`Leave ${start} to ${end} requires an approved daily allocation.`);
        continue;
      }
      for (let day = 1; day <= totalDaysInMonth; day++) {
        const key = dayKey(new Date(Date.UTC(year, month - 1, day) - offset));
        if (key < start || key > end) continue;
        if (leaveByDay.has(key)) { unresolvedExceptions.push(`Overlapping approved leave on ${key}.`); continue; }
        leaveByDay.set(key, { paid: leave.type !== "UNPAID", days: span === 1 ? days : 1 });
      }
    }
    let presentDays = 0;
    let halfDays = 0;
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let missingPunches = 0;
    for (const key of Array.from(new Set([...Array.from(attendanceByDay.keys()), ...Array.from(leaveByDay.keys())]))) {
      const attendance = attendanceByDay.get(key);
      const leave = leaveByDay.get(key);
      if (leave) {
        if (leave.days < 1 && (!attendance?.checkIn || attendance.status !== "HALF_DAY")) unresolvedExceptions.push(`Partial leave on ${key} needs an approved attendance allocation.`);
        if (leave.paid) paidLeaveDays += leave.days;
        else unpaidLeaveDays += leave.days;
        if (attendance?.checkIn && leave.days === 1) unresolvedExceptions.push(`Attendance conflicts with full-day leave on ${key}.`);
      }
      if (!attendance) continue;
      if (!!attendance.checkIn !== !!attendance.checkOut) {
        missingPunches++;
        unresolvedExceptions.push(`Missing punch on ${key}; no automatic unpaid deduction.`);
      } else if (attendance.checkIn && attendance.checkOut) {
        const minutes = (attendance.checkOut.getTime() - attendance.checkIn.getTime()) / 60_000;
        if (minutes < 0 || (minutes < 240 && attendance.status !== "HALF_DAY")) unresolvedExceptions.push(`Attendance duration on ${key} requires correction/review.`);
        if (attendance.status === "ABSENT" || attendance.status === "LEAVE") unresolvedExceptions.push(`Punches conflict with attendance status on ${key}.`);
        if (attendance.status === "HALF_DAY") {
          halfDays++;
          if (!leave) unpaidLeaveDays += 0.5;
        } else presentDays++;
      } else if (attendance.status === "ABSENT") {
        if (!leave) unpaidLeaveDays++;
      } else if (attendance.status === "HALF_DAY") {
        halfDays++;
        if (!leave) unpaidLeaveDays += 0.5;
      } else if (!leave) unresolvedExceptions.push(`Attendance on ${key} has no reconciled punches or approved leave.`);
    }
    const coveredDays = new Set([...Array.from(attendanceByDay.keys()), ...Array.from(leaveByDay.keys())]).size;
    if (setting && coveredDays < scheduledDays) unresolvedExceptions.push(`Only ${coveredDays} dates are reconciled against a ${scheduledDays}-day basis; review missing dates and the work calendar.`);
    if (setting?.calculationBasis === PayrollCalculationBasis.WORKING_DAYS) unresolvedExceptions.push("Working-day shift/holiday calendar is not configured; payroll finalization is blocked.");
    if (unpaidLeaveDays > scheduledDays) unresolvedExceptions.push("Unpaid days exceed the approved divisor; reconcile before payroll.");
    return {
      userId: user.id, userName: user.name, email: user.email, scheduledDays, presentDays, halfDays, paidLeaveDays, unpaidLeaveDays,
      weeklyOffDays: 0, publicHolidayDays: 0, lateDays: 0, missingPunches,
      effectivePayableDays: Math.max(0, scheduledDays - unpaidLeaveDays), unresolvedExceptions,
    };
  });
  return { periodStart, periodEnd, totalDaysInMonth, reconciliations };
}

async function calculatePayrollDraft(db: Prisma.TransactionClient, month: number, year: number) {
  const reconciliation = await reconcileMonthlyAttendance(month, year, db);
  const users = await db.user.findMany({ where: { isActive: true, salarySetting: { isNot: null } }, include: { salarySetting: true } });
  const drafts: Prisma.PayslipCreateManyPayrollRunInput[] = [];
  let totalGross = new Prisma.Decimal(0);
  let totalDeductions = new Prisma.Decimal(0);
  let totalNet = new Prisma.Decimal(0);
  for (const user of users) {
    const setting = user.salarySetting!;
    if (new Date(setting.effectiveDate.getTime() + 330 * 60_000).toISOString().slice(0, 10) > new Date(reconciliation.periodStart.getTime() + 330 * 60_000).toISOString().slice(0, 10)) throw AppError.conflict(`Salary effective date for ${user.name} requires historical salary/proration review before generating this period.`);
    const recon = reconciliation.reconciliations.find((r) => r.userId === user.id)!;

    // Overtime Entitlements (Ledger B)
    const approvedOvertime = await db.overtimeEntry.findMany({
      where: {
        userId: user.id,
        date: { gte: reconciliation.periodStart, lte: reconciliation.periodEnd },
        approvalStatus: "APPROVED",
      },
    });
    const overtimeMinutes = approvedOvertime.reduce((acc, curr) => acc + (curr.durationMins || 0), 0);
    const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
    const overtimePay = approvedOvertime.reduce((acc, curr) => acc.plus(curr.overtimePay || 0), new Prisma.Decimal(0));

    // Attendance Backlog Offset (Ledger C)
    const approvedAdjustments = await db.attendanceBacklogAdjustment.findMany({
      where: {
        userId: user.id,
        month,
        year,
        approvedById: { not: null },
      },
    });
    const backlogAdjustmentAmount = approvedAdjustments.reduce(
      (acc, curr) => acc.plus(curr.adjustedDeduction),
      new Prisma.Decimal(0)
    );

    // Paid Lunch & Break Tracking from shift intervals
    const userAttendances = await db.attendance.findMany({
      where: {
        userId: user.id,
        date: { gte: reconciliation.periodStart, lte: reconciliation.periodEnd },
      },
      select: { lunchMinutes: true, breakMinutes: true },
    });
    const paidLunchMinutes = userAttendances.reduce((acc, curr) => acc + (curr.lunchMinutes || 0), 0);
    const paidBreakMinutes = userAttendances.reduce((acc, curr) => acc + (curr.breakMinutes || 0), 0);

    const baseGrossEarnings = setting.baseSalary.plus(setting.hra).plus(setting.specialAllowance).plus(setting.otherAllowances);
    const grossEarnings = baseGrossEarnings.plus(overtimePay);

    // Offset shortfall deduction using approved backlog adjustments
    const rawUnpaidAbsenceDeduction = roundDecimal(baseGrossEarnings.times(Math.min(recon.unpaidLeaveDays, recon.scheduledDays)).dividedBy(recon.scheduledDays));
    const unpaidAbsenceDeduction = Prisma.Decimal.max(new Prisma.Decimal(0), rawUnpaidAbsenceDeduction.minus(backlogAdjustmentAmount));

    const pfDeduction = setting.pfDeduction ? roundDecimal(setting.baseSalary.times(setting.pfEmployeeRate).dividedBy(100)) : new Prisma.Decimal(0);
    const ptDeduction = setting.ptDeduction ? setting.ptMonthlyAmount : new Prisma.Decimal(0);
    const totalDeduction = unpaidAbsenceDeduction.plus(pfDeduction).plus(ptDeduction).plus(setting.tdsMonthlyAmount);
    if (totalDeduction.greaterThan(grossEarnings)) throw AppError.conflict(`Deductions exceed gross salary for ${user.name}; review before generating payroll.`);
    const netSalary = roundDecimal(grossEarnings.minus(totalDeduction));

    drafts.push({
      userId: user.id, baseSalary: setting.baseSalary, hra: setting.hra, specialAllowance: setting.specialAllowance, otherAllowances: setting.otherAllowances,
      grossEarnings, calculationBasis: setting.calculationBasis, scheduledDays: recon.scheduledDays,
      presentDays: new Prisma.Decimal(recon.presentDays), halfDays: new Prisma.Decimal(recon.halfDays), paidLeaveDays: new Prisma.Decimal(recon.paidLeaveDays),
      unpaidLeaveDays: new Prisma.Decimal(recon.unpaidLeaveDays), weeklyOffDays: new Prisma.Decimal(0), publicHolidayDays: new Prisma.Decimal(0), lateDays: 0,
      payableDays: new Prisma.Decimal(recon.effectivePayableDays), unpaidAbsenceDeduction, pfDeduction, ptDeduction, tdsDeduction: setting.tdsMonthlyAmount,
      otherDeductions: new Prisma.Decimal(0), totalDeductions: totalDeduction, netSalary, paymentStatus: PayrollPaymentStatus.UNPAID,
      overtimeHours: new Prisma.Decimal(overtimeHours),
      overtimePay: roundDecimal(overtimePay),
      paidBreakMinutes,
      paidLunchMinutes,
      backlogAdjustmentAmount: roundDecimal(backlogAdjustmentAmount),
      notes: JSON.stringify({ version: 1, salaryEffectiveDate: setting.effectiveDate.toISOString(), salaryShadowMode: setting.isShadowMode, exceptions: recon.unresolvedExceptions }),
    });
    totalGross = totalGross.plus(grossEarnings); totalDeductions = totalDeductions.plus(totalDeduction); totalNet = totalNet.plus(netSalary);
  }
  return { ...reconciliation, drafts, users, totalGross, totalDeductions, totalNet };
}

async function lockPayrollRun(db: Prisma.TransactionClient, id: string) {
  await db.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "payroll_runs" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const run = await db.payrollRun.findUnique({ where: { id }, include: { payslips: true } });
  if (!run) throw AppError.notFound("Payroll run not found.");
  return run;
}

/** Generate only draft/review payroll; row locking fences concurrent approval and payment. */
export async function generateDraftPayrollRun(actor: AuthUser, input: PayrollRunGenerateInput) {
  await requireCoFounder(actor);
  input = parsePayrollInput(payrollGenerateSchema, input);
  const { month, year } = input;
  return prisma.$transaction(async (tx) => {
    const current = await tx.payrollRun.findUnique({ where: { month_year: { month, year } } });
    const existing = current ? await lockPayrollRun(tx, current.id) : null;
    if (existing && existing.status !== "DRAFT" && existing.status !== "UNDER_REVIEW") throw AppError.conflict("Approved, locked and paid payroll cannot be regenerated.");
    const calculation = await calculatePayrollDraft(tx, month, year);
    const isShadowMode = input.isShadowMode ?? existing?.isShadowMode ?? true;
    if (!isShadowMode && calculation.users.some((user) => user.salarySetting!.isShadowMode)) throw AppError.conflict("Every employee salary policy must explicitly graduate from shadow mode before a live payroll run.");
    const data = {
      periodStart: calculation.periodStart, periodEnd: calculation.periodEnd, status: PayrollRunStatus.DRAFT, isShadowMode,
      totalGross: calculation.totalGross, totalDeductions: calculation.totalDeductions, totalNet: calculation.totalNet, totalEmployees: calculation.drafts.length,
      notes: input.notes ?? existing?.notes ?? "Draft payroll pending reconciliation and founder approval", approvedById: null, approvedAt: null, lockedById: null, lockedAt: null,
    };
    const run = existing ? await tx.payrollRun.update({ where: { id: existing.id }, data }) : await tx.payrollRun.create({ data: { ...data, month, year, createdById: actor.id } });
    if (existing) await tx.payslip.deleteMany({ where: { payrollRunId: run.id } });
    if (calculation.drafts.length) await tx.payslip.createMany({ data: calculation.drafts.map((draft) => ({ ...draft, payrollRunId: run.id })) });

    // Link approved overtime entries and backlog adjustments to this run
    await tx.overtimeEntry.updateMany({
      where: {
        userId: { in: calculation.users.map((u) => u.id) },
        date: { gte: calculation.periodStart, lte: calculation.periodEnd },
        approvalStatus: "APPROVED",
        payrollRunId: null,
      },
      data: { payrollRunId: run.id },
    });

    await tx.attendanceBacklogAdjustment.updateMany({
      where: {
        userId: { in: calculation.users.map((u) => u.id) },
        month,
        year,
        approvedById: { not: null },
        payrollRunId: null,
      },
      data: { payrollRunId: run.id },
    });
    return tx.payrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { payslips: { include: { user: { select: { id: true, name: true, email: true, department: true } } } }, createdBy: { select: { id: true, name: true } } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 });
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
export async function updatePayrollRunStatus(actor: AuthUser, id: string, targetStatus: PayrollRunStatus) {
  await requireCoFounder(actor);
  parsePayrollInput(payrollStatusSchema, { status: targetStatus });
  return prisma.$transaction(async (tx) => {
    const existing = await lockPayrollRun(tx, id);
    const transitions: Record<PayrollRunStatus, PayrollRunStatus[]> = {
      DRAFT: [PayrollRunStatus.UNDER_REVIEW], UNDER_REVIEW: [PayrollRunStatus.DRAFT, PayrollRunStatus.APPROVED],
      APPROVED: [PayrollRunStatus.UNDER_REVIEW, PayrollRunStatus.LOCKED], LOCKED: [PayrollRunStatus.PAID], PAID: [],
    };
    if (!transitions[existing.status].includes(targetStatus)) throw AppError.conflict(`Payroll cannot transition from ${existing.status} to ${targetStatus}.`);
    if (targetStatus === "APPROVED" || targetStatus === "LOCKED") {
      if (existing.periodEnd >= new Date()) throw AppError.conflict("An unfinished payroll period cannot be approved or locked.");
      const calculation = await calculatePayrollDraft(tx, existing.month, existing.year);
      const exceptions = calculation.reconciliations.filter((recon) => calculation.users.some((user) => user.id === recon.userId) && recon.unresolvedExceptions.length);
      if (exceptions.length) throw AppError.conflict("Unresolved attendance, leave or schedule exceptions must be corrected and payroll regenerated before approval/lock.");
      const stale = calculation.drafts.length !== existing.payslips.length || calculation.drafts.some((draft) => {
        const stored = existing.payslips.find((slip) => slip.userId === draft.userId);
        return !stored || Object.entries(draft).some(([key, value]) => String(stored[key as keyof typeof stored]) !== String(value));
      });
      if (stale || !existing.totalGross.equals(calculation.totalGross) || !existing.totalDeductions.equals(calculation.totalDeductions) || !existing.totalNet.equals(calculation.totalNet)) throw AppError.conflict("Payroll inputs changed after calculation. Regenerate and review the draft.");
      if (!existing.payslips.length) throw AppError.conflict("Empty payroll cannot be approved or locked.");
    }
    if (targetStatus === "PAID" && (existing.isShadowMode || !existing.payslips.length || existing.payslips.some((slip) => slip.paymentStatus !== "PAID"))) throw AppError.conflict("Only a live locked run with every employee payment recorded can be marked PAID.");
    const data: Prisma.PayrollRunUpdateInput = { status: targetStatus };
    if (existing.status === "APPROVED" && targetStatus === "UNDER_REVIEW") {
      data.approvedBy = { disconnect: true };
      data.approvedAt = null;
      data.notes = `${existing.notes ?? ""}\n[RETURNED_TO_REVIEW by ${actor.id} at ${new Date().toISOString()}; previous approval ${existing.approvedById ?? "unknown"} at ${existing.approvedAt?.toISOString() ?? "unknown"}]`;
    }
    if (targetStatus === "APPROVED") { data.approvedBy = { connect: { id: actor.id } }; data.approvedAt = new Date(); }
    if (targetStatus === "LOCKED") { data.lockedBy = { connect: { id: actor.id } }; data.lockedAt = new Date(); }
    return tx.payrollRun.update({ where: { id }, data, include: { approvedBy: { select: { id: true, name: true } }, lockedBy: { select: { id: true, name: true } } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 });
}

/** Payment recording is metadata only; paid records are immutable and require a live locked run. */
export async function recordPayslipPayment(
  actor: AuthUser,
  payslipId: string,
  paymentData: { status: PayrollPaymentStatus; paymentMethod?: string; paymentReference?: string; paidAt?: Date | string; notes?: string }
) {
  await requireCoFounder(actor);
  paymentData = parsePayrollInput(payrollPaymentSchema, paymentData);
  return prisma.$transaction(async (tx) => {
    const reference = await tx.payslip.findUnique({ where: { id: payslipId }, select: { payrollRunId: true } });
    if (!reference) throw AppError.notFound("Payslip not found.");
    const run = await lockPayrollRun(tx, reference.payrollRunId);
    const payslip = run.payslips.find((slip) => slip.id === payslipId);
    if (!payslip) throw AppError.notFound("Payslip not found.");
    if (run.isShadowMode || run.status !== "LOCKED") throw AppError.conflict("Payments can only be recorded against live locked payroll.");
    if (payslip.paymentStatus === "PAID") throw AppError.conflict("Paid payslips are immutable; use an audited adjustment workflow.");
    if (paymentData.status === "PAID" && (!paymentData.paymentMethod?.trim() || !paymentData.paymentReference?.trim())) throw AppError.badRequest("Payment method and reference are required to record payment.");
    const paidAt = paymentData.status === "PAID" ? paymentData.paidAt ? new Date(paymentData.paidAt) : new Date() : null;
    if (paidAt && paidAt > new Date()) throw AppError.badRequest("Payment date cannot be in the future.");
    return tx.payslip.update({
      where: { id: payslipId }, data: {
        paymentStatus: paymentData.status, paymentMethod: paymentData.paymentMethod ?? null, paymentReference: paymentData.paymentReference ?? null,
        paidAt, notes: `${payslip.notes ?? ""}\n[PAYMENT ${paymentData.status} recorded by ${actor.id} at ${new Date().toISOString()}] ${paymentData.notes ?? ""}`,
      }
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 });
}

/**
 * Get individual payslip by ID (Accessible by target employee or Founder)
 */
export async function getPayslipById(actor: AuthUser, id: string) {
  await requireAuth(actor);

  const payslip = await prisma.payslip.findUnique({
    where: { id },
    include: {
      payrollRun: { select: { id: true, month: true, year: true, status: true, isShadowMode: true, periodStart: true, periodEnd: true } },
      user: { select: { id: true, name: true, email: true, department: true, role: true } },
    },
  });

  if (!payslip) {
    throw AppError.notFound("Payslip not found.");
  }

  // Authorization: Non-founders can only view their own payslip
  if (actor.role !== "CO_FOUNDER" && (payslip.userId !== actor.id || payslip.payrollRun.isShadowMode || !["APPROVED", "LOCKED", "PAID"].includes(payslip.payrollRun.status))) {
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
    where: { userId: actor.id, ...(actor.role === "CO_FOUNDER" ? {} : { payrollRun: { isShadowMode: false, status: { in: [PayrollRunStatus.APPROVED, PayrollRunStatus.LOCKED, PayrollRunStatus.PAID] } } }) },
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

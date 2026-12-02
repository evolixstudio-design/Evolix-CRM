import {agencySetupDefaults} from '@/lib/workflows/agency-policy';
import {withSequenceRetry} from "@/lib/db/sequence";
import { prisma } from "@/lib/db/prisma";
import { Prisma, PayrollRunStatus, PayrollPaymentStatus, PayrollCalculationBasis, LeaveStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { requireCoFounder, requireAuth } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { parsePayrollInput, salarySettingSchema, payrollGenerateSchema, payrollPeriodSchema, payrollPaymentSchema, payrollStatusSchema } from "@/lib/validation/payroll";
import {monthAttendanceEvidence,assertPayrollDateMutable} from './work-calendar.service';
import {calculateConnectedPayroll,salaryPolicySnapshot,money} from './payroll-calculation.service';
import {workflowActor} from './project-workflow.service';
import {evidenceHash} from '@/lib/workflows/work-calendar';

export interface SalarySettingInput {
  employmentStartDate?:string|null;
  employmentEndDate?:string|null;
  deductionProration?:'FULL_MONTH'|'PRORATED'|'UNCONFIGURED';
  salaryProration?:'CALENDAR_DAYS'|'WORKING_DAYS'|'UNCONFIGURED';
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
 * Round payroll currency to two decimal places using banker's rounding.
 */
export function roundDecimal(val: Prisma.Decimal): Prisma.Decimal {
  return money(val);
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
    await workflowActor(tx,actor.id,true);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agency_work_calendar'))`;
    const existing = await tx.employeeSalarySetting.findUnique({ where: { userId: input.userId } });
    const baseSalary = new Prisma.Decimal(input.baseSalary);
    const hra = new Prisma.Decimal(input.hra ?? existing?.hra ?? 0);
    const specialAllowance = new Prisma.Decimal(input.specialAllowance ?? existing?.specialAllowance ?? 0);
    const otherAllowances = new Prisma.Decimal(input.otherAllowances ?? existing?.otherAllowances ?? 0);
    const newGross = baseSalary.plus(hra).plus(specialAllowance).plus(otherAllowances);

    const extraChanged=Boolean(existing&&['calculationBasis','scheduledDaysBasis','paidLeaveMonthlyQuota','pfDeduction','pfEmployeeRate','ptDeduction','ptMonthlyAmount','tdsMonthlyAmount','deductionProration','salaryProration','employmentStartDate','employmentEndDate'].some(key=>{const value=input[key as keyof SalarySettingInput];if(value===undefined)return false;const old=existing[key as keyof typeof existing];return String(value)!==(old instanceof Date?old.toISOString().slice(0,10):String(old))}));
    const compensationChanged = existing && (!existing.baseSalary.equals(baseSalary) || !existing.hra.equals(hra) || !existing.specialAllowance.equals(specialAllowance) || !existing.otherAllowances.equals(otherAllowances)||extraChanged);
    const effectiveDate = input.effectiveDate ? new Date(input.effectiveDate) : compensationChanged || !existing ? new Date() : existing.effectiveDate;
    await assertPayrollDateMutable(tx,effectiveDate);
    const employmentStartDate=input.employmentStartDate===undefined?existing?.employmentStartDate:input.employmentStartDate?new Date(input.employmentStartDate):null;
    const employmentEndDate=input.employmentEndDate===undefined?existing?.employmentEndDate:input.employmentEndDate?new Date(input.employmentEndDate):null;
    if(employmentStartDate&&employmentEndDate&&employmentEndDate<employmentStartDate)throw AppError.badRequest('Leaving date cannot precede joining date.');
    if((input.isShadowMode??existing?.isShadowMode??true)===false&&(!employmentStartDate||(input.deductionProration??existing?.deductionProration??'UNCONFIGURED')==='UNCONFIGURED'||(input.salaryProration??existing?.salaryProration??'UNCONFIGURED')==='UNCONFIGURED'))throw AppError.conflict('Configure joining date and approve salary/deduction proration before enabling live payroll.');
    if(!existing&&input.isShadowMode===false&&input.paidLeaveMonthlyQuota===undefined)throw AppError.badRequest('Explicitly approve the paid leave entitlement for live payroll.');

    let result;
    if (existing) {
      const prevGross = existing.baseSalary
        .plus(existing.hra)
        .plus(existing.specialAllowance)
        .plus(existing.otherAllowances);

      result = await tx.employeeSalarySetting.update({
        where: { id: existing.id },
        data: {
          employmentStartDate,employmentEndDate,deductionProration:input.deductionProration,salaryProration:input.salaryProration,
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
      if (compensationChanged||effectiveDate.getTime()!==existing.effectiveDate.getTime()) {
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
            previousPolicy:salaryPolicySnapshot(existing),newPolicy:salaryPolicySnapshot(result),
          },
        });
      }
    } else {
      result = await tx.employeeSalarySetting.create({
        data: {
          employmentStartDate,employmentEndDate,deductionProration:input.deductionProration,salaryProration:input.salaryProration,
          userId: input.userId,
          baseSalary,
          hra,
          specialAllowance,
          otherAllowances,
          effectiveDate,
          calculationBasis: input.calculationBasis || PayrollCalculationBasis.FIXED_26_DAYS,
          scheduledDaysBasis: input.scheduledDaysBasis ?? 26,
          paidLeaveMonthlyQuota: input.paidLeaveMonthlyQuota ?? agencySetupDefaults.paidLeaveMonthlyQuota,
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
          newPolicy:salaryPolicySnapshot(result),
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
export async function reconcileMonthlyAttendance(month:number,year:number,db:Prisma.TransactionClient=prisma){
  return monthAttendanceEvidence(month,year,db);
}

async function calculatePayrollDraft(db:Prisma.TransactionClient,month:number,year:number){
  return calculateConnectedPayroll(db,month,year);
}
async function lockPayrollRun(db: Prisma.TransactionClient, id: string) {
  const reference=await db.payrollRun.findUnique({where:{id},select:{month:true,year:true}});if(!reference)throw AppError.notFound('Payroll run not found.');
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agency_work_calendar'))`;
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'payroll_period_'+reference.year+'_'+reference.month}))`;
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
    await workflowActor(tx,actor.id,true);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agency_work_calendar'))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'payroll_period_'+year+'_'+month}))`;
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
    await tx.payrollAdjustment.updateMany({where:{targetMonth:month,targetYear:year,status:'APPROVED'},data:{payrollRunId:run.id}});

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
export async function getPayrollRuns(actor: AuthUser, period?: {month:number;year:number}) {
  await requireCoFounder(actor);

  return await prisma.payrollRun.findMany({
    ...(period?{where:{month:period.month,year:period.year}}:{}),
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
    await workflowActor(tx,actor.id,true);
    const existing = await lockPayrollRun(tx, id);
    const transitions: Record<PayrollRunStatus, PayrollRunStatus[]> = {
      DRAFT: [PayrollRunStatus.UNDER_REVIEW], UNDER_REVIEW: [PayrollRunStatus.DRAFT, PayrollRunStatus.APPROVED],
      APPROVED: [PayrollRunStatus.UNDER_REVIEW, PayrollRunStatus.LOCKED], LOCKED: [PayrollRunStatus.PAID], PAID: [],
    };
    if (!transitions[existing.status].includes(targetStatus)) throw AppError.conflict(`Payroll cannot transition from ${existing.status} to ${targetStatus}.`);
    if (targetStatus === "APPROVED" || targetStatus === "LOCKED") {
      if (existing.periodEnd.getTime()+6*3600000 >= Date.now()) throw AppError.conflict("Wait until the final 06:00 workday boundary before approving or locking payroll.");
      const calculation = await calculatePayrollDraft(tx, existing.month, existing.year);
      const exceptions = calculation.reconciliations.filter((recon) => calculation.users.some((user) => user.id === recon.userId) && recon.unresolvedExceptions.length);
      if (exceptions.length) throw AppError.conflict("Unresolved attendance, leave or schedule exceptions must be corrected and payroll regenerated before approval/lock.");
      const stale = calculation.drafts.length !== existing.payslips.length || calculation.drafts.some((draft) => {
        const stored = existing.payslips.find((slip) => slip.userId === draft.userId);
        return !stored || Object.entries(draft).some(([key, value]) => key==='sourceDetails'?evidenceHash(stored.sourceDetails)!==evidenceHash(value):String(stored[key as keyof typeof stored]) !== String(value));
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
  return withSequenceRetry(()=>prisma.$transaction(async (tx) => {
    await workflowActor(tx,actor.id,true);
    const reference = await tx.payslip.findUnique({ where: { id: payslipId }, select: { payrollRunId: true } });
    if (!reference) throw AppError.notFound("Payslip not found.");
    const run = await lockPayrollRun(tx, reference.payrollRunId);
    const payslip = run.payslips.find((slip) => slip.id === payslipId);
    if (!payslip) throw AppError.notFound("Payslip not found.");
    if (run.isShadowMode) throw AppError.conflict("Payments can only be recorded against live locked payroll.");
    if (payslip.paymentStatus === "PAID") {
      const expense=await tx.expense.findUnique({where:{payrollPayslipId:payslipId}});
      if(['LOCKED','PAID'].includes(run.status)&&paymentData.status==='PAID'&&payslip.paymentMethod===paymentData.paymentMethod&&payslip.paymentReference===paymentData.paymentReference&&(!paymentData.paidAt||new Date(paymentData.paidAt).getTime()===payslip.paidAt?.getTime())&&expense)return {...payslip,expenseId:expense.id};
      throw AppError.conflict("Paid payslips are immutable; use an audited adjustment workflow.");
    }
    if(run.status!=='LOCKED')throw AppError.conflict("Payments can only be recorded against live locked payroll.");
    if (paymentData.status === "PAID" && (!paymentData.paymentMethod?.trim() || !paymentData.paymentReference?.trim())) throw AppError.badRequest("Payment method and reference are required to record payment.");
    const paidAt = paymentData.status === "PAID" ? paymentData.paidAt ? new Date(paymentData.paidAt) : new Date() : null;
    if (paidAt && paidAt > new Date()) throw AppError.badRequest("Payment date cannot be in the future.");
    const saved=await tx.payslip.update({
      where: { id: payslipId }, data: {
        paymentStatus: paymentData.status, paymentMethod: paymentData.paymentMethod ?? null, paymentReference: paymentData.paymentReference ?? null,
        paidAt, notes: `${payslip.notes ?? ""}\n[PAYMENT ${paymentData.status} recorded by ${actor.id} at ${new Date().toISOString()}] ${paymentData.notes ?? ""}`,
      }
    });
    let expenseId:string|undefined;
    if(paymentData.status==='PAID'){
      const person=await tx.user.findUniqueOrThrow({where:{id:payslip.userId},select:{name:true}});
      const method=['BANK_TRANSFER','UPI','CASH','CARD','OTHER'].includes(paymentData.paymentMethod||'')?paymentData.paymentMethod as 'BANK_TRANSFER'|'UPI'|'CASH'|'CARD'|'OTHER':'OTHER';
      const expense=await tx.expense.create({data:{payrollPayslipId:payslipId,category:'Salary',description:`Payroll ${run.month}/${run.year} · ${person.name}`,amount:payslip.netSalary,expenseDate:paidAt!,vendor:person.name,paymentMethod:method,recordedById:actor.id,notes:`Recorded payment reference: ${paymentData.paymentReference}`}});expenseId=expense.id;
      await tx.activityLog.create({data:{userId:actor.id,action:'EXPENSE_CREATED',entityType:'EXPENSE',entityId:expense.id,metadata:{operation:'PAYROLL_PAYMENT_RECORDED',payslipId,runId:run.id}}});
    }
    return {...saved,expenseId};
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 }));
}

/**
 * Get individual payslip by ID (Accessible by target employee or Founder)
 */
export async function getPayslipById(actor: AuthUser, id: string) {
  await requireAuth(actor);

  const payslip = await prisma.payslip.findUnique({
    where: { id },
    include: {
      expense:{select:{id:true}},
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
      user:{select:{id:true,name:true,email:true,role:true,department:true}},
      payrollRun: {
        select: {
          id: true,
          month: true,
          year: true,
          status: true,
          isShadowMode:true,
          periodStart: true,
          periodEnd: true,
        },
      },
    },
    orderBy: [{ payrollRun: { year: "desc" } }, { payrollRun: { month: "desc" } }],
  });
}

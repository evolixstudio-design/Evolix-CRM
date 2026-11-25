import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { OvertimeApprovalStatus, Prisma } from "@prisma/client";
import { formatISTTime, getISTDateString } from "./attendance.service";

export interface OvertimeItem {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  attendanceId?: string | null;
  date: string;
  startTime: string;
  endTime: string | null;
  durationMinutes: number | null;
  verifiedMinutes: number | null;
  hourlyRate: number;
  totalPay: number | null;
  approvalStatus: OvertimeApprovalStatus;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface BacklogAdjustmentItem {
  id: string;
  userId: string;
  userName?: string;
  payrollRunId?: string | null;
  month: number;
  year: number;
  shortfallHours: number;
  offsetHours: number;
  adjustmentAmount: number;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  notes?: string | null;
  createdAt: string;
}

/**
 * Format raw Prisma OvertimeEntry into OvertimeItem
 */
export function formatOvertimeEntry(entry: any): OvertimeItem {
  const now = new Date();
  const isOngoing = !entry.endTime && entry.startTime;
  const computedMins = isOngoing
    ? Math.max(0, Math.floor((now.getTime() - new Date(entry.startTime).getTime()) / 60000))
    : (entry.durationMins || 0);
  const rate = entry.hourlyRate != null ? Number(entry.hourlyRate) : 0;
  return {
    id: entry.id,
    userId: entry.userId,
    userName: entry.user ? entry.user.name : undefined,
    userEmail: entry.user ? entry.user.email : undefined,
    attendanceId: entry.attendanceId,
    date: getISTDateString(entry.date),
    startTime: entry.startTime.toISOString(),
    endTime: entry.endTime ? entry.endTime.toISOString() : null,
    durationMinutes: computedMins,
    verifiedMinutes: entry.durationMins,
    hourlyRate: rate,
    totalPay: entry.overtimePay != null ? Number(entry.overtimePay) : null,
    approvalStatus: entry.approvalStatus,
    approvedById: entry.approvedById,
    approvedByName: entry.approvedBy ? entry.approvedBy.name : null,
    approvedAt: entry.approvedAt ? entry.approvedAt.toISOString() : null,
    notes: entry.notes,
    createdAt: entry.createdAt.toISOString(),
  };
}

/**
 * Get Overtime Entries (Employees view their own, Co-Founders view all)
 */
export async function getOvertimeEntries(
  user: AuthUser,
  filters?: {
    userId?: string;
    approvalStatus?: OvertimeApprovalStatus;
    startDate?: string;
    endDate?: string;
  }
): Promise<OvertimeItem[]> {
  const where: Prisma.OvertimeEntryWhereInput = {};

  if (user.role !== "CO_FOUNDER") {
    where.userId = user.id;
  } else if (filters?.userId) {
    where.userId = filters.userId;
  }

  if (filters?.approvalStatus) {
    where.approvalStatus = filters.approvalStatus;
  }

  if (filters?.startDate || filters?.endDate) {
    where.date = {};
    if (filters.startDate) where.date.gte = new Date(filters.startDate);
    if (filters.endDate) where.date.lte = new Date(filters.endDate);
  }

  const entries = await prisma.overtimeEntry.findMany({
    where,
    orderBy: { startTime: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  return entries.map(formatOvertimeEntry);
}

/**
 * Approve or Reject Overtime Entry (Co-Founders only)
 */
export async function reviewOvertimeEntry(
  actor: AuthUser,
  id: string,
  input: {
    status: OvertimeApprovalStatus;
    verifiedMinutes?: number;
    notes?: string;
  }
): Promise<OvertimeItem> {
  await requireCoFounder(actor);

  const existing = await prisma.overtimeEntry.findUnique({
    where: { id },
  });

  if (!existing) {
    throw AppError.notFound("Overtime entry not found.");
  }

  const durationMins = input.verifiedMinutes ?? existing.durationMins ?? 0;
  const rate = Number(existing.hourlyRate);
  const overtimePay = new Prisma.Decimal((durationMins / 60) * rate).toDecimalPlaces(2);

  const updated = await prisma.overtimeEntry.update({
    where: { id },
    data: {
      approvalStatus: input.status,
      durationMins,
      overtimePay: input.status === OvertimeApprovalStatus.APPROVED ? overtimePay : new Prisma.Decimal(0),
      approvedById: actor.id,
      approvedAt: new Date(),
      notes: input.notes
        ? `${existing.notes ? existing.notes + " | " : ""}[Review by ${actor.name}: ${input.notes}]`
        : existing.notes,
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  return formatOvertimeEntry(updated);
}

/**
 * Calculate Monthly Attendance Backlog & Overtime Offset Capacity
 */
export async function getAttendanceBacklog(
  user: AuthUser,
  userId: string,
  month: number,
  year: number
): Promise<{
  userId: string;
  userName: string;
  month: number;
  year: number;
  requiredDays: number;
  presentDays: number;
  halfDays: number;
  unpaidAbsenceDays: number;
  shortfallHours: number;
  approvedOvertimeHours: number;
  adjustedOffsetHours: number;
  netShortfallHours: number;
}> {
  if (user.role !== "CO_FOUNDER" && user.id !== userId) {
    throw AppError.forbidden("Access denied.");
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true },
  });

  if (!targetUser) {
    throw AppError.notFound("User not found.");
  }

  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  // Fetch attendance records for the month
  const attendanceRecords = await prisma.attendance.findMany({
    where: {
      userId,
      date: { gte: startDate, lte: endDate },
    },
  });

  const presentDays = attendanceRecords.filter((a) => a.status === "PRESENT").length;
  const halfDays = attendanceRecords.filter((a) => a.status === "HALF_DAY").length;
  const leaveDays = attendanceRecords.filter((a) => a.status === "LEAVE").length;

  // Working day baseline (e.g. 26 working days standard)
  const requiredDays = 26;
  const effectiveDaysWorked = presentDays + halfDays * 0.5 + leaveDays;
  const unpaidAbsenceDays = Math.max(0, requiredDays - effectiveDaysWorked);
  const shortfallHours = unpaidAbsenceDays * 8;

  // Fetch approved overtime entries for the month
  const approvedOtEntries = await prisma.overtimeEntry.findMany({
    where: {
      userId,
      date: { gte: startDate, lte: endDate },
      approvalStatus: OvertimeApprovalStatus.APPROVED,
    },
  });

  const approvedOvertimeMins = approvedOtEntries.reduce(
    (acc, curr) => acc + (curr.durationMins || 0),
    0
  );
  const approvedOvertimeHours = Math.round((approvedOvertimeMins / 60) * 10) / 10;

  // Fetch already approved backlog adjustments for this month
  const existingAdjustments = await prisma.attendanceBacklogAdjustment.findMany({
    where: {
      userId,
      month,
      year,
      approvedById: { not: null },
    },
  });

  const adjustedOffsetHours = existingAdjustments.reduce(
    (acc, curr) => acc + curr.creditedMinutes / 60,
    0
  );

  const netShortfallHours = Math.max(0, shortfallHours - adjustedOffsetHours);

  return {
    userId,
    userName: targetUser.name,
    month,
    year,
    requiredDays,
    presentDays,
    halfDays,
    unpaidAbsenceDays,
    shortfallHours,
    approvedOvertimeHours,
    adjustedOffsetHours,
    netShortfallHours,
  };
}

/**
 * Create Approved Backlog Adjustment (Co-Founders only)
 * Credits verified extra work against attendance shortfall to protect against unjustified deductions.
 */
export async function createBacklogAdjustment(
  actor: AuthUser,
  input: {
    userId: string;
    month: number;
    year: number;
    offsetHours: number;
    hourlyRate?: number;
    notes: string;
  }
): Promise<BacklogAdjustmentItem> {
  await requireCoFounder(actor);

  const backlog = await getAttendanceBacklog(actor, input.userId, input.month, input.year);

  if (input.offsetHours > backlog.approvedOvertimeHours) {
    throw AppError.badRequest(
      `Cannot offset ${input.offsetHours} hours. Only ${backlog.approvedOvertimeHours} approved overtime hours are available.`
    );
  }

  const backlogMinutes = Math.round(backlog.shortfallHours * 60);
  const creditedMinutes = Math.round(input.offsetHours * 60);
  const remainingBacklogMins = Math.max(0, backlogMinutes - creditedMinutes);
  const rate = input.hourlyRate ?? 250;
  const adjustedDeduction = new Prisma.Decimal((creditedMinutes / 60) * rate).toDecimalPlaces(2);

  const adjustment = await prisma.attendanceBacklogAdjustment.create({
    data: {
      userId: input.userId,
      month: input.month,
      year: input.year,
      backlogMinutes,
      creditedMinutes,
      remainingBacklogMins,
      hourlyRate: new Prisma.Decimal(rate),
      adjustedDeduction,
      reason: input.notes.trim(),
      approvedById: actor.id,
      approvedAt: new Date(),
    },
    include: {
      user: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  return {
    id: adjustment.id,
    userId: adjustment.userId,
    userName: adjustment.user ? adjustment.user.name : undefined,
    payrollRunId: adjustment.payrollRunId,
    month: adjustment.month,
    year: adjustment.year,
    shortfallHours: Number(adjustment.backlogMinutes) / 60,
    offsetHours: Number(adjustment.creditedMinutes) / 60,
    adjustmentAmount: Number(adjustment.adjustedDeduction),
    approvedById: adjustment.approvedById,
    approvedByName: adjustment.approvedBy ? adjustment.approvedBy.name : null,
    approvedAt: adjustment.approvedAt ? adjustment.approvedAt.toISOString() : null,
    notes: adjustment.reason,
    createdAt: adjustment.createdAt.toISOString(),
  };
}

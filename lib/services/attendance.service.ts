import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import * as crypto from "crypto";
import {
  AttendanceItem,
  TodayAttendanceStatus,
  AttendanceFilterOptions,
  PaginatedAttendanceResponse,
  AttendanceStatusType,
  AttendanceStateType,
} from "@/types/attendance";
import { ActivityAction, AttendanceStatus, AttendanceState, AttendanceIntervalType, EntityType, Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * TIMEZONE HELPER: Asia/Kolkata (IST UTC+5:30)
 * Formats a Date object into YYYY-MM-DD string in Asia/Kolkata timezone
 */
export function getISTDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * TIMEZONE HELPER: Asia/Kolkata
 * Returns a Date object representing 00:00:00.000 IST for a given date string (YYYY-MM-DD)
 */
export function getISTStartOfDay(dateStr?: string): Date {
  const targetDateStr = dateStr || getISTDateString(new Date());
  // IST is UTC+5:30. Midnight IST = Previous day 18:30:00 UTC
  const dateObj = new Date(`${targetDateStr}T00:00:00+05:30`);
  return dateObj;
}

/**
 * TIMEZONE HELPER: Logical shift date for overtime
 * New check-ins after 9:00 PM count toward the next day; checkout pairs the open punch.
 */
export function getCurrentShiftDate(now: Date = new Date()): Date {
  const hours = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(now));
  let shiftDate = getISTStartOfDay(getISTDateString(now));
  if (hours >= 21) {
    shiftDate = new Date(shiftDate.getTime() + 24 * 60 * 60 * 1000);
  }
  return shiftDate;
}

/**
 * TIMEZONE HELPER: Asia/Kolkata
 * Formats Date into 12-hour HH:MM AM/PM string in IST
 */
export function formatISTTime(date: Date | null): string | null {
  if (!date) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * TIMEZONE HELPER: Asia/Kolkata
 * Returns the exact 10:00 PM IST cutoff timestamp for a given shift date
 */
export function getIST10pmCutoff(shiftDate: Date = new Date()): Date {
  const dateStr = getISTDateString(shiftDate);
  return new Date(`${dateStr}T22:00:00+05:30`);
}

/**
 * ATTENDANCE POLICY CONFIGURATION (Sprint 11 & Sprint 11.2)
 * Replaces unapproved automatic salary-affecting thresholds with configurable reviewed policies.
 */
export interface AttendancePolicyConfig {
  halfDayThresholdMinutes: number;
  gracePeriodMinutes: number;
  enableAutoHalfDayDowngrade: boolean;
  requireReasonForManualCorrection: boolean;
  maxOpenShiftMinutes: number;
  lunchDailyAllowanceMinutes: number;
  breakDailyAllowanceMinutes: number;
  regularShiftCutoffHour: number;
  regularShiftCutoffMinute: number;
}

export const ATTENDANCE_POLICY: AttendancePolicyConfig = {
  halfDayThresholdMinutes: 240, // 4 hours
  gracePeriodMinutes: 15,
  enableAutoHalfDayDowngrade: false, // Prevents unapproved automatic salary-affecting docking
  requireReasonForManualCorrection: true,
  maxOpenShiftMinutes: 24 * 60, // Pair within one daily cycle; older missing punches require correction.
  lunchDailyAllowanceMinutes: 60, // 60 minutes paid lunch allowance
  breakDailyAllowanceMinutes: 30, // 30 minutes cumulative paid breaks
  regularShiftCutoffHour: 22, // 10:00 PM IST
  regularShiftCutoffMinute: 0,
};

export async function findOpenAttendance(userId: string, now: Date = new Date(), db: Prisma.TransactionClient = prisma) {
  return db.attendance.findFirst({
    where: {
      userId,
      checkOut: null,
      checkIn: { gte: new Date(now.getTime() - ATTENDANCE_POLICY.maxOpenShiftMinutes * 60000), lte: now },
    },
    orderBy: { checkIn: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
      intervals: { orderBy: { startTime: "asc" } },
      overtimeEntries: { orderBy: { startTime: "asc" } },
    },
  });
}

/**
 * Format raw Prisma Attendance record into frontend AttendanceItem
 */
export function formatAttendance(record: any): AttendanceItem {
  let durMins: number | null = null;
  if (record.checkIn && record.checkOut) {
    const diffMs = new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime();
    durMins = Math.max(0, Math.floor(diffMs / 60000));
  } else if (record.durationMinutes !== null && record.durationMinutes !== undefined) {
    durMins = record.durationMinutes;
  }

  const isNfcVerified = Array.isArray(record.nfcScanLogs) &&
    record.nfcScanLogs.some((log: any) => log.status === "SUCCESS" && !!log.tagId);

  const intervals = Array.isArray(record.intervals)
    ? record.intervals.map((i: any) => ({
        id: i.id,
        type: i.type,
        startTime: i.startTime instanceof Date ? i.startTime.toISOString() : i.startTime,
        endTime: i.endTime ? (i.endTime instanceof Date ? i.endTime.toISOString() : i.endTime) : null,
        durationMins: i.durationMins,
        isPaid: i.isPaid,
        isFlagged: i.isFlagged,
        flagReason: i.flagReason,
        notes: i.notes,
      }))
    : [];

  return {
    id: record.id,
    userId: record.userId,
    user: {
      id: record.user.id,
      name: record.user.name,
      email: record.user.email,
      role: record.user.role,
    },
    date: getISTDateString(record.date),
    checkIn: record.checkIn ? record.checkIn.toISOString() : null,
    checkOut: record.checkOut ? record.checkOut.toISOString() : null,
    status: record.status as AttendanceStatusType,
    currentState: (record.currentState || (record.checkOut ? "CHECKED_OUT" : record.checkIn ? "WORKING" : "NOT_CHECKED_IN")) as AttendanceStateType,
    notes: record.notes || null,
    durationMinutes: durMins,
    regularMinutes: record.regularMinutes || 0,
    lunchMinutes: record.lunchMinutes || 0,
    breakMinutes: record.breakMinutes || 0,
    overtimeMinutes: record.overtimeMinutes || 0,
    isCutoffProcessed: record.isCutoffProcessed || false,
    cutoffProcessedAt: record.cutoffProcessedAt ? record.cutoffProcessedAt.toISOString() : null,
    isNfcVerified,
    intervals,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Get Current User's Today Attendance Status in Asia/Kolkata
 */
export async function getTodayStatus(user: AuthUser): Promise<TodayAttendanceStatus> {
  const todayStart = getCurrentShiftDate();
  const now = new Date();

  const record = await findOpenAttendance(user.id, now) ?? await prisma.attendance.findUnique({
    where: {
      userId_date: {
        userId: user.id,
        date: todayStart,
      },
    },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
      intervals: { orderBy: { startTime: "asc" } },
      overtimeEntries: { orderBy: { startTime: "asc" } },
    },
  });

  if (!record) {
    return {
      hasCheckedIn: false,
      hasCheckedOut: false,
      checkInTime: null,
      checkOutTime: null,
      status: null,
      currentState: "NOT_CHECKED_IN",
      durationMinutes: null,
      regularMinutes: 0,
      lunchMinutesUsed: 0,
      lunchMinutesRemaining: ATTENDANCE_POLICY.lunchDailyAllowanceMinutes,
      hasTakenLunchToday: false,
      breakMinutesUsed: 0,
      breakMinutesRemaining: ATTENDANCE_POLICY.breakDailyAllowanceMinutes,
      overtimeMinutes: 0,
      activeIntervalStart: null,
      activeIntervalType: null,
      intervals: [],
      record: null,
    };
  }

  const formatted = formatAttendance(record);

  // Compute live breakdown of lunch & break usage
  const intervals = record.intervals || [];
  let lunchMinutesUsed = 0;
  let breakMinutesUsed = 0;
  let activeIntervalStart: string | null = null;
  let activeIntervalType: AttendanceIntervalType | null = null;

  for (const interval of intervals) {
    if (interval.endTime) {
      if (interval.type === "LUNCH") lunchMinutesUsed += (interval.durationMins || 0);
      if (interval.type === "BREAK") breakMinutesUsed += (interval.durationMins || 0);
    } else {
      // Currently active interval
      activeIntervalStart = interval.startTime.toISOString();
      activeIntervalType = interval.type;
      const elapsedMins = Math.max(0, Math.floor((now.getTime() - interval.startTime.getTime()) / 60000));
      if (interval.type === "LUNCH") lunchMinutesUsed += elapsedMins;
      if (interval.type === "BREAK") breakMinutesUsed += elapsedMins;
    }
  }

  const hasTakenLunchToday = intervals.some(
    (i) => i.type === "LUNCH" && i.endTime !== null
  );
  const lunchMinutesRemaining = hasTakenLunchToday
    ? 0
    : Math.max(0, ATTENDANCE_POLICY.lunchDailyAllowanceMinutes - lunchMinutesUsed);
  const breakMinutesRemaining = Math.max(0, ATTENDANCE_POLICY.breakDailyAllowanceMinutes - breakMinutesUsed);

  return {
    hasCheckedIn: !!record.checkIn,
    hasCheckedOut: !!record.checkOut,
    checkInTime: record.checkIn ? formatISTTime(record.checkIn) : null,
    checkOutTime: record.checkOut ? formatISTTime(record.checkOut) : null,
    status: record.status as AttendanceStatusType,
    currentState: formatted.currentState,
    durationMinutes: formatted.durationMinutes,
    regularMinutes: formatted.regularMinutes,
    lunchMinutesUsed,
    lunchMinutesRemaining,
    hasTakenLunchToday,
    breakMinutesUsed,
    breakMinutesRemaining,
    overtimeMinutes: formatted.overtimeMinutes,
    activeIntervalStart,
    activeIntervalType,
    intervals: formatted.intervals,
    record: formatted,
  };
}

/**
 * User Check-In Action
 */
export async function checkInUser(user: AuthUser, notes?: string | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const todayStart = getCurrentShiftDate();
    const now = new Date();

    // Impersonation prevention: reject any manual notes claiming to be verified NFC tap
    if (notes && /nfc\s*(tap|scan|tag|ndef)/i.test(notes)) {
      throw new AppError("Manual attendance cannot impersonate a verified NFC scan.", 400, "BAD_REQUEST");
    }
    const stampedNote = notes ? `[MANUAL WEB PUNCH] ${notes.trim()}` : `[MANUAL WEB PUNCH]`;

    const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
      where: {
        userId_date: {
          userId: user.id,
          date: todayStart,
        },
      },
    });

    if (existing && existing.checkIn) {
      throw new AppError("You have already checked in today.", 400, "BAD_REQUEST");
    }

    let record;
    if (existing) {
      record = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          checkIn: now,
          status: AttendanceStatus.PRESENT,
          currentState: AttendanceState.WORKING,
          notes: existing.notes ? `${existing.notes} | ${stampedNote}` : stampedNote,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });
    } else {
      record = await tx.attendance.create({
        data: {
          userId: user.id,
          date: todayStart,
          checkIn: now,
          status: AttendanceStatus.PRESENT,
          currentState: AttendanceState.WORKING,
          notes: stampedNote,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });
    }

    // Create initial regular work interval
    await tx.attendanceInterval.create({
      data: {
        attendanceId: record.id,
        userId: user.id,
        type: AttendanceIntervalType.REGULAR_WORK,
        startTime: now,
        isPaid: true,
      },
    });

    return formatAttendance(record);
  });
}

/**
 * User Check-Out Action
 */
export async function checkOutUser(user: AuthUser, notes?: string | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const now = new Date();

    // Impersonation prevention: reject any manual notes claiming to be verified NFC tap
    if (notes && /nfc\s*(tap|scan|tag|ndef)/i.test(notes)) {
      throw new AppError("Manual attendance cannot impersonate a verified NFC scan.", 400, "BAD_REQUEST");
    }
    const stampedNote = notes ? `[MANUAL WEB CHECKOUT] ${notes.trim()}` : `[MANUAL WEB CHECKOUT]`;

    const existing = await findOpenAttendance(user.id, now, tx);

    if (!existing || !existing.checkIn) {
      throw AppError.badRequest("No open shift within 24 hours. Check in first or request an attendance correction.");
    }

    // Calculate duration
    const diffMs = now.getTime() - new Date(existing.checkIn).getTime();
    const durationMins = Math.floor(diffMs / 60000);

    // Replaced unapproved automatic salary-affecting half-day rule with configurable policy:
    let newStatus: AttendanceStatus = existing.status;
    let durationAudit = "";
    if (durationMins < ATTENDANCE_POLICY.halfDayThresholdMinutes && existing.status === AttendanceStatus.PRESENT) {
      if (ATTENDANCE_POLICY.enableAutoHalfDayDowngrade) {
        newStatus = AttendanceStatus.HALF_DAY;
      } else {
        durationAudit = ` [SUB_THRESHOLD_DURATION: ${Math.floor(durationMins / 60)}h ${durationMins % 60}m - Pending Founder Review]`;
      }
    }

    const finalNotes = existing.notes
      ? `${existing.notes} | ${stampedNote}${durationAudit}`
      : `${stampedNote}${durationAudit}`;

    // Close any active open interval
    const openInterval = await tx.attendanceInterval.findFirst({
      where: { attendanceId: existing.id, endTime: null },
      orderBy: { startTime: "desc" },
    });
    if (openInterval) {
      const intervalDur = Math.max(1, Math.floor((now.getTime() - new Date(openInterval.startTime).getTime()) / 60000));
      await tx.attendanceInterval.update({
        where: { id: openInterval.id },
        data: { endTime: now, durationMins: intervalDur },
      });
    }

    // Recompute total minutes by type
    const intervals = await tx.attendanceInterval.findMany({
      where: { attendanceId: existing.id },
    });
    const regularMinutes = intervals
      .filter((i) => i.type === "REGULAR_WORK")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const lunchMinutes = intervals
      .filter((i) => i.type === "LUNCH")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const breakMinutes = intervals
      .filter((i) => i.type === "BREAK")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const overtimeMinutes = intervals
      .filter((i) => i.type === "OVERTIME")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);

    const updated = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        status: newStatus,
        currentState: AttendanceState.CHECKED_OUT,
        durationMinutes: durationMins,
        regularMinutes: regularMinutes || durationMins,
        lunchMinutes,
        breakMinutes,
        overtimeMinutes,
        notes: finalNotes,
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
        intervals: { orderBy: { startTime: "asc" } },
      },
    });

    return formatAttendance(updated);
  });
}

/**
 * Phase 5: Automatic Regular Shift Cutoff at 10:00 PM Asia/Kolkata
 * Closes regular-time accounting idempotently without fabricating a physical exit time.
 * Recovers from scheduler downtime and flags open lunch or break conditions.
 */
export async function processScheduled10pmCutoff(
  cutoffDate: Date = new Date(),
  db: Prisma.TransactionClient = prisma
) {
  const shiftDate = getISTStartOfDay(getISTDateString(cutoffDate));
  const cutoffBoundary = getIST10pmCutoff(shiftDate);
  const now = new Date();
  const effectiveCutoff = cutoffDate.getTime() >= cutoffBoundary.getTime() ? cutoffBoundary : now;

  const openRecords = await db.attendance.findMany({
    where: {
      date: shiftDate,
      checkIn: { not: null },
      checkOut: null,
      isCutoffProcessed: false,
    },
    include: {
      intervals: { where: { endTime: null } },
      user: { select: { id: true, name: true } },
    },
  });

  const results = [];

  for (const att of openRecords) {
    let auditNote = "[SYSTEM_CUTOFF at 10:00 PM IST]";

    // Close any active open intervals at cutoff boundary
    for (const interval of att.intervals) {
      const diffMs = Math.max(0, effectiveCutoff.getTime() - new Date(interval.startTime).getTime());
      const dur = Math.max(1, Math.floor(diffMs / 60000));

      let flagReason: string | null = null;
      let isFlagged = false;

      if (interval.type === "LUNCH") {
        isFlagged = true;
        flagReason = "UNRESOLVED_LUNCH_AT_CUTOFF";
        auditNote += " [UNRESOLVED_LUNCH_AT_CUTOFF]";
      } else if (interval.type === "BREAK") {
        isFlagged = true;
        flagReason = "UNRESOLVED_BREAK_AT_CUTOFF";
        auditNote += " [UNRESOLVED_BREAK_AT_CUTOFF]";
      }

      await db.attendanceInterval.update({
        where: { id: interval.id },
        data: {
          endTime: effectiveCutoff,
          durationMins: dur,
          isFlagged,
          flagReason,
          notes: interval.notes ? `${interval.notes} [CLOSED_AT_CUTOFF]` : "[CLOSED_AT_CUTOFF]",
        },
      });
    }

    // Recompute total minutes up to cutoff
    const allIntervals = await db.attendanceInterval.findMany({
      where: { attendanceId: att.id },
    });
    const regularMins = allIntervals
      .filter((i) => i.type === "REGULAR_WORK")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const lunchMins = allIntervals
      .filter((i) => i.type === "LUNCH")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const breakMins = allIntervals
      .filter((i) => i.type === "BREAK")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);

    const updated = await db.attendance.update({
      where: { id: att.id },
      data: {
        currentState: AttendanceState.REGULAR_SHIFT_CLOSED,
        isCutoffProcessed: true,
        cutoffProcessedAt: now,
        regularMinutes: regularMins || Math.max(0, Math.floor((effectiveCutoff.getTime() - new Date(att.checkIn!).getTime()) / 60000)),
        lunchMinutes: lunchMins,
        breakMinutes: breakMins,
        notes: att.notes ? `${att.notes} ${auditNote}` : auditNote,
      },
    });

    results.push({
      attendanceId: updated.id,
      userId: att.userId,
      userName: att.user.name,
      regularMinutes: updated.regularMinutes,
      auditNote,
    });
  }

  return {
    success: true,
    processedCount: results.length,
    results,
  };
}

/**
 * Fetch Paginated Attendance Records with Strict Role Permissions
 * - Team members: Can access ONLY their own attendance. Querying another user returns HTTP 403.
 * - CO_FOUNDER: Can access full team attendance with search and filters.
 */
export async function getAttendanceList(
  user: AuthUser,
  options: AttendanceFilterOptions
): Promise<PaginatedAttendanceResponse> {
  const page = options.page || 1;
  const limit = options.limit || 20;
  const skip = (page - 1) * limit;

  const where: Prisma.AttendanceWhereInput = {};

  if (user.role !== "CO_FOUNDER") {
    if (options.userId && options.userId !== user.id) {
      throw AppError.forbidden("Access restricted. Team members can view only their own attendance.");
    }
    where.userId = user.id;
  } else if (options.userId) {
    where.userId = options.userId;
  }

  if (options.status) {
    where.status = options.status as AttendanceStatus;
  }

  if (options.startDate || options.endDate) {
    where.date = {};
    if (options.startDate) {
      where.date.gte = getISTStartOfDay(options.startDate);
    }
    if (options.endDate) {
      where.date.lte = getISTStartOfDay(options.endDate);
    }
  }

  const [total, rawRecords, stats, totalActiveUsers, todayAttendanceRecords] = await Promise.all([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      skip,
      take: limit,
      orderBy: { date: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
      },
    }),
    prisma.attendance.groupBy({
      by: ["status"],
      where,
      _count: { status: true },
    }),
    prisma.user.count({ where: { isActive: true, ...(user.role !== "CO_FOUNDER" ? { id: user.id } : {}) } }),
    prisma.attendance.findMany({
      where: { date: getCurrentShiftDate(), ...(user.role !== "CO_FOUNDER" ? { userId: user.id } : {}) },
      select: { userId: true, status: true },
    }),
  ]);

  const presentToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.PRESENT).length;
  const halfDayToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
  const leaveToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.LEAVE).length;
  const absentToday = Math.max(0, totalActiveUsers - presentToday - halfDayToday - leaveToday);

  const records = rawRecords.map((r) => formatAttendance(r));
  const totalPages = Math.ceil(total / limit) || 1;

  let presentCount = 0;
  let absentCount = 0;
  let halfDayCount = 0;
  let leaveCount = 0;

  stats.forEach((st) => {
    const c = st._count.status;
    if (st.status === AttendanceStatus.PRESENT) presentCount = c;
    else if (st.status === AttendanceStatus.ABSENT) absentCount = c;
    else if (st.status === AttendanceStatus.HALF_DAY) halfDayCount = c;
    else if (st.status === AttendanceStatus.LEAVE) leaveCount = c;
  });

  return {
    records,
    summary: {
      totalRecords: total,
      totalActiveTeam: totalActiveUsers,
      presentToday,
      halfDayToday,
      absentToday,
      leaveToday,
      presentCount,
      absentCount,
      halfDayCount,
      leaveCount,
    },
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Co-Founder Edit/Update Attendance Record
 * Strictly enforces documented reason and transparent audit trail.
 */
export async function updateAttendanceRecord(
  user: AuthUser,
  attendanceId: string,
  data: any
) {
  await requireCoFounder(user);

  const reference = await prisma.attendance.findUnique({ where: { id: attendanceId }, select: { userId: true } });
  if (!reference) {
    throw AppError.notFound("Attendance record not found.");
  }
  const reason = typeof data.reason === "string" ? data.reason.trim() : "";
  if (ATTENDANCE_POLICY.requireReasonForManualCorrection && (!reason || reason.length < 5)) {
    throw new AppError(
      "A documented reason (minimum 5 characters) is required for manual attendance correction.",
      400,
      "BAD_REQUEST"
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${reference.userId}`}))`;
    const existing = await tx.attendance.findUniqueOrThrow({ where: { id: attendanceId } });
    const parseTime = (value: unknown): Date | null => {
      if (value === null) return null;
      const parsed = z.string().datetime({ offset: true }).safeParse(value);
      if (!parsed.success) throw AppError.badRequest("Attendance times must be valid ISO timestamps with a timezone.");
      const date = new Date(parsed.data);
      if (!Number.isFinite(date.getTime())) throw AppError.badRequest("Attendance time is invalid.");
      return date;
    };
    if (data.status !== undefined && !Object.values(AttendanceStatus).includes(data.status)) {
      throw AppError.badRequest("Attendance status is invalid.");
    }
    const checkIn = data.checkIn !== undefined ? parseTime(data.checkIn) : existing.checkIn;
    const checkOut = data.checkOut !== undefined ? parseTime(data.checkOut) : existing.checkOut;
    const now = new Date();
    if ((checkIn && checkIn > now) || (checkOut && checkOut > now)) {
      throw AppError.badRequest("Attendance punches cannot be set in the future.");
    }
    if (checkOut && (!checkIn || checkOut < checkIn)) {
      throw AppError.badRequest("Checkout requires a check-in and cannot precede it.");
    }
    const auditStamp = `[REGULARIZED by ${user.name} on ${now.toISOString()}: ${reason || "Founder Review"}]`;
    const addedNotes = typeof data.notes === "string" ? data.notes.trim() : "";
    const durationMinutes = checkIn && checkOut ? Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000) : null;
    const updated = await tx.attendance.update({
      where: { id: attendanceId },
      data: {
        status: data.status || existing.status, checkIn, checkOut, durationMinutes,
        notes: [existing.notes, addedNotes, auditStamp].filter(Boolean).join(" | "),
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
      },
    });
    await tx.activityLog.create({ data: {
      userId: user.id, action: ActivityAction.APPROVAL_GRANTED, entityType: EntityType.ATTENDANCE, entityId: attendanceId,
      metadata: {
        operation: "ATTENDANCE_CORRECTION", reason, addedNotes,
        before: { status: existing.status, checkIn: existing.checkIn?.toISOString() || null, checkOut: existing.checkOut?.toISOString() || null, durationMinutes: existing.durationMinutes },
        after: { status: updated.status, checkIn: updated.checkIn?.toISOString() || null, checkOut: updated.checkOut?.toISOString() || null, durationMinutes: updated.durationMinutes },
      },
    } });
    return formatAttendance(updated);
  });
}

/**
 * Generate Office QR Token for dynamic date validation
 */
export function getOfficeQrSecretToken(dateStr?: string): { token: string; dateStr: string } {
  const targetDateStr = dateStr || getISTDateString();
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("CRITICAL SECURITY ERROR: AUTH_SECRET must be configured.");
  }
  const token = crypto
    .createHmac("sha256", secret)
    .update(`EVOLIX_STATIC_OFFICE_ATTENDANCE_V1`)
    .digest("hex")
    .substring(0, 32);

  return { token, dateStr: targetDateStr };
}

/**
 * Verify Office QR Token (allows today's token)
 */
export function verifyOfficeQrToken(token: string): boolean {
  if (!token) return false;
  const todayToken = getOfficeQrSecretToken().token;
  return token.toLowerCase() === todayToken.toLowerCase();
}

export interface QrScanResult {
  action: "CHECK_IN" | "CHECK_OUT" | "ALREADY_COMPLETED";
  message: string;
  record: AttendanceItem | null;
  time?: string | null;
  durationMinutes?: number | null;
}

/**
 * Smart QR Scan Toggle Action
 * - If not checked in today: Marks Check-In
 * - If checked in but not checked out: Marks Check-Out
 * - If already checked out: Returns status summary
 */
export async function handleQrScanToggle(
  user: AuthUser,
  notes?: string | null
): Promise<QrScanResult> {
  const todayStatus = await getTodayStatus(user);

  if (!todayStatus.hasCheckedIn) {
    const record = await checkInUser(user, notes || "Office QR Code Scan");
    return {
      action: "CHECK_IN",
      message: `Check-in recorded at ${record.checkIn ? formatISTTime(new Date(record.checkIn)) : "now"}! Welcome to the office.`,
      record,
      time: record.checkIn ? formatISTTime(new Date(record.checkIn)) : null,
    };
  }

  if (!todayStatus.hasCheckedOut) {
    const record = await checkOutUser(user, notes || "Office QR Code Scan");
    const formattedCheckOut = record.checkOut ? formatISTTime(new Date(record.checkOut)) : null;
    const durMins = record.durationMinutes || 0;
    const hrs = Math.floor(durMins / 60);
    const mins = durMins % 60;
    const durText = `${hrs}h ${mins}m`;

    return {
      action: "CHECK_OUT",
      message: `Check-out recorded at ${formattedCheckOut}! Total time today: ${durText}. Have a great rest of your day!`,
      record,
      time: formattedCheckOut,
      durationMinutes: record.durationMinutes,
    };
  }

  return {
    action: "ALREADY_COMPLETED",
    message: "You have already completed both check-in and check-out for today.",
    record: todayStatus.record,
    durationMinutes: todayStatus.durationMinutes,
  };
}


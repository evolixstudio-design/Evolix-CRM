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
} from "@/types/attendance";
import { ActivityAction, AttendanceStatus, EntityType, Prisma } from "@prisma/client";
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
 * ATTENDANCE POLICY CONFIGURATION (Sprint 11)
 * Replaces unapproved automatic salary-affecting thresholds with configurable reviewed policies.
 */
export interface AttendancePolicyConfig {
  halfDayThresholdMinutes: number;
  gracePeriodMinutes: number;
  enableAutoHalfDayDowngrade: boolean;
  requireReasonForManualCorrection: boolean;
  maxOpenShiftMinutes: number;
}

export const ATTENDANCE_POLICY: AttendancePolicyConfig = {
  halfDayThresholdMinutes: 240, // 4 hours
  gracePeriodMinutes: 15,
  enableAutoHalfDayDowngrade: false, // Prevents unapproved automatic salary-affecting docking
  requireReasonForManualCorrection: true,
  maxOpenShiftMinutes: 24 * 60, // Pair within one daily cycle; older missing punches require correction.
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
  }

  const isNfcVerified = Array.isArray(record.nfcScanLogs) &&
    record.nfcScanLogs.some((log: any) => log.status === "SUCCESS" && !!log.tagId);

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
    notes: record.notes || null,
    durationMinutes: durMins,
    isNfcVerified,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/**
 * Get Current User's Today Attendance Status in Asia/Kolkata
 */
export async function getTodayStatus(user: AuthUser): Promise<TodayAttendanceStatus> {
  const todayStart = getCurrentShiftDate();

  const record = await findOpenAttendance(user.id) ?? await prisma.attendance.findUnique({
    where: {
      userId_date: {
        userId: user.id,
        date: todayStart,
      },
    },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
    },
  });

  if (!record) {
    return {
      hasCheckedIn: false,
      hasCheckedOut: false,
      checkInTime: null,
      checkOutTime: null,
      status: null,
      durationMinutes: null,
      record: null,
    };
  }

  const formatted = formatAttendance(record);

  return {
    hasCheckedIn: !!record.checkIn,
    hasCheckedOut: !!record.checkOut,
    checkInTime: record.checkIn ? formatISTTime(record.checkIn) : null,
    checkOutTime: record.checkOut ? formatISTTime(record.checkOut) : null,
    status: record.status as AttendanceStatusType,
    durationMinutes: formatted.durationMinutes,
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
          notes: existing.notes ? `${existing.notes} | ${stampedNote}` : stampedNote,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
        },
      });
    } else {
      record = await tx.attendance.create({
        data: {
          userId: user.id,
          date: todayStart,
          checkIn: now,
          status: AttendanceStatus.PRESENT,
          notes: stampedNote,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
      });
    }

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

    const updated = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        status: newStatus,
        durationMinutes: durationMins,
        notes: finalNotes,
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
      },
    });

    return formatAttendance(updated);
  });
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


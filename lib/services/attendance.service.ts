import { prisma } from "@/lib/db/prisma";
import {assertPayrollDateMutable,isPayrollDateMutable} from './work-calendar.service';
import {workflowActor} from './project-workflow.service';
import { AppError } from "@/lib/errors";
import {
  CORE_FOUNDER_EMAILS,
  requireAttendanceEditor,
  requireCoFounder,
} from "@/lib/permissions";
import { countReasonWords, MIN_ATTENDANCE_EDIT_REASON_WORDS } from "@/lib/validation/attendance";
import { AuthUser } from "@/types";
import * as crypto from "crypto";
import {
  AttendanceItem,
  TodayAttendanceStatus,
  AttendanceFilterOptions,
  PaginatedAttendanceResponse,
  PartnerLiveAuditItem,
  AttendanceStatusType,
  AttendanceStateType,
} from "@/types/attendance";
import {
  ActivityAction,
  AttendanceStatus,
  AttendanceState,
  AttendanceIntervalType,
  EntityType,
  NotificationType,
  OvertimeApprovalStatus,
  Prisma,
} from "@prisma/client";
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
 * TIMEZONE HELPER: Asia/Kolkata
 * Returns current IST hour (0-23)
 */
export function getISTHour(date: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date)
  );
}

/**
 * TIMEZONE HELPER: Logical workday anchor (06:00 AM IST -> 05:59 AM IST next morning)
 * Hours 00:00-05:59 IST remain anchored to yesterday's workday so late-night overtime stays
 * attached to the ongoing shift and next-day check-in never unlocks prematurely overnight.
 */
export function getCurrentShiftDate(now: Date = new Date()): Date {
  const hours = getISTHour(now);
  const todayStart = getISTStartOfDay(getISTDateString(now));
  if (hours < ATTENDANCE_POLICY.shiftDayStartHour) {
    return new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
  }
  return todayStart;
}

/**
 * Returns whether the timestamp is inside the night overtime window (22:00 - 05:59 IST)
 */
export function isOvertimeTimeWindow(now: Date = new Date()): boolean {
  const hours = getISTHour(now);
  return hours >= ATTENDANCE_POLICY.regularShiftCutoffHour || hours < ATTENDANCE_POLICY.shiftDayStartHour;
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
 * TIMEZONE HELPER: Asia/Kolkata
 * Returns the 6:00 AM IST next-day boundary ending a workday shift
 */
export function getISTNextDay6amBoundary(shiftDate: Date = new Date()): Date {
  const nextDay = new Date(getISTStartOfDay(getISTDateString(shiftDate)).getTime() + 24 * 60 * 60 * 1000);
  const nextDateStr = getISTDateString(nextDay);
  return new Date(`${nextDateStr}T06:00:00+05:30`);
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
  shiftDayStartHour: number;
}

export const ATTENDANCE_POLICY: AttendancePolicyConfig = {
  halfDayThresholdMinutes: 240, // 4 hours
  gracePeriodMinutes: 15,
  enableAutoHalfDayDowngrade: false, // Prevents unapproved automatic salary-affecting docking
  requireReasonForManualCorrection: true,
  maxOpenShiftMinutes: 24 * 60, // Pair within one daily cycle; older missing punches require correction.
  lunchDailyAllowanceMinutes: 60, // 60 minutes paid lunch allowance (1 session/day)
  breakDailyAllowanceMinutes: 30, // 30 minutes cumulative paid breaks
  regularShiftCutoffHour: 22, // 10:00 PM IST
  regularShiftCutoffMinute: 0,
  shiftDayStartHour: 6, // 06:00 AM IST workday boundary
};

export function evaluateCheckInEligibility(
  now: Date,
  existingShiftRecord: { checkIn?: Date | null; checkOut?: Date | null } | null,
  openAnyShift: { id: string; checkIn?: Date | null; currentState?: AttendanceState } | null
): { allowed: boolean; reason: string | null } {
  if (openAnyShift && openAnyShift.checkIn) {
    return {
      allowed: false,
      reason: "You already have an open shift today. Complete check-out before starting a new shift.",
    };
  }
  if (existingShiftRecord?.checkOut) {
    return {
      allowed: false,
      reason: "Today's shift is already completed. Next-day check-in unlocks at 6:00 AM IST tomorrow.",
    };
  }
  if (existingShiftRecord?.checkIn) {
    return {
      allowed: false,
      reason: "You are already checked in for today's shift.",
    };
  }
  if (isOvertimeTimeWindow(now)) {
    return {
      allowed: false,
      reason:
        "Regular daily check-in is closed between 10:00 PM and 6:00 AM IST. Tap your personal Desk NFC tag after 10:00 PM only to start verified Overtime.",
    };
  }
  return { allowed: true, reason: null };
}

export async function findOpenAttendance(userId: string, now: Date = new Date(), db: Prisma.TransactionClient = prisma) {
  return db.attendance.findFirst({
    where: {
      userId,
      OR: [
        { checkOut: null },
        { currentState: AttendanceState.OVERTIME_WORKING },
        { currentState: AttendanceState.ON_LUNCH },
        { currentState: AttendanceState.ON_BREAK },
      ],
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

export function computeLiveIntervalMetrics(record: any, now: Date = new Date()) {
  const intervals = Array.isArray(record?.intervals) ? record.intervals : [];
  let regularMinutes = 0;
  let lunchMinutes = 0;
  let breakMinutes = 0;
  let overtimeMinutes = 0;
  let activeIntervalStart: string | null = null;
  let activeIntervalType: AttendanceIntervalType | null = null;
  let overtimeActiveSince: string | null = null;

  for (const inv of intervals) {
    const startMs = new Date(inv.startTime).getTime();
    if (inv.endTime) {
      const d = inv.durationMins ?? Math.max(0, Math.floor((new Date(inv.endTime).getTime() - startMs) / 60000));
      if (inv.type === "REGULAR_WORK") regularMinutes += d;
      else if (inv.type === "LUNCH") lunchMinutes += d;
      else if (inv.type === "BREAK") breakMinutes += d;
      else if (inv.type === "OVERTIME") overtimeMinutes += d;
    } else {
      activeIntervalStart = new Date(inv.startTime).toISOString();
      activeIntervalType = inv.type as AttendanceIntervalType;
      const elapsedMins = Math.max(0, Math.floor((now.getTime() - startMs) / 60000));
      if (inv.type === "REGULAR_WORK") regularMinutes += elapsedMins;
      else if (inv.type === "LUNCH") lunchMinutes += elapsedMins;
      else if (inv.type === "BREAK") breakMinutes += elapsedMins;
      else if (inv.type === "OVERTIME") {
        overtimeMinutes += elapsedMins;
        overtimeActiveSince = activeIntervalStart;
      }
    }
  }

  // Fallback for legacy records without interval rows
  if (intervals.length === 0 && record) {
    regularMinutes = record.regularMinutes || 0;
    lunchMinutes = record.lunchMinutes || 0;
    breakMinutes = record.breakMinutes || 0;
    overtimeMinutes = record.overtimeMinutes || 0;
  } else if (record) {
    regularMinutes = Math.max(regularMinutes, record.regularMinutes || 0);
    lunchMinutes = Math.max(lunchMinutes, record.lunchMinutes || 0);
    breakMinutes = Math.max(breakMinutes, record.breakMinutes || 0);
    overtimeMinutes = Math.max(overtimeMinutes, record.overtimeMinutes || 0);
  }

  const lunchOverageMinutes = Math.max(0, lunchMinutes - ATTENDANCE_POLICY.lunchDailyAllowanceMinutes);
  const breakOverageMinutes = Math.max(0, breakMinutes - ATTENDANCE_POLICY.breakDailyAllowanceMinutes);
  const hasFlaggedIntervals = intervals.some((i: any) => i.isFlagged) || lunchOverageMinutes > 0 || breakOverageMinutes > 0;
  const hasTakenLunchToday =
    intervals.some((i: any) => i.type === "LUNCH" && i.endTime !== null) ||
    ((record?.lunchMinutes || 0) > 0 && record?.currentState !== AttendanceState.ON_LUNCH);

  return {
    regularMinutes,
    lunchMinutes,
    lunchOverageMinutes,
    breakMinutes,
    breakOverageMinutes,
    overtimeMinutes,
    overtimeActiveSince,
    activeIntervalStart,
    activeIntervalType,
    hasFlaggedIntervals,
    hasTakenLunchToday,
  };
}

/**
 * Format raw Prisma Attendance record into frontend AttendanceItem
 */
export function formatAttendance(record: any, extras?: { hasAuditHistory?: boolean; now?: Date }): AttendanceItem {
  const now = extras?.now || new Date();
  let durMins: number | null = null;
  if (record.checkIn && record.checkOut) {
    const diffMs = new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime();
    durMins = Math.max(0, Math.floor(diffMs / 60000));
  } else if (record.durationMinutes !== null && record.durationMinutes !== undefined) {
    durMins = record.durationMinutes;
  }

  const isNfcVerified = Array.isArray(record.nfcScanLogs) &&
    record.nfcScanLogs.some((log: any) => log.status === "SUCCESS" && !!log.tagId);

  const live = computeLiveIntervalMetrics(record, now);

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

  const otEntries = Array.isArray(record.overtimeEntries) ? record.overtimeEntries : [];
  const overtimeStatus = otEntries.length > 0 ? otEntries[otEntries.length - 1].approvalStatus : null;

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
    regularMinutes: live.regularMinutes,
    lunchMinutes: live.lunchMinutes,
    lunchOverageMinutes: Math.max(record.lunchOverageMinutes || 0, live.lunchOverageMinutes),
    breakMinutes: live.breakMinutes,
    breakOverageMinutes: Math.max(record.breakOverageMinutes || 0, live.breakOverageMinutes),
    overtimeMinutes: live.overtimeMinutes,
    overtimeActiveSince: live.overtimeActiveSince,
    activeIntervalStart: live.activeIntervalStart,
    activeIntervalType: live.activeIntervalType,
    hasFlaggedIntervals: live.hasFlaggedIntervals,
    hasAuditHistory: extras?.hasAuditHistory ?? false,
    overtimeStatus,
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
  const now = new Date();
  await evaluatePendingCutoffsAndSafeguards(now, user.id);
  const todayStart = getCurrentShiftDate(now);

  const openShift = await findOpenAttendance(user.id, now);
  const shiftRecord = await prisma.attendance.findUnique({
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

  const record = openShift ?? shiftRecord;
  const eligibility = evaluateCheckInEligibility(now, shiftRecord, openShift);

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
      lunchOverageMinutes: 0,
      hasTakenLunchToday: false,
      breakMinutesUsed: 0,
      breakMinutesRemaining: ATTENDANCE_POLICY.breakDailyAllowanceMinutes,
      breakOverageMinutes: 0,
      overtimeMinutes: 0,
      overtimeActiveSince: null,
      canCheckInToday: eligibility.allowed,
      checkInBlockedReason: eligibility.reason,
      activeIntervalStart: null,
      activeIntervalType: null,
      intervals: [],
      record: null,
    };
  }

  const formatted = formatAttendance(record, { now });
  const live = computeLiveIntervalMetrics(record, now);

  const lunchMinutesRemaining = live.hasTakenLunchToday
    ? 0
    : Math.max(0, ATTENDANCE_POLICY.lunchDailyAllowanceMinutes - live.lunchMinutes);
  const breakMinutesRemaining = Math.max(0, ATTENDANCE_POLICY.breakDailyAllowanceMinutes - live.breakMinutes);

  return {
    hasCheckedIn: !!record.checkIn,
    hasCheckedOut: !!record.checkOut && record.currentState === AttendanceState.CHECKED_OUT,
    checkInTime: record.checkIn ? formatISTTime(record.checkIn) : null,
    checkOutTime: record.checkOut ? formatISTTime(record.checkOut) : null,
    status: record.status as AttendanceStatusType,
    currentState: formatted.currentState,
    durationMinutes: formatted.durationMinutes,
    regularMinutes: live.regularMinutes,
    lunchMinutesUsed: live.lunchMinutes,
    lunchMinutesRemaining,
    lunchOverageMinutes: live.lunchOverageMinutes,
    hasTakenLunchToday: live.hasTakenLunchToday,
    breakMinutesUsed: live.breakMinutes,
    breakMinutesRemaining,
    breakOverageMinutes: live.breakOverageMinutes,
    overtimeMinutes: live.overtimeMinutes,
    overtimeActiveSince: live.overtimeActiveSince,
    canCheckInToday: eligibility.allowed,
    checkInBlockedReason: eligibility.reason,
    activeIntervalStart: live.activeIntervalStart,
    activeIntervalType: live.activeIntervalType,
    intervals: formatted.intervals,
    record: formatted,
  };
}

/**
 * User Check-In Action
 */
export async function checkInUser(user: AuthUser, notes?: string | null) {
  return prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id);await assertPayrollDateMutable(tx,getCurrentShiftDate());
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const now = new Date();
    const todayStart = getCurrentShiftDate(now);

    // Impersonation prevention: reject any manual notes claiming to be verified NFC tap
    if (notes && /nfc\s*(tap|scan|tag|ndef)/i.test(notes)) {
      throw new AppError("Manual attendance cannot impersonate a verified NFC scan.", 400, "BAD_REQUEST");
    }
    const stampedNote = notes ? `[MANUAL WEB PUNCH] ${notes.trim()}` : `[MANUAL WEB PUNCH]`;

    const openShift = await findOpenAttendance(user.id, now, tx);
    const shiftRecord = await tx.attendance.findUnique({
      where: {
        userId_date: {
          userId: user.id,
          date: todayStart,
        },
      },
    });
    const eligibility = evaluateCheckInEligibility(now, shiftRecord, openShift);
    if (!eligibility.allowed) {
      throw new AppError(eligibility.reason || "Check-in is not allowed right now.", 400, "BAD_REQUEST");
    }
    const existing = openShift ?? shiftRecord;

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
    await workflowActor(tx,user.id);await assertPayrollDateMutable(tx,getCurrentShiftDate());
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const now = new Date();

    // Impersonation prevention: reject any manual notes claiming to be verified NFC tap
    if (notes && /nfc\s*(tap|scan|tag|ndef)/i.test(notes)) {
      throw new AppError("Manual attendance cannot impersonate a verified NFC scan.", 400, "BAD_REQUEST");
    }
    const stampedNote = notes ? `[MANUAL WEB CHECKOUT] ${notes.trim()}` : `[MANUAL WEB CHECKOUT]`;

    const existing = await findOpenAttendance(user.id, now, tx);
    if(existing)await assertPayrollDateMutable(tx,existing.date);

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
    const lunchOverageMinutes = Math.max(0, lunchMinutes - ATTENDANCE_POLICY.lunchDailyAllowanceMinutes);
    const breakMinutes = intervals
      .filter((i) => i.type === "BREAK")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);
    const breakOverageMinutes = Math.max(0, breakMinutes - ATTENDANCE_POLICY.breakDailyAllowanceMinutes);
    const overtimeMinutes = intervals
      .filter((i) => i.type === "OVERTIME")
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);

    // Close open OvertimeEntry if leaving during overtime session
    const openOt = await tx.overtimeEntry.findFirst({
      where: { attendanceId: existing.id, endTime: null },
      orderBy: { startTime: "desc" },
    });
    if (openOt) {
      const otDur = Math.max(1, Math.floor((now.getTime() - new Date(openOt.startTime).getTime()) / 60000));
      const rate = Number(openOt.hourlyRate || 0);
      const earned = new Prisma.Decimal((otDur / 60) * rate).toDecimalPlaces(2);
      await tx.overtimeEntry.update({
        where: { id: openOt.id },
        data: { endTime: now, durationMins: otDur, overtimePay: earned },
      });
    }

    const updated = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        status: newStatus,
        currentState: AttendanceState.CHECKED_OUT,
        durationMinutes: durationMins,
        regularMinutes: regularMinutes || durationMins,
        lunchMinutes,
        lunchOverageMinutes,
        breakMinutes,
        breakOverageMinutes,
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
 * Records an audited automatic regular checkout; it does not claim a physical exit scan.
 * Recovers from scheduler downtime and flags open lunch or break conditions.
 */
export async function processScheduled10pmCutoff(
  cutoffDate: Date = new Date(),
  db: Prisma.TransactionClient = prisma,
  userId?: string
): Promise<{success:boolean;processedCount:number;results:{attendanceId:string;userId:string;userName:string;regularMinutes:number;auditNote:string}[];skippedLockedPeriod?:boolean}> {
  if (db === prisma) return prisma.$transaction(tx => processScheduled10pmCutoff(cutoffDate, tx, userId), { timeout: 30000 });
  const shiftDate = getISTStartOfDay(getISTDateString(cutoffDate));
  if (!await isPayrollDateMutable(db, shiftDate)) return { success: true, processedCount: 0, results: [], skippedLockedPeriod: true };
  const cutoffBoundary = getIST10pmCutoff(shiftDate);
  if (cutoffDate < cutoffBoundary) return {success:true,processedCount:0,results:[]};
  const now = new Date();
  const effectiveCutoff = cutoffBoundary;

  const openRecords = await db.attendance.findMany({
    where: {
      ...(userId ? { userId } : {}),
      date: shiftDate,
      checkOut: null,
      isCutoffProcessed: false,
      checkIn: { not: null, lte: cutoffBoundary },
      currentState: { not: AttendanceState.OVERTIME_WORKING },
    },
    include: {
      intervals: { where: { endTime: null } },
      user: { select: { id: true, name: true } },
    },
  });

  const results = [];

  for (const candidate of openRecords) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${candidate.userId}`}))`;
    const att=await db.attendance.findFirst({where:{id:candidate.id,checkOut:null,isCutoffProcessed:false,currentState:{not:AttendanceState.OVERTIME_WORKING}},include:{intervals:{where:{endTime:null}},user:{select:{id:true,name:true}}}});
    if(!att)continue;
    let auditNote = "[AUTO_CHECKOUT_22_IST: regular shift closed automatically; not a physical exit scan]";

    // Close any active open intervals at cutoff boundary
    for (const interval of att.intervals) {
      const diffMs = Math.max(0, effectiveCutoff.getTime() - new Date(interval.startTime).getTime());
      const dur = Math.max(0, Math.floor(diffMs / 60000));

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
    const lunchOverageMins = Math.max(0, lunchMins - ATTENDANCE_POLICY.lunchDailyAllowanceMinutes);
    const breakOverageMins = Math.max(0, breakMins - ATTENDANCE_POLICY.breakDailyAllowanceMinutes);

    const updated = await db.attendance.update({
      where: { id: att.id },
      data: {
        currentState: AttendanceState.CHECKED_OUT,
        checkOut: effectiveCutoff,
        isCutoffProcessed: true,
        cutoffProcessedAt: now,
        regularMinutes: allIntervals.length ? regularMins : Math.max(0, Math.floor((effectiveCutoff.getTime() - new Date(att.checkIn!).getTime()) / 60000)),
        lunchMinutes: lunchMins,
        lunchOverageMinutes: lunchOverageMins,
        breakMinutes: breakMins,
        breakOverageMinutes: breakOverageMins,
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
 * Lazy Deterministic Evaluator (Hobby-Cron Safe):
 * 1) Automatically runs 10 PM cutoff for shifts that have passed 10:00 PM IST.
 * 2) Runs 6:00 AM IST overnight safeguard: pauses & flags unclosed prior-workday
 *    OVERTIME_WORKING / open shifts as EXCEPTION_REQUIRES_REVIEW without fabricating checkout.
 */
export async function evaluatePendingCutoffsAndSafeguards(
  now: Date = new Date(),
  userId?: string,
  db: Prisma.TransactionClient = prisma
): Promise<void> {
  const currentShiftDate = getCurrentShiftDate(now);
  const cutoffForCurrentShift = getIST10pmCutoff(currentShiftDate);
  if (db === prisma) {
    const due=await prisma.attendance.findFirst({where:{...(userId?{userId}:{}),checkIn:{not:null},checkOut:null,OR:[{isCutoffProcessed:false,OR:[{date:{lt:currentShiftDate}},...(now>=cutoffForCurrentShift?[{date:currentShiftDate}]:[])]},{currentState:AttendanceState.OVERTIME_WORKING,date:{lt:currentShiftDate}}]},select:{id:true}});
    if(!due)return;
    return prisma.$transaction(tx=>evaluatePendingCutoffsAndSafeguards(now,userId,tx),{timeout:30000});
  }

  // 1) Process 10 PM cutoff for current shift (if past 10 PM) or any older un-cutoff shift
  const uncutoffWhere: Prisma.AttendanceWhereInput = {
    ...(userId ? { userId } : {}),
    checkIn: { not: null },
    checkOut: null,
    isCutoffProcessed: false,
    OR: [
      { date: { lt: currentShiftDate } },
      ...(now.getTime() >= cutoffForCurrentShift.getTime() ? [{ date: currentShiftDate }] : []),
    ],
  };

  const pendingCutoffDates = await db.attendance.findMany({
    where: uncutoffWhere,
    distinct: ["date"],
    select: { date: true },
  });

  for (const row of pendingCutoffDates) {
    const cutoffBoundary = getIST10pmCutoff(row.date);
    await processScheduled10pmCutoff(cutoffBoundary, db, userId);
  }

  // 2) Overnight 6:00 AM IST safeguard for prior-shift unclosed OVERTIME_WORKING sessions
  const staleOvertimeRecords = await db.attendance.findMany({
    where: {
      ...(userId ? { userId } : {}),
      date: { lt: currentShiftDate },
      currentState: AttendanceState.OVERTIME_WORKING,
    },
    include: {
      intervals: { where: { endTime: null } },
      overtimeEntries: { where: { endTime: null } },
    },
  });

  for (const att of staleOvertimeRecords) {
    const capBoundary = getISTNextDay6amBoundary(att.date);
    if (now.getTime() < capBoundary.getTime()) continue;
    if (!await isPayrollDateMutable(db, att.date)) continue;

    for (const inv of att.intervals) {
      const dur = Math.max(1, Math.floor((capBoundary.getTime() - new Date(inv.startTime).getTime()) / 60000));
      await db.attendanceInterval.update({
        where: { id: inv.id },
        data: {
          endTime: capBoundary,
          durationMins: dur,
          isFlagged: true,
          flagReason: "UNCLOSED_OVERNIGHT_OVERTIME_AT_6AM",
          notes: inv.notes ? `${inv.notes} [PAUSED_AT_6AM_SAFEGUARD]` : "[PAUSED_AT_6AM_SAFEGUARD]",
        },
      });
    }

    for (const ot of att.overtimeEntries) {
      const dur = Math.max(1, Math.floor((capBoundary.getTime() - new Date(ot.startTime).getTime()) / 60000));
      await db.overtimeEntry.update({
        where: { id: ot.id },
        data: {
          endTime: capBoundary,
          durationMins: dur,
          approvalStatus: OvertimeApprovalStatus.PENDING_APPROVAL,
          notes: ot.notes
            ? `${ot.notes} | [Auto-capped at 6:00 AM IST safeguard pending founder review]`
            : "[Auto-capped at 6:00 AM IST safeguard pending founder review]",
        },
      });
    }

    const allIntervals = await db.attendanceInterval.findMany({ where: { attendanceId: att.id } });
    const otMins = allIntervals
      .filter((i) => i.type === AttendanceIntervalType.OVERTIME)
      .reduce((acc, i) => acc + (i.durationMins || 0), 0);

    await db.attendance.update({
      where: { id: att.id },
      data: {
        currentState: AttendanceState.EXCEPTION_REQUIRES_REVIEW,
        overtimeMinutes: otMins,
        notes: att.notes
          ? `${att.notes} [6AM_OVERTIME_SAFEGUARD: Review missing exit scan]`
          : "[6AM_OVERTIME_SAFEGUARD: Review missing exit scan]",
      },
    });
  }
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

  if (options.exception === "REVIEW_REQUIRED") {
    where.OR = [{ intervals: { some: { isFlagged: true } } }, { lunchOverageMinutes: { gt: 0 } }, { breakOverageMinutes: { gt: 0 } }, { currentState: "EXCEPTION_REQUIRES_REVIEW" }];
  } else if (options.exception === "AUTO_CLOSED") {
    where.isCutoffProcessed = true;
  } else if (options.exception === "OPEN") {
    where.currentState = { in: ["WORKING", "ON_LUNCH", "ON_BREAK", "OVERTIME_WORKING"] };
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

  const now = new Date();
  await evaluatePendingCutoffsAndSafeguards(now, user.role !== "CO_FOUNDER" ? user.id : options.userId);
  const currentShift = getCurrentShiftDate(now);

  const [total, rawRecords, stats, totalActiveUsers, todayAttendanceRecords, coreFoundersToday] = await Promise.all([
    prisma.attendance.count({ where }),
    prisma.attendance.findMany({
      where,
      skip,
      take: limit,
      orderBy: { date: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
        intervals: { orderBy: { startTime: "asc" } },
        overtimeEntries: {
          orderBy: { startTime: "asc" },
          select: { id: true, approvalStatus: true, durationMins: true, startTime: true, endTime: true },
        },
      },
    }),
    prisma.attendance.groupBy({
      by: ["status"],
      where,
      _count: { status: true },
    }),
    prisma.user.count({ where: { isActive: true, ...(user.role !== "CO_FOUNDER" ? { id: user.id } : {}) } }),
    prisma.attendance.findMany({
      where: { date: currentShift, ...(user.role !== "CO_FOUNDER" ? { userId: user.id } : {}) },
      select: { userId: true, status: true },
    }),
    user.role === "CO_FOUNDER"
      ? prisma.user.findMany({
          where: {
            email: { in: [...CORE_FOUNDER_EMAILS] },
            isActive: true,
            role: "CO_FOUNDER",
          },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            attendances: {
              where: { date: currentShift },
              take: 1,
              include: {
                intervals: { orderBy: { startTime: "asc" } },
                overtimeEntries: { orderBy: { startTime: "asc" } },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const recordIds = rawRecords.map((r) => r.id);
  const auditedIds = new Set<string>(
    recordIds.length > 0
      ? (
          await prisma.activityLog.findMany({
            where: { entityType: EntityType.ATTENDANCE, entityId: { in: recordIds } },
            distinct: ["entityId"],
            select: { entityId: true },
          })
        )
          .map((a) => a.entityId)
          .filter((id): id is string => !!id)
      : []
  );

  const presentToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.PRESENT).length;
  const halfDayToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.HALF_DAY).length;
  const leaveToday = todayAttendanceRecords.filter((r) => r.status === AttendanceStatus.LEAVE).length;
  const absentToday = Math.max(0, totalActiveUsers - presentToday - halfDayToday - leaveToday);

  const records = rawRecords.map((r) =>
    formatAttendance(r, { hasAuditHistory: auditedIds.has(r.id), now })
  );
  const partnersLive: PartnerLiveAuditItem[] | undefined =
    user.role === "CO_FOUNDER"
      ? coreFoundersToday.map((founder) => {
          const att = founder.attendances[0] || null;
          const live = computeLiveIntervalMetrics(att, now);
          return {
            userId: founder.id,
            name: founder.name,
            email: founder.email,
            role: founder.role,
            attendanceId: att?.id || null,
            status: (att?.status as AttendanceStatusType) || null,
            currentState: (att?.currentState ||
              (att?.checkOut ? "CHECKED_OUT" : att?.checkIn ? "WORKING" : "NOT_CHECKED_IN")) as AttendanceStateType,
            checkIn: att?.checkIn ? att.checkIn.toISOString() : null,
            checkOut: att?.checkOut ? att.checkOut.toISOString() : null,
            regularMinutes: live.regularMinutes,
            lunchMinutesUsed: live.lunchMinutes,
            lunchOverageMinutes: live.lunchOverageMinutes,
            hasTakenLunchToday: live.hasTakenLunchToday,
            breakMinutesUsed: live.breakMinutes,
            breakOverageMinutes: live.breakOverageMinutes,
            overtimeMinutes: live.overtimeMinutes,
            overtimeActiveSince: live.overtimeActiveSince,
            activeIntervalStart: live.activeIntervalStart,
            activeIntervalType: live.activeIntervalType,
            hasFlaggedIntervals: live.hasFlaggedIntervals,
          };
        })
      : undefined;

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
    partnersLive,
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
 * Restricted Status Edit by Authorized Owner (taikhum@evolix.io)
 * Enforces >= 10 words documented justification, records immutable before/after audit diff,
 * and notifies all three active founders with deep links to the Audit Trail.
 */
export async function updateAttendanceRecord(
  user: AuthUser,
  attendanceId: string,
  data: any
) {
  await requireAttendanceEditor(user);

  const reference = await prisma.attendance.findUnique({
    where: { id: attendanceId },
    select: {
      userId: true,
      date:true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
  if (!reference) {
    throw AppError.notFound("Attendance record not found.");
  }
  const reason = typeof data.reason === "string" ? data.reason.trim() : "";
  const wordCount = countReasonWords(reason);
  if (wordCount < MIN_ATTENDANCE_EDIT_REASON_WORDS) {
    throw new AppError(
      `A detailed reason of at least ${MIN_ATTENDANCE_EDIT_REASON_WORDS} words is required (currently ${wordCount} words).`,
      400,
      "BAD_REQUEST"
    );
  }

  return prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);await assertPayrollDateMutable(tx,reference.date);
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
    const nextStatus: AttendanceStatus = data.status || existing.status;
    const auditStamp = `[REGULARIZED by ${user.name} (${existing.status} -> ${nextStatus}) on ${formatISTTime(now)} IST: ${reason}]`;
    const addedNotes = typeof data.notes === "string" ? data.notes.trim() : "";
    const durationMinutes =
      checkIn && checkOut ? Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000) : existing.durationMinutes;

    const updated = await tx.attendance.update({
      where: { id: attendanceId },
      data: {
        status: nextStatus,
        checkIn,
        checkOut,
        durationMinutes,
        notes: [existing.notes, addedNotes, auditStamp].filter(Boolean).join(" | "),
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        nfcScanLogs: { where: { status: "SUCCESS" }, select: { status: true, tagId: true } },
        intervals: { orderBy: { startTime: "asc" } },
      },
    });

    const auditLog = await tx.activityLog.create({
      data: {
        userId: user.id,
        action: ActivityAction.ATTENDANCE_STATUS_CHANGED,
        entityType: EntityType.ATTENDANCE,
        entityId: attendanceId,
        metadata: {
          operation: "ATTENDANCE_STATUS_CHANGED",
          actorId: user.id,
          actorName: user.name,
          actorEmail: user.email,
          targetUserId: reference.userId,
          targetUserName: reference.user.name,
          targetUserEmail: reference.user.email,
          shiftDate: getISTDateString(existing.date),
          reason,
          wordCount,
          addedNotes,
          before: {
            status: existing.status,
            checkIn: existing.checkIn?.toISOString() || null,
            checkOut: existing.checkOut?.toISOString() || null,
            durationMinutes: existing.durationMinutes,
          },
          after: {
            status: updated.status,
            checkIn: updated.checkIn?.toISOString() || null,
            checkOut: updated.checkOut?.toISOString() || null,
            durationMinutes: updated.durationMinutes,
          },
        },
      },
    });

    // Notify all three active founders with a clickable audit trail reference
    const activeFounders = await tx.user.findMany({
      where: {
        email: { in: [...CORE_FOUNDER_EMAILS] },
        isActive: true,
        role: "CO_FOUNDER",
      },
      select: { id: true, email: true },
    });

    const shortReason = reason.length > 120 ? `${reason.slice(0, 117)}...` : reason;
    if (activeFounders.length > 0) {
      await tx.notification.createMany({
        data: activeFounders.map((founder) => ({
          userId: founder.id,
          type: NotificationType.ATTENDANCE_UPDATED,
          title: `Attendance Edited: ${reference.user.name}`,
          message: `${user.name} (${user.email}) changed ${getISTDateString(existing.date)} status (${existing.status} → ${updated.status}). Reason: "${shortReason}"`,
          entityType: EntityType.ATTENDANCE,
          entityId: attendanceId,
        })),
      });
    }

    return {
      ...formatAttendance(updated, { hasAuditHistory: true, now }),
      auditLogId: auditLog.id,
    };
  });
}

/**
 * Co-Founder Audit Trail Inspector for a single Attendance record
 */
export async function getAttendanceAuditTrail(user: AuthUser, attendanceId: string) {
  await requireCoFounder(user);

  const record = await prisma.attendance.findUnique({
    where: { id: attendanceId },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      nfcScanLogs: {
        orderBy: { createdAt: "asc" },
        include: { tag: { select: { id: true, name: true, action: true } } },
      },
      intervals: { orderBy: { startTime: "asc" } },
      overtimeEntries: {
        orderBy: { startTime: "asc" },
        include: { approvedBy: { select: { id: true, name: true } } },
      },
    },
  });

  if (!record) {
    throw AppError.notFound("Attendance record not found.");
  }

  const auditLogs = await prisma.activityLog.findMany({
    where: {
      entityType: EntityType.ATTENDANCE,
      entityId: attendanceId,
    },
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  return {
    record: formatAttendance(record, { hasAuditHistory: auditLogs.length > 0 }),
    auditLogs: auditLogs.map((log) => ({
      id: log.id,
      action: log.action,
      actor: log.user,
      metadata: (log.metadata as Record<string, any>) || null,
      createdAt: log.createdAt.toISOString(),
    })),
    scanLogs: record.nfcScanLogs.map((s) => ({
      id: s.id,
      tagName: s.tag?.name || "NFC Tag",
      action: s.action,
      status: s.status,
      reason: s.reason,
      createdAt: s.createdAt.toISOString(),
    })),
    overtimeEntries: record.overtimeEntries.map((o) => ({
      id: o.id,
      startTime: o.startTime.toISOString(),
      endTime: o.endTime ? o.endTime.toISOString() : null,
      durationMins: o.durationMins,
      approvalStatus: o.approvalStatus,
      hourlyRate: o.hourlyRate != null ? Number(o.hourlyRate) : 0,
      overtimePay: o.overtimePay != null ? Number(o.overtimePay) : 0,
      approvedByName: o.approvedBy?.name || null,
      notes: o.notes,
    })),
  };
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


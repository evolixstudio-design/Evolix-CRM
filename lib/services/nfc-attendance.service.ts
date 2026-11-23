import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  NfcTagItem,
  NfcScanLogItem,
  NfcTapResponse,
  NfcTagStatusResponse,
  CreateNfcTagInput,
  UpdateNfcTagInput,
} from "@/types/nfc";
import {
  AttendanceStatus,
  AttendanceState,
  AttendanceIntervalType,
  OvertimeApprovalStatus,
  NfcTagAction,
  NfcScanStatus,
  Prisma,
} from "@prisma/client";
import {
  getCurrentShiftDate,
  formatISTTime,
  formatAttendance,
  ATTENDANCE_POLICY,
  findOpenAttendance,
  getIST10pmCutoff,
  getISTStartOfDay,
  getISTDateString,
} from "./attendance.service";

/**
 * Generate a cryptographically secure, high-entropy 64-character hex token
 */
export function generateNfcTagToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Format raw Prisma NfcTag into clean frontend NfcTagItem
 */
export function formatNfcTag(tag: any, baseUrl?: string): NfcTagItem {
  const host = baseUrl || process.env.NEXTAUTH_URL || "https://crm.evolix.io";
  return {
    id: tag.id,
    name: tag.name,
    token: tag.token,
    action: tag.action,
    assignedUserId: tag.assignedUserId,
    assignedUser: tag.assignedUser
      ? {
        id: tag.assignedUser.id,
        name: tag.assignedUser.name,
        email: tag.assignedUser.email,
        role: tag.assignedUser.role,
      }
      : null,
    location: tag.location || null,
    isActive: tag.isActive,
    description: tag.description,
    lastScannedAt: tag.lastScannedAt ? tag.lastScannedAt.toISOString() : null,
    createdAt: tag.createdAt.toISOString(),
    updatedAt: tag.updatedAt.toISOString(),
    ndefText: tag.token,
    url: `${host}/attendance/nfc/${tag.token}`,
    _count: tag._count ? { scanLogs: tag._count.scanLogs } : undefined,
  };
}

/**
 * Format raw Prisma NfcScanLog into frontend NfcScanLogItem
 */
export function formatNfcScanLog(log: any): NfcScanLogItem {
  return {
    id: log.id,
    tagId: log.tagId,
    tagName: log.tag ? log.tag.name : null,
    userId: log.userId,
    userName: log.user ? log.user.name : undefined,
    userEmail: log.user ? log.user.email : undefined,
    action: log.action,
    status: log.status,
    reason: log.reason,
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    attendanceId: log.attendanceId,
    createdAt: log.createdAt.toISOString(),
  };
}

/**
 * List all registered NFC tags (Co-Founders only)
 */
export async function getNfcTags(user: AuthUser, baseUrl?: string): Promise<NfcTagItem[]> {
  await requireCoFounder(user);

  const tags = await prisma.nfcTag.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      assignedUser: {
        select: { id: true, name: true, email: true, role: true },
      },
      _count: {
        select: { scanLogs: true },
      },
    },
  });

  return tags.map((t) => formatNfcTag(t, baseUrl));
}

/**
 * Create a new NFC Tag (Co-Founders only)
 */
export async function createNfcTag(
  user: AuthUser,
  input: CreateNfcTagInput,
  baseUrl?: string
): Promise<NfcTagItem> {
  await requireCoFounder(user);

  if (!input.name || input.name.trim().length === 0) {
    throw AppError.badRequest("Tag name is required.");
  }

  const validActions = [
    NfcTagAction.CHECK_IN_ONLY,
    NfcTagAction.CHECK_OUT_ONLY,
    NfcTagAction.LUNCH_TOGGLE,
    NfcTagAction.BREAK_TOGGLE,
    NfcTagAction.BREAK_LUNCH_COMBINED,
  ];

  if (!validActions.includes(input.action)) {
    throw AppError.badRequest("Invalid tag action type.");
  }

  // If assigned user is supplied, verify user exists
  if (input.assignedUserId) {
    const assigned = await prisma.user.findUnique({
      where: { id: input.assignedUserId },
    });
    if (!assigned) {
      throw AppError.notFound("Assigned user does not exist.");
    }
  }

  const token = generateNfcTagToken();

  const tag = await prisma.nfcTag.create({
    data: {
      name: input.name.trim(),
      token,
      action: input.action,
      assignedUserId: input.assignedUserId || null,
      location: input.location?.trim() || null,
      description: input.description?.trim() || null,
      isActive: true,
    },
    include: {
      assignedUser: {
        select: { id: true, name: true, email: true, role: true },
      },
      _count: {
        select: { scanLogs: true },
      },
    },
  });

  return formatNfcTag(tag, baseUrl);
}

/**
 * Update an NFC Tag (Co-Founders only)
 */
export async function updateNfcTag(
  user: AuthUser,
  tagId: string,
  input: UpdateNfcTagInput,
  baseUrl?: string
): Promise<NfcTagItem> {
  await requireCoFounder(user);

  const existing = await prisma.nfcTag.findUnique({
    where: { id: tagId },
  });
  if (!existing) {
    throw AppError.notFound("NFC tag not found.");
  }

  if (input.assignedUserId !== undefined && input.assignedUserId !== null) {
    const assigned = await prisma.user.findUnique({
      where: { id: input.assignedUserId },
    });
    if (!assigned) {
      throw AppError.notFound("Assigned user does not exist.");
    }
  }

  const updated = await prisma.nfcTag.update({
    where: { id: tagId },
    data: {
      name: input.name !== undefined ? input.name.trim() : undefined,
      action: input.action !== undefined ? input.action : undefined,
      assignedUserId: input.assignedUserId !== undefined ? input.assignedUserId : undefined,
      location: input.location !== undefined ? (input.location?.trim() || null) : undefined,
      isActive: input.isActive !== undefined ? input.isActive : undefined,
      description: input.description !== undefined ? input.description?.trim() : undefined,
    },
    include: {
      assignedUser: {
        select: { id: true, name: true, email: true, role: true },
      },
      _count: {
        select: { scanLogs: true },
      },
    },
  });

  return formatNfcTag(updated, baseUrl);
}

/**
 * Rotate an NFC Tag's token (Co-Founders only)
 * Revokes old token immediately and issues a new opaque random token.
 */
export async function rotateNfcTagToken(
  user: AuthUser,
  tagId: string,
  baseUrl?: string
): Promise<NfcTagItem> {
  await requireCoFounder(user);

  const existing = await prisma.nfcTag.findUnique({
    where: { id: tagId },
  });
  if (!existing) {
    throw AppError.notFound("NFC tag not found.");
  }

  const newToken = generateNfcTagToken();

  const updated = await prisma.nfcTag.update({
    where: { id: tagId },
    data: { token: newToken },
    include: {
      assignedUser: {
        select: { id: true, name: true, email: true, role: true },
      },
      _count: {
        select: { scanLogs: true },
      },
    },
  });

  return formatNfcTag(updated, baseUrl);
}

/**
 * Delete an NFC Tag (Co-Founders only)
 */
export async function deleteNfcTag(user: AuthUser, tagId: string): Promise<{ success: boolean }> {
  await requireCoFounder(user);

  const existing = await prisma.nfcTag.findUnique({
    where: { id: tagId },
  });
  if (!existing) {
    throw AppError.notFound("NFC tag not found.");
  }

  await prisma.nfcTag.delete({
    where: { id: tagId },
  });

  return { success: true };
}

/**
 * Get recent NFC Scan Logs (Co-Founders only)
 */
export async function getNfcScanLogs(user: AuthUser, limit = 50): Promise<NfcScanLogItem[]> {
  await requireCoFounder(user);

  const logs = await prisma.nfcScanLog.findMany({
    take: limit,
    orderBy: { createdAt: "desc" },
    include: {
      tag: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true } },
    },
  });

  return logs.map(formatNfcScanLog);
}

/**
 * Initialize Default Founder & Exit Tags if not already present (Admin action)
 */
export async function initializeDefaultNfcTags(user: AuthUser, baseUrl?: string): Promise<NfcTagItem[]> {
  await requireCoFounder(user);

  // Look up founders dynamically from database by email or name
  const [saifuddin, taikhum, qusai] = await Promise.all([
    prisma.user.findFirst({
      where: {
        OR: [
          { email: { contains: "saifuddin", mode: "insensitive" } },
          { name: { contains: "Saifuddin", mode: "insensitive" } },
        ],
      },
    }),
    prisma.user.findFirst({
      where: {
        OR: [
          { email: { contains: "taikhum", mode: "insensitive" } },
          { name: { contains: "Taikhum", mode: "insensitive" } },
        ],
      },
    }),
    prisma.user.findFirst({
      where: {
        OR: [
          { email: { contains: "qusai", mode: "insensitive" } },
          { name: { contains: "Qusai", mode: "insensitive" } },
        ],
      },
    }),
  ]);

  const defaultDefinitions = [
    {
      name: "Desk 1 — Saifuddin",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: saifuddin ? saifuddin.id : null,
      description: "Dedicated check-in desk tag for Saifuddin",
    },
    {
      name: "Desk 2 — Taikhum",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: taikhum ? taikhum.id : null,
      description: "Dedicated check-in desk tag for Taikhum",
    },
    {
      name: "Desk 3 — Qusai",
      action: NfcTagAction.CHECK_IN_ONLY,
      assignedUserId: qusai ? qusai.id : null,
      description: "Dedicated check-in desk tag for Qusai",
    },
    {
      name: "Office Exit Door",
      action: NfcTagAction.CHECK_OUT_ONLY,
      assignedUserId: null,
      location: "Main Exit",
      description: "Shared check-out tag located at the main office exit",
    },
    {
      name: "Office Lunch Tag",
      action: NfcTagAction.LUNCH_TOGGLE,
      assignedUserId: null,
      location: "Cafeteria",
      description: "Shared 60-minute paid lunch allowance tag (Tap to start / end lunch)",
    },
    {
      name: "Office Break Tag",
      action: NfcTagAction.BREAK_TOGGLE,
      assignedUserId: null,
      location: "Break Room",
      description: "Shared 30-minute cumulative daily break allowance tag (Tap to start / end break)",
    },
    {
      name: "Office Cafeteria (Lunch & Break)",
      action: NfcTagAction.BREAK_LUNCH_COMBINED,
      assignedUserId: null,
      location: "Cafeteria",
      description: "Shared 2-in-1 lunch (60m) & short break (30m) tag with smart interactive selection",
    },
  ];

  for (const def of defaultDefinitions) {
    const existing = await prisma.nfcTag.findFirst({
      where: { name: def.name },
    });
    if (!existing) {
      await prisma.nfcTag.create({
        data: {
          name: def.name,
          token: generateNfcTagToken(),
          action: def.action,
          assignedUserId: def.assignedUserId,
          location: def.location || null,
          description: def.description,
          isActive: true,
        },
      });
    }
  }

  return getNfcTags(user, baseUrl);
}

/**
 * READ-ONLY Tag Status Inspection
 * GET /api/attendance/nfc/status?token=<token>
 * Strictly performs no state mutations.
 */
export async function getNfcTagStatus(
  user: AuthUser,
  token: string
): Promise<NfcTagStatusResponse> {
  if (!token) {
    return { valid: false, error: "NFC tag token is required." };
  }

  const tag = await prisma.nfcTag.findUnique({
    where: { token },
    include: {
      assignedUser: { select: { id: true, name: true, email: true } },
    },
  });

  if (!tag) {
    return { valid: false, error: "NFC tag not found." };
  }

  if (!tag.isActive) {
    return { valid: false, error: "This NFC tag has been deactivated." };
  }

  const isAssignedToCurrentUser = !tag.assignedUserId || tag.assignedUserId === user.id;

  // Retrieve user's current attendance state for the logical shift
  const shiftDate = getCurrentShiftDate();
  const attendance = await findOpenAttendance(user.id) ?? await prisma.attendance.findUnique({
    where: {
      userId_date: {
        userId: user.id,
        date: shiftDate,
      },
    },
  });

  const isCheckedIn = !!attendance?.checkIn;
  const isCheckedOut = !!attendance?.checkOut;

  const canCheckIn = !isCheckedIn && tag.action === NfcTagAction.CHECK_IN_ONLY && isAssignedToCurrentUser;
  const canCheckOut = isCheckedIn && !isCheckedOut && tag.action === NfcTagAction.CHECK_OUT_ONLY;
  const canLunchToggle = isCheckedIn && !isCheckedOut && (tag.action === NfcTagAction.LUNCH_TOGGLE || tag.action === NfcTagAction.BREAK_LUNCH_COMBINED);
  const canBreakToggle = isCheckedIn && !isCheckedOut && (tag.action === NfcTagAction.BREAK_TOGGLE || tag.action === NfcTagAction.BREAK_LUNCH_COMBINED);
  const canBreakLunchCombined = isCheckedIn && !isCheckedOut && tag.action === NfcTagAction.BREAK_LUNCH_COMBINED;

  return {
    valid: true,
    tag: {
      name: tag.name,
      action: tag.action,
      location: tag.location || null,
      isAssignedToCurrentUser,
      assignedUserName: tag.assignedUser ? tag.assignedUser.name : null,
    },
    userAttendanceState: {
      isCheckedIn,
      isCheckedOut,
      currentState: attendance?.currentState || (isCheckedOut ? AttendanceState.CHECKED_OUT : isCheckedIn ? AttendanceState.WORKING : AttendanceState.NOT_CHECKED_IN),
      checkInTime: formatISTTime(attendance?.checkIn || null),
      checkOutTime: formatISTTime(attendance?.checkOut || null),
      canCheckIn,
      canCheckOut,
      canLunchToggle,
      canBreakToggle,
      canBreakLunchCombined,
    },
  };
}

/**
 * STATE-MUTATING NFC Tap Processing
 * POST /api/attendance/nfc/tap
 * Strictly requires authenticated session. Transactional, idempotent, concurrency-safe.
 */
export async function processNfcTap(params: {
  user: AuthUser;
  token: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  timestamp?: Date;
  breakChoice?: "LUNCH" | "BREAK";
}): Promise<NfcTapResponse> {
  const { user, token, ipAddress, userAgent, timestamp, breakChoice } = params;

  if (!token || token.trim().length === 0) {
    throw AppError.badRequest("Missing NFC tag token.");
  }

  // Look up tag
  const tag = await prisma.nfcTag.findUnique({
    where: { token },
    include: {
      assignedUser: { select: { id: true, name: true, email: true } },
    },
  });

  if (!tag) {
    return {
      success: false,
      status: NfcScanStatus.REJECTED,
      action: "CHECK_IN",
      message: "Unrecognized NFC tag.",
      error: "TAG_NOT_FOUND",
    };
  }

  if (!tag.isActive) {
    await prisma.nfcScanLog.create({
      data: {
        tagId: tag.id,
        userId: user.id,
        action: tag.action,
        status: NfcScanStatus.REJECTED,
        reason: "Tag is deactivated",
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      },
    });

    return {
      success: false,
      status: NfcScanStatus.REJECTED,
      action: tag.action === NfcTagAction.CHECK_IN_ONLY ? "CHECK_IN" : "CHECK_OUT",
      message: `The NFC tag '${tag.name}' is currently deactivated.`,
      userName: user.name,
      tagName: tag.name,
    };
  }

  // Concurrency-safe execution in an isolated database transaction
  return await prisma.$transaction(async (tx) => {
    // Serialize scans across desk/exit/break/lunch tags for the same employee
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const now = timestamp || new Date();
    const todayShiftDate = getISTStartOfDay(getISTDateString(now));
    const cutoff10pm = getIST10pmCutoff(todayShiftDate);
    const isPast10pm = now.getTime() >= cutoff10pm.getTime();
    const shiftDate = todayShiftDate;

    // Helper: Finish active lunch session
    const finishLunch = async (existingRecord: any) => {
      const openLunch = await tx.attendanceInterval.findFirst({
        where: {
          attendanceId: existingRecord.id,
          type: AttendanceIntervalType.LUNCH,
          endTime: null,
        },
        orderBy: { startTime: "desc" },
      });

      const startLunchTime = openLunch ? new Date(openLunch.startTime) : now;
      const sessionMins = Math.max(1, Math.floor((now.getTime() - startLunchTime.getTime()) / 60000));

      if (openLunch) {
        await tx.attendanceInterval.update({
          where: { id: openLunch.id },
          data: {
            endTime: now,
            durationMins: sessionMins,
          },
        });
      }

      const allLunches = await tx.attendanceInterval.findMany({
        where: { attendanceId: existingRecord.id, type: AttendanceIntervalType.LUNCH },
      });
      const totalLunchMins = allLunches.reduce((acc, curr) => acc + (curr.durationMins || 0), 0);
      const overageMins = Math.max(0, totalLunchMins - ATTENDANCE_POLICY.lunchDailyAllowanceMinutes);

      if (overageMins > 0 && openLunch) {
        await tx.attendanceInterval.update({
          where: { id: openLunch.id },
          data: {
            isFlagged: true,
            flagReason: `Lunch exceeded daily allowance by ${overageMins}m (Recorded for review)`,
          },
        });
      }

      const nextState = isPast10pm ? AttendanceState.OVERTIME_WORKING : AttendanceState.WORKING;
      const nextIntervalType = isPast10pm ? AttendanceIntervalType.OVERTIME : AttendanceIntervalType.REGULAR_WORK;

      await tx.attendanceInterval.create({
        data: {
          attendanceId: existingRecord.id,
          userId: user.id,
          type: nextIntervalType,
          startTime: now,
          isPaid: true,
        },
      });

      const updated = await tx.attendance.update({
        where: { id: existingRecord.id },
        data: {
          currentState: nextState,
          lunchMinutes: totalLunchMins,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
      const scanLog = await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.SUCCESS,
          attendanceId: updated.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "LUNCH_END" as const,
        message: `Lunch break ended (${sessionMins}m). Resumed active working state. Total lunch today: ${totalLunchMins}m. Lunch for today is now completed (1 session max).`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        currentState: nextState,
        lunchMinutesUsed: totalLunchMins,
        lunchMinutesRemaining: 0,
        hasTakenLunchToday: true,
        record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
      };
    };

    // Helper: Start new lunch session
    const startLunch = async (existingRecord: any) => {
      const openInterval = await tx.attendanceInterval.findFirst({
        where: { attendanceId: existingRecord.id, endTime: null },
        orderBy: { startTime: "desc" },
      });

      if (openInterval) {
        const dur = Math.max(1, Math.floor((now.getTime() - new Date(openInterval.startTime).getTime()) / 60000));
        await tx.attendanceInterval.update({
          where: { id: openInterval.id },
          data: { endTime: now, durationMins: dur },
        });
      }

      await tx.attendanceInterval.create({
        data: {
          attendanceId: existingRecord.id,
          userId: user.id,
          type: AttendanceIntervalType.LUNCH,
          startTime: now,
          isPaid: true,
        },
      });

      const updated = await tx.attendance.update({
        where: { id: existingRecord.id },
        data: { currentState: AttendanceState.ON_LUNCH },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
      const scanLog = await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.SUCCESS,
          attendanceId: updated.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "LUNCH_START" as const,
        message: `Lunch break started at ${formatISTTime(now)} IST. 60-minute paid lunch allowance active (single daily session). Enjoy your meal!`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        currentState: AttendanceState.ON_LUNCH,
        lunchMinutesUsed: existingRecord.lunchMinutes || 0,
        lunchMinutesRemaining: Math.max(0, ATTENDANCE_POLICY.lunchDailyAllowanceMinutes - (existingRecord.lunchMinutes || 0)),
        hasTakenLunchToday: false,
        record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
      };
    };

    // Helper: Finish active break session
    const finishBreak = async (existingRecord: any) => {
      const openBreak = await tx.attendanceInterval.findFirst({
        where: {
          attendanceId: existingRecord.id,
          type: AttendanceIntervalType.BREAK,
          endTime: null,
        },
        orderBy: { startTime: "desc" },
      });

      const startBreakTime = openBreak ? new Date(openBreak.startTime) : now;
      const sessionMins = Math.max(1, Math.floor((now.getTime() - startBreakTime.getTime()) / 60000));

      if (openBreak) {
        await tx.attendanceInterval.update({
          where: { id: openBreak.id },
          data: {
            endTime: now,
            durationMins: sessionMins,
          },
        });
      }

      const allBreaks = await tx.attendanceInterval.findMany({
        where: { attendanceId: existingRecord.id, type: AttendanceIntervalType.BREAK },
      });
      const totalBreakMins = allBreaks.reduce((acc, curr) => acc + (curr.durationMins || 0), 0);
      const remainingAllowance = Math.max(0, ATTENDANCE_POLICY.breakDailyAllowanceMinutes - totalBreakMins);
      const overageMins = Math.max(0, totalBreakMins - ATTENDANCE_POLICY.breakDailyAllowanceMinutes);

      if (overageMins > 0 && openBreak) {
        await tx.attendanceInterval.update({
          where: { id: openBreak.id },
          data: {
            isFlagged: true,
            flagReason: `Cumulative daily break exceeded 30m allowance by ${overageMins}m (Recorded for review)`,
          },
        });
      }

      const nextState = isPast10pm ? AttendanceState.OVERTIME_WORKING : AttendanceState.WORKING;
      const nextIntervalType = isPast10pm ? AttendanceIntervalType.OVERTIME : AttendanceIntervalType.REGULAR_WORK;

      await tx.attendanceInterval.create({
        data: {
          attendanceId: existingRecord.id,
          userId: user.id,
          type: nextIntervalType,
          startTime: now,
          isPaid: true,
        },
      });

      const updated = await tx.attendance.update({
        where: { id: existingRecord.id },
        data: {
          currentState: nextState,
          breakMinutes: totalBreakMins,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
      const scanLog = await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.SUCCESS,
          attendanceId: updated.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "BREAK_END" as const,
        message: `Break ended (${sessionMins}m). ${remainingAllowance}m remaining in today's 30m paid allowance. Resumed work.`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        currentState: nextState,
        breakMinutesUsed: totalBreakMins,
        breakMinutesRemaining: remainingAllowance,
        record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
      };
    };

    // Helper: Start new break session
    const startBreak = async (existingRecord: any, usedSoFar: number) => {
      const openInterval = await tx.attendanceInterval.findFirst({
        where: { attendanceId: existingRecord.id, endTime: null },
        orderBy: { startTime: "desc" },
      });

      if (openInterval) {
        const dur = Math.max(1, Math.floor((now.getTime() - new Date(openInterval.startTime).getTime()) / 60000));
        await tx.attendanceInterval.update({
          where: { id: openInterval.id },
          data: { endTime: now, durationMins: dur },
        });
      }

      await tx.attendanceInterval.create({
        data: {
          attendanceId: existingRecord.id,
          userId: user.id,
          type: AttendanceIntervalType.BREAK,
          startTime: now,
          isPaid: true,
        },
      });

      const updated = await tx.attendance.update({
        where: { id: existingRecord.id },
        data: { currentState: AttendanceState.ON_BREAK },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
      const scanLog = await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.SUCCESS,
          attendanceId: updated.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      const remainingSoFar = Math.max(0, ATTENDANCE_POLICY.breakDailyAllowanceMinutes - usedSoFar);

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "BREAK_START" as const,
        message: `Break started at ${formatISTTime(now)} IST. (${remainingSoFar}m remaining of daily 30m paid break allowance).`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        currentState: AttendanceState.ON_BREAK,
        breakMinutesUsed: usedSoFar,
        breakMinutesRemaining: remainingSoFar,
        record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
      };
    };

    // 1. COMBINED LUNCH & BREAK TOGGLE (Shared Cafeteria / Break Room Tag)
    if (tag.action === NfcTagAction.BREAK_LUNCH_COMBINED) {
      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
        where: { userId_date: { userId: user.id, date: shiftDate } },
        include: {
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      if (!existing || !existing.checkIn || existing.checkOut) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "CHOICE_REQUIRED",
          message: "No active shift found. Please check in at your desk before taking lunch or a break.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      // If user is currently ON_LUNCH -> Tap ends lunch and returns to work
      if (existing.currentState === AttendanceState.ON_LUNCH) {
        return await finishLunch(existing);
      }

      // If user is currently ON_BREAK -> Tap ends break and returns to work
      if (existing.currentState === AttendanceState.ON_BREAK) {
        return await finishBreak(existing);
      }

      // If user is currently WORKING -> User wants to take either lunch or break
      const hasTakenLunchToday = (existing.intervals || []).some(
        (i) => i.type === AttendanceIntervalType.LUNCH && i.endTime !== null
      );
      const breakMinutesUsed = (existing.intervals || []).filter(
        (i) => i.type === AttendanceIntervalType.BREAK
      ).reduce((acc, curr) => acc + (curr.durationMins || 0), 0);
      const breakMinutesRemaining = Math.max(0, ATTENDANCE_POLICY.breakDailyAllowanceMinutes - breakMinutesUsed);
      const lunchMinutesUsed = existing.lunchMinutes || 0;
      const lunchMinutesRemaining = hasTakenLunchToday ? 0 : Math.max(0, ATTENDANCE_POLICY.lunchDailyAllowanceMinutes - lunchMinutesUsed);

      if (!breakChoice) {
        return {
          success: true,
          status: NfcScanStatus.SUCCESS,
          action: "CHOICE_REQUIRED",
          requiresChoice: true,
          hasTakenLunchToday,
          lunchMinutesUsed,
          lunchMinutesRemaining,
          breakMinutesUsed,
          breakMinutesRemaining,
          message: hasTakenLunchToday
            ? "Lunch break already taken today. You may select Short Break."
            : "Please choose Lunch Break (60m) or Short Break (30m).",
          userName: user.name,
          tagName: tag.name,
          timestamp: formatISTTime(now) || undefined,
          currentState: existing.currentState,
        };
      }

      if (breakChoice === "LUNCH") {
        if (hasTakenLunchToday) {
          return {
            success: false,
            status: NfcScanStatus.REJECTED,
            action: "LUNCH_START",
            message: "Lunch break can only be used once per day. Your lunch for today is already completed.",
            userName: user.name,
            tagName: tag.name,
          };
        }
        return await startLunch(existing);
      }

      if (breakChoice === "BREAK") {
        return await startBreak(existing, breakMinutesUsed);
      }
    }

    // 2. LUNCH TOGGLE (Dedicated 60 min single daily session)
    if (tag.action === NfcTagAction.LUNCH_TOGGLE) {
      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
        where: { userId_date: { userId: user.id, date: shiftDate } },
        include: {
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      if (!existing || !existing.checkIn || existing.checkOut) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "LUNCH_START",
          message: "No active shift found. Please check in at your desk before starting lunch.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      if (existing.currentState === AttendanceState.ON_BREAK) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "LUNCH_START",
          message: "You are currently on a short break. Please end your break before taking lunch.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      // If user is currently ON_LUNCH -> Tap ends lunch
      if (existing.currentState === AttendanceState.ON_LUNCH) {
        return await finishLunch(existing);
      }

      // If user is currently WORKING -> Tap starts lunch (Check once-per-day policy)
      const hasTakenLunchToday = (existing.intervals || []).some(
        (i) => i.type === AttendanceIntervalType.LUNCH && i.endTime !== null
      );
      if (hasTakenLunchToday) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "LUNCH_START",
          message: "Lunch break can only be used once per day. Your lunch for today is already completed.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      return await startLunch(existing);
    }

    // 3. BREAK TOGGLE (30 min cumulative daily allowance across multiple sessions)
    if (tag.action === NfcTagAction.BREAK_TOGGLE) {
      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
        where: { userId_date: { userId: user.id, date: shiftDate } },
        include: {
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      if (!existing || !existing.checkIn || existing.checkOut) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "BREAK_START",
          message: "No active shift found. Please check in at your desk before taking a break.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      if (existing.currentState === AttendanceState.ON_LUNCH) {
        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "BREAK_START",
          message: "You are currently on lunch break. Please end lunch before starting a short break.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      // If user is currently ON_BREAK -> Tap ends break
      if (existing.currentState === AttendanceState.ON_BREAK) {
        return await finishBreak(existing);
      }

      // If user is currently WORKING -> Tap starts break
      const breakMinutesUsed = (existing.intervals || []).filter(
        (i) => i.type === AttendanceIntervalType.BREAK
      ).reduce((acc, curr) => acc + (curr.durationMins || 0), 0);

      return await startBreak(existing, breakMinutesUsed);
    }

    // 3. CHECK_IN_ONLY (Desk tag)
    if (tag.action === NfcTagAction.CHECK_IN_ONLY) {
      if (tag.assignedUserId && tag.assignedUserId !== user.id) {
        await tx.nfcScanLog.create({
          data: {
            tagId: tag.id,
            userId: user.id,
            action: tag.action,
            status: NfcScanStatus.REJECTED,
            reason: `Desk tag assigned to another user (${tag.assignedUser?.name || tag.assignedUserId})`,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        });

        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "CHECK_IN",
          message: `This desk tag (${tag.name}) is assigned to ${tag.assignedUser?.name || "another user"}. Check-in rejected.`,
          userName: user.name,
          tagName: tag.name,
        };
      }

      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
        where: {
          userId_date: {
            userId: user.id,
            date: shiftDate,
          },
        },
        include: {
          intervals: { orderBy: { startTime: "asc" } },
        },
      });

      // OVERTIME TRIGGER: Desk tap after 10 PM IST
      if (isPast10pm) {
        if (existing?.currentState === AttendanceState.OVERTIME_WORKING) {
          return {
            success: false,
            status: NfcScanStatus.DUPLICATE,
            action: "OVERTIME_START",
            message: "You are already actively working in an overtime session.",
            userName: user.name,
            tagName: tag.name,
            timestamp: formatISTTime(now) || undefined,
          };
        }

        // Close any prior open interval
        if (existing) {
          const priorOpen = await tx.attendanceInterval.findFirst({
            where: { attendanceId: existing.id, endTime: null },
            orderBy: { startTime: "desc" },
          });
          if (priorOpen) {
            const dur = Math.max(1, Math.floor((now.getTime() - new Date(priorOpen.startTime).getTime()) / 60000));
            await tx.attendanceInterval.update({
              where: { id: priorOpen.id },
              data: { endTime: now, durationMins: dur },
            });
          }
        }

        // Target attendance record
        let record = existing;
        if (!record) {
          record = await tx.attendance.create({
            data: {
              userId: user.id,
              date: shiftDate,
              checkIn: now,
              status: AttendanceStatus.PRESENT,
              currentState: AttendanceState.OVERTIME_WORKING,
              notes: `[NFC Overtime Check-In: ${tag.name}]`,
            },
            include: {
              user: { select: { id: true, name: true, email: true, role: true } },
              intervals: true,
            },
          });
        } else {
          record = await tx.attendance.update({
            where: { id: record.id },
            data: {
              currentState: AttendanceState.OVERTIME_WORKING,
              notes: record.notes ? `${record.notes} [NFC Overtime Start: ${tag.name}]` : `[NFC Overtime Start: ${tag.name}]`,
            },
            include: {
              user: { select: { id: true, name: true, email: true, role: true } },
              intervals: true,
            },
          });
        }

        // Create OVERTIME interval
        await tx.attendanceInterval.create({
          data: {
            attendanceId: record.id,
            userId: user.id,
            type: AttendanceIntervalType.OVERTIME,
            startTime: now,
            isPaid: true,
          },
        });

        // Create OvertimeEntry in Ledger B
        await tx.overtimeEntry.create({
          data: {
            userId: user.id,
            attendanceId: record.id,
            date: shiftDate,
            startTime: now,
            hourlyRate: new Prisma.Decimal(250), // Standard overtime baseline
            approvalStatus: OvertimeApprovalStatus.PENDING_APPROVAL,
            notes: `NFC verified work after 10 PM cutoff at ${tag.name}`,
          },
        });

        await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
        const scanLog = await tx.nfcScanLog.create({
          data: {
            tagId: tag.id,
            userId: user.id,
            action: tag.action,
            status: NfcScanStatus.SUCCESS,
            attendanceId: record.id,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        });

        return {
          success: true,
          status: NfcScanStatus.SUCCESS,
          action: "OVERTIME_START",
          message: `Overtime work session initiated at ${formatISTTime(now)} IST. Verified post-10 PM work recorded for review.`,
          userName: user.name,
          tagName: tag.name,
          timestamp: formatISTTime(now) || undefined,
          currentState: AttendanceState.OVERTIME_WORKING,
          record: formatAttendance({ ...record, nfcScanLogs: [scanLog] }),
        };
      }

      // Regular daytime check-in before 10 PM
      if (existing && existing.checkIn && existing.checkOut) {
        await tx.nfcScanLog.create({
          data: {
            tagId: tag.id,
            userId: user.id,
            action: tag.action,
            status: NfcScanStatus.DUPLICATE,
            reason: "Shift already completed today",
            attendanceId: existing.id,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        });

        return {
          success: false,
          status: NfcScanStatus.DUPLICATE,
          action: "CHECK_IN",
          message: "Your shift for today has already been completed.",
          userName: user.name,
          tagName: tag.name,
          timestamp: formatISTTime(existing.checkIn) || undefined,
        };
      }

      if (existing && existing.checkIn) {
        await tx.nfcScanLog.create({
          data: {
            tagId: tag.id,
            userId: user.id,
            action: tag.action,
            status: NfcScanStatus.DUPLICATE,
            reason: "Already checked in today",
            attendanceId: existing.id,
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        });

        return {
          success: false,
          status: NfcScanStatus.DUPLICATE,
          action: "CHECK_IN",
          message: "You are already checked in for today's shift.",
          userName: user.name,
          tagName: tag.name,
          timestamp: formatISTTime(existing.checkIn) || undefined,
        };
      }

      // Successful Regular Check-In
      let record;
      const checkInNotes = `[NFC Check-In: ${tag.name}]`;
      if (existing) {
        record = await tx.attendance.update({
          where: { id: existing.id },
          data: {
            checkIn: now,
            status: AttendanceStatus.PRESENT,
            currentState: AttendanceState.WORKING,
            notes: existing.notes ? `${existing.notes} ${checkInNotes}` : checkInNotes,
          },
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        });
      } else {
        record = await tx.attendance.create({
          data: {
            userId: user.id,
            date: shiftDate,
            checkIn: now,
            status: AttendanceStatus.PRESENT,
            currentState: AttendanceState.WORKING,
            notes: checkInNotes,
          },
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        });
      }

      // Create initial REGULAR_WORK interval
      await tx.attendanceInterval.create({
        data: {
          attendanceId: record.id,
          userId: user.id,
          type: AttendanceIntervalType.REGULAR_WORK,
          startTime: now,
          isPaid: true,
        },
      });

      await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
      const scanLog = await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.SUCCESS,
          attendanceId: record.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "CHECK_IN",
        message: `Welcome, ${user.name}! Checked in successfully via ${tag.name}. Active working state.`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        currentState: AttendanceState.WORKING,
        record: formatAttendance({ ...record, nfcScanLogs: [scanLog] }),
      };
    }

    // 4. CHECK_OUT_ONLY (Office Exit Door)
    const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findFirst({
      where: {
        userId: user.id,
        checkIn: { gte: new Date(now.getTime() - ATTENDANCE_POLICY.maxOpenShiftMinutes * 60000), lte: now },
      },
      orderBy: { checkIn: "desc" },
    });

    if (!existing || !existing.checkIn) {
      await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.REJECTED,
          reason: "No active check-in within the pairing window",
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: false,
        status: NfcScanStatus.REJECTED,
        action: "CHECK_OUT",
        message: "No active check-in found within 24 hours. Please check in first at your desk.",
        userName: user.name,
        tagName: tag.name,
      };
    }

    if (existing.checkOut && existing.currentState === AttendanceState.CHECKED_OUT) {
      await tx.nfcScanLog.create({
        data: {
          tagId: tag.id,
          userId: user.id,
          action: tag.action,
          status: NfcScanStatus.DUPLICATE,
          reason: "Already checked out today",
          attendanceId: existing.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });

      return {
        success: false,
        status: NfcScanStatus.DUPLICATE,
        action: "CHECK_OUT",
        message: "You have already completed check-out for today.",
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(existing.checkOut) || undefined,
      };
    }

    // Close any active open interval
    const openInterval = await tx.attendanceInterval.findFirst({
      where: { attendanceId: existing.id, endTime: null },
      orderBy: { startTime: "desc" },
    });

    if (openInterval) {
      const intervalDur = Math.max(1, Math.floor((now.getTime() - new Date(openInterval.startTime).getTime()) / 60000));
      await tx.attendanceInterval.update({
        where: { id: openInterval.id },
        data: {
          endTime: now,
          durationMins: intervalDur,
        },
      });
    }

    // If closing an overtime session, update open OvertimeEntry
    if (existing.currentState === AttendanceState.OVERTIME_WORKING) {
      const openOt = await tx.overtimeEntry.findFirst({
        where: { attendanceId: existing.id, endTime: null },
        orderBy: { startTime: "desc" },
      });

      if (openOt) {
        const otDur = Math.max(1, Math.floor((now.getTime() - new Date(openOt.startTime).getTime()) / 60000));
        const rate = Number(openOt.hourlyRate);
        const earned = new Prisma.Decimal((otDur / 60) * rate).toDecimalPlaces(2);
        await tx.overtimeEntry.update({
          where: { id: openOt.id },
          data: {
            endTime: now,
            durationMins: otDur,
            overtimePay: earned,
          },
        });
      }
    }

    // Sum all intervals by type
    const allIntervals = await tx.attendanceInterval.findMany({
      where: { attendanceId: existing.id },
    });

    let regMins = 0;
    let lunchMins = 0;
    let breakMins = 0;
    let otMins = 0;

    for (const inv of allIntervals) {
      const d = inv.durationMins || 0;
      if (inv.type === AttendanceIntervalType.REGULAR_WORK) regMins += d;
      else if (inv.type === AttendanceIntervalType.LUNCH) lunchMins += d;
      else if (inv.type === AttendanceIntervalType.BREAK) breakMins += d;
      else if (inv.type === AttendanceIntervalType.OVERTIME) otMins += d;
    }

    const diffMs = now.getTime() - new Date(existing.checkIn).getTime();
    const totalDurationMins = Math.max(0, Math.floor(diffMs / 60000));

    let newStatus: AttendanceStatus = existing.status;
    let durationAudit = "";
    if (regMins < ATTENDANCE_POLICY.halfDayThresholdMinutes && existing.status === AttendanceStatus.PRESENT) {
      if (ATTENDANCE_POLICY.enableAutoHalfDayDowngrade) {
        newStatus = AttendanceStatus.HALF_DAY;
      } else {
        durationAudit = ` [SUB_THRESHOLD_DURATION: ${Math.floor(regMins / 60)}h ${regMins % 60}m - Pending Founder Review]`;
      }
    }

    const checkOutNotes = `[NFC Check-Out: ${tag.name}]${durationAudit}`;
    const updated = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        durationMinutes: totalDurationMins,
        regularMinutes: regMins,
        lunchMinutes: lunchMins,
        breakMinutes: breakMins,
        overtimeMinutes: otMins,
        status: newStatus,
        currentState: AttendanceState.CHECKED_OUT,
        notes: existing.notes ? `${existing.notes} ${checkOutNotes}` : checkOutNotes,
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        intervals: { orderBy: { startTime: "asc" } },
      },
    });

    await tx.nfcTag.update({ where: { id: tag.id }, data: { lastScannedAt: now } });
    const scanLog = await tx.nfcScanLog.create({
      data: {
        tagId: tag.id,
        userId: user.id,
        action: tag.action,
        status: NfcScanStatus.SUCCESS,
        attendanceId: updated.id,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      },
    });

    const hours = Math.floor(totalDurationMins / 60);
    const mins = totalDurationMins % 60;

    return {
      success: true,
      status: NfcScanStatus.SUCCESS,
      action: "CHECK_OUT",
      message: `Goodbye, ${user.name}! Checked out successfully via ${tag.name}. Total shift: ${hours}h ${mins}m (Work: ${Math.floor(regMins / 60)}h ${regMins % 60}m, Lunch: ${lunchMins}m, Break: ${breakMins}m, OT: ${otMins}m).`,
      userName: user.name,
      tagName: tag.name,
      timestamp: formatISTTime(now) || undefined,
      durationMinutes: totalDurationMins,
      currentState: AttendanceState.CHECKED_OUT,
      regularMinutes: regMins,
      lunchMinutesUsed: lunchMins,
      breakMinutesUsed: breakMins,
      overtimeMinutes: otMins,
      record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
    };
  });
}

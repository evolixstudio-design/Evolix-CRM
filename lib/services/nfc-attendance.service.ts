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
  NfcTagAction,
  NfcScanStatus,
} from "@prisma/client";
import {
  getCurrentShiftDate,
  formatISTTime,
  formatAttendance,
  ATTENDANCE_POLICY,
  findOpenAttendance,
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

  if (input.action !== "CHECK_IN_ONLY" && input.action !== "CHECK_OUT_ONLY") {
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
      description: "Shared check-out tag located at the main office exit",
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

  const canCheckIn = !isCheckedIn && tag.action === "CHECK_IN_ONLY" && isAssignedToCurrentUser;
  const canCheckOut = isCheckedIn && !isCheckedOut && tag.action === "CHECK_OUT_ONLY";

  return {
    valid: true,
    tag: {
      name: tag.name,
      action: tag.action,
      isAssignedToCurrentUser,
      assignedUserName: tag.assignedUser ? tag.assignedUser.name : null,
    },
    userAttendanceState: {
      isCheckedIn,
      isCheckedOut,
      checkInTime: formatISTTime(attendance?.checkIn || null),
      checkOutTime: formatISTTime(attendance?.checkOut || null),
      canCheckIn,
      canCheckOut,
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
}): Promise<NfcTapResponse> {
  const { user, token, ipAddress, userAgent } = params;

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
    // Unknown token
    return {
      success: false,
      status: NfcScanStatus.REJECTED,
      action: "CHECK_IN",
      message: "Unrecognized NFC tag.",
      error: "TAG_NOT_FOUND",
    };
  }

  if (!tag.isActive) {
    // Record rejected scan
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
      action: tag.action === "CHECK_IN_ONLY" ? "CHECK_IN" : "CHECK_OUT",
      message: `The NFC tag '${tag.name}' is currently deactivated.`,
      userName: user.name,
      tagName: tag.name,
    };
  }

  // Concurrency-safe execution in an isolated database transaction
  return await prisma.$transaction(async (tx) => {
    // Serialize scans across desk/exit tags for the same authenticated employee.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${user.id}`}))`;
    const shiftDate = getCurrentShiftDate();
    const now = new Date();

    if (tag.action === NfcTagAction.CHECK_IN_ONLY) {
      // Validate tag assignment: If tag has assignedUserId, it MUST match authenticated user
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

      // Check current attendance for the shift
      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findUnique({
        where: {
          userId_date: {
            userId: user.id,
            date: shiftDate,
          },
        },
      });

      // Scenario: Already checked out / completed shift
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

      // Scenario: Already checked in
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

      // Successful Check-In
      let record;
      const checkInNotes = `[NFC Check-In: ${tag.name}]`;
      if (existing) {
        record = await tx.attendance.update({
          where: { id: existing.id },
          data: {
            checkIn: now,
            status: AttendanceStatus.PRESENT,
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
            notes: checkInNotes,
          },
          include: {
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        });
      }

      // Update tag's last scanned timestamp
      await tx.nfcTag.update({
        where: { id: tag.id },
        data: { lastScannedAt: now },
      });

      // Record successful scan log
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
        message: `Welcome, ${user.name}! Checked in successfully via ${tag.name}.`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        record: formatAttendance({ ...record, nfcScanLogs: [scanLog] }),
      };
    } else {
      // CHECK_OUT_ONLY (e.g. Office Exit Door)
      const existing = await findOpenAttendance(user.id, now, tx) ?? await tx.attendance.findFirst({
        where: {
          userId: user.id,
          checkIn: { gte: new Date(now.getTime() - ATTENDANCE_POLICY.maxOpenShiftMinutes * 60000), lte: now },
        },
        orderBy: { checkIn: "desc" },
      });

      // Scenario: No active check-in found
      if (!existing || !existing.checkIn) {
        await tx.nfcScanLog.create({
          data: {
            tagId: tag.id,
            userId: user.id,
            action: tag.action,
            status: NfcScanStatus.REJECTED,
            reason: "No check-in within the 24-hour pairing window; correction required for older punches",
            ipAddress: ipAddress || null,
            userAgent: userAgent || null,
          },
        });

        return {
          success: false,
          status: NfcScanStatus.REJECTED,
          action: "CHECK_OUT",
          message: "No shift within 24 hours. Check in first or request an attendance correction.",
          userName: user.name,
          tagName: tag.name,
        };
      }

      // Scenario: Already checked out
      if (existing.checkOut) {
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
          message: "You have already checked out today.",
          userName: user.name,
          tagName: tag.name,
          timestamp: formatISTTime(existing.checkOut) || undefined,
        };
      }

      // Successful Check-Out
      const diffMs = now.getTime() - new Date(existing.checkIn).getTime();
      const durationMins = Math.max(0, Math.floor(diffMs / 60000));

      let newStatus: AttendanceStatus = existing.status;
      let durationAudit = "";
      if (durationMins < ATTENDANCE_POLICY.halfDayThresholdMinutes && existing.status === AttendanceStatus.PRESENT) {
        if (ATTENDANCE_POLICY.enableAutoHalfDayDowngrade) {
          newStatus = AttendanceStatus.HALF_DAY;
        } else {
          durationAudit = ` [SUB_THRESHOLD_DURATION: ${Math.floor(durationMins / 60)}h ${durationMins % 60}m - Pending Founder Review]`;
        }
      }

      const checkOutNotes = `[NFC Check-Out: ${tag.name}]${durationAudit}`;
      const updated = await tx.attendance.update({
        where: { id: existing.id },
        data: {
          checkOut: now,
          durationMinutes: durationMins,
          status: newStatus,
          notes: existing.notes ? `${existing.notes} ${checkOutNotes}` : checkOutNotes,
        },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
        },
      });

      // Update tag's last scanned timestamp
      await tx.nfcTag.update({
        where: { id: tag.id },
        data: { lastScannedAt: now },
      });

      // Record successful scan log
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

      const hours = Math.floor(durationMins / 60);
      const mins = durationMins % 60;
      const durationStr = `${hours}h ${mins}m`;

      return {
        success: true,
        status: NfcScanStatus.SUCCESS,
        action: "CHECK_OUT",
        message: `Goodbye, ${user.name}! Checked out successfully via ${tag.name}. Total time: ${durationStr}.`,
        userName: user.name,
        tagName: tag.name,
        timestamp: formatISTTime(now) || undefined,
        durationMinutes: durationMins,
        record: formatAttendance({ ...updated, nfcScanLogs: [scanLog] }),
      };
    }
  });
}

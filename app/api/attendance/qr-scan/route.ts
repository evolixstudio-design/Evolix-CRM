import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import {
  handleQrScanToggle,
  verifyOfficeQrToken,
} from "@/lib/services/attendance.service";
import { handleApiError, AppError } from "@/lib/errors";
import * as bcrypt from "bcryptjs";
import { signSessionToken } from "@/lib/auth/jwt";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { AuthUser, UserRole } from "@/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/attendance/qr-scan
 * Handles automatic Check-In and Check-Out when scanning the Office QR code.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { token, email, password, userId, notes } = body;

    // Verify QR token if provided
    if (token && !verifyOfficeQrToken(token)) {
      throw new AppError("Invalid or expired Office QR code. Please scan the latest QR on the screen.", 400, "BAD_REQUEST");
    }

    let user: AuthUser | null = await getCurrentUser();

    let newSessionToken: string | null = null;

    // If user is not logged in on this device/browser, authenticate them via credentials
    if (!user) {
      const userToAuth = userId
        ? await prisma.user.findUnique({ where: { id: userId } })
        : email
        ? await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } })
        : null;

      if (!userToAuth || !userToAuth.isActive) {
        throw new AppError("User not found or account is deactivated.", 401, "UNAUTHORIZED");
      }

      if (userToAuth.passwordHash && password) {
        const isValid = await bcrypt.compare(password, userToAuth.passwordHash);
        if (!isValid) {
          throw new AppError("Invalid password.", 401, "UNAUTHORIZED");
        }
      }

      const authUser: AuthUser = {
        id: userToAuth.id,
        name: userToAuth.name,
        email: userToAuth.email,
        role: userToAuth.role as UserRole,
        avatarUrl: userToAuth.avatarUrl,
        isActive: userToAuth.isActive,
      };
      user = authUser;

      // Generate session token so the phone stays logged in for future 1-second scans
      newSessionToken = await signSessionToken({
        userId: authUser.id,
        email: authUser.email,
        role: authUser.role,
        name: authUser.name,
      });
    }

    if (!user) {
      throw new AppError("Authentication required to record attendance.", 401, "UNAUTHORIZED");
    }

    const result = await handleQrScanToggle(user, notes || "Office QR Scan");

    const response = NextResponse.json({
      success: true,
      data: {
        ...result,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      },
    });

    // If we authenticated a new session on this phone, set the cookie
    if (newSessionToken) {
      response.cookies.set(SESSION_COOKIE_NAME, newSessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30, // 30 days
      });
    }

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

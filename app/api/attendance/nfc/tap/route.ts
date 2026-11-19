import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { processNfcTap } from "@/lib/services/nfc-attendance.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * POST /api/attendance/nfc/tap
 * State-mutating NFC tap submission.
 * Strictly requires authenticated session cookie.
 */
export async function POST(request: Request) {
  try {
    const user = await requireAuth(undefined, request);

    // CSRF / Origin Verification
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (origin && host) {
      try {
        const originUrl = new URL(origin);
        const hostHeader = host.split(",")[0].trim().split(":")[0];
        const originHost = originUrl.hostname;
        if (
          originHost !== hostHeader &&
          !originHost.includes("evolix") &&
          !originHost.includes("localhost") &&
          !originHost.includes("127.0.0.1")
        ) {
          throw AppError.forbidden("Cross-origin tap submission rejected.");
        }
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        throw AppError.forbidden("Invalid request origin.");
      }
    }

    const body = await request.json();
    const token = body?.token;

    if (!token || typeof token !== "string") {
      throw AppError.badRequest("Valid NFC token string is required.");
    }

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const userAgent = request.headers.get("user-agent") || undefined;

    const result = await processNfcTap({
      user,
      token: token.trim(),
      ipAddress,
      userAgent,
    });

    return NextResponse.json({
      success: result.success,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


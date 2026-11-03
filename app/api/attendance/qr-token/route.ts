import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getOfficeQrSecretToken } from "@/lib/services/attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/qr-token
 * Returns the active Office QR token and full QR scan URL
 */
export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { token, dateStr } = getOfficeQrSecretToken();

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
    const proto = req.headers.get("x-forwarded-proto") || "http";
    const scanUrl = `${proto}://${host}/attendance/qr?token=${token}`;

    return NextResponse.json({
      success: true,
      data: {
        token,
        dateStr,
        scanUrl,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

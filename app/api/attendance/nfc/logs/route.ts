import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getNfcScanLogs } from "@/lib/services/nfc-attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/nfc/logs
 * Retrieve recent NFC scan audit logs (Co-Founders only)
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const limit = limitParam ? parseInt(limitParam, 10) : 50;

    const logs = await getNfcScanLogs(user, isNaN(limit) ? 50 : limit);
    return NextResponse.json({ success: true, data: logs });
  } catch (error) {
    return handleApiError(error);
  }
}


import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getNfcTagStatus } from "@/lib/services/nfc-attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/nfc/status?token=<token>
 * Strictly Read-Only pre-flight status check.
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json(
        { success: false, error: "Query parameter 'token' is required." },
        { status: 400 }
      );
    }

    const status = await getNfcTagStatus(user, token);
    return NextResponse.json({ success: true, data: status });
  } catch (error) {
    return handleApiError(error);
  }
}


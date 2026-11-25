import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getAttendanceAuditTrail } from "@/lib/services/attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/[id]/audit
 * Co-Founder deep audit trail viewer showing status change diffs, reasons, intervals & NFC scan history.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder(undefined, req);
    const { id } = await params;
    const data = await getAttendanceAuditTrail(user, id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

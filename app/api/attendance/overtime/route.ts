import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getOvertimeEntries } from "@/lib/services/overtime.service";
import { handleApiError } from "@/lib/errors";
import { OvertimeApprovalStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/overtime
 * List overtime entries with optional filters.
 * Employees view their own; Co-Founders view all.
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);

    const userId = url.searchParams.get("userId") || undefined;
    const approvalStatus = (url.searchParams.get("status") as OvertimeApprovalStatus) || undefined;
    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;

    const entries = await getOvertimeEntries(user, {
      userId,
      approvalStatus,
      startDate,
      endDate,
    });

    return NextResponse.json({
      success: true,
      data: entries,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

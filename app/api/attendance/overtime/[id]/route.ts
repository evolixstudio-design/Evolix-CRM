import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { reviewOvertimeEntry } from "@/lib/services/overtime.service";
import { handleApiError } from "@/lib/errors";
import { OvertimeApprovalStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/attendance/overtime/[id]
 * Review / Approve / Reject Overtime Entry (Co-Founders only)
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body = await request.json();

    const updated = await reviewOvertimeEntry(user, id, {
      status: body.status as OvertimeApprovalStatus,
      verifiedMinutes: body.verifiedMinutes !== undefined ? Number(body.verifiedMinutes) : undefined,
      notes: body.notes,
    });

    return NextResponse.json({
      success: true,
      message: `Overtime entry ${body.status.toLowerCase()} successfully.`,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

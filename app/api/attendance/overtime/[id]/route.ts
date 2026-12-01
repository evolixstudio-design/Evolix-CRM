import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { z } from "zod";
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
    const user = await requireAuth(undefined, request);
    assertSameOrigin(request);
    const { id } = await params;
    const body = z.object({status:z.enum(['APPROVED','REJECTED']),verifiedMinutes:z.number().int().min(0).max(960).optional(),hourlyRate:z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).optional(),notes:z.string().trim().min(10).max(2000)}).strict().parse(await readBoundedJson(request,6000));

    const updated = await reviewOvertimeEntry(user, id, {
      status: body.status as OvertimeApprovalStatus,
      verifiedMinutes: body.verifiedMinutes !== undefined ? Number(body.verifiedMinutes) : undefined,
      notes: body.notes,
      hourlyRate: body.hourlyRate,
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

import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayrollRunDetails, updatePayrollRunStatus } from "@/lib/services/payroll.service";
import { handleApiError, AppError } from "@/lib/errors";
import { PayrollRunStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, request);
    const run = await getPayrollRunDetails(user, (await params).id);
    return NextResponse.json({ success: true, data: run });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, request);
    const body = await request.json();

    const targetStatus = body.status as PayrollRunStatus;
    if (!Object.values(PayrollRunStatus).includes(targetStatus)) {
      throw AppError.badRequest("Invalid target status.");
    }

    const updated = await updatePayrollRunStatus(user, (await params).id, targetStatus);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

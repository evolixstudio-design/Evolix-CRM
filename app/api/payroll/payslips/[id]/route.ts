import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayslipById, recordPayslipPayment } from "@/lib/services/payroll.service";
import { parsePayrollInput, payrollPaymentSchema } from "@/lib/validation/payroll";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(undefined, request);
    const payslip = await getPayslipById(user, (await params).id);
    return NextResponse.json({ success: true, data: payslip });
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
    const input = parsePayrollInput(payrollPaymentSchema, await request.json());
    const updated = await recordPayslipPayment(user, (await params).id, input);

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

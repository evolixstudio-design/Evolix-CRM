import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayslipById, recordPayslipPayment } from "@/lib/services/payroll.service";
import { handleApiError, AppError } from "@/lib/errors";
import { PayrollPaymentStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await requireAuth(undefined, request);
    const payslip = await getPayslipById(user, params.id);
    return NextResponse.json({ success: true, data: payslip });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const user = await requireAuth(undefined, request);
    const body = await request.json();

    const paymentStatus = body.status as PayrollPaymentStatus;
    if (!paymentStatus || !Object.values(PayrollPaymentStatus).includes(paymentStatus)) {
      throw AppError.badRequest("Valid payment status is required.");
    }

    const updated = await recordPayslipPayment(user, params.id, {
      status: paymentStatus,
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
      paidAt: body.paidAt,
      notes: body.notes,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

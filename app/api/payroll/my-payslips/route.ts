import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getMyPayslips } from "@/lib/services/payroll.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const payslips = await getMyPayslips(user);
    return NextResponse.json({ success: true, data: payslips });
  } catch (error) {
    return handleApiError(error);
  }
}

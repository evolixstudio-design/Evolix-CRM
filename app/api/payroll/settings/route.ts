import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getEmployeeSalarySettings, upsertEmployeeSalarySetting } from "@/lib/services/payroll.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const settings = await getEmployeeSalarySettings(user);
    return NextResponse.json({ success: true, data: settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const body = await request.json();

    if (!body.userId) {
      throw AppError.badRequest("User ID is required.");
    }
    if (body.baseSalary === undefined || body.baseSalary === null) {
      throw AppError.badRequest("Base salary is required.");
    }

    const setting = await upsertEmployeeSalarySetting(user, {
      userId: body.userId,
      baseSalary: body.baseSalary,
      hra: body.hra,
      specialAllowance: body.specialAllowance,
      otherAllowances: body.otherAllowances,
      effectiveDate: body.effectiveDate,
      calculationBasis: body.calculationBasis,
      scheduledDaysBasis: body.scheduledDaysBasis,
      paidLeaveMonthlyQuota: body.paidLeaveMonthlyQuota,
      pfDeduction: body.pfDeduction,
      pfEmployeeRate: body.pfEmployeeRate,
      ptDeduction: body.ptDeduction,
      ptMonthlyAmount: body.ptMonthlyAmount,
      tdsMonthlyAmount: body.tdsMonthlyAmount,
      isShadowMode: body.isShadowMode,
      notes: body.notes,
      reason: body.reason,
    });

    return NextResponse.json({ success: true, data: setting });
  } catch (error) {
    return handleApiError(error);
  }
}

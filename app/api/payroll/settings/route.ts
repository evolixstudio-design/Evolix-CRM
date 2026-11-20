import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getEmployeeSalarySettings, upsertEmployeeSalarySetting } from "@/lib/services/payroll.service";
import { parsePayrollInput, salarySettingSchema } from "@/lib/validation/payroll";
import { handleApiError } from "@/lib/errors";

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
    const input = parsePayrollInput(salarySettingSchema, await request.json());
    const setting = await upsertEmployeeSalarySetting(user, input);

    return NextResponse.json({ success: true, data: setting });
  } catch (error) {
    return handleApiError(error);
  }
}

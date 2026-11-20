import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayrollRuns, generateDraftPayrollRun } from "@/lib/services/payroll.service";
import { parsePayrollInput, payrollGenerateSchema } from "@/lib/validation/payroll";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const runs = await getPayrollRuns(user);
    return NextResponse.json({ success: true, data: runs });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const input = parsePayrollInput(payrollGenerateSchema, await request.json());
    const run = await generateDraftPayrollRun(user, input);

    return NextResponse.json({ success: true, data: run });
  } catch (error) {
    return handleApiError(error);
  }
}

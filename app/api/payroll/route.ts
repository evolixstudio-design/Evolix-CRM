import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayrollRuns, generateDraftPayrollRun } from "@/lib/services/payroll.service";
import { parsePayrollInput, payrollGenerateSchema } from "@/lib/validation/payroll";
import { handleApiError } from "@/lib/errors";
import {z} from 'zod';

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    const q=new URL(request.url).searchParams;
    const period=q.has('month')||q.has('year')?z.object({month:z.coerce.number().int().min(1).max(12),year:z.coerce.number().int().min(2020).max(2050)}).parse({month:q.get('month'),year:q.get('year')}):undefined;
    const runs = await getPayrollRuns(user,period);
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

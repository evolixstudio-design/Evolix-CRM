import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { getPayrollRuns, generateDraftPayrollRun } from "@/lib/services/payroll.service";
import { handleApiError, AppError } from "@/lib/errors";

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
    const body = await request.json();

    const month = parseInt(body.month, 10);
    const year = parseInt(body.year, 10);

    if (isNaN(month) || month < 1 || month > 12) {
      throw AppError.badRequest("Valid month between 1 and 12 is required.");
    }
    if (isNaN(year) || year < 2020 || year > 2050) {
      throw AppError.badRequest("Valid year is required.");
    }

    const run = await generateDraftPayrollRun(user, {
      month,
      year,
      notes: body.notes,
      isShadowMode: body.isShadowMode !== false,
    });

    return NextResponse.json({ success: true, data: run });
  } catch (error) {
    return handleApiError(error);
  }
}

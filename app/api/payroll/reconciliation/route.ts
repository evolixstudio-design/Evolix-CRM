import { NextResponse } from "next/server";
import { requireAuth, requireCoFounder } from "@/lib/permissions";
import { reconcileMonthlyAttendance } from "@/lib/services/payroll.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(undefined, request);
    await requireCoFounder(user);

    const url = new URL(request.url);
    const month = parseInt(url.searchParams.get("month") || "", 10);
    const year = parseInt(url.searchParams.get("year") || "", 10);

    if (isNaN(month) || month < 1 || month > 12) {
      throw AppError.badRequest("Valid month (1-12) is required.");
    }
    if (isNaN(year) || year < 2020 || year > 2050) {
      throw AppError.badRequest("Valid year is required.");
    }

    const data = await reconcileMonthlyAttendance(month, year);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

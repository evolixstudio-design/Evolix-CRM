import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import {
  getAttendanceBacklog,
  createBacklogAdjustment,
} from "@/lib/services/overtime.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/backlog?userId=...&month=...&year=...
 * Inspect employee's attendance shortfall and eligible overtime offset capacity.
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);

    const userId = url.searchParams.get("userId") || user.id;
    const month = parseInt(url.searchParams.get("month") || String(new Date().getMonth() + 1), 10);
    const year = parseInt(url.searchParams.get("year") || String(new Date().getFullYear()), 10);

    const summary = await getAttendanceBacklog(user, userId, month, year);

    return NextResponse.json({
      success: true,
      data: summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/attendance/backlog
 * Co-Founder authorizes attendance backlog adjustment offsetting shortfall with verified overtime.
 */
export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();

    if (!body?.userId || !body?.month || !body?.year || body?.offsetHours === undefined) {
      throw AppError.badRequest("Missing required backlog adjustment fields.");
    }

    const adjustment = await createBacklogAdjustment(user, {
      userId: body.userId,
      month: Number(body.month),
      year: Number(body.year),
      offsetHours: Number(body.offsetHours),
      hourlyRate: body.hourlyRate !== undefined ? Number(body.hourlyRate) : undefined,
      notes: body.notes || "Approved attendance backlog adjustment via verified overtime offset",
    });

    return NextResponse.json({
      success: true,
      message: "Attendance backlog adjustment created successfully.",
      data: adjustment,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { z } from "zod";
import {
  getAttendanceBacklog,
  createBacklogAdjustment,
  cancelBacklogAdjustment,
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
    const user = await requireAuth(undefined, request);
    assertSameOrigin(request);
    const body = z.object({userId:z.string().uuid(),month:z.number().int().min(1).max(12),year:z.number().int().min(2020).max(2050),offsetHours:z.number().positive().optional(),offsetMinutes:z.number().int().positive().optional(),hourlyRate:z.number().nonnegative().max(999999),notes:z.string().trim().min(10).max(2000)}).strict().parse(await readBoundedJson(request,6000));

    if (!body?.userId || !body?.month || !body?.year || (body?.offsetHours === undefined && body?.offsetMinutes === undefined)) {
      throw AppError.badRequest("Missing required backlog adjustment fields.");
    }

    const adjustment = await createBacklogAdjustment(user, {
      userId: body.userId,
      month: Number(body.month),
      year: Number(body.year),
      ...(body.offsetHours!==undefined?{offsetHours:body.offsetHours}:{}),
      ...(body.offsetMinutes!==undefined?{offsetMinutes:body.offsetMinutes}:{}),
      hourlyRate: body.hourlyRate !== undefined ? Number(body.hourlyRate) : undefined,
      notes: body.notes,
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

export async function PATCH(request:Request) {
  try {
    const user=await requireAuth(undefined,request);assertSameOrigin(request);
    const body=z.object({id:z.string().uuid(),reason:z.string().trim().min(10).max(2000)}).strict().parse(await readBoundedJson(request,6000));
    return NextResponse.json({success:true,data:await cancelBacklogAdjustment(user,body.id,body.reason)});
  } catch(error) {return handleApiError(error)}
}

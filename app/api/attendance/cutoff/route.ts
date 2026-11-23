import { NextResponse } from "next/server";
import { requireAuth, requireCoFounder } from "@/lib/permissions";
import { processScheduled10pmCutoff, getISTDateString } from "@/lib/services/attendance.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * POST /api/attendance/cutoff
 * Idempotently executes the 10:00 PM IST regular shift cutoff.
 * Authorized for Co-Founders or Cron worker via CRON_SECRET header.
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;
    const isCronAuthorized = cronSecret && authHeader === `Bearer ${cronSecret}`;

    if (!isCronAuthorized) {
      const user = await requireAuth();
      await requireCoFounder(user);
    }

    let cutoffDate = new Date();
    try {
      const body = await request.json();
      if (body?.date) {
        cutoffDate = new Date(body.date);
      }
    } catch {
      // Body is optional
    }

    const result = await processScheduled10pmCutoff(cutoffDate);
    return NextResponse.json({
      success: true,
      message: `Cutoff processed successfully for ${getISTDateString(cutoffDate)}.`,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

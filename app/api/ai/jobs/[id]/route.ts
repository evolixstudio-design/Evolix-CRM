import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const job = await AiService.getJobById((await params).id, user);

    return NextResponse.json({
      success: true,
      data: {
        id: job.id,
        taskType: job.taskType,
        status: job.status,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
        result: job.result,
        errorCode: job.errorCode,
        errorMessage: job.errorMessage,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}


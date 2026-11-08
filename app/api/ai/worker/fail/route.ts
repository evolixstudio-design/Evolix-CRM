import { NextResponse } from "next/server";
import { verifyWorkerAuth } from "@/lib/auth/worker-auth";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";
import { aiWorkerFailSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    verifyWorkerAuth(req);

    const body = await req.json().catch(() => ({}));
    const validation = aiWorkerFailSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid failure request.",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const failed = await AiService.failJob(validation.data);

    return NextResponse.json({
      success: true,
      data: {
        id: failed.id,
        status: failed.status,
        attempts: failed.attempts,
        availableAt: failed.availableAt,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}


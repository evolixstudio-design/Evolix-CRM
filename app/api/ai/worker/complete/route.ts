import { NextResponse } from "next/server";
import { verifyWorkerAuth } from "@/lib/auth/worker-auth";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";
import { aiWorkerCompleteSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    verifyWorkerAuth(req);

    const body = await req.json().catch(() => ({}));
    const validation = aiWorkerCompleteSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid completion request.",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const completed = await AiService.completeJob(validation.data);

    return NextResponse.json({
      success: true,
      data: completed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


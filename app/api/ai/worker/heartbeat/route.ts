import { NextResponse } from "next/server";
import { verifyWorkerAuth } from "@/lib/auth/worker-auth";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";
import { aiWorkerHeartbeatSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    verifyWorkerAuth(req);

    const body = await req.json().catch(() => ({}));
    const validation = aiWorkerHeartbeatSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid heartbeat request.",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const renewed = await AiService.renewLease(validation.data);

    return NextResponse.json({
      success: true,
      data: renewed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


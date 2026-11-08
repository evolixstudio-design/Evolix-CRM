import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { verifyWorkerAuth } from "@/lib/auth/worker-auth";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    // Authenticate via either Founder session OR Machine Bearer Token
    let isAuthorized = false;

    try {
      const user = await getCurrentUser(req);
      if (user && user.role === "CO_FOUNDER") {
        isAuthorized = true;
      }
    } catch {
      // Ignore session check error and attempt machine auth
    }

    if (!isAuthorized) {
      try {
        verifyWorkerAuth(req);
        isAuthorized = true;
      } catch {
        // Machine auth failed
      }
    }

    if (!isAuthorized) {
      throw AppError.forbidden("Access restricted to Co-Founders or authenticated AI workers.");
    }

    const health = await AiService.getWorkerHealthStatus();

    return NextResponse.json({
      success: true,
      data: health,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


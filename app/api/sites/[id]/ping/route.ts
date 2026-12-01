import {assertSameOrigin} from "@/lib/http/same-origin";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import { pingSiteHealth } from "@/lib/services/site.service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    let customUrl: string | undefined = undefined;
    try {
      assertSameOrigin(req);
    const body = await req.json();
      if (body?.url) customUrl = String(body.url);
    } catch {
      // Body may be empty, defaults to stored site URL
    }

    assertSameOrigin(req);
    const result = await pingSiteHealth(user, (await params).id, customUrl);

    return NextResponse.json({
      success: true,
      data: result,
      message: result.pingResult.ok
        ? `Health check succeeded in ${result.pingResult.latencyMs}ms.`
        : `Health check failed: ${result.pingResult.error || "Unhealthy"}`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { sendEmailSchema } from "@/lib/services/email/types";
import { sendEmailMessage } from "@/lib/services/email/email.service";

export const dynamic = "force-dynamic";

/**
 * Send Single Email API
 * POST /api/email/send
 * 
 * Enforces:
 * - Authenticated session
 * - Input validation via Zod
 * - Suppression checks (bounces/unsubscribes)
 * - Daily sending limits (100 total / 30 cold per day on free tier)
 * - Safe error handling & Lead activity recording
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req);
    const body: any = await readBoundedJson(req, 220000);

    const parsed = sendEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid email payload",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await sendEmailMessage(user, parsed.data);
    if (!result.success) throw AppError.conflict(result.message);

    return NextResponse.json({
      success: true,
      message: "Email successfully processed.",
      data: result,
    });
  } catch (error: any) {
    return handleApiError(error);
  }
}

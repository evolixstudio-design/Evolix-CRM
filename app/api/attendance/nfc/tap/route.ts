import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { processNfcTap } from "@/lib/services/nfc-attendance.service";
import { handleApiError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { z } from "zod";

const tapSchema = z.object({
  token: z.string().trim().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/),
  breakChoice: z.enum(["LUNCH", "BREAK"]).optional(),
  confirmAction: z.enum(["LUNCH_START", "BREAK_START", "LUNCH_END", "BREAK_END"]).optional(),
});

export const dynamic = "force-dynamic";

/**
 * POST /api/attendance/nfc/tap
 * State-mutating NFC tap submission.
 * Strictly requires authenticated session cookie.
 */
export async function POST(request: Request) {
  try {
    const user = await requireAuth(undefined, request);

    assertSameOrigin(request, "Cross-origin tap submission rejected.");

    const { token, breakChoice, confirmAction } = tapSchema.parse(await request.json());

    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const userAgent = request.headers.get("user-agent") || undefined;

    const result = await processNfcTap({
      user,
      token: token.trim(),
      ipAddress,
      userAgent,
      breakChoice,
      confirmAction,
    });

    return NextResponse.json({
      success: result.success,
      data: result,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


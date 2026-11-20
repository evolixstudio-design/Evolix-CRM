import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/permissions";
import { handleQrScanToggle, verifyOfficeQrToken } from "@/lib/services/attendance.service";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";

export const dynamic = "force-dynamic";
const scanSchema = z.object({ token: z.string().min(1).max(2048), notes: z.string().trim().max(500).optional() });

/** QR codes authorize an attendance action, never an account login. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);
    assertSameOrigin(req, "Cross-origin attendance submission rejected.");
    const { token, notes } = scanSchema.parse(await req.json());
    if (!verifyOfficeQrToken(token)) throw AppError.badRequest("Invalid or expired office QR code. Scan the latest code.");
    const result = await handleQrScanToggle(user, notes || "Office QR scan");
    return NextResponse.json({ success: true, data: { ...result, user: {
      id: user.id, name: user.name, email: user.email, role: user.role,
    } } });
  } catch (error) { return handleApiError(error); }
}

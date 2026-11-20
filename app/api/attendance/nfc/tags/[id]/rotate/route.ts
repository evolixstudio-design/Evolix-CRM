import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { rotateNfcTagToken } from "@/lib/services/nfc-attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * POST /api/attendance/nfc/tags/[id]/rotate
 * Rotate an NFC tag token immediately (Co-Founders only)
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;

    const updated = await rotateNfcTagToken(user, (await params).id, baseUrl);
    return NextResponse.json({
      success: true,
      message: "NFC tag token rotated successfully.",
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


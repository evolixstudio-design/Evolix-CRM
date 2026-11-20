import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import {
  updateNfcTag,
  deleteNfcTag,
} from "@/lib/services/nfc-attendance.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/attendance/nfc/tags/[id]
 * Update NFC tag settings (Co-Founders only)
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const body = await request.json();

    const updated = await updateNfcTag(user, (await params).id, body, baseUrl);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/attendance/nfc/tags/[id]
 * Remove an NFC tag (Co-Founders only)
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const result = await deleteNfcTag(user, (await params).id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}


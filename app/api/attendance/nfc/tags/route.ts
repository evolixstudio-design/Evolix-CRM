import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import {
  getNfcTags,
  createNfcTag,
  initializeDefaultNfcTags,
} from "@/lib/services/nfc-attendance.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/attendance/nfc/tags
 * List all registered NFC tags (Co-Founders only)
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const tags = await getNfcTags(user, baseUrl);
    return NextResponse.json({ success: true, data: tags });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/attendance/nfc/tags
 * Create a new NFC tag or initialize defaults (Co-Founders only)
 */
export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const body = await request.json();

    if (body?.action === "INITIALIZE_DEFAULTS") {
      const tags = await initializeDefaultNfcTags(user, baseUrl);
      return NextResponse.json({
        success: true,
        message: "Default founder desk tags and exit tag initialized.",
        data: tags,
      });
    }

    const newTag = await createNfcTag(user, body, baseUrl);
    return NextResponse.json({ success: true, data: newTag }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}


import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { findDuplicateLeadByPhone } from "@/lib/services/crm.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const body = await request.json().catch(() => ({}));
    const result = await findDuplicateLeadByPhone(String(body.phone || ""));
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}

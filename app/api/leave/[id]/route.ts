import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { decideLeaveRequest } from "@/lib/services/leave.service";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { AppError, handleApiError } from "@/lib/errors";
export const dynamic = "force-dynamic";
export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAuth(undefined, req); assertSameOrigin(req);
    let input: unknown;
    try { input = await readBoundedJson(req, 16 * 1024); } catch { throw AppError.badRequest("Expected leave review JSON within the permitted size."); }
    return NextResponse.json({ success: true, data: await decideLeaveRequest(actor, (await context.params).id, input) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return handleApiError(error); }
}

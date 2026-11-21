import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { createLeaveRequest, getLeaveRequests } from "@/lib/services/leave.service";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { AppError, handleApiError } from "@/lib/errors";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: Request) {
  try { const actor = await requireAuth(undefined, req); return NextResponse.json({ success: true, data: await getLeaveRequests(actor, Object.fromEntries(new URL(req.url).searchParams)) }, { headers }); }
  catch (error) { return handleApiError(error); }
}
export async function POST(req: Request) {
  try {
    const actor = await requireAuth(undefined, req); assertSameOrigin(req);
    let input: unknown;
    try { input = await readBoundedJson(req, 16 * 1024); } catch { throw AppError.badRequest("Expected leave request JSON within the permitted size."); }
    return NextResponse.json({ success: true, data: await createLeaveRequest(actor, input) }, { status: 201, headers });
  } catch (error) { return handleApiError(error); }
}

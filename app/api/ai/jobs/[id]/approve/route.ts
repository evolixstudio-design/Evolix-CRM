import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { AppError, handleApiError } from "@/lib/errors";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { AiService } from "@/lib/services/ai.service";
import { assertSameOrigin } from "@/lib/http/same-origin";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireCoFounder(undefined, request);
    assertSameOrigin(request, "AI approval must originate from this application.");
    let input: unknown;
    try { input = await readBoundedJson(request, 128 * 1024); }
    catch { throw AppError.badRequest("Expected valid approval JSON within the permitted size."); }
    const result = await AiService.approveLeadSummary(actor, (await params).id, input);
    return NextResponse.json({ success: true, data: result }, { status: result.alreadySaved ? 200 : 201 });
  } catch (error) { return handleApiError(error); }
}

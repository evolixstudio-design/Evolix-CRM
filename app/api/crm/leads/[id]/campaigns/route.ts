import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { linkLeadToCampaign } from "@/lib/services/crm.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();

    if (!body.campaignId) throw AppError.badRequest("campaignId is required.");
    const result = await linkLeadToCampaign(id, String(body.campaignId), authUser.id);
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

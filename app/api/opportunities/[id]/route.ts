import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getOpportunityById } from "@/lib/services/opportunity.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireCoFounder();
    const data = await getOpportunityById((await params).id);
    if (!data) {
      return NextResponse.json({ success: false, error: "Opportunity not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

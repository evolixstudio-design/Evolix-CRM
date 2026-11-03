import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { getOpportunityById } from "@/lib/services/opportunity.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    await requireUser();
    const data = await getOpportunityById(params.id);
    if (!data) {
      return NextResponse.json({ success: false, error: "Opportunity not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

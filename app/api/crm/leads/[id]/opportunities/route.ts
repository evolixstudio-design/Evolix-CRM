import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { createLeadOpportunity } from "@/lib/services/crm.service";
import { crmLeadOpportunityCreateSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();

    const parsed = crmLeadOpportunityCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid opportunity fields.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const opp = await createLeadOpportunity(id, parsed.data, authUser.id);
    return NextResponse.json({ success: true, data: opp }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { updateCrmCampaign } from "@/lib/services/crm.service";
import { crmCampaignUpdateSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();
    const parsed = crmCampaignUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid campaign update fields.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateCrmCampaign(id, parsed.data, authUser.id);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

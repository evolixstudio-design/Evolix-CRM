import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { getLeadProfile, updateCrmLead } from "@/lib/services/crm.service";
import { crmLeadUpdateSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireCoFounder(undefined, request);
    const { id } = await params;

    const profile = await getLeadProfile(id);
    if (!profile) throw AppError.notFound("Lead not found.");

    return NextResponse.json({ success: true, data: profile });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    assertSameOrigin(request);
    const body = await readBoundedJson(request, 220000);

    const parsed = crmLeadUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid lead update fields.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updated = await updateCrmLead(id, parsed.data, authUser.id);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

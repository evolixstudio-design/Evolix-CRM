import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { getCrmLeadsList, createCrmLead } from "@/lib/services/crm.service";
import { crmLeadCreateSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const { searchParams } = new URL(request.url);

    const result = await getCrmLeadsList({
      view: (searchParams.get("view") as any) || undefined,
      campaignId: searchParams.get("campaignId") || undefined,
      contactType: (searchParams.get("contactType") as any) || undefined,
      salesStage: (searchParams.get("salesStage") as any) || undefined,
      priority: (searchParams.get("priority") as any) || undefined,
      ownerId: searchParams.get("ownerId") || undefined,
      followUpDue:searchParams.get("followUpDue")==="true",
      dateFrom: searchParams.get("dateFrom") || undefined,
      dateTo: searchParams.get("dateTo") || undefined,
      search: searchParams.get("search") || undefined,
      page: searchParams.get("page") ? parseInt(searchParams.get("page")!, 10) : 1,
      limit: searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : 100,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    assertSameOrigin(request);
    const body = await readBoundedJson(request, 220000);

    const parsed = crmLeadCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Please fix validation errors before saving lead.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const created = await createCrmLead(parsed.data, authUser.id);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

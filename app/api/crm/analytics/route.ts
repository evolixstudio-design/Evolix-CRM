import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { getCrmAnalyticsData } from "@/lib/services/crm.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const data = await getCrmAnalyticsData();
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

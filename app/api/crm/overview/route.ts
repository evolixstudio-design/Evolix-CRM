import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { getCrmOverviewMetrics } from "@/lib/services/crm.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const metrics = await getCrmOverviewMetrics();
    return NextResponse.json({ success: true, data: metrics });
  } catch (error) {
    return handleApiError(error);
  }
}

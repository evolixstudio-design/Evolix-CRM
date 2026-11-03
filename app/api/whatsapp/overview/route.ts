import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getWhatsAppAutomationOverview } from "@/lib/services/whatsapp-automation.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireCoFounder();
    const overview = await getWhatsAppAutomationOverview();
    return NextResponse.json({ success: true, data: overview });
  } catch (error) {
    return handleApiError(error);
  }
}

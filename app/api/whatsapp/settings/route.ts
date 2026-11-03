import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { getAutomationSettings, updateAutomationSettings } from "@/lib/services/whatsapp-automation.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireCoFounder();
    const settings = getAutomationSettings();
    return NextResponse.json({ success: true, data: settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    await requireCoFounder();
    const body = await req.json();
    const updated = updateAutomationSettings(body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

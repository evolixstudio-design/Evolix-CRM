import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { getWhatsAppGatewayStatus } from "@/lib/services/communication.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const instanceName = url.searchParams.get("instance") || undefined;

    const status = await getWhatsAppGatewayStatus(instanceName);
    return NextResponse.json({ success: true, data: status });
  } catch (error) {
    return handleApiError(error);
  }
}

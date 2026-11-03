import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { evolutionGoService } from "@/lib/services/evolution-go.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireUser();
    const url = new URL(req.url);
    const instanceName = url.searchParams.get("instance") || undefined;

    if (!evolutionGoService.isConfigured()) {
      return NextResponse.json(
        { success: false, error: "Evolution Go is not configured" },
        { status: 400 }
      );
    }

    const qrResult = await evolutionGoService.getQRCode(instanceName);
    return NextResponse.json({ success: qrResult.success, data: qrResult.data, error: qrResult.error });
  } catch (error) {
    return handleApiError(error);
  }
}

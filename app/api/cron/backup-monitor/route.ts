import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { createNativeBackupService } from "@/lib/services/native-backup.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 45;

/** Read-only, opt-in monitoring. An external scheduler must be configured separately. */
export async function GET(request: Request) {
  try {
    const result = await createNativeBackupService().monitor(request.headers.get("authorization"));
    const healthy = result.health === "RECENT_POINT" || result.health === "DISABLED";
    return NextResponse.json({ success: healthy, data: result }, { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}

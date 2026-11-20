import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { AppError, handleApiError } from "@/lib/errors";
import { assertNativeBackupOrigin, createNativeBackupService, readBoundedNativeBackupJson } from "@/lib/services/native-backup.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 45;

export async function GET(request: Request) {
  try {
    const actor = await requireCoFounder(undefined, request);
    return NextResponse.json({ success: true, data: await createNativeBackupService().getStatus(actor) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await requireCoFounder(undefined, request);
    assertNativeBackupOrigin(request);
    let input: unknown;
    try { input = await readBoundedNativeBackupJson(request, 4096); }
    catch { throw AppError.badRequest("Expected a valid native recovery request no larger than 4 KB."); }
    const point = await createNativeBackupService().perform(actor, input);
    return NextResponse.json({ success: true, data: point }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return handleApiError(error); }
}

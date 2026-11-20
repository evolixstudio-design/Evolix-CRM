import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { BackupService } from "@/lib/services/backup.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * POST /api/backup/inspect
 * Inspects an uploaded JSON backup payload without modifying the database.
 */
export async function POST(req: NextRequest) {
  try {
    await requireCoFounder();
    const body = await req.json();

    const backupPayload = body && typeof body === "object" && "backup" in body ? body.backup : body;
    const summary = BackupService.inspectBackup(backupPayload);

    return NextResponse.json({
      success: true,
      data: summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

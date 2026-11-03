import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { BackupService, RestoreOptions } from "@/lib/services/backup.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup
 * Downloads full database backup (or selective modules) as JSON attachment.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireCoFounder();
    const { searchParams } = new URL(req.url);
    const modulesParam = searchParams.get("modules");
    const modules = modulesParam ? modulesParam.split(",") : ["all"];

    const backupPayload = await BackupService.createBackup({
      modules,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const filename = `evolix-crm-backup-${timestamp}.json`;
    const jsonString = JSON.stringify(backupPayload, null, 2);

    return new NextResponse(jsonString, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/backup
 * Restores database from an uploaded or provided JSON backup payload.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireCoFounder();
    const body = await req.json();

    const backupPayload = body.backup || body;
    const mode = (body.mode as "CLEAN_RESTORE" | "MERGE") || "CLEAN_RESTORE";

    // Validate payload structure
    const inspection = BackupService.inspectBackup(backupPayload);
    if (!inspection.isValid) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid backup format: " + inspection.notes.join("; "),
          },
        },
        { status: 422 }
      );
    }

    const options: RestoreOptions = {
      mode,
      preserveUsers: body.preserveUsers !== false,
      actingUserEmail: user.email,
    };

    const result = await BackupService.restoreBackup(backupPayload, options);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "Restore failed: " + result.errors.join("; "),
            details: result,
          },
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
      message: `Database successfully restored (${mode === "CLEAN_RESTORE" ? "Clean Restore" : "Merged"}): ${result.totalInserted} inserted, ${result.totalUpdated} updated.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

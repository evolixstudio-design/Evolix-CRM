import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { BackupService, RESTORE_DISABLED_MESSAGE } from "@/lib/services/backup.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup
 * Downloads a partial legacy CRM JSON export; authentication material is excluded.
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
    const filename = `evolix-crm-partial-export-${timestamp}.json`;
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

/** POST /api/backup — destructive legacy JSON restore is unavailable in every environment. */
export async function POST(_req: NextRequest) {
  try {
    await requireCoFounder();
    return NextResponse.json({
      success: false,
      error: { code: "RESTORE_DISABLED", message: RESTORE_DISABLED_MESSAGE },
    }, { status: 409 });
  } catch (error) {
    return handleApiError(error);
  }
}

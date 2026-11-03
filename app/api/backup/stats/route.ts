import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { BackupService } from "@/lib/services/backup.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup/stats
 * Returns live table counts across the database.
 */
export async function GET() {
  try {
    await requireCoFounder();
    const stats = await BackupService.getDatabaseStats();

    let totalRecords = 0;
    for (const count of Object.values(stats)) {
      totalRecords += count;
    }

    return NextResponse.json({
      success: true,
      data: {
        totalRecords,
        tableCounts: stats,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

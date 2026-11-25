import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { executeImportBatch } from "@/lib/services/crm-importer.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const body = await request.json();

    if (!Array.isArray(body.records) || body.records.length === 0) {
      throw AppError.badRequest("No records provided for import execution.");
    }

    const report = await executeImportBatch({
      fileName: String(body.fileName || "crm_import"),
      batchCode: body.batchCode,
      campaignId: body.campaignId,
      campaignName: body.campaignName,
      campaignCode: body.campaignCode,
      ownerId: body.ownerId,
      duplicateStrategy: body.duplicateStrategy === "LINK_CAMPAIGN" ? "LINK_CAMPAIGN" : "SKIP",
      detectedCampaigns: body.detectedCampaigns,
      records: body.records,
      actorUserId: authUser.id,
      dryRun: Boolean(body.dryRun),
    });

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    return handleApiError(error);
  }
}

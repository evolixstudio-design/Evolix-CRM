import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { executeImportBatch, type ParsedLeadCandidate } from "@/lib/services/crm-importer.service";
import { handleApiError, AppError } from "@/lib/errors";

import { importExecuteSchema } from '@/lib/validation/crm-import';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { assertSameOrigin } from '@/lib/http/same-origin';

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    assertSameOrigin(request);
    const body = importExecuteSchema.parse(await readBoundedJson(request,4_000_000));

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
      records: body.records as ParsedLeadCandidate[],
      actorUserId: authUser.id,
      dryRun: Boolean(body.dryRun),
    });

    return NextResponse.json({ success: true, data: report });
  } catch (error) {
    return handleApiError(error);
  }
}

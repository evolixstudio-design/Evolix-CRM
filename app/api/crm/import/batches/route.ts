import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { listImportBatches, rollbackImportBatch } from "@/lib/services/crm-importer.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const batches = await listImportBatches();
    return NextResponse.json({ success: true, data: batches });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const body = await request.json();
    if (!body.batchId) throw AppError.badRequest("batchId is required.");
    const res = await rollbackImportBatch(String(body.batchId), authUser.id);
    return NextResponse.json({ success: true, data: res });
  } catch (error) {
    return handleApiError(error);
  }
}

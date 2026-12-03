import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { previewSpreadsheetImport } from "@/lib/services/crm-importer.service";
import { handleApiError, AppError } from "@/lib/errors";

import { importPreviewSchema } from '@/lib/validation/crm-import';
import { readBoundedJson } from '@/lib/http/read-bounded-json';
import { assertSameOrigin } from '@/lib/http/same-origin';

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    assertSameOrigin(request);
    const body = importPreviewSchema.parse(await readBoundedJson(request,4_000_000));

    const fileName = String(body.fileName || "uploaded_leads.csv");
    if (!body.fileBase64 && !body.textContent && !body.jsonContent && !body.csvContent) {
      throw AppError.badRequest("Please upload an .xlsx, .csv, or .json file.");
    }

    const preview = await previewSpreadsheetImport({
      fileName,
      fileBase64: body.fileBase64,
      textContent: body.textContent || body.csvContent,
      jsonContent: body.jsonContent,
      sheetName: body.sheetName,
      customMapping: body.customMapping,
    });

    return NextResponse.json({ success: true, data: preview });
  } catch (error) {
    return handleApiError(error);
  }
}

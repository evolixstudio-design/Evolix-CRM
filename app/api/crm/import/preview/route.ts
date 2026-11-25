import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { previewSpreadsheetImport } from "@/lib/services/crm-importer.service";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const body = await request.json();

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

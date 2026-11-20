import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { convertQuotationToProjectData } from "@/lib/services/quotation.service";
import { quotationConversionSchema } from "@/lib/validation/quotation";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await requireCoFounder();
    const text = await req.text();
    let body: unknown = {};
    try { body = text.trim() ? JSON.parse(text) : {}; } catch { throw AppError.unprocessableEntity("Invalid quotation conversion JSON."); }
    const input = quotationConversionSchema.parse(body);
    const projectData = await convertQuotationToProjectData(user, id, input);

    return NextResponse.json({
      success: true,
      data: projectData,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { convertQuotationToProjectData } from "@/lib/services/quotation.service";
import { quotationConversionSchema } from "@/lib/validation/quotation";
import { handleApiError, AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req);
    const body: unknown = req.body ? await readBoundedJson(req, 16000) : {};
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

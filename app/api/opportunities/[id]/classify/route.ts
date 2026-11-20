import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { classifyOpportunity } from "@/lib/services/opportunity.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCoFounder();
    const body = await req.json();

    if (!body.classification) {
      return NextResponse.json(
        { success: false, error: "Classification is required" },
        { status: 400 }
      );
    }

    const result = await classifyOpportunity(
      (await params).id,
      {
        classification: body.classification,
        additionalAmount: body.additionalAmount !== undefined ? Number(body.additionalAmount) : undefined,
        additionalDays: body.additionalDays !== undefined ? Number(body.additionalDays) : undefined,
        reason: body.reason,
        coverage: body.coverage,
        monthlyAmount: body.monthlyAmount !== undefined ? Number(body.monthlyAmount) : undefined,
        billingFrequency: body.billingFrequency,
        durationMonths: body.durationMonths !== undefined ? Number(body.durationMonths) : undefined,
      },
      user.id
    );

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    return handleApiError(error);
  }
}

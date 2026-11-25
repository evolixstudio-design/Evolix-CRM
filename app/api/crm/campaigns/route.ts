import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { prisma } from "@/lib/db/prisma";
import { getCrmOverviewMetrics } from "@/lib/services/crm.service";
import { crmCampaignCreateSchema } from "@/lib/validation/crm";
import { handleApiError, AppError } from "@/lib/errors";
import { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const overview = await getCrmOverviewMetrics();
    return NextResponse.json({ success: true, data: overview.campaignPerformance });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const body = await request.json();
    const parsed = crmCampaignCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid campaign details.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const d = parsed.data;
    const campaign = await prisma.campaign.create({
      data: {
        code: d.code,
        name: d.name,
        platform: d.platform,
        serviceCategory: d.serviceCategory,
        status: d.status,
        budget: d.budget != null ? new Prisma.Decimal(d.budget) : null,
        actualSpend: d.actualSpend != null ? new Prisma.Decimal(d.actualSpend) : null,
        startDate: d.startDate ? new Date(d.startDate) : null,
        endDate: d.endDate ? new Date(d.endDate) : null,
        assignedTeam: d.assignedTeam,
        notes: d.notes,
        createdById: authUser.id,
      },
    });

    return NextResponse.json({ success: true, data: campaign }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

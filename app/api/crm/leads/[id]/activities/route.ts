import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { prisma } from "@/lib/db/prisma";
import { handleApiError, AppError } from "@/lib/errors";
import { LeadActivityType } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();

    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!content) throw AppError.badRequest("Conversation note content is required.");

    const activityType: LeadActivityType =
      body.type && (Object.values(LeadActivityType) as string[]).includes(body.type)
        ? body.type
        : LeadActivityType.NOTE;

    const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true } });
    if (!lead) throw AppError.notFound("Lead not found.");

    const activity = await prisma.$transaction(async (tx) => {
      const created = await tx.leadActivity.create({
        data: {
          leadId: id,
          userId: authUser.id,
          type: activityType,
          content,
          metadata: body.metadata || undefined,
        },
        include: { user: { select: { id: true, name: true } } },
      });

      await tx.lead.update({
        where: { id },
        data: {
          lastContactDetail: content,
          lastContactDate: new Date(),
        },
      });

      return created;
    });

    return NextResponse.json({ success: true, data: activity }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

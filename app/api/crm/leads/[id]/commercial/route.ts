import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { addLeadCommercialOption } from "@/lib/services/crm.service";
import { commercialOptionInputSchema } from "@/lib/validation/crm";
import { prisma } from "@/lib/db/prisma";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();

    const parsed = commercialOptionInputSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.unprocessableEntity(
        "Invalid commercial offer details.",
        parsed.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const created = await addLeadCommercialOption(
      id,
      { ...parsed.data, opportunityId: body.opportunityId || null },
      authUser.id
    );
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireCoFounder(undefined, request);
    const { id } = await params;
    const body = await request.json();

    if (!body.optionId) throw AppError.badRequest("optionId is required.");

    const option = await prisma.commercialOption.findUnique({ where: { id: String(body.optionId) } });
    if (!option || option.leadId !== id) throw AppError.notFound("Commercial option not found on this lead.");

    if (body.markDefault) {
      await prisma.commercialOption.updateMany({
        where: { leadId: id },
        data: { illustrativeDefault: false },
      });
    }

    const updated = await prisma.commercialOption.update({
      where: { id: option.id },
      data: {
        illustrativeDefault: body.markDefault !== undefined ? Boolean(body.markDefault) : option.illustrativeDefault,
        isAccepted: body.isAccepted !== undefined ? Boolean(body.isAccepted) : option.isAccepted,
        status: body.status !== undefined ? String(body.status) : option.status,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

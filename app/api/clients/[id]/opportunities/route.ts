import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { createOpportunity, listOpportunities } from "@/lib/services/opportunity.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireUser();
    const data = await listOpportunities({ clientId: (await params).id });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const body = await req.json();

    const opportunity = await createOpportunity(
      {
        clientId: (await params).id,
        relatedProjectId: body.relatedProjectId,
        title: body.title,
        description: body.description,
        serviceType: body.serviceType,
        estimatedValue: body.estimatedValue ? Number(body.estimatedValue) : undefined,
        estimatedDays: body.estimatedDays ? Number(body.estimatedDays) : undefined,
        assignedToId: body.assignedToId,
        nextAction: body.nextAction,
        nextActionAt: body.nextActionAt ? new Date(body.nextActionAt) : undefined,
      },
      user.id
    );

    return NextResponse.json({ success: true, data: opportunity }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

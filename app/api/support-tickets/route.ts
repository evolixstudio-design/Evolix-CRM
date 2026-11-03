import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { createSupportTicket, listSupportTickets } from "@/lib/services/support-ticket.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireUser();
    const { searchParams } = new URL(req.url);
    const data = await listSupportTickets({
      clientId: searchParams.get("clientId") || undefined,
      projectId: searchParams.get("projectId") || undefined,
      status: (searchParams.get("status") as any) || undefined,
      coverage: (searchParams.get("coverage") as any) || undefined,
    });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();

    const ticket = await createSupportTicket(
      {
        clientId: body.clientId,
        projectId: body.projectId,
        opportunityId: body.opportunityId,
        title: body.title,
        description: body.description,
        coverage: body.coverage,
        priority: body.priority,
        amount: body.amount !== undefined ? Number(body.amount) : undefined,
        assignedToId: body.assignedToId,
      },
      user.id
    );

    return NextResponse.json({ success: true, data: ticket }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

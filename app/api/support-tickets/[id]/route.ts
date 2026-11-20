import { NextResponse } from "next/server";
import { requireUser } from "@/lib/permissions";
import { updateSupportTicketStatus } from "@/lib/services/support-ticket.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const body = await req.json();

    const ticket = await updateSupportTicketStatus(
      (await params).id,
      body.status,
      user.id,
      body.resolutionNotes
    );

    return NextResponse.json({ success: true, data: ticket });
  } catch (error) {
    return handleApiError(error);
  }
}

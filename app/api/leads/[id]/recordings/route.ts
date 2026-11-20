import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { CallRecordingService } from "@/lib/services/call-recording.service";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/leads/[id]/recordings
 * Returns authoritative call recordings associated with this lead.
 * Non-production fixtures are restricted exclusively to their matching test leads.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();

    const leadId = (await params).id;
    if (!leadId) {
      throw AppError.badRequest("Missing lead ID parameter.");
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, assignedToId: true },
    });

    if (!lead) {
      throw AppError.notFound("Lead not found.");
    }

    // Role-based access: Co-Founders have full access; employees/interns can only view assigned leads
    if (user.role !== "CO_FOUNDER" && lead.assignedToId !== user.id) {
      throw AppError.forbidden("Access denied: You are not assigned to this lead.");
    }

    const recordings = await CallRecordingService.getRecordingsForLead(leadId);

    return NextResponse.json({
      success: true,
      data: recordings,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


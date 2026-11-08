import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { handleApiError, AppError } from "@/lib/errors";
import { AiService } from "@/lib/services/ai.service";
import { aiJobCreateSchema } from "@/lib/validation/ai";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuth();

    const body = await req.json();
    const validation = aiJobCreateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid AI job request parameters.",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const { taskType, payload, idempotencyKey } = validation.data;

    // Feature-specific permission and payload enrichment
    if (taskType === "LEAD_SUMMARY") {
      const leadId = payload.leadId;
      if (!leadId || typeof leadId !== "string") {
        throw AppError.badRequest("Missing required leadId parameter in payload.");
      }

      // Check lead existence and fetch verified lead data
      const lead = await prisma.lead.findUnique({
        where: { id: leadId },
        select: {
          id: true,
          name: true,
          companyName: true,
          email: true,
          phone: true,
          source: true,
          service: true,
          status: true,
          priority: true,
          estimatedValue: true,
          notes: true,
          assignedToId: true,
          activities: {
            orderBy: { createdAt: "desc" },
            take: 10,
            select: {
              type: true,
              content: true,
              createdAt: true,
            },
          },
        },
      });

      if (!lead) {
        throw AppError.notFound("Referenced lead not found.");
      }

      // Authorization guard: Employees/interns can only request summaries for leads assigned to them unless Co-Founder
      if (user.role !== "CO_FOUNDER" && lead.assignedToId !== user.id) {
        throw AppError.forbidden("Access denied: You are not assigned to this lead.");
      }

      // Enrich payload with authoritative server-side lead details
      payload.leadDetails = {
        name: lead.name,
        companyName: lead.companyName,
        email: lead.email,
        phone: lead.phone,
        source: lead.source,
        service: lead.service,
        status: lead.status,
        priority: lead.priority,
        estimatedValue: lead.estimatedValue,
        notes: lead.notes,
        recentActivities: lead.activities,
      };
    }

    const job = await AiService.createJob(
      {
        taskType,
        payload,
        idempotencyKey,
      },
      user.id
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          id: job.id,
          taskType: job.taskType,
          status: job.status,
          createdAt: job.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}


import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { prisma } from "@/lib/prisma";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — Query WhatsApp Messages & Communication Logs
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);
    const searchParams = req.nextUrl.searchParams;

    const leadId = searchParams.get("leadId") || undefined;
    const clientId = searchParams.get("clientId") || undefined;
    const phone = searchParams.get("phone") || undefined;
    const search = searchParams.get("search") || undefined;
    const limit = Math.min(Number(searchParams.get("limit") || 50), 100);
    const offset = Number(searchParams.get("offset") || 0);

    const where: any = {
      channel: "WHATSAPP",
    };

    if (leadId) where.leadId = leadId;
    if (clientId) where.clientId = clientId;
    if (phone) {
      where.recipientPhone = { contains: phone.replace(/\D/g, "") };
    }
    if (search) {
      where.OR = [
        { recipientName: { contains: search, mode: "insensitive" } },
        { renderedBody: { contains: search, mode: "insensitive" } },
        { recipientPhone: { contains: search } },
      ];
    }

    // Role-based record-level scoping
    if (user.role === "INTERN") {
      where.clientId = null; // Strictly block financial/client communications from interns
      where.preparedById = user.id; // Only their own prepared messages
    } else if (user.role === "EMPLOYEE") {
      // Employees: only access leads/clients assigned to them or messages they prepared
      where.OR = [
        { lead: { assignedToId: user.id } },
        { client: { assignedToId: user.id } },
        { preparedById: user.id },
      ];
    }

    const [messages, totalCount] = await Promise.all([
      prisma.communicationLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
        include: {
          template: { select: { title: true, key: true } },
          preparedBy: { select: { id: true, name: true, email: true } },
          lead: { select: { id: true, name: true, phone: true, companyName: true } },
          client: { select: { id: true, name: true, companyName: true } },
          attempts: {
            select: {
              id: true,
              status: true,
              provider: true,
              providerMessageId: true,
              sentAt: true,
              deliveredAt: true,
              readAt: true,
              lastError: true,
            },
            take: 1,
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      prisma.communicationLog.count({ where }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        messages,
        total: totalCount,
        limit,
        offset,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST — Dispatch WhatsApp Message (Direct or Template)
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);

    // Interns are prohibited from dispatching outbound WhatsApp messages
    if (user.role === "INTERN") {
      throw AppError.forbidden("Access denied: Interns are prohibited from dispatching WhatsApp messages.");
    }

    const body = await req.json();
    const {
      phone,
      message,
      recipientName,
      templateKey,
      variables,
      clientId,
      leadId,
      projectId,
      opportunityId,
      idempotencyKey,
    } = body;

    if (!phone) {
      return NextResponse.json(
        { success: false, error: "Recipient phone number is required" },
        { status: 400 }
      );
    }

    if (!message && !templateKey) {
      return NextResponse.json(
        { success: false, error: "Either message text or templateKey is required" },
        { status: 400 }
      );
    }

    // Role-based scoping for Employees: verify assigned ownership when linking CRM records
    if (user.role === "EMPLOYEE") {
      if (clientId) {
        const client = await prisma.client.findUnique({
          where: { id: clientId },
          select: { assignedToId: true },
        });
        if (!client || client.assignedToId !== user.id) {
          throw AppError.forbidden("Access denied: You can only message clients assigned to your account.");
        }
      }
      if (leadId) {
        const lead = await prisma.lead.findUnique({
          where: { id: leadId },
          select: { assignedToId: true },
        });
        if (!lead || lead.assignedToId !== user.id) {
          throw AppError.forbidden("Access denied: You can only message leads assigned to your account.");
        }
      }
    }

    let result;
    if (templateKey) {
      result = await WhatsAppPlatformService.sendTemplate({
        recipientPhone: phone,
        templateName: templateKey,
        variables: variables || {},
        recipientName,
        clientId,
        leadId,
        projectId,
        opportunityId,
        preparedById: user.id,
        idempotencyKey,
      });
    } else {
      result = await WhatsAppPlatformService.sendMessage({
        recipientPhone: phone,
        message: message.trim(),
        recipientName,
        clientId,
        leadId,
        projectId,
        opportunityId,
        preparedById: user.id,
        idempotencyKey,
      });
    }

    return NextResponse.json({
      success: result.success,
      data: result,
      error: result.error,
    }, { status: result.success ? 200 : 400 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { prisma } from "@/lib/prisma";
import { handleApiError, AppError } from "@/lib/errors";
import { requireWhatsAppRecipientAccess } from "@/lib/services/whatsapp/recipient-access";
import { whatsAppMessageSchema } from "@/lib/validation/whatsapp";
import { normalizeWhatsAppNumber } from "@/lib/services/whatsapp/phone.utils";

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
    const limitValue = Number(searchParams.get("limit") || 50);
    const offset = Number(searchParams.get("offset") || 0);
    if (!Number.isInteger(limitValue) || limitValue < 1 || !Number.isInteger(offset) || offset < 0) {
      throw AppError.badRequest("Invalid pagination parameters.");
    }
    const limit = Math.min(limitValue, 100);

    const where: any = {
      channel: "WHATSAPP",
    };

    if (leadId) where.leadId = leadId;
    if (clientId) where.clientId = clientId;
    if (phone) {
      const recipient = normalizeWhatsAppNumber(phone);
      if (!recipient.valid) throw AppError.badRequest("A valid conversation phone number is required.");
      where.recipientPhone = { in: [recipient.normalized, recipient.e164Formatted] };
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
      where.AND = [{ OR: [
        { lead: { assignedToId: user.id } },
        { client: { assignedToId: user.id } },
        { preparedById: user.id },
      ] }];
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

    const body = whatsAppMessageSchema.parse(await req.json());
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

    await requireWhatsAppRecipientAccess(user, body);

    let result;
    if (templateKey) {
      result = await WhatsAppPlatformService.sendTemplate({
        recipientPhone: phone,
        templateName: templateKey,
        languageCode: body.languageCode,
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
        message: message!,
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

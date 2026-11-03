import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeWhatsAppNumber } from "@/lib/services/whatsapp";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);

    const where: any = {
      channel: "WHATSAPP",
    };

    if (user.role === "INTERN") {
      where.clientId = null; // Strictly block financial/client communications from interns
      where.preparedById = user.id; // Only their own prepared messages
    } else if (user.role === "EMPLOYEE") {
      // Employees: only access conversations for leads/clients assigned to them or messages they prepared
      where.OR = [
        { lead: { assignedToId: user.id } },
        { client: { assignedToId: user.id } },
        { preparedById: user.id },
      ];
    }

    // Fetch the 100 most recent WhatsApp messages
    const recentMessages = await prisma.communicationLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        lead: { select: { id: true, name: true, phone: true, companyName: true, status: true } },
        client: { select: { id: true, name: true, companyName: true, status: true } },
        attempts: {
          select: { status: true, providerMessageId: true, sentAt: true, deliveredAt: true, readAt: true },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
    });

    // Group messages by normalized phone number
    const conversationMap = new Map<string, any>();

    for (const msg of recentMessages) {
      if (!msg.recipientPhone) continue;
      const { normalized, e164Formatted } = normalizeWhatsAppNumber(msg.recipientPhone);
      if (!normalized) continue;

      if (!conversationMap.has(normalized)) {
        conversationMap.set(normalized, {
          phone: normalized,
          e164Formatted,
          contactName: msg.recipientName,
          lead: msg.lead,
          client: msg.client,
          lastMessage: {
            id: msg.id,
            body: msg.renderedBody,
            direction: msg.direction,
            status: msg.status,
            createdAt: msg.createdAt,
            attempt: msg.attempts[0] || null,
          },
          totalMessages: 1,
          unreadCount: msg.direction === "INBOUND" && msg.status !== "READ" ? 1 : 0,
        });
      } else {
        const conv = conversationMap.get(normalized);
        conv.totalMessages++;
        if (msg.direction === "INBOUND" && msg.status !== "READ") {
          conv.unreadCount++;
        }
      }
    }

    const conversations = Array.from(conversationMap.values());

    return NextResponse.json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

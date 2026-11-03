import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { WhatsAppConsentService, normalizeWhatsAppNumber } from "@/lib/services/whatsapp";
import { WhatsAppConsentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — Check consent status for phone
 */
export async function GET(req: NextRequest) {
  try {
    await requireAuth(undefined, req);
    const phone = req.nextUrl.searchParams.get("phone");
    if (!phone) {
      return NextResponse.json({ success: false, error: "Phone number is required" }, { status: 400 });
    }

    const consent = await WhatsAppConsentService.checkConsent(phone);
    const { normalized, e164Formatted } = normalizeWhatsAppNumber(phone);

    return NextResponse.json({
      success: true,
      data: {
        phone: normalized,
        e164Formatted,
        allowed: consent.allowed,
        status: consent.status,
        reason: consent.reason,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST — Update consent status with auditable evidence
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);

    if (user.role === "INTERN") {
      throw AppError.forbidden("Access denied: Interns are not authorized to modify WhatsApp consent records.");
    }

    const body = await req.json();
    const { phone, status, notes, clientId, leadId } = body;

    if (!phone || !status) {
      return NextResponse.json(
        { success: false, error: "Phone number and status are required." },
        { status: 400 }
      );
    }

    if (!notes || typeof notes !== "string" || notes.trim().length < 5) {
      return NextResponse.json(
        { success: false, error: "Auditable notes/evidence (at least 5 characters) are required for consent updates." },
        { status: 400 }
      );
    }

    if (!Object.values(WhatsAppConsentStatus).includes(status)) {
      return NextResponse.json(
        { success: false, error: `Invalid status. Must be one of: ${Object.values(WhatsAppConsentStatus).join(", ")}` },
        { status: 400 }
      );
    }

    // Role-based scoping for Employees: verify assigned ownership
    if (user.role === "EMPLOYEE") {
      if (clientId) {
        const client = await prisma.client.findUnique({
          where: { id: clientId },
          select: { assignedToId: true },
        });
        if (!client || client.assignedToId !== user.id) {
          throw AppError.forbidden("Access denied: You can only update consent for clients assigned to your account.");
        }
      }
      if (leadId) {
        const lead = await prisma.lead.findUnique({
          where: { id: leadId },
          select: { assignedToId: true },
        });
        if (!lead || lead.assignedToId !== user.id) {
          throw AppError.forbidden("Access denied: You can only update consent for leads assigned to your account.");
        }
      }
    }

    const updated = await WhatsAppConsentService.setConsent({
      phone,
      status,
      consentSource: `USER_${user.name.toUpperCase().replace(/\s+/g, "_")}`,
      notes: notes.trim(),
      clientId,
      leadId,
    });

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


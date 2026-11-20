import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { AuthUser } from "@/types";
import { normalizeWhatsAppNumber } from "./phone.utils";

/** Authorize the recipient itself, rather than trusting optional CRM links from the browser. */
export async function requireWhatsAppRecipientAccess(
  actor: AuthUser,
  recipient: { phone: string; clientId?: string; leadId?: string; projectId?: string; opportunityId?: string }
) {
  const phone = normalizeWhatsAppNumber(recipient.phone);
  if (!phone.valid) throw AppError.badRequest("A valid recipient phone number is required.");
  if (actor.role !== "CO_FOUNDER" && actor.role !== "EMPLOYEE") {
    throw AppError.forbidden("WhatsApp recipient access is restricted.");
  }
  if (actor.role !== "CO_FOUNDER" && !recipient.clientId && !recipient.leadId) {
    throw AppError.forbidden("Select an assigned CRM contact before messaging or changing consent.");
  }
  const matches = (raw: string | null) => {
    const candidate = normalizeWhatsAppNumber(raw || "");
    return candidate.valid && candidate.normalized === phone.normalized;
  };
  if (recipient.clientId) {
    const client = await prisma.client.findUnique({
      where: { id: recipient.clientId }, select: { assignedToId: true, phone: true, whatsapp: true },
    });
    if (!client || (actor.role !== "CO_FOUNDER" && client.assignedToId !== actor.id)) {
      throw AppError.forbidden("You cannot access this WhatsApp contact.");
    }
    if (!matches(client.whatsapp) && !matches(client.phone)) {
      throw AppError.badRequest("The recipient number does not match the selected client.");
    }
  }
  if (recipient.leadId) {
    const lead = await prisma.lead.findUnique({
      where: { id: recipient.leadId }, select: { assignedToId: true, phone: true },
    });
    if (!lead || (actor.role !== "CO_FOUNDER" && lead.assignedToId !== actor.id)) {
      throw AppError.forbidden("You cannot access this WhatsApp contact.");
    }
    if (!matches(lead.phone)) throw AppError.badRequest("The recipient number does not match the selected lead.");
  }
  if (recipient.projectId) {
    const project = await prisma.project.findUnique({ where: { id: recipient.projectId }, select: { clientId: true } });
    if (!project || !recipient.clientId || project.clientId !== recipient.clientId) {
      throw AppError.badRequest("The selected project must belong to the selected client.");
    }
  }
  if (recipient.opportunityId) {
    const opportunity = await prisma.opportunity.findUnique({
      where: { id: recipient.opportunityId }, select: { clientId: true },
    });
    if (!opportunity || !recipient.clientId || opportunity.clientId !== recipient.clientId) {
      throw AppError.badRequest("The selected opportunity must belong to the selected contact.");
    }
  }
}

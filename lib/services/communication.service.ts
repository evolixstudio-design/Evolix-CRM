import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import type { AuthUser } from "@/types";
import { requireClientAccess, requireProjectAccess } from "@/lib/permissions";
import { communicationPrepareSchema, communicationSendSchema } from "@/lib/validation/communication";
import { requireWhatsAppRecipientAccess } from "./whatsapp/recipient-access";
import { whatsAppMessageSchema } from "@/lib/validation/whatsapp";
import { withSequenceRetry } from "@/lib/db/sequence";
import { Prisma } from "@prisma/client";
import { CommunicationChannel, CommunicationStatus, ActivityAction, EntityType } from "@prisma/client";

export const DEFAULT_TEMPLATES = [
  {
    key: "LEAD_ACKNOWLEDGEMENT",
    channel: CommunicationChannel.WHATSAPP,
    title: "Lead Initial Acknowledgement",
    body: "Hello {{contactName}}, thank you for reaching out to Evolix Studio! We have received your inquiry regarding {{serviceName}} and our team is reviewing your requirements. We will connect with you shortly.",
    allowedVariables: ["contactName", "serviceName", "companyName"],
  },
  {
    key: "LEAD_FOLLOW_UP",
    channel: CommunicationChannel.WHATSAPP,
    title: "Lead Follow-Up Message",
    body: "Hello {{contactName}}, following up on our recent discussion regarding {{serviceName}} for {{companyName}}. Please let us know if you have any questions or when would be a good time to connect.",
    allowedVariables: ["contactName", "serviceName", "companyName"],
  },
  {
    key: "QUOTATION_SENT",
    channel: CommunicationChannel.WHATSAPP,
    title: "Quotation Delivery",
    body: "Hello {{contactName}}, as discussed, quotation {{quotationNumber}} for {{serviceName}} is ready. The professional fees are {{amount}} and the quotation is valid until {{validUntil}}. Please review the proposal and let us know if you need any clarification.",
    allowedVariables: ["contactName", "quotationNumber", "serviceName", "amount", "validUntil", "companyName"],
  },
  {
    key: "PAYMENT_REMINDER",
    channel: CommunicationChannel.WHATSAPP,
    title: "Invoice Payment Reminder",
    body: "Hello {{contactName}}, this is a friendly reminder that an outstanding amount of {{outstandingAmount}} against invoice {{invoiceNumber}} was due on {{dueDate}}. Please share an update when convenient. Bank / UPI details are available on the invoice.",
    allowedVariables: ["contactName", "outstandingAmount", "invoiceNumber", "dueDate", "companyName"],
  },
  {
    key: "CHANGE_REQUEST_APPROVAL",
    channel: CommunicationChannel.WHATSAPP,
    title: "Change Request Approval",
    body: "Hello {{contactName}}, the additional scope request '{{changeRequestTitle}}' will add {{additionalAmount}} and approximately {{additionalDays}} working days to {{projectName}}. Please review supplementary quotation {{quotationNumber}} so we can initiate the work.",
    allowedVariables: ["contactName", "changeRequestTitle", "additionalAmount", "additionalDays", "projectName", "quotationNumber"],
  },
  {
    key: "ONBOARDING_WELCOME",
    channel: CommunicationChannel.WHATSAPP,
    title: "Client Onboarding Welcome",
    body: "Welcome to Evolix Studio, {{contactName}}! We are thrilled to partner with {{companyName}} on {{projectName}}. Your project onboarding has been initiated. Our lead consultant will guide you through the next steps.",
    allowedVariables: ["contactName", "companyName", "projectName"],
  },
  {
    key: "PROJECT_HANDOVER",
    channel: CommunicationChannel.WHATSAPP,
    title: "Project Handover & Delivery",
    body: "Hello {{contactName}}, we are pleased to inform you that {{projectName}} has been completed and deployed! All project deliverables and access credentials have been prepared. Thank you for partnering with Evolix Studio.",
    allowedVariables: ["contactName", "projectName", "companyName"],
  },
  {
    key: "TESTIMONIAL_REQUEST",
    channel: CommunicationChannel.WHATSAPP,
    title: "Client Testimonial & Review",
    body: "Hello {{contactName}}, it was a pleasure delivering {{projectName}} for {{companyName}}! We would greatly appreciate a brief 1-2 sentence review of your experience working with Evolix Studio.",
    allowedVariables: ["contactName", "projectName", "companyName"],
  },
];

export async function ensureDefaultMessageTemplates() {
  for (const tpl of DEFAULT_TEMPLATES) {
    const existing = await prisma.messageTemplate.findUnique({
      where: { key: tpl.key },
    });
    if (!existing) {
      await prisma.messageTemplate.create({
        data: {
          key: tpl.key,
          channel: tpl.channel,
          title: tpl.title,
          body: tpl.body,
          allowedVariables: tpl.allowedVariables,
          isActive: true,
        },
      });
    }
  }
}

export function interpolateTemplate(templateBody: string, variables: Record<string, string | number | undefined | null>): string {
  let result = templateBody;
  for (const [key, val] of Object.entries(variables)) {
    const placeholder = new RegExp(`{{\\s*${key}\\s*}}`, "g");
    result = result.replace(placeholder, val !== undefined && val !== null ? String(val) : "");
  }
  return result;
}

export function normalizePhoneNumber(phone: string): string {
  let cleaned = phone.replace(/[^0-9+]/g, "");
  if (cleaned.startsWith("+")) {
    cleaned = cleaned.substring(1);
  }
  // Default to India 91 if 10 digits
  if (cleaned.length === 10) {
    cleaned = "91" + cleaned;
  }
  return cleaned;
}

export function generateWhatsAppUrl(phone: string, text: string): string {
  const normalizedPhone = normalizePhoneNumber(phone);
  const encodedText = encodeURIComponent(text);
  return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
}

export interface PrepareCommunicationParams {
  templateKey?: string;
  customBody?: string;
  channel?: CommunicationChannel;
  clientId?: string;
  leadId?: string;
  projectId?: string;
  opportunityId?: string;
  recipientName: string;
  recipientPhone?: string;
  recipientEmail?: string;
  variables?: Record<string, string | number | undefined | null>;
  preparedById: string;
}

async function resolveCommunicationActor(userId?: string): Promise<AuthUser> {
  if (!userId) throw AppError.unauthorized("An authenticated communication actor is required.");
  const actor = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, isActive: true, avatarUrl: true } });
  if (!actor?.isActive) throw AppError.unauthorized("An active communication actor is required.");
  return actor;
}

async function authorizeCommunicationRecipient(actor: AuthUser, recipient: {
  recipientPhone?: string | null; clientId?: string | null; leadId?: string | null;
  projectId?: string | null; opportunityId?: string | null;
}) {
  await requireWhatsAppRecipientAccess(actor, {
    phone: recipient.recipientPhone || "", clientId: recipient.clientId || undefined,
    leadId: recipient.leadId || undefined, projectId: recipient.projectId || undefined,
    opportunityId: recipient.opportunityId || undefined,
  });
}

/** Email drafts do not use the WhatsApp phone rule, but linked CRM records retain their own access controls. */
async function authorizeEmailLinks(actor: AuthUser, recipient: {
  clientId?: string | null; leadId?: string | null; projectId?: string | null; opportunityId?: string | null;
}) {
  if (recipient.clientId) await requireClientAccess(actor.id, recipient.clientId, actor.role);
  if (recipient.projectId) {
    await requireProjectAccess(actor.id, recipient.projectId, actor.role);
    const project = await prisma.project.findUnique({ where: { id: recipient.projectId }, select: { clientId: true } });
    if (!project) throw AppError.notFound("Communication project not found.");
    if (recipient.clientId && project.clientId !== recipient.clientId) throw AppError.badRequest("The communication project must belong to its linked client.");
  }
  if (recipient.leadId) {
    const lead = await prisma.lead.findUnique({ where: { id: recipient.leadId }, select: { assignedToId: true } });
    if (!lead || actor.role === "INTERN" || (actor.role !== "CO_FOUNDER" && lead.assignedToId !== actor.id)) {
      throw AppError.forbidden("You cannot link this lead to a communication draft.");
    }
  }
  if (recipient.opportunityId) {
    const opportunity = await prisma.opportunity.findUnique({ where: { id: recipient.opportunityId }, select: { clientId: true, leadId: true, relatedProjectId: true, assignedToId: true, createdById: true } });
    if (!opportunity || actor.role === "INTERN" || (actor.role !== "CO_FOUNDER" && opportunity.assignedToId !== actor.id && opportunity.createdById !== actor.id)) {
      throw AppError.forbidden("You cannot link this opportunity to a communication draft.");
    }
    if (opportunity.clientId) {
      await requireClientAccess(actor.id, opportunity.clientId, actor.role);
    } else if (actor.role !== "CO_FOUNDER") {
      throw AppError.forbidden("Pre-conversion lead opportunities require Co-Founder access.");
    }
    if ((recipient.clientId && opportunity.clientId !== recipient.clientId) ||
        (recipient.leadId && opportunity.leadId !== recipient.leadId) ||
        (recipient.projectId && opportunity.relatedProjectId && opportunity.relatedProjectId !== recipient.projectId)) {
      throw AppError.badRequest("The communication opportunity must match its linked client and project.");
    }
  }
}

export async function prepareCommunication(params: PrepareCommunicationParams) {
  const actor = await resolveCommunicationActor(params.preparedById);
  params = { ...communicationPrepareSchema.parse(params), preparedById: actor.id };
  if (params.channel === CommunicationChannel.WHATSAPP) await authorizeCommunicationRecipient(actor, params);
  else await authorizeEmailLinks(actor, params);
  let renderedBody = params.customBody || "";
  let templateId: string | undefined;

  if (params.templateKey) {
    await ensureDefaultMessageTemplates();
    const template = await prisma.messageTemplate.findUnique({
      where: { key: params.templateKey },
    });
    if (template) {
      templateId = template.id;
      renderedBody = interpolateTemplate(template.body, params.variables || {});
    }
  }

  const log = await prisma.communicationLog.create({
    data: {
      templateId,
      clientId: params.clientId,
      leadId: params.leadId,
      projectId: params.projectId,
      opportunityId: params.opportunityId,
      channel: params.channel || CommunicationChannel.WHATSAPP,
      recipientName: params.recipientName,
      recipientPhone: params.recipientPhone,
      recipientEmail: params.recipientEmail,
      renderedBody,
      status: CommunicationStatus.PREPARED,
      preparedById: params.preparedById,
      preparedAt: new Date(),
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: params.preparedById,
      action: ActivityAction.COMMUNICATION_PREPARED,
      entityType: EntityType.COMMUNICATION,
      entityId: log.id,
      metadata: {
        channel: log.channel,
        recipientName: log.recipientName,
        recipientPhone: log.recipientPhone,
        templateKey: params.templateKey,
      },
    },
  });

  const waUrl = params.recipientPhone ? generateWhatsAppUrl(params.recipientPhone, renderedBody) : null;

  return {
    communication: log,
    renderedBody,
    whatsAppUrl: waUrl,
  };
}

export async function markCommunicationSent(id: string, userId: string) {
  const actor = await resolveCommunicationActor(userId);
  const existing = await prisma.communicationLog.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Communication log not found.");
  if (actor.role !== "CO_FOUNDER" && existing.preparedById !== actor.id) throw AppError.forbidden("You cannot change another user's communication record.");
  if (existing.channel === CommunicationChannel.WHATSAPP) await authorizeCommunicationRecipient(actor, existing);
  else await authorizeEmailLinks(actor, existing);
  return withSequenceRetry(() => prisma.$transaction(async (tx) => {
    const changed = await tx.communicationLog.updateMany({
      where: { id, status: CommunicationStatus.PREPARED, direction: "OUTBOUND", providerMessageId: null, attempts: { none: {} } },
      data: { status: CommunicationStatus.SENT_MANUAL, sentAt: new Date() },
    });
    if (!changed.count) throw AppError.conflict("Only an unsent manual draft can be confirmed. Provider delivery history requires reconciliation.");
    const comm = await tx.communicationLog.findUniqueOrThrow({ where: { id } });
    await tx.activityLog.create({
    data: {
      userId,
      action: ActivityAction.COMMUNICATION_SENT,
      entityType: EntityType.COMMUNICATION,
      entityId: id,
      metadata: {
        recipientName: comm.recipientName,
        sentAt: comm.sentAt,
      },
    },
    });
    return comm;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
}

export async function listMessageTemplates() {
  await ensureDefaultMessageTemplates();
  return prisma.messageTemplate.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
  });
}

import { evolutionGoService } from "./evolution-go.service";
import { WhatsAppPlatformService } from "./whatsapp";

export async function getWhatsAppGatewayStatus(instanceName?: string) {
  if (instanceName) {
    return evolutionGoService.getInstanceStatus(instanceName);
  }
  const status = await WhatsAppPlatformService.getConnectionStatus();
  return {
    success: status.connected,
    connected: status.connected,
    state: status.connected ? "open" : "close",
    senderNumber: status.senderNumber,
    statusText: status.statusText,
    provider: status.provider,
  };
}

export interface SendCommunicationDirectParams {
  communicationId?: string;
  prepareParams?: PrepareCommunicationParams;
  userId?: string;
  instanceName?: string;
}

export async function sendCommunicationDirect(params: SendCommunicationDirectParams) {
  const actor = await resolveCommunicationActor(params.userId || params.prepareParams?.preparedById);
  const parsed = communicationSendSchema.parse(params);
  if (params.prepareParams && params.prepareParams.preparedById !== actor.id) {
    throw AppError.forbidden("The message preparer must match the authenticated actor.");
  }
  let recipient;
  let message: string | undefined;
  if (parsed.communicationId) {
    const communication = await prisma.communicationLog.findUnique({ where: { id: parsed.communicationId } });
    if (!communication) throw AppError.notFound("Communication log not found.");
    if (actor.role !== "CO_FOUNDER" && communication.preparedById !== actor.id) {
      throw AppError.forbidden("You cannot dispatch another user's communication record.");
    }
    if (communication.channel !== CommunicationChannel.WHATSAPP) throw AppError.badRequest("Direct delivery supports WhatsApp only; email preparation remains available.");
    recipient = communication;
    message = communication.renderedBody;
  } else {
    const preparation = parsed.prepareParams!;
    if (preparation.channel !== CommunicationChannel.WHATSAPP) throw AppError.badRequest("Direct delivery supports WhatsApp only; email preparation remains available.");
    recipient = preparation;
    message = preparation.customBody;
  }
  // Authorize the resolved recipient and every CRM association before either dispatch branch.
  await authorizeCommunicationRecipient(actor, recipient);
  const preparation = parsed.prepareParams;
  const input = whatsAppMessageSchema.parse({
    phone: recipient.recipientPhone || "", message: preparation?.templateKey ? undefined : message,
    templateKey: preparation?.templateKey, variables: preparation?.variables,
    recipientName: recipient.recipientName, clientId: recipient.clientId || undefined,
    leadId: recipient.leadId || undefined, projectId: recipient.projectId || undefined,
    opportunityId: recipient.opportunityId || undefined,
  });
  const shared = {
    recipientPhone: input.phone, recipientName: input.recipientName, preparedById: actor.id,
    clientId: input.clientId, leadId: input.leadId, projectId: input.projectId, opportunityId: input.opportunityId,
    idempotencyKey: parsed.communicationId ? `legacy-communication:${parsed.communicationId}` : undefined,
    communicationLogId: parsed.communicationId,
  };
  const result = input.templateKey
    ? await WhatsAppPlatformService.sendTemplate({ ...shared, templateName: input.templateKey, variables: input.variables || {} })
    : await WhatsAppPlatformService.sendMessage({ ...shared, message: input.message! });
  return {
    success: result.success,
    messageId: result.providerMessageId || result.messageId,
    attemptId: result.messageId,
    status: result.status,
    error: result.error,
    data: { id: result.communicationLogId, messageId: result.providerMessageId },
  };
}

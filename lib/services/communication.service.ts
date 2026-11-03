import { prisma } from "@/lib/prisma";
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

export async function prepareCommunication(params: PrepareCommunicationParams) {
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
  const comm = await prisma.communicationLog.update({
    where: { id },
    data: {
      status: CommunicationStatus.SENT_MANUAL,
      sentAt: new Date(),
    },
  });

  await prisma.activityLog.create({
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
  let communication = null;
  let textToSend = "";
  let phone = "";
  let recipientName = "Contact";
  let actorId = params.userId || "";

  if (params.communicationId) {
    communication = await prisma.communicationLog.findUnique({
      where: { id: params.communicationId }
    });
    if (!communication) throw new Error("Communication log not found");
    textToSend = communication.renderedBody;
    phone = communication.recipientPhone || "";
    recipientName = communication.recipientName;
    actorId = actorId || communication.preparedById;
  } else if (params.prepareParams) {
    phone = params.prepareParams.recipientPhone || "";
    recipientName = params.prepareParams.recipientName || "Contact";
    actorId = actorId || params.prepareParams.preparedById;

    if (params.prepareParams.templateKey) {
      const templateRes = await WhatsAppPlatformService.sendTemplate({
        recipientPhone: phone,
        templateName: params.prepareParams.templateKey,
        variables: params.prepareParams.variables || {},
        recipientName,
        clientId: params.prepareParams.clientId,
        leadId: params.prepareParams.leadId,
        projectId: params.prepareParams.projectId,
        opportunityId: params.prepareParams.opportunityId,
        preparedById: actorId,
      });

      return {
        success: templateRes.success,
        messageId: templateRes.providerMessageId || templateRes.messageId,
        error: templateRes.error,
        data: { id: templateRes.communicationLogId, messageId: templateRes.providerMessageId },
      };
    } else {
      textToSend = params.prepareParams.customBody || "";
    }
  } else {
    throw new Error("Must provide either communicationId or prepareParams");
  }

  if (!phone) {
    throw new Error("Recipient phone number is missing");
  }

  const sendResult = await WhatsAppPlatformService.sendMessage({
    recipientPhone: phone,
    message: textToSend,
    recipientName,
    preparedById: actorId,
    clientId: params.prepareParams?.clientId || communication?.clientId || undefined,
    leadId: params.prepareParams?.leadId || communication?.leadId || undefined,
    projectId: params.prepareParams?.projectId || communication?.projectId || undefined,
    opportunityId: params.prepareParams?.opportunityId || communication?.opportunityId || undefined,
  });

  return {
    success: sendResult.success,
    messageId: sendResult.providerMessageId || sendResult.messageId,
    error: sendResult.error,
    data: { id: sendResult.communicationLogId, messageId: sendResult.providerMessageId },
  };
}

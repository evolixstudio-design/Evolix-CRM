/**
 * Central WhatsApp Automation Orchestrator for Evolix-CRM
 */

import { prisma } from "@/lib/prisma";
import { evolutionGoService, EVOLIX_OFFICIAL_WHATSAPP } from "@/lib/services/evolution-go.service";
import {
  prepareCommunication,
  sendCommunicationDirect,
  interpolateTemplate,
  DEFAULT_TEMPLATES,
  normalizePhoneNumber,
} from "@/lib/services/communication.service";
import { CommunicationStatus } from "@prisma/client";
import fs from "fs";
import path from "path";

export interface WhatsAppAutomationSettings {
  leadAutoAck: boolean;
  overdueInvoiceReminders: boolean;
  quotationAutoSend: boolean;
  meetingAlerts: boolean;
  onboardingWelcome: boolean;
  projectHandover: boolean;
  senderPhone: string;
}

const CONFIG_FILE = path.join(process.cwd(), ".whatsapp_config.json");

function loadSettingsFromDisk(): WhatsAppAutomationSettings {
  const defaults: WhatsAppAutomationSettings = {
    leadAutoAck: true,
    overdueInvoiceReminders: true,
    quotationAutoSend: true,
    meetingAlerts: true,
    onboardingWelcome: true,
    projectHandover: true,
    senderPhone: process.env.EVOLUTION_GO_SENDER_NUMBER || EVOLIX_OFFICIAL_WHATSAPP,
  };

  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return { ...defaults, ...parsed };
    }
  } catch (err) {
    console.warn("[WhatsApp Automation] Could not read .whatsapp_config.json:", err);
  }

  return defaults;
}

function saveSettingsToDisk(settings: WhatsAppAutomationSettings) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2), "utf-8");
  } catch (err) {
    console.warn("[WhatsApp Automation] Could not save .whatsapp_config.json:", err);
  }
}

// Runtime settings initialized from disk
let runtimeSettings: WhatsAppAutomationSettings = loadSettingsFromDisk();
evolutionGoService.setSenderNumber(runtimeSettings.senderPhone);

export function getAutomationSettings(): WhatsAppAutomationSettings {
  runtimeSettings = loadSettingsFromDisk();
  evolutionGoService.setSenderNumber(runtimeSettings.senderPhone);
  return { ...runtimeSettings };
}

export function updateAutomationSettings(partial: Partial<WhatsAppAutomationSettings>): WhatsAppAutomationSettings {
  const current = loadSettingsFromDisk();
  
  if (partial.senderPhone) {
    partial.senderPhone = normalizePhoneNumber(partial.senderPhone);
    evolutionGoService.setSenderNumber(partial.senderPhone);
  }

  runtimeSettings = {
    ...current,
    ...partial,
  };

  saveSettingsToDisk(runtimeSettings);
  return { ...runtimeSettings };
}

/**
 * 1. Automatic Lead Acknowledgement Trigger
 * Fires when a new lead enters the CRM with a phone number.
 */
export async function triggerLeadAcknowledgement(params: {
  leadId: string;
  name: string;
  phone: string;
  service?: string | null;
  companyName?: string | null;
  createdById: string;
}) {
  if (!runtimeSettings.leadAutoAck) {
    return { skipped: true, reason: "Lead auto-acknowledgement disabled in settings" };
  }

  if (!params.phone?.trim()) {
    return { skipped: true, reason: "No phone number available" };
  }

  try {
    const result = await sendCommunicationDirect({
      userId: params.createdById,
      prepareParams: {
        templateKey: "LEAD_ACKNOWLEDGEMENT",
        leadId: params.leadId,
        recipientName: params.name,
        recipientPhone: params.phone,
        variables: {
          contactName: params.name,
          serviceName: params.service || "our digital & design services",
          companyName: params.companyName || params.name,
        },
        preparedById: params.createdById,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending lead acknowledgement:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 2a. Instant Invoice Delivery Trigger
 * Dispatched when an invoice is created or marked as SENT.
 */
export async function triggerInvoiceSent(params: {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  clientPhone: string;
  amount: number | string;
  dueDate: string;
  companyName?: string | null;
  projectName?: string | null;
  clientId?: string;
  userId: string;
}) {
  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No client phone number available" };
  }

  try {
    const formattedAmount = typeof params.amount === "number" ? `₹${params.amount.toLocaleString("en-IN")}` : params.amount;

    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        templateKey: "INVOICE_SENT",
        clientId: params.clientId,
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        variables: {
          contactName: params.clientName,
          invoiceNumber: params.invoiceNumber,
          totalAmount: formattedAmount,
          dueDate: params.dueDate,
          companyName: params.companyName || params.clientName,
          projectName: params.projectName || "Services",
        },
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending invoice delivery:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 2b. Automated Overdue Invoice Payment Reminder Trigger
 * Executed during daily cron for invoices past due.
 */
export async function triggerOverduePaymentReminder(params: {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  clientPhone: string;
  amount: number | string;
  dueDate: string;
  companyName?: string | null;
  userId: string;
}) {
  if (!runtimeSettings.overdueInvoiceReminders) {
    return { skipped: true, reason: "Overdue payment reminders disabled in settings" };
  }

  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No client phone number available" };
  }

  try {
    const formattedAmount = typeof params.amount === "number" ? `₹${params.amount.toLocaleString("en-IN")}` : params.amount;

    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        templateKey: "PAYMENT_REMINDER",
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        variables: {
          contactName: params.clientName,
          outstandingAmount: formattedAmount,
          invoiceNumber: params.invoiceNumber,
          dueDate: params.dueDate,
          companyName: params.companyName || params.clientName,
        },
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending overdue payment reminder:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 3. Automated Quotation Delivery Trigger
 * Sent when a quotation is finalized / sent.
 */
export async function triggerQuotationSent(params: {
  quotationId: string;
  quotationNumber: string;
  clientName: string;
  clientPhone: string;
  amount: number | string;
  serviceName: string;
  validUntil: string;
  companyName?: string | null;
  clientId?: string;
  leadId?: string;
  userId: string;
}) {
  if (!runtimeSettings.quotationAutoSend) {
    return { skipped: true, reason: "Quotation auto-send disabled in settings" };
  }

  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No recipient phone number" };
  }

  try {
    const formattedAmount = typeof params.amount === "number" ? `₹${params.amount.toLocaleString("en-IN")}` : params.amount;

    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        templateKey: "QUOTATION_SENT",
        clientId: params.clientId,
        leadId: params.leadId,
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        variables: {
          contactName: params.clientName,
          quotationNumber: params.quotationNumber,
          serviceName: params.serviceName,
          amount: formattedAmount,
          validUntil: params.validUntil,
          companyName: params.companyName || params.clientName,
        },
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending quotation notification:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 4. Automated Meeting Confirmation Trigger
 * Sent when a discovery or client meeting is booked.
 */
export async function triggerMeetingConfirmation(params: {
  meetingId: string;
  title: string;
  clientName: string;
  clientPhone: string;
  meetingDate: string;
  startTime: string;
  meetingLink?: string | null;
  type: string;
  userId: string;
  leadId?: string;
  clientId?: string;
}) {
  if (!runtimeSettings.meetingAlerts) {
    return { skipped: true, reason: "Meeting alerts disabled in settings" };
  }

  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No recipient phone number" };
  }

  try {
    const meetingMessage = `Hello ${params.clientName}, your meeting with Evolix Studio is confirmed!\n\n📅 Date: ${params.meetingDate}\n⏰ Time: ${params.startTime}\n📌 Topic: ${params.title}${
      params.meetingLink ? `\n🔗 Link: ${params.meetingLink}` : ""
    }\n\nLooking forward to connecting!`;

    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        customBody: meetingMessage,
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        leadId: params.leadId,
        clientId: params.clientId,
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending meeting alert:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 5. Automated Onboarding Welcome Trigger
 */
export async function triggerOnboardingWelcome(params: {
  clientId: string;
  clientName: string;
  clientPhone: string;
  companyName?: string | null;
  projectName: string;
  userId: string;
}) {
  if (!runtimeSettings.onboardingWelcome) {
    return { skipped: true, reason: "Onboarding welcome disabled in settings" };
  }

  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No client phone number" };
  }

  try {
    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        templateKey: "ONBOARDING_WELCOME",
        clientId: params.clientId,
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        variables: {
          contactName: params.clientName,
          companyName: params.companyName || params.clientName,
          projectName: params.projectName,
        },
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending onboarding welcome:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 6. Automated Project Handover & Testimonial Trigger
 */
export async function triggerProjectHandover(params: {
  projectId: string;
  projectName: string;
  clientName: string;
  clientPhone: string;
  companyName?: string | null;
  userId: string;
}) {
  if (!runtimeSettings.projectHandover) {
    return { skipped: true, reason: "Project handover automated messages disabled in settings" };
  }

  if (!params.clientPhone?.trim()) {
    return { skipped: true, reason: "No client phone number" };
  }

  try {
    const result = await sendCommunicationDirect({
      userId: params.userId,
      prepareParams: {
        templateKey: "PROJECT_HANDOVER",
        projectId: params.projectId,
        recipientName: params.clientName,
        recipientPhone: params.clientPhone,
        variables: {
          contactName: params.clientName,
          companyName: params.companyName || params.clientName,
          projectName: params.projectName,
        },
        preparedById: params.userId,
      },
    });

    return result;
  } catch (err: any) {
    console.error("[WhatsApp Automation] Error sending project handover message:", err.message);
    return { success: false, error: err.message };
  }
}

import { WhatsAppPlatformService } from "./whatsapp";

/**
 * Get comprehensive analytics and stats for WhatsApp automation hub
 */
export async function getWhatsAppAutomationOverview() {
  const connectionStatus = await WhatsAppPlatformService.getConnectionStatus();
  const config = await WhatsAppPlatformService.getConfigDTO();

  const indiaDate = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const startOfDay = new Date(`${indiaDate}T00:00:00+05:30`);
  const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60_000);

  const [totalLogs, sentToday, recentLogs] = await Promise.all([
    prisma.communicationLog.count({
      where: { channel: "WHATSAPP" },
    }),
    prisma.communicationLog.count({
      where: {
        channel: "WHATSAPP",
        direction: "OUTBOUND",
        sentAt: { gte: startOfDay, lt: endOfDay },
        status: { in: [CommunicationStatus.SENT_MANUAL, CommunicationStatus.SENT, CommunicationStatus.DELIVERED, CommunicationStatus.READ] },
      },
    }),
    prisma.communicationLog.findMany({
      where: { channel: "WHATSAPP" },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        template: { select: { title: true, key: true } },
        preparedBy: { select: { name: true, email: true } },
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
  ]);

  return {
    senderPhone: config.senderPhoneNumber,
    isConfigured: connectionStatus.connected || config.hasAccessToken || config.hasGatewayApiKey,
    provider: connectionStatus.provider,
    statusText: connectionStatus.statusText,
    connected: connectionStatus.connected,
    isLiveSendingEnabled: config.isLiveSendingEnabled,
    settings: config.automationRules,
    config,
    stats: {
      totalMessagesLogged: totalLogs,
      messagesSentToday: sentToday,
    },
    recentLogs,
    templates: DEFAULT_TEMPLATES,
  };
}

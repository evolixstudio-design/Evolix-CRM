import { prisma } from "@/lib/prisma";
import {
  WhatsAppProviderType,
  WhatsAppDeliveryStatus,
  WhatsAppConsentStatus,
  CommunicationStatus,
  CommunicationChannel,
  ActivityAction,
  EntityType,
} from "@prisma/client";
import { IWhatsAppProvider } from "./provider.interface";
import { MetaCloudWhatsAppProvider } from "./meta-cloud.provider";
import { WebotAppWhatsAppProvider } from "./webotapp.provider";
import { MockSandboxWhatsAppProvider } from "./mock-sandbox.provider";
import { WhatsAppConsentService } from "./consent.service";
import { normalizeWhatsAppNumber } from "./phone.utils";
import {
  SendWhatsAppMessageParams,
  SendWhatsAppTemplateParams,
  SendWhatsAppResult,
  WhatsAppConnectionStatus,
  WhatsAppConfigDTO,
} from "./types";
import crypto from "crypto";

export class WhatsAppPlatformService {
  private static cachedProvider: { type: WhatsAppProviderType; instance: IWhatsAppProvider } | null = null;

  /**
   * Resolve active provider from database configuration or environment fallback
   */
  public static async getActiveProvider(): Promise<IWhatsAppProvider> {
    let providerType: WhatsAppProviderType = WhatsAppProviderType.META_CLOUD_API;

    // 1. Check DB Config
    try {
      const config = await prisma.whatsAppConfig.findFirst({
        orderBy: { updatedAt: "desc" },
      });
      if (config?.provider) {
        providerType = config.provider;
      } else if (process.env.WHATSAPP_PROVIDER) {
        providerType = process.env.WHATSAPP_PROVIDER as WhatsAppProviderType;
      }
    } catch {
      if (process.env.WHATSAPP_PROVIDER) {
        providerType = process.env.WHATSAPP_PROVIDER as WhatsAppProviderType;
      }
    }

    // Return cached instance if matching
    if (this.cachedProvider && this.cachedProvider.type === providerType) {
      return this.cachedProvider.instance;
    }

    let instance: IWhatsAppProvider;
    switch (providerType) {
      case WhatsAppProviderType.WEBOTAPP_GATEWAY:
        instance = new WebotAppWhatsAppProvider();
        break;
      case WhatsAppProviderType.MOCK_SANDBOX:
        instance = new MockSandboxWhatsAppProvider();
        break;
      case WhatsAppProviderType.META_CLOUD_API:
      default:
        instance = new MetaCloudWhatsAppProvider();
        break;
    }

    this.cachedProvider = { type: providerType, instance };
    return instance;
  }

  /**
   * Invalidate provider cache (called when founder updates configuration)
   */
  public static clearProviderCache() {
    this.cachedProvider = null;
  }

  /**
   * Send a direct text message with consent validation and idempotency
   */
  public static async sendMessage(params: SendWhatsAppMessageParams): Promise<SendWhatsAppResult> {
    const { valid, normalized, e164Formatted, error: phoneErr } = normalizeWhatsAppNumber(params.recipientPhone);
    if (!valid) {
      return {
        success: false,
        provider: WhatsAppProviderType.META_CLOUD_API,
        status: WhatsAppDeliveryStatus.FAILED,
        recipientPhone: params.recipientPhone,
        error: phoneErr || "Invalid recipient phone number",
      };
    }

    // 1. Consent Enforcement
    const consent = await WhatsAppConsentService.checkConsent(normalized, false);
    if (!consent.allowed) {
      return {
        success: false,
        provider: WhatsAppProviderType.META_CLOUD_API,
        status: WhatsAppDeliveryStatus.FAILED,
        recipientPhone: normalized,
        error: `Message blocked by Consent Engine: ${consent.reason}`,
      };
    }

    // 2. Idempotency Check
    const idempotencyKey = params.idempotencyKey || `msg_${normalized}_${crypto.createHash("md5").update(params.message).digest("hex")}_${Date.now()}`;
    const existingAttempt = await prisma.whatsAppMessageAttempt.findUnique({
      where: { idempotencyKey },
    });

    if (existingAttempt) {
      return {
        success: existingAttempt.status !== WhatsAppDeliveryStatus.FAILED,
        messageId: existingAttempt.id,
        providerMessageId: existingAttempt.providerMessageId || undefined,
        provider: existingAttempt.provider,
        status: existingAttempt.status,
        communicationLogId: existingAttempt.communicationLogId || undefined,
        recipientPhone: normalized,
        error: existingAttempt.lastError || undefined,
      };
    }

    const provider = await this.getActiveProvider();

    // 3. Create CommunicationLog & Message Attempt
    const commLog = await prisma.communicationLog.create({
      data: {
        channel: CommunicationChannel.WHATSAPP,
        recipientName: params.recipientName || `Contact (+${normalized})`,
        recipientPhone: e164Formatted,
        renderedBody: params.message,
        status: CommunicationStatus.PREPARED,
        direction: "OUTBOUND",
        preparedById: params.preparedById,
        clientId: params.clientId,
        leadId: params.leadId,
        projectId: params.projectId,
        opportunityId: params.opportunityId,
      },
    });

    const attempt = await prisma.whatsAppMessageAttempt.create({
      data: {
        idempotencyKey,
        communicationLogId: commLog.id,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.PENDING,
        recipientPhone: normalized,
        direction: "OUTBOUND",
        messageBody: params.message,
      },
    });

    // 4. Dispatch via Provider
    const result = await provider.sendMessage({
      normalizedPhone: normalized,
      message: params.message,
      idempotencyKey,
    });

    if (result.success && result.providerMessageId) {
      await prisma.$transaction([
        prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: {
            status: WhatsAppDeliveryStatus.SENT,
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
          },
        }),
        prisma.communicationLog.update({
          where: { id: commLog.id },
          data: {
            status: CommunicationStatus.SENT,
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
          },
        }),
        prisma.activityLog.create({
          data: {
            userId: params.preparedById,
            action: ActivityAction.COMMUNICATION_SENT,
            entityType: EntityType.COMMUNICATION,
            entityId: commLog.id,
            metadata: {
              provider: provider.name,
              providerMessageId: result.providerMessageId,
              recipientPhone: e164Formatted,
            },
          },
        }),
      ]);

      return {
        success: true,
        messageId: attempt.id,
        providerMessageId: result.providerMessageId,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.SENT,
        communicationLogId: commLog.id,
        recipientPhone: normalized,
      };
    } else {
      await prisma.$transaction([
        prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: {
            status: WhatsAppDeliveryStatus.FAILED,
            lastError: result.error || "Provider transmission rejected",
          },
        }),
        prisma.communicationLog.update({
          where: { id: commLog.id },
          data: {
            status: CommunicationStatus.FAILED,
            errorMessage: result.error || "Provider transmission rejected",
          },
        }),
      ]);

      return {
        success: false,
        messageId: attempt.id,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.FAILED,
        communicationLogId: commLog.id,
        recipientPhone: normalized,
        error: result.error || "Failed to dispatch message via provider.",
        errorCode: result.errorCode,
      };
    }
  }

  /**
   * Send an approved template message with parameters
   */
  public static async sendTemplate(params: SendWhatsAppTemplateParams): Promise<SendWhatsAppResult> {
    const { valid, normalized, e164Formatted } = normalizeWhatsAppNumber(params.recipientPhone);
    if (!valid) {
      return {
        success: false,
        provider: WhatsAppProviderType.META_CLOUD_API,
        status: WhatsAppDeliveryStatus.FAILED,
        recipientPhone: params.recipientPhone,
        error: "Invalid recipient phone number format.",
      };
    }

    // 1. Consent Enforcement
    const consent = await WhatsAppConsentService.checkConsent(normalized, false);
    if (!consent.allowed) {
      return {
        success: false,
        provider: WhatsAppProviderType.META_CLOUD_API,
        status: WhatsAppDeliveryStatus.FAILED,
        recipientPhone: normalized,
        error: `Template message blocked by Consent Engine: ${consent.reason}`,
      };
    }

    // 2. Resolve Template Definition
    const template = await prisma.messageTemplate.findUnique({
      where: { key: params.templateName },
    });

    let renderedBody = "";
    if (template) {
      renderedBody = template.body;
      for (const [k, v] of Object.entries(params.variables)) {
        renderedBody = renderedBody.replace(new RegExp(`{{\\s*${k}\\s*}}`, "g"), String(v ?? ""));
      }
    } else {
      renderedBody = `[Template: ${params.templateName}] ${JSON.stringify(params.variables)}`;
    }

    // 3. Format parameters for Meta Cloud API
    const metaParams = Object.values(params.variables).map((val) => ({
      type: "text",
      text: String(val ?? ""),
    }));

    const idempotencyKey = params.idempotencyKey || `tpl_${normalized}_${params.templateName}_${Date.now()}`;
    const provider = await this.getActiveProvider();

    // 4. Create CommunicationLog & Message Attempt
    const commLog = await prisma.communicationLog.create({
      data: {
        channel: CommunicationChannel.WHATSAPP,
        recipientName: params.recipientName || `Contact (+${normalized})`,
        recipientPhone: e164Formatted,
        renderedBody,
        status: CommunicationStatus.PREPARED,
        direction: "OUTBOUND",
        preparedById: params.preparedById,
        templateId: template?.id,
        clientId: params.clientId,
        leadId: params.leadId,
        projectId: params.projectId,
        opportunityId: params.opportunityId,
      },
    });

    const attempt = await prisma.whatsAppMessageAttempt.create({
      data: {
        idempotencyKey,
        communicationLogId: commLog.id,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.PENDING,
        recipientPhone: normalized,
        direction: "OUTBOUND",
        messageBody: renderedBody,
        templateName: params.templateName,
      },
    });

    // 5. Dispatch
    const result = await provider.sendTemplate({
      normalizedPhone: normalized,
      templateName: params.templateName,
      languageCode: params.languageCode || "en",
      parameters: metaParams,
      idempotencyKey,
    });

    if (result.success && result.providerMessageId) {
      await prisma.$transaction([
        prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: {
            status: WhatsAppDeliveryStatus.SENT,
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
          },
        }),
        prisma.communicationLog.update({
          where: { id: commLog.id },
          data: {
            status: CommunicationStatus.SENT,
            providerMessageId: result.providerMessageId,
            sentAt: new Date(),
          },
        }),
      ]);

      return {
        success: true,
        messageId: attempt.id,
        providerMessageId: result.providerMessageId,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.SENT,
        communicationLogId: commLog.id,
        recipientPhone: normalized,
      };
    } else {
      await prisma.$transaction([
        prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: {
            status: WhatsAppDeliveryStatus.FAILED,
            lastError: result.error || "Template dispatch rejected",
          },
        }),
        prisma.communicationLog.update({
          where: { id: commLog.id },
          data: {
            status: CommunicationStatus.FAILED,
            errorMessage: result.error || "Template dispatch rejected",
          },
        }),
      ]);

      return {
        success: false,
        messageId: attempt.id,
        provider: provider.name,
        status: WhatsAppDeliveryStatus.FAILED,
        communicationLogId: commLog.id,
        recipientPhone: normalized,
        error: result.error || "Failed to dispatch template via provider.",
        errorCode: result.errorCode,
      };
    }
  }

  /**
   * Process incoming webhook events with signature verification and replay protection
   */
  public static async processWebhook(rawBody: string, signatureHeader?: string | null): Promise<{
    processedCount: number;
    ignoredCount: number;
    events: any[];
  }> {
    const provider = await this.getActiveProvider();

    // 1. Signature Verification
    const isSignatureValid = provider.verifyWebhookSignature(rawBody, signatureHeader);
    if (!isSignatureValid) {
      throw new Error("Invalid webhook signature (HMAC SHA-256 verification failed).");
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new Error("Malformed JSON in webhook request body.");
    }

    const events = provider.parseWebhookPayload(payload);
    let processedCount = 0;
    let ignoredCount = 0;

    for (const ev of events) {
      // 2. Replay Protection: Check if eventId already processed
      const existing = await prisma.whatsAppWebhookEvent.findUnique({
        where: { eventId: ev.eventId },
      });

      if (existing) {
        ignoredCount++;
        continue;
      }

      // Record Event
      await prisma.whatsAppWebhookEvent.create({
        data: {
          eventId: ev.eventId,
          eventType: ev.eventType,
          provider: ev.provider,
          payload: ev.rawPayload,
          status: "PROCESSED",
        },
      });

      // 3. Process Status Updates
      if (ev.providerMessageId && ev.status) {
        const attempt = await prisma.whatsAppMessageAttempt.findUnique({
          where: { providerMessageId: ev.providerMessageId },
        });

        if (attempt) {
          const updateData: any = { status: ev.status };
          const commUpdate: any = {};

          if (ev.status === WhatsAppDeliveryStatus.DELIVERED) {
            updateData.deliveredAt = ev.timestamp || new Date();
            commUpdate.deliveredAt = ev.timestamp || new Date();
            commUpdate.status = CommunicationStatus.DELIVERED;
          } else if (ev.status === WhatsAppDeliveryStatus.READ) {
            updateData.readAt = ev.timestamp || new Date();
            commUpdate.readAt = ev.timestamp || new Date();
            commUpdate.status = CommunicationStatus.READ;
          } else if (ev.status === WhatsAppDeliveryStatus.FAILED) {
            updateData.lastError = ev.error || "Delivery failed";
            commUpdate.status = CommunicationStatus.FAILED;
            commUpdate.errorMessage = ev.error || "Delivery failed";
          }

          await prisma.whatsAppMessageAttempt.update({
            where: { id: attempt.id },
            data: updateData,
          });

          if (attempt.communicationLogId && Object.keys(commUpdate).length > 0) {
            await prisma.communicationLog.update({
              where: { id: attempt.communicationLogId },
              data: commUpdate,
            });
          }
        }
      }

      // 4. Process Inbound Messages
      if (ev.eventType === "message.inbound" && ev.recipientPhone && ev.inboundText) {
        const { normalized, e164Formatted } = normalizeWhatsAppNumber(ev.recipientPhone);

        // Check STOP/START keywords
        await WhatsAppConsentService.processInboundTextKeywords(normalized, ev.inboundText);

        // Link to Lead or Client by normalized phone digits
        const candidateLeads = await prisma.lead.findMany({
          where: { phone: { not: null } },
          select: { id: true, phone: true, assignedToId: true },
          take: 50,
          orderBy: { createdAt: "desc" },
        });

        const matchingLead = candidateLeads.find((l) => {
          if (!l.phone) return false;
          const { normalized: lNorm } = normalizeWhatsAppNumber(l.phone);
          return lNorm === normalized || lNorm.endsWith(normalized) || normalized.endsWith(lNorm);
        });

        let matchingClient = null;
        if (!matchingLead) {
          const candidateClients = await prisma.client.findMany({
            where: {
              OR: [{ phone: { not: null } }, { whatsapp: { not: null } }],
            },
            select: { id: true, phone: true, whatsapp: true, assignedToId: true },
            take: 50,
            orderBy: { createdAt: "desc" },
          });

          matchingClient = candidateClients.find((c) => {
            const raw = c.whatsapp || c.phone;
            if (!raw) return false;
            const { normalized: cNorm } = normalizeWhatsAppNumber(raw);
            return cNorm === normalized || cNorm.endsWith(normalized) || normalized.endsWith(cNorm);
          }) || null;
        }

        // System user fallback for inbound message preparer
        const fallbackUser = await prisma.user.findFirst({
          where: { isActive: true },
          select: { id: true },
        });

        if (fallbackUser) {
          await prisma.communicationLog.create({
            data: {
              channel: CommunicationChannel.WHATSAPP,
              recipientName: ev.senderName || `WhatsApp User (+${normalized})`,
              recipientPhone: e164Formatted,
              renderedBody: ev.inboundText,
              status: CommunicationStatus.DELIVERED,
              direction: "INBOUND",
              providerMessageId: ev.providerMessageId,
              preparedById: matchingLead?.assignedToId || matchingClient?.assignedToId || fallbackUser.id,
              leadId: matchingLead?.id,
              clientId: matchingClient?.id,
            },
          });
        }
      }

      processedCount++;
    }

    return { processedCount, ignoredCount, events };
  }

  /**
   * Inspect connection status of active WhatsApp provider
   */
  public static async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    const provider = await this.getActiveProvider();
    return provider.getConnectionStatus();
  }

  /**
   * Get sanitized configuration for founder administration (ZERO secrets disclosed)
   */
  public static async getConfigDTO(): Promise<WhatsAppConfigDTO> {
    const config = await prisma.whatsAppConfig.findFirst({
      orderBy: { updatedAt: "desc" },
    });

    const activeProvider = config?.provider || (process.env.WHATSAPP_PROVIDER as WhatsAppProviderType) || WhatsAppProviderType.META_CLOUD_API;
    const defaultRules = {
      leadAutoAck: true,
      overdueInvoiceReminders: true,
      quotationAutoSend: true,
      meetingAlerts: true,
      onboardingWelcome: true,
      projectHandover: true,
    };

    let rules = defaultRules;
    if (config?.automationRules && typeof config.automationRules === "object") {
      rules = { ...defaultRules, ...(config.automationRules as any) };
    }

    return {
      provider: activeProvider,
      senderPhoneNumber: config?.senderPhoneNumber || process.env.WHATSAPP_SENDER_NUMBER || "7566035253",
      senderPhoneId: config?.senderPhoneId || process.env.WHATSAPP_PHONE_NUMBER_ID || null,
      wabaId: config?.wabaId || process.env.WHATSAPP_WABA_ID || null,
      apiVersion: config?.apiVersion || process.env.WHATSAPP_API_VERSION || "v19.0",
      gatewayBaseUrl: config?.gatewayBaseUrl || process.env.WHATSAPP_GATEWAY_URL || null,
      webhookUrl: config?.webhookUrl || null,
      isLiveSendingEnabled: config?.isLiveSendingEnabled ?? (process.env.WHATSAPP_LIVE_ENABLED === "true"),
      automationRules: rules,
      hasAccessToken: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
      hasWebhookSecret: Boolean(process.env.WHATSAPP_APP_SECRET || config?.webhookSecretHash),
      hasGatewayApiKey: Boolean(process.env.WHATSAPP_GATEWAY_API_KEY),
    };
  }

  /**
   * Update configuration (Founder only)
   */
  public static async updateConfig(params: {
    provider?: WhatsAppProviderType;
    senderPhoneNumber?: string;
    senderPhoneId?: string;
    wabaId?: string;
    apiVersion?: string;
    gatewayBaseUrl?: string;
    webhookUrl?: string;
    isLiveSendingEnabled?: boolean;
    automationRules?: Record<string, boolean>;
    userId: string;
  }): Promise<WhatsAppConfigDTO> {
    const existing = await prisma.whatsAppConfig.findFirst({
      orderBy: { updatedAt: "desc" },
    });

    let normPhone = params.senderPhoneNumber;
    if (normPhone) {
      const { normalized } = normalizeWhatsAppNumber(normPhone);
      normPhone = normalized;
    }

    if (existing) {
      await prisma.whatsAppConfig.update({
        where: { id: existing.id },
        data: {
          provider: params.provider ?? existing.provider,
          senderPhoneNumber: normPhone ?? existing.senderPhoneNumber,
          senderPhoneId: params.senderPhoneId ?? existing.senderPhoneId,
          wabaId: params.wabaId ?? existing.wabaId,
          apiVersion: params.apiVersion ?? existing.apiVersion,
          gatewayBaseUrl: params.gatewayBaseUrl ?? existing.gatewayBaseUrl,
          webhookUrl: params.webhookUrl ?? existing.webhookUrl,
          isLiveSendingEnabled: params.isLiveSendingEnabled ?? existing.isLiveSendingEnabled,
          automationRules: params.automationRules ? (params.automationRules as any) : existing.automationRules,
          updatedById: params.userId,
          lastSyncAt: new Date(),
        },
      });
    } else {
      await prisma.whatsAppConfig.create({
        data: {
          provider: params.provider || WhatsAppProviderType.META_CLOUD_API,
          senderPhoneNumber: normPhone || "7566035253",
          senderPhoneId: params.senderPhoneId,
          wabaId: params.wabaId,
          apiVersion: params.apiVersion || "v19.0",
          gatewayBaseUrl: params.gatewayBaseUrl,
          webhookUrl: params.webhookUrl,
          isLiveSendingEnabled: params.isLiveSendingEnabled ?? false,
          automationRules: params.automationRules ? (params.automationRules as any) : undefined,
          updatedById: params.userId,
          lastSyncAt: new Date(),
        },
      });
    }

    this.clearProviderCache();
    return this.getConfigDTO();
  }
}

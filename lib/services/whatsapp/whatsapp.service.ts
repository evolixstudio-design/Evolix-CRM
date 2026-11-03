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
import { WhatsAppPricingService, MetaMessageCategory } from "./pricing";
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
   * Check if recipient is within the 24-hour Customer Service Window
   * (opened when customer sends an inbound message).
   */
  public static async getCustomerServiceWindowStatus(rawPhone: string): Promise<{
    inWindow: boolean;
    lastInboundAt: Date | null;
    expiresAt: Date | null;
    hoursRemaining: number;
  }> {
    const { valid, normalized } = normalizeWhatsAppNumber(rawPhone);
    if (!valid) {
      return { inWindow: false, lastInboundAt: null, expiresAt: null, hoursRemaining: 0 };
    }

    const lastInbound = await prisma.communicationLog.findFirst({
      where: {
        channel: CommunicationChannel.WHATSAPP,
        direction: "INBOUND",
        recipientPhone: { contains: normalized.slice(-10) },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!lastInbound) {
      return {
        inWindow: false,
        lastInboundAt: null,
        expiresAt: null,
        hoursRemaining: 0,
      };
    }

    const inboundTime = lastInbound.createdAt.getTime();
    const now = Date.now();
    const windowDurationMs = 24 * 60 * 60 * 1000;
    const expiresAt = new Date(inboundTime + windowDurationMs);
    const inWindow = now < expiresAt.getTime();
    const hoursRemaining = inWindow ? Math.max(0, Math.round(((expiresAt.getTime() - now) / (1000 * 60 * 60)) * 10) / 10) : 0;

    return {
      inWindow,
      lastInboundAt: lastInbound.createdAt,
      expiresAt,
      hoursRemaining,
    };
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

    const provider = await this.getActiveProvider();

    // 2. Meta Customer Service Window Enforcement (24-Hour Policy)
    if (provider.name === WhatsAppProviderType.META_CLOUD_API && !params.bypassWindowCheck) {
      const windowStatus = await this.getCustomerServiceWindowStatus(normalized);
      if (!windowStatus.inWindow) {
        return {
          success: false,
          provider: provider.name,
          status: WhatsAppDeliveryStatus.FAILED,
          recipientPhone: normalized,
          errorCode: 131047,
          error: "Meta Business Messaging Policy (Error 131047): More than 24 hours have passed since the customer's last inbound message. Free-form text messages are disallowed outside the customer-service window. Please use an approved WhatsApp template instead.",
        };
      }
    }

    // 3. Idempotency Check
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

    // 4. Create CommunicationLog & Message Attempt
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

    const costEstimate = WhatsAppPricingService.calculateCost({
      phone: normalized,
      category: "SERVICE",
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
        category: "SERVICE",
        costEstimate: costEstimate.costUsd,
        currency: "USD",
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

    let category: MetaMessageCategory = params.category || "UTILITY";
    const tplUpper = params.templateName.toUpperCase();
    if (!params.category) {
      if (tplUpper.includes("OTP") || tplUpper.includes("AUTH")) {
        category = "AUTHENTICATION";
      } else if (tplUpper.includes("MARKETING") || tplUpper.includes("PROMO") || tplUpper.includes("OFFER")) {
        category = "MARKETING";
      } else {
        category = "UTILITY";
      }
    }

    const costEstimate = WhatsAppPricingService.calculateCost({
      phone: normalized,
      category,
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
        category,
        costEstimate: costEstimate.costUsd,
        currency: "USD",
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

      // 3. Process Status Updates (Strict Forward-Only State Progression)
      if (ev.providerMessageId && ev.status) {
        const attempt = await prisma.whatsAppMessageAttempt.findUnique({
          where: { providerMessageId: ev.providerMessageId },
          include: { communicationLog: true },
        });

        if (attempt) {
          const updateData: any = {};
          const commUpdate: any = {};

          const DELIVERY_STATUS_RANK: Record<WhatsAppDeliveryStatus, number> = {
            [WhatsAppDeliveryStatus.PENDING]: 0,
            [WhatsAppDeliveryStatus.SENT]: 1,
            [WhatsAppDeliveryStatus.DELIVERED]: 2,
            [WhatsAppDeliveryStatus.READ]: 3,
            [WhatsAppDeliveryStatus.FAILED]: -1,
          };

          const currentAttemptRank = DELIVERY_STATUS_RANK[attempt.status] ?? 0;
          const newAttemptRank = DELIVERY_STATUS_RANK[ev.status] ?? 0;

          // Prevent state regressions: late DELIVERED event must NEVER downgrade READ
          if (newAttemptRank > currentAttemptRank && currentAttemptRank >= 0) {
            updateData.status = ev.status;
          } else if (attempt.status === WhatsAppDeliveryStatus.PENDING && ev.status === WhatsAppDeliveryStatus.FAILED) {
            updateData.status = WhatsAppDeliveryStatus.FAILED;
          }

          if (ev.status === WhatsAppDeliveryStatus.DELIVERED) {
            if (!attempt.deliveredAt) updateData.deliveredAt = ev.timestamp || new Date();
            commUpdate.deliveredAt = ev.timestamp || new Date();
            if (attempt.communicationLog && attempt.communicationLog.status !== CommunicationStatus.READ) {
              commUpdate.status = CommunicationStatus.DELIVERED;
            }
          } else if (ev.status === WhatsAppDeliveryStatus.READ) {
            updateData.readAt = ev.timestamp || new Date();
            if (!attempt.deliveredAt) updateData.deliveredAt = ev.timestamp || new Date();
            commUpdate.readAt = ev.timestamp || new Date();
            commUpdate.status = CommunicationStatus.READ;
          } else if (ev.status === WhatsAppDeliveryStatus.FAILED) {
            if (currentAttemptRank < 2) {
              updateData.lastError = ev.error || "Delivery failed";
              commUpdate.status = CommunicationStatus.FAILED;
              commUpdate.errorMessage = ev.error || "Delivery failed";
            }
          }

          if (Object.keys(updateData).length > 0) {
            await prisma.whatsAppMessageAttempt.update({
              where: { id: attempt.id },
              data: updateData,
            });
          }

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
          apiVersion: params.apiVersion || "v26.0",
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

  /**
   * Process pending or transiently failed outbox messages with bounded exponential backoff
   */
  public static async processPendingOutbox(): Promise<{
    processed: number;
    succeeded: number;
    failed: number;
    retried: number;
  }> {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const pendingAttempts = await prisma.whatsAppMessageAttempt.findMany({
      where: {
        status: WhatsAppDeliveryStatus.PENDING,
        createdAt: { gte: oneDayAgo },
        attemptCount: { lt: 3 },
      },
      take: 20,
      orderBy: { createdAt: "asc" },
      include: { communicationLog: true },
    });

    let succeeded = 0;
    let failed = 0;
    let retried = 0;

    const provider = await this.getActiveProvider();

    for (const attempt of pendingAttempts) {
      // Reconcile: If providerMessageId exists, don't duplicate send
      if (attempt.providerMessageId) {
        await prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: { status: WhatsAppDeliveryStatus.SENT },
        });
        succeeded++;
        continue;
      }

      retried++;
      const nextAttemptCount = attempt.attemptCount + 1;

      try {
        let result;
        if (attempt.templateName) {
          result = await provider.sendTemplate({
            normalizedPhone: attempt.recipientPhone,
            templateName: attempt.templateName,
            parameters: [],
            idempotencyKey: attempt.idempotencyKey,
          });
        } else {
          result = await provider.sendMessage({
            normalizedPhone: attempt.recipientPhone,
            message: attempt.messageBody,
            idempotencyKey: attempt.idempotencyKey,
          });
        }

        if (result.success && result.providerMessageId) {
          await prisma.$transaction([
            prisma.whatsAppMessageAttempt.update({
              where: { id: attempt.id },
              data: {
                status: WhatsAppDeliveryStatus.SENT,
                providerMessageId: result.providerMessageId,
                attemptCount: nextAttemptCount,
                sentAt: new Date(),
              },
            }),
            prisma.communicationLog.update({
              where: { id: attempt.communicationLogId! },
              data: {
                status: CommunicationStatus.SENT,
                providerMessageId: result.providerMessageId,
                sentAt: new Date(),
              },
            }),
          ]);
          succeeded++;
        } else {
          const isTerminal = nextAttemptCount >= 3 || result.errorCode === 131047;
          await prisma.whatsAppMessageAttempt.update({
            where: { id: attempt.id },
            data: {
              status: isTerminal ? WhatsAppDeliveryStatus.FAILED : WhatsAppDeliveryStatus.PENDING,
              lastError: result.error || "Retry dispatch failed",
              attemptCount: nextAttemptCount,
            },
          });
          failed++;
        }
      } catch (err: any) {
        await prisma.whatsAppMessageAttempt.update({
          where: { id: attempt.id },
          data: {
            status: nextAttemptCount >= 3 ? WhatsAppDeliveryStatus.FAILED : WhatsAppDeliveryStatus.PENDING,
            lastError: err.message || "Outbox dispatch exception",
            attemptCount: nextAttemptCount,
          },
        });
        failed++;
      }
    }

    return {
      processed: pendingAttempts.length,
      succeeded,
      failed,
      retried,
    };
  }
}

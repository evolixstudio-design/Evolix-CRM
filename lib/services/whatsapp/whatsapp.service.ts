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
import { QuarantinedForbiddenWhatsAppProvider } from "./quarantined.provider";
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

    const isProduction = process.env.NODE_ENV === "production" || process.env.APP_ENV === "production";
    let instance: IWhatsAppProvider;

    if (providerType === WhatsAppProviderType.WEBOTAPP_GATEWAY && isProduction) {
      console.error(
        "[CRITICAL SECURITY] WebotApp WhatsGateway requested in production. Using QuarantinedForbiddenWhatsAppProvider to reject all dispatches."
      );
      instance = new QuarantinedForbiddenWhatsAppProvider();
      this.cachedProvider = { type: providerType, instance };
      return instance;
    }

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
    // Free-form messages are strictly prohibited outside 24h window; no caller bypass allowed.
    if (provider.name === WhatsAppProviderType.META_CLOUD_API) {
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
        let attempt = await prisma.whatsAppMessageAttempt.findUnique({
          where: { providerMessageId: ev.providerMessageId },
          include: { communicationLog: true },
        });

        // Deterministic Lost Response Reconciliation:
        // Match strictly by validated opaque callback data (biz_opaque_callback_data).
        // NEVER guess based on recipient phone and timestamp.
        if (!attempt && ev.bizOpaqueCallbackData) {
          const candidate = await prisma.whatsAppMessageAttempt.findUnique({
            where: { id: ev.bizOpaqueCallbackData },
            include: { communicationLog: true },
          });

          if (candidate) {
            // Verify destination phone matches to guarantee security and correlation
            const { normalized: candidatePhone } = normalizeWhatsAppNumber(candidate.recipientPhone);
            const { normalized: eventPhone } = normalizeWhatsAppNumber(ev.recipientPhone || "");
            if (
              !eventPhone ||
              candidatePhone === eventPhone ||
              candidatePhone.endsWith(eventPhone) ||
              eventPhone.endsWith(candidatePhone)
            ) {
              attempt = await prisma.whatsAppMessageAttempt.update({
                where: { id: candidate.id },
                data: {
                  providerMessageId: ev.providerMessageId,
                  status: WhatsAppDeliveryStatus.SENT,
                  sentAt: candidate.submissionStartedAt || new Date(),
                },
                include: { communicationLog: true },
              });
            }
          }
        }
        // If neither providerMessageId nor bizOpaqueCallbackData matches, do NOT guess.
        // The attempt remains in UNKNOWN_OUTCOME awaiting verified provider confirmation or manual audit.

        if (attempt) {
          const updateData: any = {};
          const commUpdate: any = {};

          const DELIVERY_STATUS_RANK: Record<WhatsAppDeliveryStatus, number> = {
            [WhatsAppDeliveryStatus.PENDING]: 0,
            [WhatsAppDeliveryStatus.CLAIMED]: 0,
            [WhatsAppDeliveryStatus.SUBMITTING]: 0,
            [WhatsAppDeliveryStatus.FAILED_PRE_SUBMISSION]: 0,
            [WhatsAppDeliveryStatus.UNKNOWN_OUTCOME]: 0,
            [WhatsAppDeliveryStatus.SENT]: 1,
            [WhatsAppDeliveryStatus.DELIVERED]: 2,
            [WhatsAppDeliveryStatus.READ]: 3,
            [WhatsAppDeliveryStatus.FAILED]: -1,
            [WhatsAppDeliveryStatus.PERMANENTLY_FAILED]: -2,
          };

          const currentAttemptRank = DELIVERY_STATUS_RANK[attempt.status] ?? 0;
          const newAttemptRank = DELIVERY_STATUS_RANK[ev.status] ?? 0;

          // Prevent state regressions: late DELIVERED event must NEVER downgrade READ
          if (newAttemptRank > currentAttemptRank && currentAttemptRank >= 0) {
            updateData.status = ev.status;
          } else if (
            (attempt.status === WhatsAppDeliveryStatus.PENDING ||
              attempt.status === WhatsAppDeliveryStatus.UNKNOWN_OUTCOME) &&
            ev.status === WhatsAppDeliveryStatus.FAILED
          ) {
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

    const isProduction = process.env.NODE_ENV === "production" || process.env.APP_ENV === "production";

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
      isWebotAppRestricted: isProduction,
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
    const isProduction = process.env.NODE_ENV === "production" || process.env.APP_ENV === "production";
    if (params.provider === WhatsAppProviderType.WEBOTAPP_GATEWAY && isProduction) {
      throw new Error("Security Policy Violation: WebotApp WhatsGateway is quarantined and strictly forbidden in production environments.");
    }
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
   * Atomically claim a batch of outbox message attempts using PostgreSQL FOR UPDATE SKIP LOCKED.
   * Enforces worker lease timeouts to prevent concurrent double-processing and deadlocks.
   */
  public static async claimOutboxBatch(params?: {
    workerId?: string;
    batchSize?: number;
    leaseSeconds?: number;
  }): Promise<any[]> {
    const workerId =
      params?.workerId || `worker_${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const batchSize = Math.min(Math.max(params?.batchSize || 10, 1), 50);
    const leaseSeconds = Math.max(params?.leaseSeconds || 60, 10);

    // 1. Crash recovery: Recover any orphaned SUBMITTING attempts whose leases expired
    // Instead of resending and causing duplicates, transition them to UNKNOWN_OUTCOME
    await prisma.$executeRaw`
      UPDATE "whatsapp_message_attempts"
      SET status = 'UNKNOWN_OUTCOME'::"WhatsAppDeliveryStatus",
          "claimedByWorkerId" = NULL,
          "leaseExpiresAt" = NULL,
          "lastError" = 'Worker crashed or network dropped during submission. Outcome unknown; pending reconciliation.',
          "updatedAt" = NOW()
      WHERE status = 'SUBMITTING'::"WhatsAppDeliveryStatus"
        AND "leaseExpiresAt" <= NOW()
    `;

    // 2. Claim available records with SKIP LOCKED
    const claimedAttempts = await prisma.$queryRaw<any[]>`
      WITH candidates AS (
        SELECT id
        FROM "whatsapp_message_attempts"
        WHERE (
          (status = 'PENDING'::"WhatsAppDeliveryStatus" AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= NOW()))
          OR (status = 'CLAIMED'::"WhatsAppDeliveryStatus" AND "leaseExpiresAt" <= NOW())
          OR (status = 'FAILED'::"WhatsAppDeliveryStatus" AND "attemptCount" < "maxRetries" AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= NOW()) AND ("leaseExpiresAt" IS NULL OR "leaseExpiresAt" <= NOW()))
        )
        AND "isDeadLetter" = false
        ORDER BY "createdAt" ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "whatsapp_message_attempts" w
      SET status = 'CLAIMED'::"WhatsAppDeliveryStatus",
          "claimedByWorkerId" = ${workerId},
          "claimedAt" = NOW(),
          "leaseExpiresAt" = NOW() + (${leaseSeconds} || ' seconds')::INTERVAL,
          "updatedAt" = NOW()
      FROM candidates c
      WHERE w.id = c.id
      RETURNING w.*;
    `;

    return claimedAttempts;
  }

  /**
   * Process a single claimed attempt with strict 24h window enforcement,
   * worker lease fencing, lost response protection (UNKNOWN_OUTCOME), and dead-letter queuing.
   */
  public static async processClaimedAttempt(
    attempt: any,
    provider: IWhatsAppProvider,
    options?: { signal?: AbortSignal }
  ): Promise<{
    attemptId: string;
    outcome: "SENT" | "FAILED" | "UNKNOWN_OUTCOME" | "DEAD_LETTER" | "ALREADY_SENT" | "LEASE_EXPIRED";
    error?: string;
  }> {
    // 1. Reconcile: If providerMessageId exists already, do not re-dispatch
    if (attempt.providerMessageId) {
      await prisma.whatsAppMessageAttempt.updateMany({
        where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
        data: {
          status: WhatsAppDeliveryStatus.SENT,
          claimedByWorkerId: null,
          leaseExpiresAt: null,
        },
      });
      return { attemptId: attempt.id, outcome: "ALREADY_SENT" };
    }

    // 2. Window Policy in Outbox:
    // If an outbox message is a free-form message (not template) and the 24-hour Customer Service Window
    // has expired between queue time and process time, the outbox worker MUST NOT send it.
    if (!attempt.templateName && provider.name === WhatsAppProviderType.META_CLOUD_API) {
      const windowStatus = await this.getCustomerServiceWindowStatus(attempt.recipientPhone);
      if (!windowStatus.inWindow) {
        await prisma.$transaction([
          prisma.whatsAppMessageAttempt.updateMany({
            where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
            data: {
              status: WhatsAppDeliveryStatus.PERMANENTLY_FAILED,
              isDeadLetter: true,
              deadLetterReason: "CUSTOMER_SERVICE_WINDOW_EXPIRED",
              claimedByWorkerId: null,
              leaseExpiresAt: null,
              lastError: "Meta Business Messaging Policy (Error 131047): 24-hour customer service window expired before outbox delivery.",
            },
          }),
          ...(attempt.communicationLogId
            ? [
                prisma.communicationLog.update({
                  where: { id: attempt.communicationLogId },
                  data: {
                    status: CommunicationStatus.FAILED,
                    errorMessage: "24-hour customer service window expired before outbox delivery.",
                  },
                }),
              ]
            : []),
        ]);
        return {
          attemptId: attempt.id,
          outcome: "DEAD_LETTER",
          error: "CUSTOMER_SERVICE_WINDOW_EXPIRED",
        };
      }
    }

    // 3. Mark SUBMITTING with strict worker fencing (owner, state, and active lease validation)
    const markedSubmitting = await prisma.whatsAppMessageAttempt.updateMany({
      where: {
        id: attempt.id,
        claimedByWorkerId: attempt.claimedByWorkerId,
        status: WhatsAppDeliveryStatus.CLAIMED,
        leaseExpiresAt: { gt: new Date() },
      },
      data: {
        status: WhatsAppDeliveryStatus.SUBMITTING,
        submissionStartedAt: new Date(),
      },
    });

    if (markedSubmitting.count === 0) {
      console.warn(`[WORKER FENCING] Attempt ${attempt.id} was claimed by another worker, lease expired, or invalid state. Halting submission.`);
      return { attemptId: attempt.id, outcome: "LEASE_EXPIRED" };
    }

    const nextAttemptCount = (attempt.attemptCount || 0) + 1;

    try {
      let result;
      if (attempt.templateName) {
        result = await provider.sendTemplate({
          normalizedPhone: attempt.recipientPhone,
          templateName: attempt.templateName,
          parameters: [],
          idempotencyKey: attempt.idempotencyKey,
          bizOpaqueCallbackData: attempt.id,
          signal: options?.signal,
        });
      } else {
        result = await provider.sendMessage({
          normalizedPhone: attempt.recipientPhone,
          message: attempt.messageBody,
          idempotencyKey: attempt.idempotencyKey,
          bizOpaqueCallbackData: attempt.id,
          signal: options?.signal,
        });
      }

      if (result.success && result.providerMessageId) {
        const updateSent = await prisma.whatsAppMessageAttempt.updateMany({
          where: {
            id: attempt.id,
            claimedByWorkerId: attempt.claimedByWorkerId,
            status: WhatsAppDeliveryStatus.SUBMITTING,
            leaseExpiresAt: { gt: new Date() },
          },
          data: {
            status: WhatsAppDeliveryStatus.SENT,
            providerMessageId: result.providerMessageId,
            attemptCount: nextAttemptCount,
            sentAt: new Date(),
            claimedByWorkerId: null,
            leaseExpiresAt: null,
            lastError: null,
          },
        });

        if (updateSent.count === 0) {
          console.warn(`[WORKER FENCING] Attempt ${attempt.id} lease expired before completion. Stale update dropped.`);
          return { attemptId: attempt.id, outcome: "LEASE_EXPIRED" };
        }

        if (attempt.communicationLogId) {
          await prisma.communicationLog.update({
            where: { id: attempt.communicationLogId },
            data: {
              status: CommunicationStatus.SENT,
              providerMessageId: result.providerMessageId,
              sentAt: new Date(),
            },
          });
        }
        return { attemptId: attempt.id, outcome: "SENT" };
      } else {
        // Provider returned an explicit rejection
        const isTerminal =
          result.errorCode === "SECURITY_POLICY_FORBIDDEN_PROVIDER" ||
          nextAttemptCount >= (attempt.maxRetries || 3) ||
          result.errorCode === 131047 ||
          result.errorCode === 400 ||
          result.errorCode === "131047" ||
          (result.error &&
            (result.error.includes("24 hours") ||
              result.error.includes("Invalid recipient") ||
              result.error.includes("disallowed") ||
              result.error.includes("forbidden in production")));

        if (isTerminal) {
          const reason =
            result.errorCode === "SECURITY_POLICY_FORBIDDEN_PROVIDER" || result.error?.includes("forbidden in production")
              ? "FORBIDDEN_PROVIDER_IN_PRODUCTION"
              : result.errorCode === 131047 || result.error?.includes("24 hours")
              ? "CUSTOMER_SERVICE_WINDOW_EXPIRED"
              : nextAttemptCount >= (attempt.maxRetries || 3)
              ? "MAX_RETRIES_EXCEEDED"
              : `TERMINAL_ERROR: ${result.errorCode || "REJECTED"} - ${result.error}`;

          await prisma.whatsAppMessageAttempt.updateMany({
            where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
            data: {
              status: WhatsAppDeliveryStatus.PERMANENTLY_FAILED,
              isDeadLetter: true,
              deadLetterReason: reason,
              attemptCount: nextAttemptCount,
              claimedByWorkerId: null,
              leaseExpiresAt: null,
              lastError: result.error || "Terminal provider error",
            },
          });

          if (attempt.communicationLogId) {
            await prisma.communicationLog.update({
              where: { id: attempt.communicationLogId },
              data: {
                status: CommunicationStatus.FAILED,
                errorMessage: result.error || "Terminal provider error",
              },
            });
          }
          return { attemptId: attempt.id, outcome: "DEAD_LETTER", error: reason };
        } else {
          // Transient error: exponential backoff with jitter
          const backoffSec = Math.min(
            300,
            Math.pow(2, nextAttemptCount) * 15 + Math.floor(Math.random() * 5)
          );
          const nextRetryAt = new Date(Date.now() + backoffSec * 1000);

          await prisma.whatsAppMessageAttempt.updateMany({
            where: {
              id: attempt.id,
              claimedByWorkerId: attempt.claimedByWorkerId,
              status: WhatsAppDeliveryStatus.SUBMITTING,
            },
            data: {
              status: WhatsAppDeliveryStatus.FAILED,
              attemptCount: nextAttemptCount,
              nextRetryAt,
              claimedByWorkerId: null,
              leaseExpiresAt: null,
              lastError: result.error || "Transient dispatch failure",
            },
          });
          return { attemptId: attempt.id, outcome: "FAILED", error: result.error };
        }
      }
    } catch (err: any) {
      // Handle the "Lost Response" problem cleanly:
      // When Meta/provider accepts a message but HTTP connection drops or times out before Evolix OS
      // receives the 200 OK + wamid, do NOT assume failure and do NOT blindly retry.
      const isTimeout =
        err.name === "AbortError" ||
        err.code === "UND_ERR_CONNECT_TIMEOUT" ||
        /timeout|timed out|aborted|ETIMEDOUT|ECONNRESET/i.test(err.message || "");

      if (isTimeout) {
        await prisma.whatsAppMessageAttempt.updateMany({
          where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
          data: {
            status: WhatsAppDeliveryStatus.UNKNOWN_OUTCOME,
            claimedByWorkerId: null,
            leaseExpiresAt: null,
            lastError: `HTTP request timed out / connection dropped during submission (${err.message}). Outcome unknown; awaiting webhook reconciliation.`,
          },
        });
        return { attemptId: attempt.id, outcome: "UNKNOWN_OUTCOME", error: err.message };
      }

      // Other unexpected runtime exceptions
      const isTerminal = nextAttemptCount >= (attempt.maxRetries || 3);
      if (isTerminal) {
        await prisma.whatsAppMessageAttempt.updateMany({
          where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
          data: {
            status: WhatsAppDeliveryStatus.PERMANENTLY_FAILED,
            isDeadLetter: true,
            deadLetterReason: "MAX_RETRIES_EXCEEDED",
            attemptCount: nextAttemptCount,
            claimedByWorkerId: null,
            leaseExpiresAt: null,
            lastError: err.message || "Outbox dispatch exception",
          },
        });
        return { attemptId: attempt.id, outcome: "DEAD_LETTER", error: err.message };
      } else {
        const backoffSec = Math.min(
          300,
          Math.pow(2, nextAttemptCount) * 15 + Math.floor(Math.random() * 5)
        );
        const nextRetryAt = new Date(Date.now() + backoffSec * 1000);

        await prisma.whatsAppMessageAttempt.updateMany({
          where: { id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId },
          data: {
            status: WhatsAppDeliveryStatus.FAILED,
            attemptCount: nextAttemptCount,
            nextRetryAt,
            claimedByWorkerId: null,
            leaseExpiresAt: null,
            lastError: err.message || "Outbox dispatch exception",
          },
        });
        return { attemptId: attempt.id, outcome: "FAILED", error: err.message };
      }
    }
  }

  /**
   * Process pending or transiently failed outbox messages with atomic worker leases,
   * deadlock-free concurrency, and bounded exponential backoff.
   */
  public static async processPendingOutbox(options?: {
    workerId?: string;
    batchSize?: number;
    leaseSeconds?: number;
    signal?: AbortSignal;
  }): Promise<{
    workerId: string;
    processed: number;
    succeeded: number;
    failed: number;
    unknownOutcome: number;
    deadLettered: number;
  }> {
    const workerId =
      options?.workerId || `worker_${process.pid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const claimedAttempts = await this.claimOutboxBatch({
      workerId,
      batchSize: options?.batchSize || 10,
      leaseSeconds: options?.leaseSeconds || 60,
    });

    let succeeded = 0;
    let failed = 0;
    let unknownOutcome = 0;
    let deadLettered = 0;

    if (claimedAttempts.length === 0) {
      return {
        workerId,
        processed: 0,
        succeeded: 0,
        failed: 0,
        unknownOutcome: 0,
        deadLettered: 0,
      };
    }

    const provider = await this.getActiveProvider();

    for (const attempt of claimedAttempts) {
      if (options?.signal?.aborted) {
        console.warn(`[OUTBOX WORKER] Execution aborted by cancellation signal. Remaining batch deferred.`);
        break;
      }

      const res = await this.processClaimedAttempt(attempt, provider, { signal: options?.signal });
      switch (res.outcome) {
        case "SENT":
        case "ALREADY_SENT":
          succeeded++;
          break;
        case "UNKNOWN_OUTCOME":
          unknownOutcome++;
          break;
        case "DEAD_LETTER":
          deadLettered++;
          break;
        case "FAILED":
        default:
          failed++;
          break;
      }
    }

    return {
      workerId,
      processed: claimedAttempts.length,
      succeeded,
      failed,
      unknownOutcome,
      deadLettered,
    };
  }

  /**
   * Query Dead-Letter Queue for founder inspection
   */
  public static async getDeadLetterQueue(params?: {
    page?: number;
    limit?: number;
  }): Promise<{
    items: any[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, params?.page || 1);
    const limit = Math.min(50, Math.max(1, params?.limit || 20));
    const skip = (page - 1) * limit;

    const where = {
      OR: [
        { isDeadLetter: true },
        { status: WhatsAppDeliveryStatus.PERMANENTLY_FAILED },
      ],
    };

    const [items, total] = await Promise.all([
      prisma.whatsAppMessageAttempt.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip,
        take: limit,
        include: {
          communicationLog: {
            select: { id: true, recipientName: true, recipientPhone: true, status: true },
          },
        },
      }),
      prisma.whatsAppMessageAttempt.count({ where }),
    ]);

    return { items, total, page, limit };
  }

  /**
   * Requeue a job from the dead-letter queue for retry (Founder action)
   */
  public static async requeueDeadLetterJob(attemptId: string): Promise<any> {
    const attempt = await prisma.whatsAppMessageAttempt.findUnique({
      where: { id: attemptId },
    });

    if (!attempt) {
      throw new Error(`WhatsApp message attempt with ID ${attemptId} not found.`);
    }

    const updated = await prisma.$transaction([
      prisma.whatsAppMessageAttempt.update({
        where: { id: attemptId },
        data: {
          status: WhatsAppDeliveryStatus.PENDING,
          isDeadLetter: false,
          deadLetterReason: null,
          attemptCount: 0,
          nextRetryAt: new Date(),
          claimedByWorkerId: null,
          claimedAt: null,
          leaseExpiresAt: null,
          submissionStartedAt: null,
          lastError: null,
        },
      }),
      ...(attempt.communicationLogId
        ? [
            prisma.communicationLog.update({
              where: { id: attempt.communicationLogId },
              data: {
                status: CommunicationStatus.PREPARED,
                errorMessage: null,
              },
            }),
          ]
        : []),
    ]);

    return updated[0];
  }
}

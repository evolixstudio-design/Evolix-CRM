import { prisma } from "@/lib/prisma";
import {
  WhatsAppProviderType,
  WhatsAppDeliveryStatus,
  WhatsAppConsentStatus,
  CommunicationStatus,
  CommunicationChannel,
  ActivityAction,
  EntityType,
  Prisma,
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
import { AppError } from "@/lib/errors";
import { withSequenceRetry } from "@/lib/db/sequence";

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
        recipientPhone: { in: [normalized, `+${normalized}`] },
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

  /** One leased dispatch path for direct messages and templates, including retries. */
  public static async sendMessage(params: SendWhatsAppMessageParams): Promise<SendWhatsAppResult> {
    return this.submitOutbound(params);
  }

  public static async sendTemplate(params: SendWhatsAppTemplateParams): Promise<SendWhatsAppResult> {
    const template = await prisma.messageTemplate.findUnique({ where: { key: params.templateName } });
    if (!template?.isActive) throw AppError.badRequest("Select an active WhatsApp template. Meta approval must be verified with the provider.");
    let renderedBody = template.body;
    const variableOrder = Array.from(new Set(Array.from(template.body.matchAll(/{{\s*([\w]+)\s*}}/g), (match) => match[1])));
    for (const key of variableOrder) {
      if (params.variables[key] === undefined || params.variables[key] === null) {
        throw AppError.badRequest(`Template variable ${key} is required.`);
      }
    }
    for (const [key, value] of Object.entries(params.variables)) {
      // Replace literal placeholders; variable names are not regular expressions.
      renderedBody = renderedBody.replace(/{{\s*([\w]+)\s*}}/g, (placeholder, name) =>
        name === key ? String(value ?? "") : placeholder);
    }
    return this.submitOutbound({
      ...params, message: renderedBody, templateId: template.id,
      templateLanguageCode: params.languageCode || "en",
      templateParameters: variableOrder.map((key) => ({ type: "text", text: String(params.variables[key]) })),
    });
  }

  private static async submitOutbound(params: SendWhatsAppMessageParams & {
    templateName?: string; templateId?: string; templateLanguageCode?: string;
    templateParameters?: Array<{ type: string; text: string }>; category?: MetaMessageCategory;
  }): Promise<SendWhatsAppResult> {
    const phone = normalizeWhatsAppNumber(params.recipientPhone);
    if (!phone.valid) throw AppError.badRequest("Invalid recipient phone number.");
    const consent = await WhatsAppConsentService.checkConsent(phone.normalized, false);
    if (!consent.allowed) throw AppError.badRequest(consent.reason || "WhatsApp consent is required.");
    const provider = await this.getActiveProvider();
    if (!params.templateName && provider.name === WhatsAppProviderType.META_CLOUD_API &&
        !(await this.getCustomerServiceWindowStatus(phone.normalized)).inWindow) {
      throw AppError.badRequest("The 24-hour customer service window is closed. Select an approved WhatsApp template.");
    }
    const idempotencyKey = params.idempotencyKey || crypto.randomUUID();
    const resultFor = async (id: string): Promise<SendWhatsAppResult> => {
      const attempt = await prisma.whatsAppMessageAttempt.findUniqueOrThrow({
        where: { id }, include: { communicationLog: true },
      });
      if (attempt.communicationLog?.preparedById !== params.preparedById ||
          attempt.recipientPhone !== phone.normalized || attempt.messageBody !== params.message ||
          attempt.templateName !== (params.templateName || null) ||
          (params.templateName && (attempt.templateLanguageCode !== params.templateLanguageCode ||
            JSON.stringify((attempt.templateParameters as Array<{ type: string; text?: string }> | null)?.map((value) => [value.type, value.text])) !==
              JSON.stringify(params.templateParameters?.map((value) => [value.type, value.text]))))) {
        throw AppError.conflict("This idempotency key belongs to a different message.");
      }
      const accepted = ["PENDING", "CLAIMED", "SUBMITTING", "SENT", "DELIVERED", "READ"].includes(attempt.status);
      return { success: accepted, messageId: attempt.id, providerMessageId: attempt.providerMessageId || undefined,
        provider: attempt.provider, status: attempt.status, communicationLogId: attempt.communicationLogId || undefined,
        recipientPhone: phone.normalized, error: accepted ? undefined : attempt.lastError || "Dispatch needs review." };
    };
    const existing = await prisma.whatsAppMessageAttempt.findUnique({ where: { idempotencyKey } });
    if (existing) return resultFor(existing.id);
    const workerId = `direct_${crypto.randomUUID()}`;
    const category = params.templateName ? params.category || "UTILITY" : "SERVICE";
    let attempt;
    try {
      if (params.communicationLogId) {
        attempt = await withSequenceRetry(() => prisma.$transaction(async (tx) => {
          const existingAttempt = await tx.whatsAppMessageAttempt.findUnique({ where: { idempotencyKey } });
          if (existingAttempt) return existingAttempt;
          const reserved = await tx.communicationLog.updateMany({
            where: { id: params.communicationLogId, preparedById: params.preparedById, channel: "WHATSAPP",
              direction: "OUTBOUND", status: "PREPARED", providerMessageId: null, attempts: { none: {} } },
            data: { updatedAt: new Date() },
          });
          if (!reserved.count) throw AppError.conflict("This communication has already been sent or requires reconciliation.");
          return tx.whatsAppMessageAttempt.create({ data: {
            communicationLogId: params.communicationLogId, idempotencyKey, provider: provider.name,
            status: WhatsAppDeliveryStatus.CLAIMED, recipientPhone: phone.normalized, direction: "OUTBOUND", messageBody: params.message,
            templateName: params.templateName, templateLanguageCode: params.templateLanguageCode,
            templateParameters: params.templateParameters, category,
            costEstimate: WhatsAppPricingService.calculateCost({ phone: phone.normalized, category }).costUsd,
            currency: "USD", claimedByWorkerId: workerId, claimedAt: new Date(), leaseExpiresAt: new Date(Date.now() + 60_000),
          } });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
      } else {
      const log = await prisma.communicationLog.create({
        data: {
          channel: CommunicationChannel.WHATSAPP, recipientName: params.recipientName || "WhatsApp contact",
          recipientPhone: phone.e164Formatted, renderedBody: params.message, status: CommunicationStatus.PREPARED,
          direction: "OUTBOUND", preparedById: params.preparedById, clientId: params.clientId,
          leadId: params.leadId, projectId: params.projectId, opportunityId: params.opportunityId,
          templateId: params.templateId,
          attempts: { create: {
            idempotencyKey, provider: provider.name, status: WhatsAppDeliveryStatus.CLAIMED,
            recipientPhone: phone.normalized, direction: "OUTBOUND", messageBody: params.message,
            templateName: params.templateName, templateLanguageCode: params.templateLanguageCode,
            templateParameters: params.templateParameters, category,
            costEstimate: WhatsAppPricingService.calculateCost({ phone: phone.normalized, category }).costUsd,
            currency: "USD", claimedByWorkerId: workerId, claimedAt: new Date(),
            leaseExpiresAt: new Date(Date.now() + 60_000),
          } },
        }, include: { attempts: true },
      });
      attempt = log.attempts[0];
      }
    } catch (error) {
      // The nested write rolls back the log when a concurrent request wins the unique key.
      if ((error as { code?: string }).code !== "P2002") throw error;
      const winner = await prisma.whatsAppMessageAttempt.findUnique({ where: { idempotencyKey } });
      if (!winner) throw error;
      return resultFor(winner.id);
    }
    await this.processClaimedAttempt(attempt, provider);
    return resultFor(attempt.id);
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
      throw AppError.unauthorized("Invalid webhook signature (HMAC SHA-256 verification failed).");
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw AppError.badRequest("Malformed JSON in webhook request body.");
    }

    const events = provider.parseWebhookPayload(payload);
    let processedCount = 0;
    let ignoredCount = 0;

    for (const ev of events) {
      try {
        const applied = await prisma.$transaction(async (tx) => {
      // 2. Replay Protection: Check if eventId already processed
      const existing = await tx.whatsAppWebhookEvent.findUnique({
        where: { eventId: ev.eventId },
      });

      if (existing) {
        return false;
      }

      // Record Event
      await tx.whatsAppWebhookEvent.create({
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
        let attempt = await tx.whatsAppMessageAttempt.findUnique({
          where: { providerMessageId: ev.providerMessageId },
          include: { communicationLog: true },
        });

        // Deterministic Lost Response Reconciliation:
        // Match strictly by validated opaque callback data (biz_opaque_callback_data).
        // NEVER guess based on recipient phone and timestamp.
        if (!attempt && ev.bizOpaqueCallbackData) {
          const candidate = await tx.whatsAppMessageAttempt.findUnique({
            where: { id: ev.bizOpaqueCallbackData },
            include: { communicationLog: true },
          });

          if (candidate) {
            // Verify destination phone matches to guarantee security and correlation
            const candidatePhone = normalizeWhatsAppNumber(candidate.recipientPhone);
            const eventPhone = normalizeWhatsAppNumber(ev.recipientPhone || "");
            if (candidatePhone.valid && eventPhone.valid && candidatePhone.normalized === eventPhone.normalized) {
              attempt = await tx.whatsAppMessageAttempt.update({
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
          if (ev.providerMessageId) commUpdate.providerMessageId = ev.providerMessageId;
          if (attempt.sentAt && !attempt.communicationLog?.sentAt) commUpdate.sentAt = attempt.sentAt;
          if (ev.status === WhatsAppDeliveryStatus.SENT && attempt.communicationLog?.status === CommunicationStatus.PREPARED) {
            commUpdate.status = CommunicationStatus.SENT;
          }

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
          if (newAttemptRank > 0 && newAttemptRank > currentAttemptRank) {
            updateData.status = ev.status;
          } else if (
            currentAttemptRank < 2 && ev.status === WhatsAppDeliveryStatus.FAILED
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
            await tx.whatsAppMessageAttempt.update({
              where: { id: attempt.id },
              data: updateData,
            });
          }

          if (attempt.communicationLogId && Object.keys(commUpdate).length > 0) {
            await tx.communicationLog.update({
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
        await WhatsAppConsentService.processInboundTextKeywords(normalized, ev.inboundText, tx);

        // Exact validated matching over all records. Ambiguous contacts remain unlinked for review.
        const matches = (raw: string | null) => {
          const candidate = normalizeWhatsAppNumber(raw || "");
          return candidate.valid && candidate.normalized === normalized;
        };
        const candidateLeads = await tx.lead.findMany({
          where: { phone: { not: null } }, select: { id: true, phone: true, assignedToId: true },
        });
        const candidateClients = await tx.client.findMany({
          where: { OR: [{ phone: { not: null } }, { whatsapp: { not: null } }] },
          select: { id: true, phone: true, whatsapp: true, assignedToId: true },
        });
        const leads = candidateLeads.filter((lead) => matches(lead.phone));
        const clients = candidateClients.filter((client) => matches(client.whatsapp) || matches(client.phone));
        const unambiguous = leads.length + clients.length === 1;
        const matchingLead = unambiguous ? leads[0] : undefined;
        const matchingClient = unambiguous ? clients[0] : undefined;

        // System user fallback for inbound message preparer
        const fallbackUser = await tx.user.findFirst({
          where: { isActive: true, role: "CO_FOUNDER" },
          select: { id: true },
        });

        if (!fallbackUser) throw new Error("An active founder is required to retain an inbound message.");
        if (fallbackUser) {
          await tx.communicationLog.create({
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

      return true;
        }, { maxWait: 10_000, timeout: 20_000 });
        if (applied) processedCount++; else ignoredCount++;
      } catch (error) {
        // A concurrent identical event is harmless only when its transaction committed.
        if ((error as { code?: string }).code === "P2002" &&
            await prisma.whatsAppWebhookEvent.findUnique({ where: { eventId: ev.eventId } })) {
          ignoredCount++;
        } else { throw error; }
      }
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
    const owned = await prisma.whatsAppMessageAttempt.findFirst({ where: {
      id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId,
      status: WhatsAppDeliveryStatus.CLAIMED, leaseExpiresAt: { gt: new Date() },
    } });
    if (!owned) return { attemptId: attempt.id, outcome: "LEASE_EXPIRED" };
    const consent = await WhatsAppConsentService.checkConsent(attempt.recipientPhone, false);
    const blockedReason = !consent.allowed ? "CONSENT_REQUIRED"
      : provider.name !== attempt.provider ? "PROVIDER_CHANGED"
      : attempt.templateName && !Array.isArray(attempt.templateParameters) ? "TEMPLATE_PAYLOAD_REQUIRES_REVIEW" : null;
    if (blockedReason) {
      await prisma.$transaction(async (tx) => {
        const changed = await tx.whatsAppMessageAttempt.updateMany({ where: {
          id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId,
          status: WhatsAppDeliveryStatus.CLAIMED, leaseExpiresAt: { gt: new Date() },
        }, data: { status: WhatsAppDeliveryStatus.PERMANENTLY_FAILED, isDeadLetter: true,
          deadLetterReason: blockedReason, lastError: consent.reason || blockedReason,
          claimedByWorkerId: null, leaseExpiresAt: null } });
        if (changed.count && attempt.communicationLogId) await tx.communicationLog.update({
          where: { id: attempt.communicationLogId },
          data: { status: CommunicationStatus.FAILED, errorMessage: consent.reason || blockedReason },
        });
      });
      return { attemptId: attempt.id, outcome: "DEAD_LETTER", error: blockedReason };
    }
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
          languageCode: attempt.templateLanguageCode || "en",
          parameters: Array.isArray(attempt.templateParameters) ? attempt.templateParameters : [],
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

      if (result.success && !result.providerMessageId) throw new Error("Provider acceptance requires reconciliation.");
      if (result.success && result.providerMessageId) {
        const saved = await prisma.$transaction(async (tx) => {
          const changed = await tx.whatsAppMessageAttempt.updateMany({ where: {
            id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId,
            status: WhatsAppDeliveryStatus.SUBMITTING, leaseExpiresAt: { gt: new Date() },
          }, data: {
            status: WhatsAppDeliveryStatus.SENT, providerMessageId: result.providerMessageId,
            attemptCount: nextAttemptCount, sentAt: new Date(), claimedByWorkerId: null,
            leaseExpiresAt: null, lastError: null,
          } });
          if (!changed.count) return false;
          if (attempt.communicationLogId) await tx.communicationLog.update({
            where: { id: attempt.communicationLogId }, data: {
              status: CommunicationStatus.SENT, providerMessageId: result.providerMessageId, sentAt: new Date(),
            },
          });
          return true;
        });
        return { attemptId: attempt.id, outcome: saved ? "SENT" : "LEASE_EXPIRED" };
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
    } catch {
      // Any exception after submission may hide provider acceptance, including a database failure.
      await prisma.whatsAppMessageAttempt.updateMany({ where: {
        id: attempt.id, claimedByWorkerId: attempt.claimedByWorkerId, status: WhatsAppDeliveryStatus.SUBMITTING,
      }, data: {
        status: WhatsAppDeliveryStatus.UNKNOWN_OUTCOME, claimedByWorkerId: null, leaseExpiresAt: null,
        attemptCount: nextAttemptCount, lastError: "Submission outcome unknown; await verified provider reconciliation before retrying.",
      } });
      return { attemptId: attempt.id, outcome: "UNKNOWN_OUTCOME", error: "Submission outcome requires review." };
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

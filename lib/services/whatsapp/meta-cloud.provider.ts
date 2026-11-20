import { IWhatsAppProvider } from "./provider.interface";
import {
  WhatsAppProviderType,
  WhatsAppConnectionStatus,
  ProcessedWebhookEvent,
  WhatsAppDeliveryStatus,
} from "./types";
import crypto from "crypto";

export interface MetaCloudProviderConfig {
  phoneNumberId?: string;
  wabaId?: string;
  accessToken?: string;
  appSecret?: string;
  webhookVerifyToken?: string;
  apiVersion?: string;
  senderNumber?: string;
  isLiveSendingEnabled?: boolean;
}

export class MetaCloudWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = WhatsAppProviderType.META_CLOUD_API;
  private config: MetaCloudProviderConfig;

  constructor(config?: MetaCloudProviderConfig) {
    this.config = {
      phoneNumberId: config?.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID,
      wabaId: config?.wabaId || process.env.WHATSAPP_WABA_ID,
      accessToken: config?.accessToken || process.env.WHATSAPP_ACCESS_TOKEN,
      appSecret: config?.appSecret || process.env.WHATSAPP_APP_SECRET,
      webhookVerifyToken: config?.webhookVerifyToken || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
      apiVersion: config?.apiVersion || process.env.WHATSAPP_API_VERSION || "v26.0",
      senderNumber: config?.senderNumber || process.env.WHATSAPP_SENDER_NUMBER || "7566035253",
      isLiveSendingEnabled: config?.isLiveSendingEnabled ?? (process.env.WHATSAPP_LIVE_ENABLED === "true"),
    };
  }

  private get baseUrl(): string {
    return `https://graph.facebook.com/${this.config.apiVersion}/${this.config.phoneNumberId}`;
  }

  public isConfigured(): boolean {
    return Boolean(this.config.phoneNumberId && this.config.accessToken);
  }

  async sendMessage(params: {
    normalizedPhone: string;
    message: string;
    idempotencyKey?: string;
    bizOpaqueCallbackData?: string;
    signal?: AbortSignal;
  }): Promise<{
    success: boolean;
    providerMessageId?: string;
    status: "SENT" | "PENDING" | "FAILED";
    error?: string;
    errorCode?: string | number;
  }> {
    if (!this.config.isLiveSendingEnabled) {
      // Safety Circuit Breaker: Prevents accidental live production WhatsApp dispatches
      return {
        success: false,
        status: "FAILED",
        error: "Live sending is disabled by circuit breaker. Enable live sending in WhatsApp Founder Settings before contacting external numbers.",
      };
    }

    if (!this.isConfigured()) {
      return {
        success: false,
        status: "FAILED",
        error: "Meta WhatsApp Cloud API is not configured (missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN).",
      };
    }

    const payload: any = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: params.normalizedPhone,
      type: "text",
      text: {
        preview_url: false,
        body: params.message,
      },
    };

    if (params.bizOpaqueCallbackData) {
      payload.biz_opaque_callback_data = params.bizOpaqueCallbackData;
    }

    try {
      const response = await fetch(`${this.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: params.signal || AbortSignal.timeout(25_000),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        const errObj = data.error || {};
        const code = errObj.code || response.status;
        let errorMessage = errObj.message || `Meta Cloud API error (${response.status})`;
        if (code === 131047 || errObj.error_subcode === 131047 || (typeof errorMessage === "string" && errorMessage.includes("24 hours"))) {
          errorMessage = "Meta Business Messaging Policy (Error 131047): Free-form text messages cannot be sent outside the 24-hour customer service window. An approved WhatsApp template message is required.";
        }
        return {
          success: false,
          status: "FAILED",
          error: errorMessage,
          errorCode: code,
        };
      }

      const messageId = data.messages?.[0]?.id;
      return {
        success: true,
        providerMessageId: messageId,
        status: "SENT",
      };
    } catch {
      throw Object.assign(new Error("Provider response unavailable after submission; outcome unknown."), { name: "AbortError" });
    }
  }

  async sendTemplate(params: {
    normalizedPhone: string;
    templateName: string;
    languageCode?: string;
    parameters: Array<{ type: string; text?: string; [key: string]: any }>;
    idempotencyKey?: string;
    bizOpaqueCallbackData?: string;
    signal?: AbortSignal;
  }): Promise<{
    success: boolean;
    providerMessageId?: string;
    status: "SENT" | "PENDING" | "FAILED";
    error?: string;
    errorCode?: string | number;
  }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        status: "FAILED",
        error: "Meta WhatsApp Cloud API is not configured.",
      };
    }

    if (!this.config.isLiveSendingEnabled) {
      return {
        success: false,
        status: "FAILED",
        error: "Live sending is disabled by circuit breaker in WhatsApp settings.",
      };
    }

    const payload: any = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: params.normalizedPhone,
      type: "template",
      template: {
        name: params.templateName.toLowerCase(),
        language: {
          code: params.languageCode || "en",
        },
        components: [
          {
            type: "body",
            parameters: params.parameters,
          },
        ],
      },
    };

    if (params.bizOpaqueCallbackData) {
      payload.biz_opaque_callback_data = params.bizOpaqueCallbackData;
    }

    try {
      const response = await fetch(`${this.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: params.signal || AbortSignal.timeout(25_000),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        const errObj = data.error || {};
        return {
          success: false,
          status: "FAILED",
          error: errObj.message || `Meta Template dispatch failed (${response.status})`,
          errorCode: errObj.code || response.status,
        };
      }

      const messageId = data.messages?.[0]?.id;
      return {
        success: true,
        providerMessageId: messageId,
        status: "SENT",
      };
    } catch {
      throw Object.assign(new Error("Provider response unavailable after submission; outcome unknown."), { name: "AbortError" });
    }
  }

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    const isConfig = this.isConfigured();
    const nowIso = new Date().toISOString();

    if (!isConfig) {
      return {
        provider: this.name,
        connected: false,
        statusText: "Meta Cloud API credentials missing (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN).",
        senderNumber: this.config.senderNumber || "Not configured",
        apiVersion: this.config.apiVersion,
        isLiveSendingEnabled: Boolean(this.config.isLiveSendingEnabled),
        lastCheckedAt: nowIso,
      };
    }

    try {
      // Query Meta Graph API for Phone Number Details
      const res = await fetch(`https://graph.facebook.com/${this.config.apiVersion}/${this.config.phoneNumberId}?fields=verified_name,display_phone_number,quality_rating,code_verification_status`, {
        headers: {
          Authorization: `Bearer ${this.config.accessToken}`,
        },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return {
          provider: this.name,
          connected: false,
          statusText: `Meta API returned HTTP ${res.status}: ${err.error?.message || "Invalid Token or Phone ID"}`,
          senderNumber: this.config.senderNumber || "",
          apiVersion: this.config.apiVersion,
          isLiveSendingEnabled: Boolean(this.config.isLiveSendingEnabled),
          lastCheckedAt: nowIso,
          error: err.error?.message,
        };
      }

      const details = await res.json();
      return {
        provider: this.name,
        connected: true,
        statusText: `Verified WhatsApp Business (${details.verified_name || "Official Account"}) — Quality: ${details.quality_rating || "GREEN"}`,
        senderNumber: details.display_phone_number || this.config.senderNumber || "",
        wabaId: this.config.wabaId,
        phoneId: this.config.phoneNumberId,
        apiVersion: this.config.apiVersion,
        isLiveSendingEnabled: Boolean(this.config.isLiveSendingEnabled),
        lastCheckedAt: nowIso,
      };
    } catch (err: any) {
      return {
        provider: this.name,
        connected: false,
        statusText: "Connection error contacting Meta Graph endpoint",
        senderNumber: this.config.senderNumber || "",
        apiVersion: this.config.apiVersion,
        isLiveSendingEnabled: Boolean(this.config.isLiveSendingEnabled),
        lastCheckedAt: nowIso,
        error: err.message,
      };
    }
  }

  /**
   * Verify X-Hub-Signature-256 header using SHA-256 HMAC against WHATSAPP_APP_SECRET
   */
  verifyWebhookSignature(rawBody: string, signatureHeader?: string | null): boolean {
    const secret = this.config.appSecret;
    if (!secret) {
      // If no app secret configured in dev, fail closed unless in non-prod test mode
      return false;
    }

    if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
      return false;
    }

    const expectedHash = signatureHeader.slice(7);
    if (!/^[a-f0-9]{64}$/i.test(expectedHash)) return false;
    const computedHmac = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

    return crypto.timingSafeEqual(
      Buffer.from(computedHmac, "hex"),
      Buffer.from(expectedHash, "hex")
    );
  }

  /**
   * Parse standard Meta WhatsApp Cloud webhook entry payloads into normalized events
   */
  parseWebhookPayload(payload: any): ProcessedWebhookEvent[] {
    const events: ProcessedWebhookEvent[] = [];

    if (!payload?.entry || !Array.isArray(payload.entry)) {
      return events;
    }

    for (const entry of payload.entry) {
      const changes = entry.changes || [];
      for (const change of changes) {
        if (change.field !== "messages") continue;
        const val = change.value || {};

        // 1. Process Message Status Updates (Delivery Receipts)
        if (Array.isArray(val.statuses)) {
          for (const statusObj of val.statuses) {
            const providerMsgId = statusObj.id;
            const metaStatus = (statusObj.status || "").toLowerCase();
            const recipientPhone = statusObj.recipient_id;
            const timestamp = statusObj.timestamp ? new Date(Number(statusObj.timestamp) * 1000) : new Date();

            let normalizedStatus: WhatsAppDeliveryStatus = WhatsAppDeliveryStatus.SENT;
            if (metaStatus === "delivered") normalizedStatus = WhatsAppDeliveryStatus.DELIVERED;
            else if (metaStatus === "read") normalizedStatus = WhatsAppDeliveryStatus.READ;
            else if (metaStatus === "failed") normalizedStatus = WhatsAppDeliveryStatus.FAILED;

            const eventId = `meta_status_${providerMsgId}_${metaStatus}_${statusObj.timestamp || Date.now()}`;
            const bizOpaqueCallbackData = statusObj.biz_opaque_callback_data || undefined;

            events.push({
              eventId,
              eventType: `status.${metaStatus}`,
              provider: this.name,
              providerMessageId: providerMsgId,
              recipientPhone,
              bizOpaqueCallbackData,
              status: normalizedStatus,
              timestamp,
              rawPayload: statusObj,
              error: statusObj.errors?.[0]?.message,
            });
          }
        }

        // 2. Process Inbound Messages
        if (Array.isArray(val.messages)) {
          for (const msgObj of val.messages) {
            const providerMsgId = msgObj.id;
            const senderPhone = msgObj.from;
            const msgType = msgObj.type;
            const timestamp = msgObj.timestamp ? new Date(Number(msgObj.timestamp) * 1000) : new Date();

            let inboundText = "";
            if (msgType === "text") {
              inboundText = msgObj.text?.body || "";
            } else if (msgType === "button") {
              inboundText = msgObj.button?.text || "";
            } else if (msgType === "interactive") {
              inboundText = msgObj.interactive?.button_reply?.title || msgObj.interactive?.list_reply?.title || "";
            } else {
              inboundText = `[Inbound ${msgType || "media"} message]`;
            }

            const senderContact = val.contacts?.find((c: any) => c.wa_id === senderPhone);
            const senderName = senderContact?.profile?.name || `WhatsApp Contact (+${senderPhone})`;
            const eventId = `meta_msg_${providerMsgId}`;

            events.push({
              eventId,
              eventType: "message.inbound",
              provider: this.name,
              providerMessageId: providerMsgId,
              recipientPhone: senderPhone,
              timestamp,
              inboundText,
              senderName,
              rawPayload: msgObj,
            });
          }
        }
      }
    }

    return events;
  }
}

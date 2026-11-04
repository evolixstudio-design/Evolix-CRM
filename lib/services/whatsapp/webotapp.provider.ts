import { IWhatsAppProvider } from "./provider.interface";
import {
  WhatsAppProviderType,
  WhatsAppConnectionStatus,
  ProcessedWebhookEvent,
  WhatsAppDeliveryStatus,
} from "./types";
import crypto from "crypto";

export interface WebotAppProviderConfig {
  gatewayUrl?: string;
  apiKey?: string;
  sessionId?: string;
  webhookSecret?: string;
  senderNumber?: string;
}

export class WebotAppWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = WhatsAppProviderType.WEBOTAPP_GATEWAY;
  private config: WebotAppProviderConfig;

  private static assertNotProduction(): void {
    const isProduction = process.env.NODE_ENV === "production" || process.env.APP_ENV === "production";
    if (isProduction) {
      throw new Error(
        "Security Policy Violation: WebotApp WhatsGateway is strictly quarantined and forbidden in production environments (Audit Findings: Hardcoded credentials, SSRF vulnerabilities, lack of multi-tenant isolation)."
      );
    }
  }

  constructor(config?: WebotAppProviderConfig) {
    WebotAppWhatsAppProvider.assertNotProduction();
    this.config = {
      gatewayUrl: config?.gatewayUrl || process.env.WHATSAPP_GATEWAY_URL,
      apiKey: config?.apiKey || process.env.WHATSAPP_GATEWAY_API_KEY,
      sessionId: config?.sessionId || process.env.WHATSAPP_GATEWAY_SESSION_ID || "default",
      webhookSecret: config?.webhookSecret || process.env.WHATSAPP_GATEWAY_WEBHOOK_SECRET,
      senderNumber: config?.senderNumber || process.env.WHATSAPP_SENDER_NUMBER || "7566035253",
    };
  }

  public isConfigured(): boolean {
    WebotAppWhatsAppProvider.assertNotProduction();
    return Boolean(this.config.gatewayUrl && this.config.apiKey);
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
    WebotAppWhatsAppProvider.assertNotProduction();
    if (!this.isConfigured()) {
      return {
        success: false,
        status: "FAILED",
        error: "WebotApp WhatsGateway is not configured (missing WHATSAPP_GATEWAY_URL or WHATSAPP_GATEWAY_API_KEY).",
      };
    }

    const jid = `${params.normalizedPhone}@s.whatsapp.net`;
    const targetUrl = `${this.config.gatewayUrl?.replace(/\/+$/, "")}/api/messages/${encodeURIComponent(this.config.sessionId || "default")}/${encodeURIComponent(jid)}/send`;

    try {
      const response = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": this.config.apiKey || "",
        },
        body: JSON.stringify({
          message: params.message,
          bizOpaqueCallbackData: params.bizOpaqueCallbackData,
        }),
        signal: params.signal,
      });

      const data = await response.json();

      if (!response.ok || !data.status) {
        return {
          success: false,
          status: "FAILED",
          error: data.message || `WhatsGateway HTTP ${response.status}`,
          errorCode: response.status,
        };
      }

      return {
        success: true,
        providerMessageId: data.messageId || data.id,
        status: "SENT",
      };
    } catch (err: any) {
      return {
        success: false,
        status: "FAILED",
        error: err.message || "Failed to communicate with WhatsGateway server",
      };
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
    WebotAppWhatsAppProvider.assertNotProduction();
    // WhatsGateway / Baileys does not have native Meta Cloud API template registration.
    // We compose the parameters into the text payload.
    const textLines = params.parameters.map((p) => p.text).filter(Boolean);
    const simulatedBody = `[Template: ${params.templateName}]\n${textLines.join(" ")}`;

    return this.sendMessage({
      normalizedPhone: params.normalizedPhone,
      message: simulatedBody,
      idempotencyKey: params.idempotencyKey,
      bizOpaqueCallbackData: params.bizOpaqueCallbackData,
      signal: params.signal,
    });
  }

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    WebotAppWhatsAppProvider.assertNotProduction();
    const isConfig = this.isConfigured();
    const nowIso = new Date().toISOString();

    if (!isConfig) {
      return {
        provider: this.name,
        connected: false,
        statusText: "WebotApp WhatsGateway is not configured (Decoupled Candidate Mode).",
        senderNumber: this.config.senderNumber || "Not configured",
        isLiveSendingEnabled: false,
        lastCheckedAt: nowIso,
      };
    }

    try {
      const response = await fetch(`${this.config.gatewayUrl?.replace(/\/+$/, "")}/api/sessions`, {
        headers: {
          "X-API-Key": this.config.apiKey || "",
        },
      });

      if (!response.ok) {
        return {
          provider: this.name,
          connected: false,
          statusText: `WhatsGateway returned HTTP ${response.status}`,
          senderNumber: this.config.senderNumber || "",
          isLiveSendingEnabled: false,
          lastCheckedAt: nowIso,
        };
      }

      const data = await response.json();
      const isConnected = data.sessions?.some((s: any) => s.status === "CONNECTED" || s.connected);

      return {
        provider: this.name,
        connected: Boolean(isConnected),
        statusText: isConnected ? "WhatsGateway Connected (Unofficial Baileys Transport)" : "Gateway Running (Device Pairing Required)",
        senderNumber: this.config.senderNumber || "",
        isLiveSendingEnabled: true,
        lastCheckedAt: nowIso,
      };
    } catch (err: any) {
      return {
        provider: this.name,
        connected: false,
        statusText: "Could not reach WhatsGateway host",
        senderNumber: this.config.senderNumber || "",
        isLiveSendingEnabled: false,
        lastCheckedAt: nowIso,
        error: err.message,
      };
    }
  }

  verifyWebhookSignature(rawBody: string, signatureHeader?: string | null): boolean {
    const secret = this.config.webhookSecret;
    if (!secret) return false;

    if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
      return false;
    }

    const expectedHash = signatureHeader.slice(7);
    const computed = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

    return crypto.timingSafeEqual(Buffer.from(computed, "hex"), Buffer.from(expectedHash, "hex"));
  }

  parseWebhookPayload(payload: any): ProcessedWebhookEvent[] {
    const events: ProcessedWebhookEvent[] = [];
    if (!payload?.event) return events;

    const eventType = payload.event;
    const eventId = `gw_${payload.sessionId || "sess"}_${payload.timestamp || Date.now()}`;

    if (eventType === "message.received" || eventType === "messages.upsert") {
      const data = payload.data || {};
      events.push({
        eventId,
        eventType: "message.inbound",
        provider: this.name,
        providerMessageId: data.key?.id || data.id,
        recipientPhone: (data.key?.remoteJid || data.from || "").replace(/@.*$/, ""),
        inboundText: data.message?.conversation || data.text || "",
        senderName: data.pushName || "WhatsApp User",
        timestamp: new Date(),
        rawPayload: payload,
      });
    } else if (eventType === "message.status" || eventType === "messages.update") {
      const data = payload.data || {};
      let status: WhatsAppDeliveryStatus = WhatsAppDeliveryStatus.SENT;
      if (data.status === 3 || data.status === "DELIVERY_ACK") status = WhatsAppDeliveryStatus.DELIVERED;
      else if (data.status === 4 || data.status === "READ") status = WhatsAppDeliveryStatus.READ;

      events.push({
        eventId,
        eventType: "status.update",
        provider: this.name,
        providerMessageId: data.key?.id || data.id,
        status,
        timestamp: new Date(),
        rawPayload: payload,
      });
    }

    return events;
  }
}

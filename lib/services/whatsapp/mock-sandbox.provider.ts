import { IWhatsAppProvider } from "./provider.interface";
import {
  WhatsAppProviderType,
  WhatsAppConnectionStatus,
  ProcessedWebhookEvent,
  WhatsAppDeliveryStatus,
} from "./types";
import crypto from "crypto";

export class MockSandboxWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = WhatsAppProviderType.MOCK_SANDBOX;
  private appSecret: string;
  private senderNumber: string;

  constructor(options?: { appSecret?: string; senderNumber?: string }) {
    this.appSecret = options?.appSecret || process.env.WHATSAPP_APP_SECRET || "evolix_mock_app_secret_12345";
    this.senderNumber = options?.senderNumber || process.env.WHATSAPP_SENDER_NUMBER || "7566035253";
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
    if (params.signal?.aborted) {
      const abortErr = new Error("Operation aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    // Simulated failure for test numbers ending in '0000'
    if (params.normalizedPhone.endsWith("0000")) {
      return {
        success: false,
        status: "FAILED",
        error: "Simulated sandbox error: recipient phone number is not registered on WhatsApp.",
        errorCode: 131026,
      };
    }

    const mockId = `mock_wamid_${crypto.randomBytes(12).toString("hex")}`;
    return {
      success: true,
      providerMessageId: mockId,
      status: "SENT",
    };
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
    if (params.signal?.aborted) {
      const abortErr = new Error("Operation aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (params.normalizedPhone.endsWith("0000")) {
      return {
        success: false,
        status: "FAILED",
        error: "Simulated sandbox error: recipient not reachable.",
        errorCode: 131026,
      };
    }

    const mockId = `mock_wamid_tpl_${crypto.randomBytes(12).toString("hex")}`;
    return {
      success: true,
      providerMessageId: mockId,
      status: "SENT",
    };
  }

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    return {
      provider: this.name,
      connected: true,
      statusText: "Evolix Sandbox Simulated Provider (Active & Ready)",
      senderNumber: this.senderNumber,
      apiVersion: "sandbox-v1",
      isLiveSendingEnabled: true,
      lastCheckedAt: new Date().toISOString(),
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHeader?: string | null): boolean {
    if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
      return false;
    }
    const expectedHash = signatureHeader.slice(7);
    if (!/^[a-f0-9]{64}$/i.test(expectedHash)) return false;
    const computedHmac = crypto.createHmac("sha256", this.appSecret).update(rawBody).digest("hex");

    return crypto.timingSafeEqual(
      Buffer.from(computedHmac, "hex"),
      Buffer.from(expectedHash, "hex")
    );
  }

  generateTestSignature(rawBody: string): string {
    const hash = crypto.createHmac("sha256", this.appSecret).update(rawBody).digest("hex");
    return `sha256=${hash}`;
  }

  parseWebhookPayload(payload: any): ProcessedWebhookEvent[] {
    const events: ProcessedWebhookEvent[] = [];

    // Support standard Meta Cloud API entry payloads in Mock Sandbox
    if (payload?.entry && Array.isArray(payload.entry)) {
      for (const entry of payload.entry) {
        const changes = entry.changes || [];
        for (const change of changes) {
          if (change.field !== "messages") continue;
          const val = change.value || {};
          if (Array.isArray(val.statuses)) {
            for (const statusObj of val.statuses) {
              const providerMsgId = statusObj.id;
              const metaStatus = (statusObj.status || "").toLowerCase();
              const recipientPhone = statusObj.recipient_id;
              let normalizedStatus: WhatsAppDeliveryStatus = WhatsAppDeliveryStatus.SENT;
              if (metaStatus === "delivered") normalizedStatus = WhatsAppDeliveryStatus.DELIVERED;
              else if (metaStatus === "read") normalizedStatus = WhatsAppDeliveryStatus.READ;
              else if (metaStatus === "failed") normalizedStatus = WhatsAppDeliveryStatus.FAILED;

              const bizOpaqueCallbackData = statusObj.biz_opaque_callback_data || undefined;

              events.push({
                eventId: `mock_meta_${providerMsgId}_${metaStatus}_${statusObj.timestamp || Date.now()}`,
                eventType: `status.${metaStatus}`,
                provider: this.name,
                providerMessageId: providerMsgId,
                recipientPhone,
                bizOpaqueCallbackData,
                status: normalizedStatus,
                timestamp: statusObj.timestamp ? new Date(Number(statusObj.timestamp) * 1000) : new Date(),
                rawPayload: statusObj,
                error: statusObj.errors?.[0]?.message,
              });
            }
          }
        }
      }
      return events;
    }

    if (payload?.event === "mock.delivery") {
      events.push({
        eventId: payload.eventId || `mock_event_${Date.now()}`,
        eventType: "status.delivered",
        provider: this.name,
        providerMessageId: payload.providerMessageId,
        recipientPhone: payload.recipientPhone,
        bizOpaqueCallbackData: payload.bizOpaqueCallbackData,
        status: WhatsAppDeliveryStatus.DELIVERED,
        timestamp: new Date(),
        rawPayload: payload,
      });
    } else if (payload?.event === "mock.read") {
      events.push({
        eventId: payload.eventId || `mock_event_${Date.now()}`,
        eventType: "status.read",
        provider: this.name,
        providerMessageId: payload.providerMessageId,
        recipientPhone: payload.recipientPhone,
        bizOpaqueCallbackData: payload.bizOpaqueCallbackData,
        status: WhatsAppDeliveryStatus.READ,
        timestamp: new Date(),
        rawPayload: payload,
      });
    } else if (payload?.event === "mock.inbound") {
      events.push({
        eventId: payload.eventId || `mock_event_${Date.now()}`,
        eventType: "message.inbound",
        provider: this.name,
        providerMessageId: payload.providerMessageId || `mock_inbound_${Date.now()}`,
        recipientPhone: payload.from,
        timestamp: new Date(),
        inboundText: payload.text,
        senderName: payload.senderName || "Mock Contact",
        rawPayload: payload,
      });
    }
    return events;
  }
}


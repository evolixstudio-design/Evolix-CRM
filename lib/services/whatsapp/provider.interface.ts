import {
  WhatsAppProviderType,
  SendWhatsAppMessageParams,
  SendWhatsAppTemplateParams,
  SendWhatsAppResult,
  WhatsAppConnectionStatus,
  ProcessedWebhookEvent,
} from "./types";

export interface IWhatsAppProvider {
  readonly name: WhatsAppProviderType;

  /**
   * Send a free-form or direct text message to a validated recipient
   */
  sendMessage(params: {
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
  }>;

  /**
   * Send an approved WhatsApp template with dynamic parameters
   */
  sendTemplate(params: {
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
  }>;

  /**
   * Inspect current connection health and authentication status
   */
  getConnectionStatus(): Promise<WhatsAppConnectionStatus>;

  /**
   * Verify cryptographic webhook payload signature
   */
  verifyWebhookSignature(
    rawBody: string,
    signatureHeader?: string | null
  ): boolean;

  /**
   * Normalize inbound provider webhook event into Evolix format
   */
  parseWebhookPayload(payload: any): ProcessedWebhookEvent[];
}


import {
  SendcorexSendPayload,
  SendcorexSendSuccessResponse,
  SendcorexClientError,
  SendcorexAuthError,
  SendcorexRateLimitError,
} from "./types";

export interface SendcorexClientConfig {
  apiKey?: string;
  fromEmail?: string;
  senderName?: string;
  replyTo?: string;
  apiUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * Mask secret string for safe logging
 */
export function maskSecret(secret?: string | null): string {
  if (!secret) return "[NOT_CONFIGURED]";
  if (secret.length <= 8) return "********";
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

/**
 * Server-only client for Sendcorex Developer Email API
 * Endpoint: POST https://mail.sendcorex.com/v3.0/send
 */
export class SendcorexClient {
  private apiKey: string;
  private fromEmail: string;
  private senderName: string;
  private replyTo: string;
  private apiUrl: string;
  private timeoutMs: number;
  private maxRetries: number;

  constructor(config?: SendcorexClientConfig) {
    this.apiKey = config?.apiKey || process.env.SENDCOREX_API_KEY || "";
    this.fromEmail = config?.fromEmail || process.env.SENDCOREX_FROM_EMAIL || "hello@outreach.evolix-studio.in";
    this.senderName = config?.senderName || process.env.SENDCOREX_SENDER_NAME || "EVOLIX STUDIO";
    this.replyTo = config?.replyTo || process.env.SENDCOREX_REPLY_TO || "hello@outreach.evolix-studio.in";
    this.apiUrl = config?.apiUrl || process.env.SENDCOREX_API_URL || "https://mail.sendcorex.com/v3.0/send";
    this.timeoutMs = config?.timeoutMs || 10000;
    this.maxRetries = config?.maxRetries ?? 2;
  }

  /**
   * Check if live Sendcorex sending is configured and enabled
   */
  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public getSenderIdentity(): { email: string; name: string; formatted: string; replyTo: string } {
    return {
      email: this.fromEmail,
      name: this.senderName,
      formatted: `${this.senderName} <${this.fromEmail}>`,
      replyTo: this.replyTo,
    };
  }

  /**
   * Send an email through Sendcorex v3.0 REST API with bounded retries and timeouts
   */
  public async sendEmail(params: {
    to: string | string[];
    subject: string;
    html: string;
    text?: string;
    fromEmail?: string;
    fromName?: string;
    replyTo?: string;
    idempotencyKey?: string;
  }): Promise<SendcorexSendSuccessResponse> {
    if (!this.isConfigured()) {
      throw new SendcorexAuthError("Sendcorex Developer API key is not configured in server environment (SENDCOREX_API_KEY).");
    }

    const senderEmail = params.fromEmail || this.fromEmail;
    const senderName = params.fromName || this.senderName;
    const formattedFrom = senderName ? `${senderName} <${senderEmail}>` : senderEmail;
    const replyToAddress = params.replyTo || this.replyTo;

    const payload: SendcorexSendPayload = {
      from: formattedFrom,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
      reply_to: replyToAddress,
    };

    let attempt = 0;
    let lastError: Error | null = null;

    while (attempt <= this.maxRetries) {
      attempt++;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers: Record<string, string> = {
          "Authorization": `Bearer ${this.apiKey.trim()}`,
          "Content-Type": "application/json",
          "Accept": "application/json",
        };

        if (params.idempotencyKey) {
          headers["Idempotency-Key"] = params.idempotencyKey;
          headers["X-Idempotency-Key"] = params.idempotencyKey;
        }

        const response = await fetch(this.apiUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        // Parse Response
        let responseJson: any = null;
        try {
          responseJson = await response.json();
        } catch {
          // If non-JSON returned, fallback to text
          responseJson = null;
        }

        if (response.ok) {
          // Sendcorex returns { id: "msg_...", message: "Queued" } or similar
          const messageId = responseJson?.id || responseJson?.message_id || responseJson?.data?.id || `scx_${Date.now()}`;
          return {
            id: String(messageId),
            message: responseJson?.message || "Queued",
            status: responseJson?.status || "QUEUED",
          };
        }

        // Handle specific HTTP Status Codes
        const errorMessage = responseJson?.error?.message || responseJson?.message || `Sendcorex API error (${response.status})`;
        const errorCode = responseJson?.error?.code || `HTTP_${response.status}`;

        if (response.status === 401 || response.status === 403) {
          throw new SendcorexAuthError(`Sendcorex authentication rejected: ${errorMessage}`);
        }

        if (response.status === 429) {
          throw new SendcorexRateLimitError(`Sendcorex rate limit exceeded: ${errorMessage}`);
        }

        // 4xx errors are not retryable client errors (e.g. invalid domain, bad email format)
        if (response.status >= 400 && response.status < 500) {
          throw new SendcorexClientError(errorMessage, response.status, errorCode, false);
        }

        // 5xx errors are potentially transient server errors -> retryable
        throw new SendcorexClientError(errorMessage, response.status, errorCode, true);
      } catch (err: any) {
        clearTimeout(timeoutId);

        if (err.name === "AbortError") {
          lastError = new SendcorexClientError(`Sendcorex API timed out after ${this.timeoutMs}ms`, 504, "TIMEOUT", true);
        } else {
          lastError = err;
        }

        // Only retry if marked retryable and haven't exceeded maxRetries
        const isRetryable = (lastError as any).isRetryable === true;
        if (!isRetryable || attempt > this.maxRetries) {
          break;
        }

        // Exponential backoff before retry (e.g. 500ms, 1500ms)
        const backoffMs = attempt * 750;
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw lastError || new SendcorexClientError("Unknown Sendcorex communication failure");
  }
}

// Export singleton instance initialized from environment
export const sendcorexClient = new SendcorexClient();

import { z } from "zod";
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
  return "[REDACTED]";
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
    isMarketing?: boolean;
    scheduledAt?: string;
    inReplyTo?: string;
  }): Promise<SendcorexSendSuccessResponse> {
    if (!this.isConfigured()) {
      throw new SendcorexAuthError("Sendcorex Developer API key is not configured in server environment (SENDCOREX_API_KEY).");
    }
    if(params.inReplyTo)throw new SendcorexClientError('Use the native mailbox reply operation to preserve conversations.');

    const senderEmail = params.fromEmail || this.fromEmail;
    const senderName = params.fromName || this.senderName;
    z.email().parse(senderEmail);
    z.union([z.email(), z.array(z.email()).min(1).max(1)]).parse(params.to);
    if (!params.idempotencyKey || !/^[A-Za-z0-9_:.-]{1,255}$/.test(params.idempotencyKey)) throw new SendcorexClientError("A stable idempotency key is required.");
    if (this.apiUrl !== "https://mail.sendcorex.com/v3.0/send") throw new SendcorexClientError("Untrusted Sendcorex endpoint.");
    const replyToAddress = params.replyTo || this.replyTo;

    const payload: SendcorexSendPayload = {
      from: senderEmail,
      senderName,
      to: params.to,
      subject: params.subject,
      body: params.html,
      replyTo: z.email().parse(replyToAddress),
      transactional: !params.isMarketing,
      ...(params.isMarketing?{unsubscribe:true}:{}),
      ...(params.scheduledAt?{scheduled_at:z.string().datetime().parse(params.scheduledAt)}:{}),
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

        }

        const response = await fetch(this.apiUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
          redirect: "error",
        });

        // Keep the deadline active while reading the response.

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
          const messageId = responseJson?.id;
          if (responseJson?.success !== true || typeof messageId !== "string" || !messageId) {
            throw new SendcorexClientError("Provider acceptance could not be confirmed.", 502, "UNKNOWN_OUTCOME", false);
          }
          clearTimeout(timeoutId);
          return {
            id: String(messageId),
            message: responseJson?.message || "Queued",
            status: responseJson?.status || "QUEUED",
          };
        }

        // Handle specific HTTP Status Codes
        const errorMessage = `Sendcorex rejected the request (HTTP ${response.status}).`;
        const errorCode = responseJson?.code || responseJson?.error?.code || `HTTP_${response.status}`;

        if (response.status === 401 || response.status === 403) {
          throw new SendcorexClientError(errorMessage, response.status, errorCode, false);
        }

        if (response.status === 409) {
          throw new SendcorexClientError("Request is still processing. Retry with the same key.", 409, "IN_PROGRESS", true);
        }

        if (response.status === 429) {
          const error = new SendcorexClientError(errorMessage, 429, errorCode, false);
          const seconds = Number(response.headers.get("retry-after") || "1");
          const delay = Number.isFinite(seconds) ? seconds * 1000 : 5000;
          Object.assign(error, { retryAfterMs: Math.max(0, delay) });
          throw error;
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
          lastError = err instanceof SendcorexClientError ? err : new SendcorexClientError("Sendcorex network outcome is unknown.", 502, "NETWORK_ERROR", true);
        }

        // Only retry if marked retryable and haven't exceeded maxRetries
        const isRetryable = (lastError as any).isRetryable === true;
        if (!isRetryable || attempt > this.maxRetries) {
          break;
        }

        // Exponential backoff before retry (e.g. 500ms, 1500ms)
        const backoffMs = Math.max(Number((lastError as unknown as { retryAfterMs?: number }).retryAfterMs || 0), Math.min(4000, 750 * 2 ** (attempt - 1)));
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    throw lastError || new SendcorexClientError("Unknown Sendcorex communication failure");
  }
  public async cancelScheduled(id:string):Promise<boolean>{
    z.string().uuid().parse(id);if(!this.isConfigured())throw new SendcorexAuthError();
    const response=await fetch(`https://mail.sendcorex.com/v3.0/${id}/cancel`,{method:'POST',headers:{Authorization:`Bearer ${this.apiKey.trim()}`,'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(this.timeoutMs)});
    if(!response.ok)return false;const data=await response.json();return data?.success===true&&data.code==='EMAIL_CANCELLED';
  }
}

// Export singleton instance initialized from environment
export const sendcorexClient = new SendcorexClient({timeoutMs:5000,maxRetries:0});

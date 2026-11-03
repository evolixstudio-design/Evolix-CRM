/**
 * Evolution Go WhatsApp API Service
 * Integration with Evolution Go (Go + whatsmeow engine)
 * Configured for Evolix Studio sender: +91 75660 35253
 */

import { normalizePhoneNumber } from "@/lib/communication/constants";

export const EVOLIX_OFFICIAL_WHATSAPP = "7566035253";
export const EVOLIX_DEFAULT_INSTANCE = "evolix_7566035253";

export interface EvolutionGoConfig {
  apiUrl?: string;
  apiKey?: string;
  senderNumber?: string;
  defaultInstance?: string;
}

export interface SendTextMessageParams {
  recipientPhone: string;
  message: string;
  instanceName?: string;
}

export interface SendMediaMessageParams {
  recipientPhone: string;
  mediaUrl: string;
  caption?: string;
  mediaType?: "image" | "video" | "audio" | "document";
  fileName?: string;
  instanceName?: string;
}

export interface EvolutionGoResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  messageId?: string;
  statusCode?: number;
}

export interface InstanceStatus {
  instanceName: string;
  senderNumber: string;
  state: "open" | "connecting" | "close" | "refused" | "unknown";
  connected: boolean;
  qrCode?: string | null;
}

class EvolutionGoService {
  private _activeSenderNumber?: string;

  public setSenderNumber(num: string) {
    this._activeSenderNumber = num ? normalizePhoneNumber(num) : undefined;
  }

  public get senderNumber(): string {
    return this._activeSenderNumber || process.env.EVOLUTION_GO_SENDER_NUMBER || EVOLIX_OFFICIAL_WHATSAPP;
  }

  private get baseUrl(): string {
    const url = process.env.EVOLUTION_GO_API_URL || "http://localhost:8085";
    return url.replace(/\/+$/, "");
  }

  private get apiKey(): string {
    return process.env.EVOLUTION_GO_API_KEY || "evolix-secure-key";
  }

  public get defaultInstance(): string {
    return `evolix_${this.senderNumber}`;
  }

  /**
   * Check if Evolution Go configuration is available in environment variables
   */
  public isConfigured(): boolean {
    return Boolean(this.baseUrl && this.apiKey);
  }

  /**
   * Helper for authenticated HTTP requests to Evolution Go
   */
  private async request<T = any>(
    endpoint: string,
    options: {
      method?: "GET" | "POST" | "PUT" | "DELETE";
      body?: any;
      timeoutMs?: number;
    } = {}
  ): Promise<EvolutionGoResponse<T>> {
    if (!this.isConfigured()) {
      return {
        success: false,
        error: "Evolution Go is not configured in environment variables (EVOLUTION_GO_API_URL / EVOLUTION_GO_API_KEY).",
      };
    }

    const { method = "GET", body, timeoutMs = 15000 } = options;
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        apikey: this.apiKey,
        "Content-Type": "application/json",
      };

      const res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      clearTimeout(timer);

      const contentType = res.headers.get("content-type") || "";
      let data: any = null;
      if (contentType.includes("application/json")) {
        data = await res.json().catch(() => null);
      } else {
        const text = await res.text().catch(() => "");
        data = text ? { raw: text } : null;
      }

      if (!res.ok) {
        const errorMsg =
          data?.message || data?.error || `Evolution Go API error (HTTP ${res.status}): ${res.statusText}`;
        return {
          success: false,
          error: errorMsg,
          statusCode: res.status,
          data,
        };
      }

      return {
        success: true,
        data,
        statusCode: res.status,
        messageId: data?.key?.id || data?.id || data?.messageId,
      };
    } catch (err: any) {
      clearTimeout(timer);
      const isAbort = err.name === "AbortError";
      return {
        success: false,
        error: isAbort
          ? `Evolution Go request timed out after ${timeoutMs}ms.`
          : err.message || "Failed to communicate with Evolution Go.",
      };
    }
  }

  /**
   * Health check / Ping Evolution Go server
   */
  public async checkHealth(): Promise<{ isOnline: boolean; error?: string }> {
    if (!this.isConfigured()) {
      return { isOnline: false, error: "Not configured" };
    }

    try {
      const res = await this.request(`/instance/${encodeURIComponent(this.defaultInstance)}/status`, {
        method: "GET",
        timeoutMs: 5000,
      });

      return {
        isOnline: res.statusCode !== undefined && res.statusCode !== 404 && res.statusCode < 500,
        error: res.error,
      };
    } catch (err: any) {
      return { isOnline: false, error: err.message };
    }
  }

  /**
   * Create or initialize the Evolix instance (+91 9098173239)
   */
  public async createInstance(instanceName?: string): Promise<EvolutionGoResponse> {
    const name = instanceName || this.defaultInstance;
    return this.request("/instance/create", {
      method: "POST",
      body: {
        instanceName: name,
        qrcode: true,
        number: normalizePhoneNumber(this.senderNumber),
      },
    });
  }

  /**
   * Get Instance connection status for Evolix sender (+91 9098173239)
   */
  public async getInstanceStatus(instanceName?: string): Promise<EvolutionGoResponse<InstanceStatus>> {
    const name = instanceName || this.defaultInstance;
    const res = await this.request<any>(`/instance/${encodeURIComponent(name)}/status`);

    if (!res.success) {
      return {
        success: false,
        error: res.error,
        statusCode: res.statusCode,
      };
    }

    const state = res.data?.instance?.state || res.data?.state || "unknown";
    const connected = state === "open" || state === "connected";

    return {
      success: true,
      data: {
        instanceName: name,
        senderNumber: this.senderNumber,
        state,
        connected,
      },
    };
  }

  /**
   * Get QR code for pairing the physical WhatsApp device (7566035253)
   */
  public async getQRCode(instanceName?: string): Promise<EvolutionGoResponse<{ qrcode?: string; code?: string; base64?: string; pairingCode?: string }>> {
    const name = instanceName || this.defaultInstance;

    // First attempt to get the QR code
    let qrRes = await this.request<any>(`/instance/${encodeURIComponent(name)}/qrcode`);

    // If instance does not exist (404), create it and retry
    if (!qrRes.success && (qrRes.statusCode === 404 || qrRes.error?.includes("not found"))) {
      await this.createInstance(name);
      qrRes = await this.request<any>(`/instance/${encodeURIComponent(name)}/qrcode`);
    }

    return qrRes;
  }

  /**
   * Send a direct text message from +91 9098173239
   */
  public async sendTextMessage(params: SendTextMessageParams): Promise<EvolutionGoResponse> {
    const name = params.instanceName || this.defaultInstance;
    const cleanPhone = normalizePhoneNumber(params.recipientPhone);

    if (!cleanPhone) {
      return {
        success: false,
        error: "A valid recipient phone number is required.",
      };
    }

    if (!params.message?.trim()) {
      return {
        success: false,
        error: "Message text cannot be empty.",
      };
    }

    return this.request(`/message/sendText`, {
      method: "POST",
      body: {
        instance: name,
        number: cleanPhone,
        text: params.message,
      },
    });
  }

  /**
   * Send media (images, PDFs, documents) from +91 9098173239
   */
  public async sendMediaMessage(params: SendMediaMessageParams): Promise<EvolutionGoResponse> {
    const name = params.instanceName || this.defaultInstance;
    const cleanPhone = normalizePhoneNumber(params.recipientPhone);

    if (!cleanPhone) {
      return {
        success: false,
        error: "A valid recipient phone number is required.",
      };
    }

    if (!params.mediaUrl) {
      return {
        success: false,
        error: "Media URL is required.",
      };
    }

    return this.request(`/message/sendMedia`, {
      method: "POST",
      body: {
        instance: name,
        number: cleanPhone,
        mediaUrl: params.mediaUrl,
        caption: params.caption || "",
        mediaType: params.mediaType || "document",
        fileName: params.fileName,
      },
    });
  }

  /**
   * Disconnect or Delete an instance
   */
  public async deleteInstance(instanceName?: string): Promise<EvolutionGoResponse> {
    const name = instanceName || this.defaultInstance;
    return this.request(`/instance/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
  }
}

export const evolutionGoService = new EvolutionGoService();

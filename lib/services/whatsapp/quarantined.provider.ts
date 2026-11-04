import { IWhatsAppProvider } from "./provider.interface";
import {
  WhatsAppProviderType,
  WhatsAppConnectionStatus,
  ProcessedWebhookEvent,
} from "./types";

/**
 * Quarantined & Forbidden Provider Sentinel
 * Returned when an unauthorized or quarantined provider (such as WebotApp WhatsGateway)
 * is selected in a production environment.
 *
 * Prevents system startup crashes while structurally rejecting all outbound dispatches,
 * refusing to generate mock IDs or mark messages as delivered, and surfacing clear
 * diagnostic notices to founders.
 */
export class QuarantinedForbiddenWhatsAppProvider implements IWhatsAppProvider {
  public readonly name = WhatsAppProviderType.WEBOTAPP_GATEWAY;
  public readonly reason: string;

  constructor(reason?: string) {
    this.reason =
      reason ||
      "CRITICAL SECURITY CONFIGURATION ERROR: WebotApp WhatsGateway is quarantined and strictly forbidden in production environments (Audit Findings: Hardcoded credentials, SSRF vulnerabilities, lack of multi-tenant isolation). Dispatch halted.";
  }

  async sendMessage(): Promise<{
    success: boolean;
    providerMessageId?: string;
    status: "FAILED";
    error: string;
    errorCode: string;
  }> {
    return {
      success: false,
      status: "FAILED",
      error: this.reason,
      errorCode: "SECURITY_POLICY_FORBIDDEN_PROVIDER",
    };
  }

  async sendTemplate(): Promise<{
    success: boolean;
    providerMessageId?: string;
    status: "FAILED";
    error: string;
    errorCode: string;
  }> {
    return {
      success: false,
      status: "FAILED",
      error: this.reason,
      errorCode: "SECURITY_POLICY_FORBIDDEN_PROVIDER",
    };
  }

  async getConnectionStatus(): Promise<WhatsAppConnectionStatus> {
    return {
      provider: this.name,
      connected: false,
      statusText: "QUARANTINED & FORBIDDEN IN PRODUCTION (Audit Finding: Hardcoded credentials & SSRF)",
      senderNumber: "N/A (Disabled)",
      isLiveSendingEnabled: false,
      lastCheckedAt: new Date().toISOString(),
      error: this.reason,
    };
  }

  verifyWebhookSignature(): boolean {
    return false;
  }

  parseWebhookPayload(): ProcessedWebhookEvent[] {
    return [];
  }
}


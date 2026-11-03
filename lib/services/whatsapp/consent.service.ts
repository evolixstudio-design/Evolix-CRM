import { prisma } from "@/lib/prisma";
import { WhatsAppConsentStatus } from "@prisma/client";
import { normalizeWhatsAppNumber } from "./phone.utils";

const OPT_OUT_KEYWORDS = ["stop", "unsubscribe", "optout", "opt out", "cancel", "halt"];
const OPT_IN_KEYWORDS = ["start", "unstop", "subscribe", "optin", "opt in", "yes"];

export class WhatsAppConsentService {
  /**
   * Verify if a normalized phone number is allowed to receive WhatsApp messages.
   * If no explicit consent record exists in the DB, it defaults to OPTED_IN for existing CRM contacts
   * or records an initial inquiry consent.
   */
  static async checkConsent(rawPhone: string, isTransactional = false): Promise<{
    allowed: boolean;
    status: WhatsAppConsentStatus;
    reason?: string;
  }> {
    const { valid, normalized } = normalizeWhatsAppNumber(rawPhone);
    if (!valid) {
      return { allowed: false, status: WhatsAppConsentStatus.OPTED_OUT, reason: "Invalid phone number." };
    }

    const consent = await prisma.whatsAppConsent.findUnique({
      where: { phoneNumber: normalized },
    });

    if (!consent) {
      // Default to OPTED_IN for CRM communications until customer opts out
      return { allowed: true, status: WhatsAppConsentStatus.OPTED_IN };
    }

    if (consent.status === WhatsAppConsentStatus.OPTED_OUT) {
      return {
        allowed: false,
        status: WhatsAppConsentStatus.OPTED_OUT,
        reason: `Recipient (${normalized}) has opted out of WhatsApp communications on ${consent.optedOutAt?.toISOString() || "record"}.`,
      };
    }

    if (consent.status === WhatsAppConsentStatus.TRANSACTIONAL_ONLY && !isTransactional) {
      return {
        allowed: false,
        status: WhatsAppConsentStatus.TRANSACTIONAL_ONLY,
        reason: `Recipient (${normalized}) has permitted transactional notifications only. Marketing / promotional dispatches are prohibited.`,
      };
    }

    return { allowed: true, status: consent.status };
  }

  /**
   * Record or update consent for a phone number
   */
  static async setConsent(params: {
    phone: string;
    status: WhatsAppConsentStatus;
    consentSource?: string;
    notes?: string;
    clientId?: string;
    leadId?: string;
  }) {
    const { valid, normalized } = normalizeWhatsAppNumber(params.phone);
    if (!valid) throw new Error("Invalid phone number format for consent record.");

    return prisma.whatsAppConsent.upsert({
      where: { phoneNumber: normalized },
      create: {
        phoneNumber: normalized,
        status: params.status,
        consentSource: params.consentSource || "DIRECT_ACTION",
        notes: params.notes,
        optedOutAt: params.status === WhatsAppConsentStatus.OPTED_OUT ? new Date() : null,
        clientId: params.clientId,
        leadId: params.leadId,
      },
      update: {
        status: params.status,
        consentSource: params.consentSource,
        notes: params.notes,
        optedOutAt: params.status === WhatsAppConsentStatus.OPTED_OUT ? new Date() : null,
        clientId: params.clientId,
        leadId: params.leadId,
      },
    });
  }

  /**
   * Automatically process inbound message text to handle STOP / START compliance
   */
  static async processInboundTextKeywords(phone: string, text: string): Promise<WhatsAppConsentStatus | null> {
    const normalizedText = text.trim().toLowerCase();
    const { valid, normalized } = normalizeWhatsAppNumber(phone);
    if (!valid) return null;

    if (OPT_OUT_KEYWORDS.includes(normalizedText)) {
      await this.setConsent({
        phone: normalized,
        status: WhatsAppConsentStatus.OPTED_OUT,
        consentSource: "INBOUND_KEYWORD_STOP",
        notes: `Customer sent keyword: "${text.trim()}"`,
      });
      return WhatsAppConsentStatus.OPTED_OUT;
    }

    if (OPT_IN_KEYWORDS.includes(normalizedText)) {
      await this.setConsent({
        phone: normalized,
        status: WhatsAppConsentStatus.OPTED_IN,
        consentSource: "INBOUND_KEYWORD_START",
        notes: `Customer sent re-engagement keyword: "${text.trim()}"`,
      });
      return WhatsAppConsentStatus.OPTED_IN;
    }

    return null;
  }
}


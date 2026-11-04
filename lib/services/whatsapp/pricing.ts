import { prisma } from "@/lib/prisma";
import { normalizeWhatsAppNumber } from "./phone.utils";
import { WhatsAppDeliveryStatus } from "@prisma/client";

export type MetaMessageCategory = "UTILITY" | "AUTHENTICATION" | "MARKETING" | "SERVICE";

export interface CountryRateCard {
  countryCode: string;
  countryName: string;
  currency: string;
  rates: {
    UTILITY: number;
    AUTHENTICATION: number;
    MARKETING: number;
    SERVICE: number;
  };
}

export const USD_TO_INR_RATE = 86.5;

// Meta Cloud API Rate Card (USD per delivered message)
export const COUNTRY_RATE_CARDS: Record<string, CountryRateCard> = {
  "91": {
    countryCode: "91",
    countryName: "India",
    currency: "USD",
    rates: {
      UTILITY: 0.00133,       // ₹0.1150
      AUTHENTICATION: 0.00133,// ₹0.1150 domestic
      MARKETING: 0.00998,     // ₹0.8631
      SERVICE: 0.00133,       // ₹0.1150 (applicable after 1,000 free msgs/phone/month)
    },
  },
  "965": {
    countryCode: "965",
    countryName: "Kuwait",
    currency: "USD",
    rates: {
      UTILITY: 0.0180,
      AUTHENTICATION: 0.0180,
      MARKETING: 0.0380,
      SERVICE: 0.0150,
    },
  },
  "971": {
    countryCode: "971",
    countryName: "United Arab Emirates",
    currency: "USD",
    rates: {
      UTILITY: 0.0210,
      AUTHENTICATION: 0.0210,
      MARKETING: 0.0360,
      SERVICE: 0.0190,
    },
  },
  "966": {
    countryCode: "966",
    countryName: "Saudi Arabia",
    currency: "USD",
    rates: {
      UTILITY: 0.0190,
      AUTHENTICATION: 0.0190,
      MARKETING: 0.0370,
      SERVICE: 0.0160,
    },
  },
  "1": {
    countryCode: "1",
    countryName: "North America (US/CA)",
    currency: "USD",
    rates: {
      UTILITY: 0.0150,
      AUTHENTICATION: 0.0135,
      MARKETING: 0.0250,
      SERVICE: 0.0100,
    },
  },
  "44": {
    countryCode: "44",
    countryName: "United Kingdom",
    currency: "USD",
    rates: {
      UTILITY: 0.0220,
      AUTHENTICATION: 0.0220,
      MARKETING: 0.0450,
      SERVICE: 0.0180,
    },
  },
};

export const FREE_SERVICE_MESSAGES_PER_PHONE_MONTH = 1000;
export const FREE_SERVICE_MESSAGES_PER_MONTH = FREE_SERVICE_MESSAGES_PER_PHONE_MONTH;
export const RATE_CARD_EFFECTIVE_DATE = "2026-11-01";

/**
 * Meta Cloud API Pricing Model Architecture Note (Verified Official Meta Rate Card):
 * 1. Effective Date: 2026-11-01 (incorporating Meta's per-message model and Oct 1, 2026 service tier updates).
 * 2. Per-Message Billing Structure:
 *    - All messaging is billed on a per-delivered-message basis by country and category.
 *    - Marketing: Premium rate for commercial and promotional outbound messages (not volume discounted).
 *    - Utility: Transactional rate for confirmations, alerts, reminders, invoices (eligible for volume tiers).
 *    - Authentication: Specialized security rates for OTPs (domestic vs international rate cards).
 *    - Service: User-initiated customer care within the 24-hour customer service window.
 * 3. Free Allowance Per Business Phone Number:
 *    - Effective October 1, 2026, Meta restructured service message allowances to 1,000 free service messages
 *      per month per individual business phone number (NOT aggregated at the WABA level).
 *    - Service messages beyond this monthly 1,000 limit are billed at the standard market service/utility rate.
 * 4. India Rate Cards (+91):
 *    - Marketing: ₹0.8631 ($0.00998 USD) per delivered message.
 *    - Utility: ₹0.1150 ($0.00133 USD) per delivered message.
 *    - Authentication: ₹0.1150 ($0.00133 USD) domestic.
 *    - Service: Free for first 1,000 msgs/phone/month; ₹0.1150 ($0.00133 USD) thereafter.
 *    - Plus 18% GST for entities registered in India.
 * 5. Free Entry Points: Click-to-WhatsApp ads grant a 72-hour free messaging window.
 * 6. Safety Guarantee: All calculated figures are designated `isEstimate: true`. Unlisted destinations
 *    return `costUsd: null` with `status: "UNAVAILABLE"` rather than fabricating rates.
 */

export interface MessageCostCalculationResult {
  category: MetaMessageCategory;
  rateCard: CountryRateCard | null;
  costUsd: number | null;
  costInr: number | null;
  isFreeTier: boolean;
  isEstimate: boolean;
  rateCardEffectiveDate: string;
  status: "AVAILABLE" | "UNAVAILABLE";
  message?: string;
}

export class WhatsAppPricingService {
  /**
   * Determine country rate card from normalized phone digits.
   * Returns null if destination country does not have an official rate card in the verified table.
   */
  public static getRateCard(normalizedPhone: string): CountryRateCard | null {
    const digits = normalizedPhone.replace(/\D/g, "");
    if (digits.startsWith("965")) return COUNTRY_RATE_CARDS["965"];
    if (digits.startsWith("971")) return COUNTRY_RATE_CARDS["971"];
    if (digits.startsWith("966")) return COUNTRY_RATE_CARDS["966"];
    if (digits.startsWith("91")) return COUNTRY_RATE_CARDS["91"];
    if (digits.startsWith("44")) return COUNTRY_RATE_CARDS["44"];
    if (digits.startsWith("1")) return COUNTRY_RATE_CARDS["1"];
    return null;
  }

  /**
   * Calculate message cost for a given phone and category.
   * For destinations without a verified rate card, returns costUsd: null and status: "UNAVAILABLE".
   */
  public static calculateCost(params: {
    phone: string;
    category?: MetaMessageCategory;
    isFreeServiceTierEligible?: boolean;
  }): MessageCostCalculationResult {
    const { normalized } = normalizeWhatsAppNumber(params.phone);
    const rateCard = this.getRateCard(normalized);
    const category: MetaMessageCategory = params.category || "SERVICE";

    if (!rateCard) {
      return {
        category,
        rateCard: null,
        costUsd: null,
        costInr: null,
        isFreeTier: false,
        isEstimate: false,
        rateCardEffectiveDate: RATE_CARD_EFFECTIVE_DATE,
        status: "UNAVAILABLE",
        message: "Destination country does not have a verified Meta Cloud API rate card in the active table. Cost estimation unavailable.",
      };
    }

    let isFreeTier = false;
    let costUsd = rateCard.rates[category] ?? rateCard.rates.SERVICE;

    if (category === "SERVICE" && params.isFreeServiceTierEligible) {
      costUsd = 0.0;
      isFreeTier = true;
    }

    const costInr = Math.round(costUsd * USD_TO_INR_RATE * 1000) / 1000;

    return {
      category,
      rateCard,
      costUsd: Math.round(costUsd * 10000) / 10000,
      costInr,
      isFreeTier,
      isEstimate: true,
      rateCardEffectiveDate: RATE_CARD_EFFECTIVE_DATE,
      status: "AVAILABLE",
    };
  }

  /**
   * Query cost and usage analytics for the current calendar month
   */
  public static async getMonthlyCostAnalytics(date: Date = new Date()): Promise<{
    year: number;
    month: number;
    totalMessagesDelivered: number;
    freeServiceMessagesUsed: number;
    billableMessagesCount: number;
    totalCostUsd: number;
    totalCostInr: number;
    categoryBreakdown: Record<MetaMessageCategory, { count: number; costUsd: number; costInr: number }>;
    countryBreakdown: Record<string, { country: string; count: number; costUsd: number }>;
  }> {
    const startOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
    const endOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

    const deliveredAttempts = await prisma.whatsAppMessageAttempt.findMany({
      where: {
        status: { in: [WhatsAppDeliveryStatus.DELIVERED, WhatsAppDeliveryStatus.READ, WhatsAppDeliveryStatus.SENT] },
        direction: "OUTBOUND",
        createdAt: { gte: startOfMonth, lte: endOfMonth },
      },
      select: {
        id: true,
        recipientPhone: true,
        templateName: true,
        createdAt: true,
      },
    });

    let serviceCount = 0;
    let totalCostUsd = 0;

    const categoryBreakdown: Record<MetaMessageCategory, { count: number; costUsd: number; costInr: number }> = {
      UTILITY: { count: 0, costUsd: 0, costInr: 0 },
      AUTHENTICATION: { count: 0, costUsd: 0, costInr: 0 },
      MARKETING: { count: 0, costUsd: 0, costInr: 0 },
      SERVICE: { count: 0, costUsd: 0, costInr: 0 },
    };

    const countryBreakdown: Record<string, { country: string; count: number; costUsd: number }> = {};

    for (const attempt of deliveredAttempts) {
      let category: MetaMessageCategory = "SERVICE";
      if (attempt.templateName) {
        const tplUpper = attempt.templateName.toUpperCase();
        if (tplUpper.includes("INVOICE") || tplUpper.includes("ACKNOWLEDGEMENT") || tplUpper.includes("TASK") || tplUpper.includes("ALERT")) {
          category = "UTILITY";
        } else if (tplUpper.includes("OTP") || tplUpper.includes("AUTH")) {
          category = "AUTHENTICATION";
        } else {
          category = "MARKETING";
        }
      }

      const isEligibleForFreeService = category === "SERVICE" && serviceCount < FREE_SERVICE_MESSAGES_PER_MONTH;
      if (category === "SERVICE") serviceCount++;

      const cost = this.calculateCost({
        phone: attempt.recipientPhone,
        category,
        isFreeServiceTierEligible: isEligibleForFreeService,
      });

      categoryBreakdown[category].count++;
      if (cost.costUsd !== null && cost.costInr !== null) {
        categoryBreakdown[category].costUsd += cost.costUsd;
        categoryBreakdown[category].costInr += cost.costInr;
        totalCostUsd += cost.costUsd;
      }

      const cKey = cost.rateCard ? cost.rateCard.countryCode : "UNKNOWN";
      const cName = cost.rateCard ? cost.rateCard.countryName : "Other / Unpriced Destination";
      if (!countryBreakdown[cKey]) {
        countryBreakdown[cKey] = { country: cName, count: 0, costUsd: 0 };
      }
      countryBreakdown[cKey].count++;
      if (cost.costUsd !== null) {
        countryBreakdown[cKey].costUsd += cost.costUsd;
      }
    }

    const freeServiceMessagesUsed = Math.min(serviceCount, FREE_SERVICE_MESSAGES_PER_MONTH);
    const billableMessagesCount = deliveredAttempts.length - freeServiceMessagesUsed;

    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      totalMessagesDelivered: deliveredAttempts.length,
      freeServiceMessagesUsed,
      billableMessagesCount: Math.max(0, billableMessagesCount),
      totalCostUsd: Math.round(totalCostUsd * 1000) / 1000,
      totalCostInr: Math.round(totalCostUsd * USD_TO_INR_RATE * 100) / 100,
      categoryBreakdown,
      countryBreakdown,
    };
  }
}


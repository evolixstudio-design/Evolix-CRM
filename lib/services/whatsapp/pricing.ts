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
      UTILITY: 0.0014,
      AUTHENTICATION: 0.0014,
      MARKETING: 0.0107,
      SERVICE: 0.0040,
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

export const FREE_SERVICE_MESSAGES_PER_MONTH = 1000;
export const RATE_CARD_EFFECTIVE_DATE = "2025-02-01";

/**
 * Meta Cloud API Pricing Model Architecture Note:
 * 1. Effective Date: 2025-02-01 (Meta's updated business messaging rate schedule).
 * 2. Per-message pricing in India transitioned from legacy conversation sessions to template-based category tiers:
 *    - Marketing: Premium rate for commercial and promotional outbound messages.
 *    - Utility: Lower transactional rate for order confirmations, reminders, invoices.
 *    - Authentication: Specialized rate with strict OTP security policies.
 *    - Service: Free-form user-initiated customer care within the 24-hour window.
 * 3. Free Tier: The 1,000 free service conversations per month apply at the Meta WABA
 *    (WhatsApp Business Account) level, shared across all connected phone numbers, NOT per individual phone number.
 * 4. All cost values calculated by Evolix OS are estimates (isEstimate: true) until reconciled with Meta billing invoices.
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


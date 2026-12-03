import {crmCalendarDateSchema} from './crm-import';
import { z } from "zod";
import { normalizePhone } from "@/lib/utils/phone";
import {
  ContactType,
  SalesStage,
  LeadPriority,
  CommercialModel,
  CampaignStatus,
  FollowUpMode,
  FollowUpType,
  ServiceBillingModel,
  TaxClassification,
} from "@prisma/client";

const optionalTrimmedString = z
  .string()
  .optional()
  .nullable()
  .transform((v) => typeof v === "string" ? v.trim() || null : v);

const contactEmail = z.preprocess(value => typeof value === "string" ? value.trim().toLowerCase() || null : value, z.email().nullable().optional());
const contactPhone = z.preprocess(value => typeof value === "string" ? value.trim() || null : value,
  z.string().refine(value => normalizePhone(value).isValid, "Enter a valid phone number.").nullable().optional());

const optionalDecimal = z.union([z.number().nonnegative(), z.string(), z.null(), z.undefined()]).transform((v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}).optional();

export const commercialOptionInputSchema = z.object({
  billingModel: z.nativeEnum(CommercialModel),
  plan: optionalTrimmedString,
  minInr: z.coerce.number().nonnegative(),
  maxInr: z.coerce.number().nonnegative(),
  status: optionalTrimmedString,
  illustrativeDefault: z.boolean().optional().default(false),
  isAccepted: z.boolean().optional().default(false),
  notes: optionalTrimmedString,
});

export const crmCampaignCreateSchema = z.object({
  code: z.string().min(2).max(24).transform((s) => s.trim().toUpperCase()),
  name: z.string().min(2).max(120).transform((s) => s.trim()),
  platform: z.string().min(1).max(60).default("Meta Ads"),
  serviceCategory: optionalTrimmedString,
  status: z.nativeEnum(CampaignStatus).default(CampaignStatus.ACTIVE),
  budget: optionalDecimal,
  actualSpend: optionalDecimal,
  startDate: optionalTrimmedString,
  endDate: optionalTrimmedString,
  assignedTeam: optionalTrimmedString,
  notes: optionalTrimmedString,
});

export const crmCampaignUpdateSchema = crmCampaignCreateSchema.partial();

export const opportunityThirdPartyRequirementInputSchema = z.object({
  thirdPartyItemId: z.string().uuid().optional().nullable(),
  customName: optionalTrimmedString,
  billingMode: z.nativeEnum(ServiceBillingModel).default(ServiceBillingModel.THIRD_PARTY_PASS_THROUGH),
  quantity: z.coerce.number().int().min(1).default(1),
  estimatedInternalCost: optionalDecimal,
  estimatedClientCharge: optionalDecimal,
  taxClassification: z.nativeEnum(TaxClassification).default(TaxClassification.PASS_THROUGH_NON_TAXABLE),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  notes: optionalTrimmedString,
});

export const initialServiceOpportunityInputSchema = z.object({
  serviceItemId: z.string().uuid().optional().nullable(),
  businessLabel: z.string().trim().min(1, "Opportunity service label is required"),
  requirement: optionalTrimmedString,
  billingModel: z.nativeEnum(CommercialModel).optional().nullable(),
  estimatedValue: optionalDecimal,
  quotedValueInr: optionalDecimal,
  nextAction: optionalTrimmedString,
  nextFollowUpDate: optionalTrimmedString,
  thirdPartyRequirements: z.array(opportunityThirdPartyRequirementInputSchema).optional().default([]),
});

/**
 * Simplified Progressive Create Lead Schema:
 * - Phone or email identifies the contact
 * - Company name optional
 * - Campaign attribution is optional for manual enquiries
 * - Supports multiple service opportunities & third-party requirements cleanly
 */
export const crmLeadCreateSchema = z.object({
  phone: contactPhone.transform(value => value ?? null),
  email: contactEmail,
  campaignId: z.string().uuid("Select a valid campaign.").nullable().optional(),
  name: optionalTrimmedString,
  companyName: optionalTrimmedString,
  alternatePhone: optionalTrimmedString,
  endClient: optionalTrimmedString,
  preferredContactWindow: optionalTrimmedString,
  contactType: z.nativeEnum(ContactType).default(ContactType.SALES_PROSPECT),
  salesStage: z.nativeEnum(SalesStage).default(SalesStage.NEW),
  priority: z.nativeEnum(LeadPriority).default(LeadPriority.MEDIUM),
  assignedToId: optionalTrimmedString,
  requirement: optionalTrimmedString,
  meetingStatus: optionalTrimmedString,
  prototypeStatus: optionalTrimmedString,
  prototypeUrl: optionalTrimmedString,
  quotationStatus: optionalTrimmedString,
  commercialModel: z.nativeEnum(CommercialModel).optional().nullable(),
  estimatedValue: optionalDecimal,
  quotedValueInr: optionalDecimal,
  negotiatedValueInr: optionalDecimal,
  agreedValueInr: optionalDecimal,
  receivedAmountInr: optionalDecimal,
  outstandingAmountInr: optionalDecimal,
  commercialNotes: optionalTrimmedString,
  lastContactDetail: optionalTrimmedString,
  lastContactDate: optionalTrimmedString,
  nextFollowUpDate: optionalTrimmedString,
  nextAction: optionalTrimmedString,
  commercialOptions: z.array(commercialOptionInputSchema).optional().default([]),
  serviceOpportunities: z.array(initialServiceOpportunityInputSchema).optional().default([]),
  linkExistingToCampaign: z.boolean().optional().default(false),
}).refine(value => Boolean(value.phone || value.email), { message: "Enter a phone number or email address.", path: ["email"] });

export const crmLeadUpdateSchema = z.object({
  email: contactEmail,
  phone: contactPhone,
  name: z.string().min(1).max(200).optional(),
  companyName: optionalTrimmedString,
  alternatePhone: optionalTrimmedString,
  endClient: optionalTrimmedString,
  preferredContactWindow: optionalTrimmedString,
  contactType: z.nativeEnum(ContactType).optional(),
  salesStage: z.nativeEnum(SalesStage).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  assignedToId: optionalTrimmedString,
  campaignId: z.string().uuid().optional().nullable(),
  requirement: optionalTrimmedString,
  interestLabel: optionalTrimmedString,
  meetingStatus: optionalTrimmedString,
  prototypeStatus: optionalTrimmedString,
  prototypeUrl: optionalTrimmedString,
  quotationStatus: optionalTrimmedString,
  commercialModel: z.nativeEnum(CommercialModel).optional().nullable(),
  estimatedValue: optionalDecimal,
  quotedValueInr: optionalDecimal,
  negotiatedValueInr: optionalDecimal,
  agreedValueInr: optionalDecimal,
  receivedAmountInr: optionalDecimal,
  outstandingAmountInr: optionalDecimal,
  confirmedRevenueInr: optionalDecimal,
  commercialNotes: optionalTrimmedString,
  blocker: optionalTrimmedString,
  lastContactDetail: optionalTrimmedString,
  lastContactDate: optionalTrimmedString,
  nextAction: optionalTrimmedString,
  nextFollowUpAt: optionalTrimmedString,
});

export const crmLeadOpportunityCreateSchema = z.object({
  businessLabel: z.string().min(1, "Opportunity / business name is required"),
  serviceItemId: z.string().uuid().optional().nullable(),
  requirement: optionalTrimmedString,
  salesStage: z.nativeEnum(SalesStage).default(SalesStage.REQUIREMENT_GATHERING),
  quotationStatus: optionalTrimmedString,
  commercialModel: z.nativeEnum(CommercialModel).optional().nullable(),
  estimatedValue: optionalDecimal,
  quotedValueInr: optionalDecimal,
  negotiatedValueInr: optionalDecimal,
  agreedValueInr: optionalDecimal,
  receivedAmountInr: optionalDecimal,
  outstandingAmountInr: optionalDecimal,
  nextAction: optionalTrimmedString,
  nextFollowUpDate: optionalTrimmedString,
  commercialOptions: z.array(commercialOptionInputSchema).optional().default([]),
  thirdPartyRequirements: z.array(opportunityThirdPartyRequirementInputSchema).optional().default([]),
});

export const crmFollowUpActionSchema = z.discriminatedUnion("actionType", [
  z.object({
    actionType: z.literal("COMPLETE"),
    followUpId: z.string().uuid(),
    outcome: z.enum([
      "HOT_LEAD",
      "NEGOTIATION",
      "QUOTATION_SHARED",
      "PROTOTYPE_SHARED",
      "UNRESPONSIVE",
      "B2B_PARTNER",
      "VENDOR",
      "FUNDING_HOLD",
      "WON",
      "LOST",
      "DISQUALIFIED",
    ]),
    notes: optionalTrimmedString,
    customNextDate: crmCalendarDateSchema.nullable().optional(),
    noFollowUpNeeded: z.boolean().optional(),
    customNextAction: optionalTrimmedString,
    newSalesStage: z.nativeEnum(SalesStage).optional(),
  }),
  z.object({
    actionType: z.literal("RESCHEDULE"),
    followUpId: z.string().uuid(),
    dueDate: crmCalendarDateSchema,
    timeIST: optionalTrimmedString,
    notes: optionalTrimmedString,
  }),
  z.object({
    actionType: z.literal("CREATE"),
    leadId: z.string().uuid(),
    opportunityId: z.string().uuid().optional().nullable(),
    dueDate: crmCalendarDateSchema,
    action: z.string().min(1),
    type: z.nativeEnum(FollowUpType).default(FollowUpType.CALL),
    followUpMode: z.nativeEnum(FollowUpMode).default(FollowUpMode.CLIENT_FOLLOW_UP),
    timeIST: optionalTrimmedString,
    repeatDays: z.number().int().positive().optional().nullable(),
  }),
]);

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

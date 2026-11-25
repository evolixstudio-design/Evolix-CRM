import { z } from "zod";
import { CoFounderTrack, ServiceBillingModel, TaxClassification } from "@prisma/client";

const optionalTrimmed = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (typeof v === "string" && v.trim() ? v.trim() : null));

const optionalPercent = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return undefined;
    const num = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
    return Number.isFinite(num) ? num : undefined;
  })
  .refine((v) => v === undefined || (v >= 0 && v <= 100), "Percentage must be between 0 and 100");

const optionalPositiveDecimal = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const num = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
    return Number.isFinite(num) && num >= 0 ? num : null;
  });

export const companySettingsUpdateSchema = z.object({
  companyName: z.string().trim().min(2).max(120).optional(),
  legalName: z.string().trim().min(2).max(120).optional(),
  tagline: optionalTrimmed,
  website: optionalTrimmed,
  email: optionalTrimmed,
  phone: optionalTrimmed,
  address: optionalTrimmed,
  cityStateCountry: optionalTrimmed,
  gstin: optionalTrimmed,
  pan: optionalTrimmed,
  isGstRegistered: z.boolean().optional(),
  defaultTaxClassification: z.nativeEnum(TaxClassification).optional(),
  defaultTaxRate: optionalPercent,
  defaultCurrency: z.string().trim().min(3).max(6).optional(),
  quotationPrefix: z.string().trim().min(1).max(12).optional(),
  invoicePrefix: z.string().trim().min(1).max(12).optional(),
  authorizedSignatoryName: z.string().trim().min(2).max(80).optional(),
  authorizedSignatoryTitle: optionalTrimmed,
  bankName: optionalTrimmed,
  bankAccountName: optionalTrimmed,
  bankAccountNumber: optionalTrimmed,
  bankIfsc: optionalTrimmed,
  upiId: optionalTrimmed,
  defaultQuotationTerms: optionalTrimmed,
  defaultInvoiceTerms: optionalTrimmed,
  soloAmendmentMaxPercent: optionalPercent,
  soloAmendmentMaxAmountInr: z
    .union([z.number(), z.string()])
    .transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/,/g, ""))))
    .refine((v) => Number.isFinite(v) && v >= 0, "Amount must be non-negative")
    .optional(),
  requireDualCofounderAboveLimit: z.boolean().optional(),
  procurementOverrunTolerancePercent: optionalPercent,
  dailyDigestTimeIst: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm 24-hour format")
    .optional(),
});

export const departmentUpsertSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]/g, "_")),
  name: z.string().trim().min(2).max(100),
  description: optionalTrimmed,
  defaultTrack: z.nativeEnum(CoFounderTrack).default(CoFounderTrack.GENERAL_OPERATIONS),
  leadOwnerId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

export const departmentMemberUpsertSchema = z.object({
  userId: z.string().uuid(),
  roleLabel: z.string().trim().min(2).max(80).default("Specialist"),
  isLead: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const userOperatingTrackUpdateSchema = z.object({
  operatingTrack: z.nativeEnum(CoFounderTrack).nullable().optional(),
  designation: optionalTrimmed,
  department: optionalTrimmed,
});

export const serviceCatalogueUpsertSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]/g, "_")),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: optionalTrimmed,
  primaryDepartmentId: z.string().uuid(),
  supportingDepartmentIds: z.array(z.string().uuid()).optional().default([]),
  projectTemplateCode: z.string().trim().min(2).max(50).default("DEV_STANDARD"),
  supportedBillingModels: z
    .array(z.nativeEnum(ServiceBillingModel))
    .min(1, "Select at least one billing model")
    .default([ServiceBillingModel.ONE_TIME]),
  defaultAdvancePercent: z.coerce.number().min(0).max(100).default(50),
  defaultTaxClassification: z.nativeEnum(TaxClassification).default(TaxClassification.EXEMPT_NONE),
  defaultTaxRate: z.coerce.number().min(0).max(100).default(0),
  defaultBasePriceInr: optionalPositiveDecimal,
  defaultEstimatedDays: z.coerce.number().int().min(1).max(730).optional().nullable(),
  defaultOnboardingChecklist: z.array(z.string().trim().min(2)).optional().default([]),
  defaultDeliverableStages: z.array(z.string().trim().min(2)).optional().default([]),
  suggestedFollowUpDays: z.coerce.number().int().min(1).max(90).default(3),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

export const thirdPartyServiceUpsertSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9_]/g, "_")),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  providerExamples: z.array(z.string().trim().min(1)).optional().default([]),
  responsibleTrack: z.nativeEnum(CoFounderTrack).default(CoFounderTrack.TECH_DELIVERY),
  defaultBillingMode: z.nativeEnum(ServiceBillingModel).default(ServiceBillingModel.THIRD_PARTY_PASS_THROUGH),
  isClientBilledDirectly: z.boolean().optional().default(false),
  requiresAdvancePurchase: z.boolean().optional().default(true),
  defaultTaxClassification: z.nativeEnum(TaxClassification).default(TaxClassification.PASS_THROUGH_NON_TAXABLE),
  defaultTaxRate: z.coerce.number().min(0).max(100).default(0),
  defaultEstimatedCostInr: optionalPositiveDecimal,
  defaultClientChargeInr: optionalPositiveDecimal,
  notes: optionalTrimmed,
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

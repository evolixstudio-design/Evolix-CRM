import { z } from 'zod';
import { CommercialModel, ContactType, FollowUpMode, FollowUpTaskStatus, LeadPriority, SalesStage } from '@prisma/client';
import { normalizePhone } from '@/lib/utils/phone';

const optionalText = z.string().trim().max(10000).nullable().optional();
export const crmCalendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Enter a real date as YYYY-MM-DD.');
const optionalDay = z.preprocess(value => value === '' ? null : value, crmCalendarDateSchema.nullable().optional());

/** Validate again at execution: preview flags and edited browser rows are not trusted. */
export const importCandidateSchema = z.object({
  rowNumber: z.number().int().positive(),
  externalId: z.string().trim().max(200).nullable().optional(),
  name: z.string().trim().min(1).max(200),
  email: z.preprocess(value => typeof value === 'string' ? value.trim().toLowerCase() || null : value, z.email().nullable().optional()),
  phoneRaw: z.string().trim().max(100).default(''),
  companyName: z.string().trim().max(200).nullable().optional(),
  alternatePhone: optionalText,
  endClient: optionalText,
  preferredContactWindow: optionalText,
  campaignCode: z.string().trim().max(24).optional(),
  campaignName: z.string().trim().max(120).optional(),
  contactType: z.nativeEnum(ContactType),
  salesStage: z.nativeEnum(SalesStage),
  priority: z.nativeEnum(LeadPriority),
  requirement: optionalText,
  interestLabel: optionalText,
  meetingStatus: optionalText,
  prototypeStatus: optionalText,
  prototypeUrl: z.preprocess(value => value === '' ? null : value, z.url().nullable().optional()),
  quotationStatus: optionalText,
  commercialNotes: optionalText,
  blocker: optionalText,
  lastContactDetail: optionalText,
  lastContactDate: optionalDay,
  lastContactDateNote: optionalText,
  nextAction: optionalText,
  followUpMode: optionalText,
  confirmedRevenueInr: z.number().finite().nonnegative().max(9999999999.99).optional(),
  sourceEntryCount: z.number().int().positive().max(1000000).optional(),
  commercialOptions: z.array(z.object({
    billingModel: z.nativeEnum(CommercialModel), plan: optionalText,
    minInr: z.number().finite().nonnegative().max(9999999999.99),
    maxInr: z.number().finite().nonnegative().max(9999999999.99),
    status: optionalText, illustrativeDefault: z.boolean().optional(),
  })).max(50).optional(),
  opportunities: z.array(z.object({
    id: z.string().min(1).max(200), businessLabel: z.string().min(1).max(200),
    requirement: z.string().max(10000), stage: z.string().max(100), recordStatus: optionalText, quotationStatus: optionalText,
  })).max(50).optional(),
  followUps: z.array(z.object({
    id: z.string().min(1).max(200), dueDate: crmCalendarDateSchema, action: z.string().trim().min(1).max(10000),
    timeIST: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
    repeatDays: z.number().int().positive().max(3650).nullable().optional(),
    type: z.nativeEnum(FollowUpMode), status: z.nativeEnum(FollowUpTaskStatus),
    dependsOnTaskId: optionalText, activationRule: optionalText,
  })).max(100).optional(),
}).superRefine((row, ctx) => {
  if (row.phoneRaw && !normalizePhone(row.phoneRaw).isValid)
    ctx.addIssue({code: 'custom', path: ['phoneRaw'], message: 'Correct the phone number or clear it and provide an email.'});
  if (!row.phoneRaw && !row.email)
    ctx.addIssue({code: 'custom', path: ['email'], message: 'Enter a valid email address or phone number.'});
});

export const importExecuteSchema = z.object({
  fileName: z.string().trim().min(1).max(255), batchCode: z.string().min(1).max(128).optional(),
  campaignId: z.string().uuid().optional(), campaignName: z.string().trim().min(1).max(120).optional(),
  campaignCode: z.string().trim().min(1).max(24).optional(), ownerId: z.string().uuid(),
  duplicateStrategy: z.enum(['SKIP', 'LINK_CAMPAIGN']).default('SKIP'),
  detectedCampaigns: z.array(z.object({code: z.string().min(1).max(24), name: z.string().min(1).max(120), source: z.string().max(60).optional()})).max(100).optional(),
  records: z.array(z.unknown()).min(1).max(1000), dryRun: z.boolean().default(false),
});

export const importPreviewSchema = z.object({
  fileName: z.string().min(1).max(255), fileBase64: z.string().max(3000000).optional(),
  textContent: z.string().max(2000000).optional(), jsonContent: z.string().max(2000000).optional(), csvContent: z.string().max(2000000).optional(),
  sheetName: z.string().max(200).optional(), customMapping: z.record(z.string().max(100), z.string().max(200)).optional(),
});

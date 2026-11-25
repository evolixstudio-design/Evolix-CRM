import { prisma } from "@/lib/db/prisma";
import { normalizePhone } from "@/lib/utils/phone";
import { parseUploadedSpreadsheet, ParsedSheet } from "@/lib/utils/spreadsheet-parser";
import { mapSalesStageToLegacyStatus, resolveDefaultOwnerId } from "@/lib/services/crm.service";
import {
  ActivityAction,
  CampaignStatus,
  CommercialModel,
  ContactType,
  EntityType,
  FollowUpMode,
  FollowUpTaskStatus,
  FollowUpType,
  ImportBatchStatus,
  LeadActivityType,
  LeadPriority,
  LeadSource,
  OpportunityStatus,
  Prisma,
  ProjectServiceType,
  SalesStage,
} from "@prisma/client";

export interface ColumnMappingConfig {
  externalId?: string;
  name?: string;
  companyName?: string;
  phone?: string;
  alternatePhone?: string;
  campaign?: string;
  contactType?: string;
  salesStage?: string;
  priority?: string;
  requirement?: string;
  meetingStatus?: string;
  prototypeStatus?: string;
  prototypeUrl?: string;
  quotationStatus?: string;
  commercialNotes?: string;
  lastContactDetail?: string;
  lastContactDate?: string;
  nextFollowUpDate?: string;
  nextAction?: string;
  blocker?: string;
}

export interface ParsedLeadCandidate {
  rowNumber: number;
  externalId?: string;
  name: string;
  companyName?: string | null;
  endClient?: string | null;
  phoneRaw: string;
  phoneNormalized: string | null;
  phoneDisplay: string | null;
  isValidPhone: boolean;
  phoneError?: string;
  alternatePhone?: string | null;
  isDuplicateInDb: boolean;
  isDuplicateInFile?: boolean;
  duplicateExistingLeadId?: string;
  duplicateExistingName?: string;
  campaignCode?: string;
  campaignName?: string;
  contactType: ContactType;
  salesStage: SalesStage;
  priority: LeadPriority;
  interestLabel?: string | null;
  requirement?: string | null;
  meetingStatus?: string | null;
  prototypeStatus?: string | null;
  prototypeUrl?: string | null;
  quotationStatus?: string | null;
  commercialNotes?: string | null;
  commercialOptions?: {
    billingModel: CommercialModel;
    plan?: string;
    minInr: number;
    maxInr: number;
    status?: string;
    illustrativeDefault?: boolean;
  }[];
  opportunities?: {
    id: string;
    businessLabel: string;
    requirement: string;
    stage: string;
    recordStatus?: string;
    quotationStatus?: string;
  }[];
  followUps?: {
    id: string;
    dueDate: string;
    action: string;
    timeIST?: string | null;
    repeatDays?: number | null;
    type: FollowUpMode;
    status: FollowUpTaskStatus;
    dependsOnTaskId?: string | null;
    activationRule?: string | null;
  }[];
  blocker?: string | null;
  lastContactDetail?: string | null;
  lastContactDate?: string | null;
  lastContactDateNote?: string | null;
  preferredContactWindow?: string | null;
  nextAction?: string | null;
  followUpMode?: string | null;
  confirmedRevenueInr?: number;
  sourceEntryCount?: number;
}

export interface ImportPreviewResult {
  fileName: string;
  format: "xlsx" | "csv" | "json";
  sheetNames: string[];
  selectedSheet: string;
  detectedHeaders: string[];
  suggestedMapping: ColumnMappingConfig;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  invalidPhoneCount: number;
  complianceIsolateCount: number;
  detectedCampaigns: { code: string; name: string; source: string; count: number }[];
  records: ParsedLeadCandidate[];
}

export interface ExecuteImportOptions {
  fileName: string;
  batchCode?: string;
  campaignId?: string;
  campaignName?: string;
  campaignCode?: string;
  ownerId?: string;
  duplicateStrategy?: "SKIP" | "LINK_CAMPAIGN";
  records: ParsedLeadCandidate[];
  detectedCampaigns?: { code: string; name: string; source?: string }[];
  actorUserId: string;
  dryRun?: boolean;
}

export interface ImportReport {
  dryRun: boolean;
  batchId: string | null;
  batchCode: string;
  totalRecordsProcessed: number;
  importedLeadsCount: number;
  linkedExistingCount: number;
  skippedDuplicatesCount: number;
  importedTasksCount: number;
  openTasksCount: number;
  conditionalTasksCount: number;
  complianceReviewCount: number;
  importedOpportunitiesCount: number;
  unconfirmedPlaceholdersPreserved: number;
  campaignsCreatedOrMatched: string[];
  assignedOwner: string;
  errors: string[];
}

const AUTO_COLUMN_ALIASES: Record<keyof ColumnMappingConfig, string[]> = {
  externalId: ["id", "lead id", "externalid", "lead_id"],
  name: ["displayname", "name", "lead / business", "contact name", "client or business name", "client name", "contactname"],
  companyName: ["companyname", "company", "company / end client", "organization"],
  phone: ["phone", "phone / whatsapp", "phone number", "whatsapp", "whatsapp number", "contact number", "mobile"],
  alternatePhone: ["alternatephone", "alternate phone", "office contact", "alt phone"],
  campaign: ["campaignid", "campaign", "campaign name"],
  contactType: ["contacttype", "contact type", "type"],
  salesStage: ["stage", "salesstage", "sales stage", "status"],
  priority: ["priority"],
  requirement: ["requirement", "requirement / opportunity", "project requirement", "scope"],
  meetingStatus: ["meetingstatus", "meeting", "meeting status"],
  prototypeStatus: ["prototypestatus", "prototype", "prototype / reference", "prototype status"],
  prototypeUrl: ["prototypeorreferenceurl", "prototypeurl", "prototype link", "reference url"],
  quotationStatus: ["quotationstatus", "quotation status", "quotation"],
  commercialNotes: ["commercialnotes", "pricing / terms", "pricing", "pricing notes"],
  lastContactDetail: ["lastcontactdetail", "last communication", "latest communication", "notes"],
  lastContactDate: ["lastcontactdate", "last contact date"],
  nextFollowUpDate: ["nextfollowup", "next follow-up", "next follow up", "due date"],
  nextAction: ["nextaction", "next action", "recommended next action"],
  blocker: ["blocker", "closure / blocker"],
};

export function autoDetectMapping(headers: string[]): ColumnMappingConfig {
  const mapping: ColumnMappingConfig = {};
  const lowerHeaders = headers.map((h) => ({ raw: h, norm: h.trim().toLowerCase() }));

  for (const [field, aliases] of Object.entries(AUTO_COLUMN_ALIASES) as [keyof ColumnMappingConfig, string[]][]) {
    const exact = lowerHeaders.find((h) => aliases.includes(h.norm));
    if (exact) {
      mapping[field] = exact.raw;
    } else {
      const partial = lowerHeaders.find((h) => aliases.some((a) => h.norm.includes(a)));
      if (partial) mapping[field] = partial.raw;
    }
  }
  return mapping;
}

function mapStageValue(raw?: string | null): SalesStage {
  const upper = (raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if ((Object.values(SalesStage) as string[]).includes(upper)) return upper as SalesStage;
  if (upper.includes("NEGOTIATION")) return SalesStage.NEGOTIATION;
  if (upper.includes("PROPOSAL")) return SalesStage.PROPOSAL_DISCUSSION;
  if (upper.includes("QUOTATION")) return SalesStage.QUOTATION_SENT;
  if (upper.includes("PROTOTYPE")) return SalesStage.PROTOTYPE_SHARED;
  if (upper.includes("COMPLIANCE")) return SalesStage.COMPLIANCE_HOLD;
  if (upper.includes("FUNDING")) return SalesStage.FUNDING_HOLD;
  if (upper.includes("UNRESPONSIVE")) return SalesStage.UNRESPONSIVE;
  if (upper.includes("DORMANT")) return SalesStage.DORMANT;
  if (upper.includes("QUALIFICATION")) return SalesStage.QUALIFICATION_PENDING;
  if (upper.includes("REQUIREMENT")) return SalesStage.REQUIREMENT_GATHERING;
  if (upper.includes("AWAITING_REFERRAL")) return SalesStage.AWAITING_REFERRALS;
  if (upper.includes("AWAITING_RESPONSE")) return SalesStage.AWAITING_RESPONSE;
  if (upper.includes("PARTNERSHIP")) return SalesStage.PARTNERSHIP_DEVELOPMENT;
  if (upper.includes("VENDOR")) return SalesStage.VENDOR_RELATIONSHIP;
  if (upper.includes("MEETING_COMPLETED")) return SalesStage.MEETING_COMPLETED;
  if (upper.includes("MEETING")) return SalesStage.MEETING_SCHEDULED;
  if (upper.includes("DISQUALIFIED")) return SalesStage.DISQUALIFIED;
  if (upper.includes("LOST")) return SalesStage.LOST;
  if (upper.includes("WON")) return SalesStage.WON;
  return SalesStage.NEW;
}

function mapContactTypeValue(raw?: string | null): ContactType {
  const upper = (raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if ((Object.values(ContactType) as string[]).includes(upper)) return upper as ContactType;
  if (upper.includes("JOB")) return ContactType.JOB_ENQUIRY;
  if (upper.includes("UNQUALIFIED")) return ContactType.UNQUALIFIED_ENQUIRY;
  if (upper.includes("REFERRAL")) return ContactType.REFERRAL_PARTNER;
  if (upper.includes("TECHNOLOGY")) return ContactType.TECHNOLOGY_PARTNER;
  if (upper.includes("WHITE_LABEL")) return ContactType.WHITE_LABEL_VENDOR;
  if (upper.includes("MARKETING_VENDOR")) return ContactType.MARKETING_VENDOR;
  if (upper.includes("VENDOR")) return ContactType.VENDOR;
  if (upper.includes("EXISTING")) return ContactType.EXISTING_CLIENT;
  return ContactType.SALES_PROSPECT;
}

function mapPriorityValue(raw?: string | null): LeadPriority {
  const upper = (raw || "").trim().toUpperCase();
  if ((Object.values(LeadPriority) as string[]).includes(upper)) return upper as LeadPriority;
  return LeadPriority.MEDIUM;
}

function extractUrlIfPresent(text?: string | null): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s|]+/i);
  return match ? match[0] : null;
}

/**
 * Parses uploaded .xlsx / .csv / .json, detects columns, normalizes phones, checks DB duplicates,
 * and builds full multi-campaign/follow-up/opportunity preview candidates.
 */
export async function previewSpreadsheetImport(params: {
  fileName: string;
  fileBase64?: string;
  textContent?: string;
  jsonContent?: unknown;
  sheetName?: string;
  customMapping?: ColumnMappingConfig;
}): Promise<ImportPreviewResult> {
  const parsed = parseUploadedSpreadsheet({
    fileName: params.fileName,
    fileBase64: params.fileBase64,
    textContent: params.textContent,
    jsonContent: params.jsonContent,
  });

  const targetSheet: ParsedSheet =
    (params.sheetName && parsed.sheets.find((s) => s.name === params.sheetName)) ||
    parsed.sheets[0] || { name: "Sheet1", headers: [], rows: [] };

  const mapping = params.customMapping || autoDetectMapping(targetSheet.headers);

  // Existing leads lookup via normalized phones (plus fallback to raw phone normalization)
  const dbLeads = await prisma.lead.findMany({
    select: { id: true, name: true, phone: true, phoneNormalized: true },
  });
  const dbPhoneMap = new Map<string, { id: string; name: string }>();
  for (const l of dbLeads) {
    if (l.phoneNormalized) dbPhoneMap.set(l.phoneNormalized, { id: l.id, name: l.name });
    else if (l.phone) {
      const n = normalizePhone(l.phone);
      if (n.isValid && n.e164) dbPhoneMap.set(n.e164, { id: l.id, name: l.name });
    }
  }

  const seenFilePhones = new Set<string>();
  const campaignMap = new Map<string, { code: string; name: string; source: string; count: number }>();

  // If this is an authoritative JSON bundle (campaigns + leads + followUps + opportunities)
  const bundle = parsed.rawJsonBundle as any;
  const bundleCampaignById = new Map<string, { id: string; name: string; source: string }>();
  if (bundle && Array.isArray(bundle.campaigns)) {
    for (const c of bundle.campaigns) {
      bundleCampaignById.set(c.id, c);
      campaignMap.set(c.id, { code: c.id, name: c.name, source: c.source || "Meta Ads", count: 0 });
    }
  }

  const bundleLeads: any[] = bundle && Array.isArray(bundle.leads) ? bundle.leads : [];
  const bundleFollowUpsByLead = new Map<string, any[]>();
  if (bundle && Array.isArray(bundle.followUps)) {
    for (const fu of bundle.followUps) {
      const list = bundleFollowUpsByLead.get(fu.leadId) || [];
      list.push(fu);
      bundleFollowUpsByLead.set(fu.leadId, list);
    }
  }

  const bundleOppsByLead = new Map<string, any[]>();
  if (bundle && Array.isArray(bundle.opportunities)) {
    for (const opp of bundle.opportunities) {
      const list = bundleOppsByLead.get(opp.leadId) || [];
      list.push(opp);
      bundleOppsByLead.set(opp.leadId, list);
    }
  }

  let validCount = 0;
  let duplicateCount = 0;
  let invalidPhoneCount = 0;
  let complianceIsolateCount = 0;

  const records: ParsedLeadCandidate[] = [];
  const rowSource = bundleLeads.length > 0 && !params.customMapping ? bundleLeads : targetSheet.rows;

  for (let i = 0; i < rowSource.length; i++) {
    const raw = rowSource[i] as Record<string, any>;
    const isNativeBundleObj = bundleLeads.length > 0 && !params.customMapping;

    const getVal = (col?: string) => (col ? String(raw[col] ?? "").trim() : "");

    const externalId = isNativeBundleObj ? raw.id : getVal(mapping.externalId) || undefined;
    const rawPhone = isNativeBundleObj ? String(raw.phone || "") : getVal(mapping.phone);
    const name = (
      isNativeBundleObj ? raw.displayName || raw.name || raw.contactName || raw.companyName : getVal(mapping.name)
    )
      ?.toString()
      .trim() || "Unnamed Lead";

    const phoneNorm = normalizePhone(rawPhone);
    const existingHit = phoneNorm.isValid && phoneNorm.e164 ? dbPhoneMap.get(phoneNorm.e164) : undefined;
    const inFileDup = Boolean(phoneNorm.isValid && phoneNorm.e164 && seenFilePhones.has(phoneNorm.e164));
    if (phoneNorm.isValid && phoneNorm.e164) seenFilePhones.add(phoneNorm.e164);

    const salesStage = mapStageValue(isNativeBundleObj ? raw.stage : getVal(mapping.salesStage));
    const contactType = mapContactTypeValue(isNativeBundleObj ? raw.contactType : getVal(mapping.contactType));
    const priority = mapPriorityValue(isNativeBundleObj ? raw.priority : getVal(mapping.priority));

    if (!phoneNorm.isValid) invalidPhoneCount++;
    else if (existingHit || inFileDup) duplicateCount++;
    else validCount++;

    if (salesStage === SalesStage.COMPLIANCE_HOLD) complianceIsolateCount++;

    const rawCampaignKey = isNativeBundleObj ? raw.campaignId || "GENERAL" : getVal(mapping.campaign) || "General Campaign";
    const matchedCampaignMeta = bundleCampaignById.get(rawCampaignKey);
    const campCode = (matchedCampaignMeta?.id || rawCampaignKey.slice(0, 12).toUpperCase().replace(/[^A-Z0-9]/g, "") || "CAMPAIGN");
    const campName = matchedCampaignMeta?.name || rawCampaignKey;

    const campStats = campaignMap.get(campCode) || { code: campCode, name: campName, source: "Meta Ads", count: 0 };
    campStats.count++;
    campaignMap.set(campCode, campStats);

    const protoStatus = isNativeBundleObj ? raw.prototypeStatus || null : getVal(mapping.prototypeStatus) || null;
    const protoUrl = isNativeBundleObj
      ? raw.prototypeOrReferenceUrl || extractUrlIfPresent(protoStatus)
      : getVal(mapping.prototypeUrl) || extractUrlIfPresent(protoStatus);

    const lastDateStr = isNativeBundleObj ? raw.lastContactDate || null : getVal(mapping.lastContactDate) || null;
    const nextDateStr = getVal(mapping.nextFollowUpDate);

    // Filter Shubham confirmed opportunities vs UNCONFIRMED_PLACEHOLDER (Section 8)
    const rawOpps = isNativeBundleObj && externalId ? bundleOppsByLead.get(externalId) || [] : [];
    const mappedOpps = rawOpps.map((o: any) => ({
      id: o.id,
      businessLabel: o.businessLabel,
      requirement: o.requirement,
      stage: o.stage,
      recordStatus: o.recordStatus,
      quotationStatus: o.quotationStatus,
    }));

    // Map follow-ups (either from JSON bundle or single nextFollowUpDate column in CSV/Excel)
    const mappedFollowUps: ParsedLeadCandidate["followUps"] = [];
    if (isNativeBundleObj && externalId) {
      const fus = bundleFollowUpsByLead.get(externalId) || [];
      for (const f of fus) {
        mappedFollowUps.push({
          id: f.id,
          dueDate: f.dueDate,
          action: f.action,
          timeIST: f.dueTime || null,
          repeatDays: f.repeatDays || null,
          type:
            f.type === "INTERNAL_REVIEW"
              ? FollowUpMode.INTERNAL_REVIEW
              : f.type === "PARTNER_REVIEW"
                ? FollowUpMode.PARTNER_REVIEW
                : FollowUpMode.CLIENT_FOLLOW_UP,
          status: f.status === "CONDITIONAL" ? FollowUpTaskStatus.CONDITIONAL : FollowUpTaskStatus.OPEN,
          dependsOnTaskId: f.dependsOnTaskId || null,
          activationRule: f.activationRule || null,
        });
      }
    } else if (nextDateStr && /^\d{4}-\d{2}-\d{2}$/.test(nextDateStr)) {
      mappedFollowUps.push({
        id: `ROW-${i + 1}-FU-1`,
        dueDate: nextDateStr,
        action: getVal(mapping.nextAction) || "Scheduled follow-up",
        type: salesStage === SalesStage.COMPLIANCE_HOLD ? FollowUpMode.INTERNAL_REVIEW : FollowUpMode.CLIENT_FOLLOW_UP,
        status: FollowUpTaskStatus.OPEN,
      });
    }

    records.push({
      rowNumber: i + 1,
      externalId,
      name,
      companyName: isNativeBundleObj ? raw.companyName || null : getVal(mapping.companyName) || null,
      endClient: isNativeBundleObj ? raw.endClient || null : null,
      phoneRaw: rawPhone,
      phoneNormalized: phoneNorm.e164,
      phoneDisplay: phoneNorm.display,
      isValidPhone: phoneNorm.isValid,
      phoneError: phoneNorm.error,
      alternatePhone: isNativeBundleObj ? raw.alternatePhone || null : getVal(mapping.alternatePhone) || null,
      isDuplicateInDb: Boolean(existingHit),
      isDuplicateInFile: inFileDup,
      duplicateExistingLeadId: existingHit?.id,
      duplicateExistingName: existingHit?.name,
      campaignCode: campCode,
      campaignName: campName,
      contactType,
      salesStage,
      priority,
      interestLabel: isNativeBundleObj ? raw.interestLabel || null : null,
      requirement: isNativeBundleObj ? raw.requirement || null : getVal(mapping.requirement) || null,
      meetingStatus: isNativeBundleObj ? raw.meetingStatus || null : getVal(mapping.meetingStatus) || null,
      prototypeStatus: protoStatus,
      prototypeUrl: protoUrl,
      quotationStatus: isNativeBundleObj ? raw.quotationStatus || null : getVal(mapping.quotationStatus) || null,
      commercialNotes: isNativeBundleObj ? raw.commercialNotes || null : getVal(mapping.commercialNotes) || null,
      commercialOptions: isNativeBundleObj && Array.isArray(raw.commercialOptions) ? raw.commercialOptions : [],
      opportunities: mappedOpps,
      followUps: mappedFollowUps,
      blocker: isNativeBundleObj ? raw.blocker || null : getVal(mapping.blocker) || null,
      lastContactDetail: isNativeBundleObj ? raw.lastContactDetail || null : getVal(mapping.lastContactDetail) || null,
      lastContactDate: lastDateStr && /^\d{4}-\d{2}-\d{2}$/.test(lastDateStr) ? lastDateStr : null,
      lastContactDateNote: isNativeBundleObj ? raw.lastContactDateNote || null : null,
      preferredContactWindow: isNativeBundleObj ? raw.preferredContactWindow || null : null,
      nextAction: isNativeBundleObj ? raw.nextAction || null : getVal(mapping.nextAction) || null,
      followUpMode: isNativeBundleObj ? raw.followUpMode || null : null,
      confirmedRevenueInr: isNativeBundleObj ? Number(raw.confirmedRevenueInr || 0) : 0,
      sourceEntryCount: isNativeBundleObj ? Number(raw.sourceEntryCount || 1) : 1,
    });
  }

  return {
    fileName: params.fileName,
    format: parsed.format,
    sheetNames: parsed.sheets.map((s) => s.name),
    selectedSheet: targetSheet.name,
    detectedHeaders: targetSheet.headers,
    suggestedMapping: mapping,
    totalRows: records.length,
    validCount,
    duplicateCount,
    invalidPhoneCount,
    complianceIsolateCount,
    detectedCampaigns: Array.from(campaignMap.values()),
    records,
  };
}

/**
 * Executes an atomic, idempotent, rollback-capable CRM import transaction.
 * Supports dryRun=true (executes full validation & rolls back PostgreSQL transaction intentionally).
 */
export async function executeImportBatch(options: ExecuteImportOptions): Promise<ImportReport> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const batchCode = options.batchCode || `IMPORT-${timestamp}`;

  const ownerId = await resolveDefaultOwnerId(options.ownerId);
  if (!ownerId) throw new Error("Target owner (Qusai) could not be resolved.");
  const ownerUser = await prisma.user.findUnique({ where: { id: ownerId }, select: { name: true } });

  const errors: string[] = [];
  let importedLeadsCount = 0;
  let linkedExistingCount = 0;
  let skippedDuplicatesCount = 0;
  let importedTasksCount = 0;
  let openTasksCount = 0;
  let conditionalTasksCount = 0;
  let complianceReviewCount = 0;
  let importedOpportunitiesCount = 0;
  let unconfirmedPlaceholdersPreserved = 0;
  const campaignCodesUsed = new Set<string>();

  let createdBatchId: string | null = null;

  class DryRunRollbackSignal extends Error { }

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Resolve/upsert all needed campaigns
      const resolvedCampaignByCode = new Map<string, { id: string; code: string; name: string }>();

      if (options.campaignId) {
        const single = await tx.campaign.findUnique({ where: { id: options.campaignId } });
        if (single) {
          resolvedCampaignByCode.set(single.code, { id: single.id, code: single.code, name: single.name });
          resolvedCampaignByCode.set("__DEFAULT__", { id: single.id, code: single.code, name: single.name });
        }
      }

      const detectedList = options.detectedCampaigns || [];
      for (const dc of detectedList) {
        const code = dc.code.trim().toUpperCase();
        const camp = await tx.campaign.upsert({
          where: { code },
          update: {},
          create: {
            code,
            name: dc.name,
            platform: dc.source || "Meta Ads",
            serviceCategory: dc.name,
            status: CampaignStatus.ACTIVE,
            createdById: options.actorUserId,
          },
        });
        resolvedCampaignByCode.set(code, { id: camp.id, code: camp.code, name: camp.name });
      }

      if (!resolvedCampaignByCode.has("__DEFAULT__")) {
        const fallbackCode = (options.campaignCode || options.campaignName?.slice(0, 8) || "GENERAL")
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, "");
        const fallbackName = options.campaignName || "Meta Ads Import Campaign";
        const existingFirst = Array.from(resolvedCampaignByCode.values())[0];
        if (existingFirst) {
          resolvedCampaignByCode.set("__DEFAULT__", existingFirst);
        } else {
          const fallbackCamp = await tx.campaign.upsert({
            where: { code: fallbackCode },
            update: {},
            create: {
              code: fallbackCode,
              name: fallbackName,
              platform: "Meta Ads",
              serviceCategory: fallbackName,
              status: CampaignStatus.ACTIVE,
              createdById: options.actorUserId,
            },
          });
          resolvedCampaignByCode.set("__DEFAULT__", { id: fallbackCamp.id, code: fallbackCamp.code, name: fallbackCamp.name });
        }
      }

      const primaryCamp = Array.from(resolvedCampaignByCode.values())[0];

      // 2. Idempotent batch guard (prevent duplicate batch code execution if already completed)
      const existingBatch = await tx.importBatch.findUnique({ where: { batchCode } });
      if (existingBatch && existingBatch.status === ImportBatchStatus.COMPLETED) {
        throw new Error(`Import batch "${batchCode}" has already been executed.`);
      }

      const importBatch = await tx.importBatch.create({
        data: {
          batchCode,
          fileName: options.fileName,
          campaignId: primaryCamp.id,
          totalRecords: options.records.length,
          status: ImportBatchStatus.PROCESSING,
          importedById: options.actorUserId,
          metadata: { ownerId, duplicateStrategy: options.duplicateStrategy || "SKIP" },
        },
      });
      createdBatchId = importBatch.id;

      // 3. Process records idempotently in batch (avoid N+1 round trips over TLS/pooler)
      const existingDbLeads = await tx.lead.findMany({
        select: { id: true, externalId: true, phoneNormalized: true, phone: true },
      });
      const byExtId = new Map<string, { id: string }>();
      const byPhone = new Map<string, { id: string }>();
      for (const el of existingDbLeads) {
        if (el.externalId) byExtId.set(el.externalId, { id: el.id });
        if (el.phoneNormalized) byPhone.set(el.phoneNormalized, { id: el.id });
        if (el.phone) byPhone.set(el.phone, { id: el.id });
      }
      const existingJoins = new Set(
        (await tx.campaignLead.findMany({ select: { campaignId: true, leadId: true } })).map(
          (j) => `${j.campaignId}:${j.leadId}`
        )
      );

      const leadsToInsert: Prisma.LeadCreateManyInput[] = [];
      const campaignLeadsToInsert: Prisma.CampaignLeadCreateManyInput[] = [];
      const commercialOptionsToInsert: Prisma.CommercialOptionCreateManyInput[] = [];
      const opportunitiesToInsert: Prisma.OpportunityCreateManyInput[] = [];
      const followUpsToInsert: Prisma.LeadFollowUpCreateManyInput[] = [];
      const activitiesToInsert: Prisma.LeadActivityCreateManyInput[] = [];

      for (const rec of options.records) {
        const norm = normalizePhone(rec.phoneNormalized || rec.phoneRaw);
        if (!norm.isValid || !norm.e164) {
          errors.push(`Row ${rec.rowNumber} (${rec.name}): ${norm.error || "Invalid phone number"}`);
          continue;
        }

        const cCode = (rec.campaignCode || "").trim().toUpperCase();
        let targetCampaign = resolvedCampaignByCode.get(cCode);
        if (!targetCampaign && cCode) {
          const createdCamp = await tx.campaign.upsert({
            where: { code: cCode },
            update: {},
            create: {
              code: cCode,
              name: rec.campaignName || cCode,
              platform: "Meta Ads",
              serviceCategory: rec.campaignName || cCode,
              status: CampaignStatus.ACTIVE,
              createdById: options.actorUserId,
            },
          });
          targetCampaign = { id: createdCamp.id, code: createdCamp.code, name: createdCamp.name };
          resolvedCampaignByCode.set(cCode, targetCampaign);
        }
        if (!targetCampaign) targetCampaign = resolvedCampaignByCode.get("__DEFAULT__")!;
        campaignCodesUsed.add(targetCampaign.name);

        // Duplicate detection by externalId OR normalized phone
        const existingLead =
          (rec.externalId ? byExtId.get(rec.externalId) : undefined) || byPhone.get(norm.e164);

        if (existingLead) {
          if (options.duplicateStrategy === "LINK_CAMPAIGN") {
            const joinKey = `${targetCampaign.id}:${existingLead.id}`;
            if (!existingJoins.has(joinKey)) {
              existingJoins.add(joinKey);
              campaignLeadsToInsert.push({
                campaignId: targetCampaign.id,
                leadId: existingLead.id,
                campaignLeadExternalId: rec.externalId || null,
                sourceEntry: rec.sourceEntryCount || 1,
              });
            }
            linkedExistingCount++;
          } else {
            skippedDuplicatesCount++;
          }
          continue;
        }

        const earliestOpenFu = (rec.followUps || [])
          .filter((f) => f.status === FollowUpTaskStatus.OPEN)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

        const altNorm = rec.alternatePhone ? normalizePhone(rec.alternatePhone) : null;
        const newLeadId = globalThis.crypto.randomUUID();

        if (rec.externalId) byExtId.set(rec.externalId, { id: newLeadId });
        byPhone.set(norm.e164, { id: newLeadId });
        existingJoins.add(`${targetCampaign.id}:${newLeadId}`);

        leadsToInsert.push({
          id: newLeadId,
          externalId: rec.externalId || null,
          name: rec.name,
          companyName: rec.companyName || null,
          endClient: rec.endClient || null,
          phone: norm.e164,
          phoneNormalized: norm.e164,
          alternatePhone: altNorm?.isValid ? altNorm.e164 : null,
          alternatePhoneNormalized: altNorm?.isValid ? altNorm.e164 : null,
          preferredContactWindow: rec.preferredContactWindow || null,
          source: LeadSource.FACEBOOK,
          service: targetCampaign.name,
          campaignId: targetCampaign.id,
          importBatchId: importBatch.id,
          contactType: rec.contactType,
          salesStage: rec.salesStage,
          status: mapSalesStageToLegacyStatus(rec.salesStage),
          priority: rec.priority,
          interestLabel: rec.interestLabel || null,
          requirement: rec.requirement || null,
          meetingStatus: rec.meetingStatus || null,
          prototypeStatus: rec.prototypeStatus || null,
          prototypeUrl: rec.prototypeUrl || null,
          quotationStatus: rec.quotationStatus || null,
          commercialNotes: rec.commercialNotes || null,
          confirmedRevenueInr: new Prisma.Decimal(rec.confirmedRevenueInr || 0),
          sourceEntryCount: rec.sourceEntryCount || 1,
          blocker: rec.blocker || null,
          lastContactDetail: rec.lastContactDetail || null,
          lastContactDate: rec.lastContactDate ? new Date(`${rec.lastContactDate}T09:00:00.000+05:30`) : null,
          lastContactDateNote: rec.lastContactDateNote || null,
          nextAction: rec.nextAction || null,
          followUpMode: rec.followUpMode || null,
          nextFollowUpAt: earliestOpenFu ? new Date(`${earliestOpenFu.dueDate}T09:00:00.000+05:30`) : null,
          assignedToId: ownerId,
        });

        importedLeadsCount++;

        campaignLeadsToInsert.push({
          campaignId: targetCampaign.id,
          leadId: newLeadId,
          campaignLeadExternalId: rec.externalId || null,
          sourceEntry: rec.sourceEntryCount || 1,
        });

        for (const opt of rec.commercialOptions || []) {
          commercialOptionsToInsert.push({
            leadId: newLeadId,
            billingModel: opt.billingModel,
            plan: opt.plan || null,
            minInr: new Prisma.Decimal(opt.minInr),
            maxInr: new Prisma.Decimal(Math.max(opt.minInr, opt.maxInr)),
            status: opt.status || "Shared",
            illustrativeDefault: Boolean(opt.illustrativeDefault),
          });
        }

        // Preserve confirmed opportunities strictly; NEVER fabricate a 6th category from UNCONFIRMED_PLACEHOLDER!
        for (const opp of rec.opportunities || []) {
          if (opp.recordStatus === "UNCONFIRMED_PLACEHOLDER") {
            unconfirmedPlaceholdersPreserved++;
            activitiesToInsert.push({
              leadId: newLeadId,
              userId: options.actorUserId,
              type: LeadActivityType.NOTE,
              content: `Unconfirmed placeholder note (${opp.id}): ${opp.requirement}`,
            });
            continue;
          }

          opportunitiesToInsert.push({
            opportunityNumber: opp.id,
            leadId: newLeadId,
            title: opp.businessLabel,
            businessLabel: opp.businessLabel,
            description: opp.requirement,
            recordStatus: opp.recordStatus || "IDENTIFIED",
            quotationStatus: opp.quotationStatus || "Not shared",
            salesStage: SalesStage.REQUIREMENT_GATHERING,
            status: OpportunityStatus.REQUIREMENTS,
            serviceType: ProjectServiceType.DIGITAL_MARKETING,
            createdById: options.actorUserId,
            assignedToId: ownerId,
          });
          importedOpportunitiesCount++;
        }

        for (const fu of rec.followUps || []) {
          const timePart = fu.timeIST || "09:00";
          followUpsToInsert.push({
            leadId: newLeadId,
            importTaskId: fu.id,
            dependsOnTaskId: fu.dependsOnTaskId || null,
            activationRule: fu.activationRule || null,
            dueDate: new Date(`${fu.dueDate}T${timePart}:00.000+05:30`),
            timeIST: fu.timeIST || null,
            repeatDays: fu.repeatDays || null,
            action: fu.action,
            notes: fu.action,
            taskStatus: fu.status,
            followUpMode: fu.type,
            type: FollowUpType.CALL,
            assignedToId: ownerId,
            createdById: options.actorUserId,
          });
          importedTasksCount++;
          if (fu.status === FollowUpTaskStatus.CONDITIONAL) conditionalTasksCount++;
          else openTasksCount++;
          if (fu.type === FollowUpMode.INTERNAL_REVIEW) complianceReviewCount++;
        }

        activitiesToInsert.push({
          leadId: newLeadId,
          userId: options.actorUserId,
          type: LeadActivityType.NOTE,
          content: `Imported in batch ${batchCode} under campaign ${targetCampaign.name}.`,
        });
      }

      if (leadsToInsert.length > 0) await tx.lead.createMany({ data: leadsToInsert });
      if (campaignLeadsToInsert.length > 0) await tx.campaignLead.createMany({ data: campaignLeadsToInsert });
      if (commercialOptionsToInsert.length > 0) await tx.commercialOption.createMany({ data: commercialOptionsToInsert });
      if (opportunitiesToInsert.length > 0) await tx.opportunity.createMany({ data: opportunitiesToInsert });
      if (followUpsToInsert.length > 0) await tx.leadFollowUp.createMany({ data: followUpsToInsert });
      if (activitiesToInsert.length > 0) await tx.leadActivity.createMany({ data: activitiesToInsert });

      await tx.importBatch.update({
        where: { id: importBatch.id },
        data: {
          status: ImportBatchStatus.COMPLETED,
          uniqueContacts: importedLeadsCount,
          importedCount: importedLeadsCount,
          duplicateCount: skippedDuplicatesCount + linkedExistingCount,
          errorCount: errors.length,
        },
      });

      await tx.activityLog.create({
        data: {
          userId: options.actorUserId,
          action: ActivityAction.IMPORT_EXECUTED,
          entityType: EntityType.IMPORT_BATCH,
          entityId: importBatch.id,
          metadata: {
            batchCode,
            importedLeadsCount,
            importedTasksCount,
            importedOpportunitiesCount,
          },
        },
      });

      if (options.dryRun) {
        throw new DryRunRollbackSignal("DRY_RUN_ROLLBACK");
      }
    }, { maxWait: 10000, timeout: 45000 });
  } catch (err) {
    if (!(err instanceof DryRunRollbackSignal)) {
      throw err;
    }
    createdBatchId = null;
  }

  return {
    dryRun: Boolean(options.dryRun),
    batchId: createdBatchId,
    batchCode,
    totalRecordsProcessed: options.records.length,
    importedLeadsCount,
    linkedExistingCount,
    skippedDuplicatesCount,
    importedTasksCount,
    openTasksCount,
    conditionalTasksCount,
    complianceReviewCount,
    importedOpportunitiesCount,
    unconfirmedPlaceholdersPreserved,
    campaignsCreatedOrMatched: Array.from(campaignCodesUsed),
    assignedOwner: ownerUser?.name || "Qusai",
    errors,
  };
}

/**
 * Reverses a completed import batch cleanly via audited non-destructive soft-archival
 * (never permanently deleting business records) when zero imported leads converted to Clients.
 */
export async function rollbackImportBatch(batchId: string, actorUserId: string, reason = "Audited import batch reversal") {
  const batch = await prisma.importBatch.findUnique({
    where: { id: batchId },
    include: {
      leads: { select: { id: true, name: true, companyName: true, phone: true, convertedClients: { select: { id: true } } } },
    },
  });
  if (!batch) throw new Error("Import batch not found.");
  if (batch.status === ImportBatchStatus.ROLLED_BACK) throw new Error("Batch is already rolled back.");

  const hasConverted = batch.leads.some((l) => l.convertedClients.length > 0);
  if (hasConverted) {
    throw new Error("Cannot rollback batch because one or more imported leads were already converted into Clients.");
  }

  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const archived = await tx.lead.updateMany({
      where: { importBatchId: batchId, isArchived: false },
      data: {
        isArchived: true,
        archivedAt: now,
        archivedById: actorUserId,
        archiveReason: `Import batch ${batch.batchCode} reversed: ${reason}`,
      },
    });
    if (batch.leads.length > 0) {
      await tx.leadFollowUp.updateMany({
        where: { leadId: { in: batch.leads.map((l) => l.id) }, isArchived: false },
        data: {
          isArchived: true,
          archivedAt: now,
          archivedById: actorUserId,
          archiveReason: `Import batch ${batch.batchCode} reversed`,
        },
      });
      await tx.archiveEntry.createMany({
        data: batch.leads.map((l) => ({
          entityType: EntityType.LEAD,
          entityId: l.id,
          title: l.name,
          subtitle: l.companyName || l.phone || batch.batchCode,
          reason: `Import batch ${batch.batchCode} reversed: ${reason}`,
          snapshotSummary: { importBatchId: batchId, batchCode: batch.batchCode },
          archivedById: actorUserId,
          archivedAt: now,
        })),
      });
    }
    await tx.importBatch.update({
      where: { id: batchId },
      data: {
        status: ImportBatchStatus.ROLLED_BACK,
        isArchived: true,
        archivedAt: now,
        archivedById: actorUserId,
        archiveReason: reason,
      },
    });
    await tx.activityLog.create({
      data: {
        userId: actorUserId,
        action: ActivityAction.IMPORT_ROLLED_BACK,
        entityType: EntityType.IMPORT_BATCH,
        entityId: batchId,
        metadata: { batchCode: batch.batchCode, archivedLeads: archived.count, reason, nonDestructive: true },
      },
    });
    return { batchCode: batch.batchCode, archivedLeads: archived.count, removedLeads: archived.count };
  }, { maxWait: 10000, timeout: 30000 });
}

export async function listImportBatches() {
  return prisma.importBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: 25,
    include: {
      campaign: { select: { name: true, code: true } },
      importedBy: { select: { name: true } },
    },
  });
}

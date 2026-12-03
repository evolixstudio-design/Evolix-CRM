import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { normalizePhone, formatPhoneForDisplay, toNormalizedPhoneOrNull } from "@/lib/utils/phone";
import {
  CLOSED_SALES_STAGES,
  EXCLUDED_FORECAST_STAGES,
  PARTNER_CONTACT_TYPES,
  VENDOR_CONTACT_TYPES,
} from "@/lib/crm/constants";
import { allocateNextSequence } from "@/lib/db/sequence";
import {
  ActivityAction,
  CampaignStatus,
  CommercialModel,
  ContactType,
  EntityType,
  FollowUpMode,
  FollowUpTaskStatus,
  LeadActivityType,
  LeadPriority,
  LeadSource,
  LeadStatus,
  NotificationType,
  OpportunityStatus,
  Prisma,
  ProjectServiceType,
  SalesStage,
  ServiceBillingModel,
  TaxClassification,
} from "@prisma/client";

export interface CrmOverviewMetrics {
  totalEnquiries: number;
  uniqueLeads: number;
  qualifiedLeads: number;
  hotOpportunities: number;
  pendingFollowUps: number;
  overdueFollowUps: number;
  proposalsShared: number;
  negotiations: number;
  confirmedSales: number;
  potentialOneTimeRevenue: {
    min: number;
    max: number;
    formatted: string;
    includedCount: number;
  };
  potentialArr: {
    min: number;
    max: number;
    formatted: string;
    includedCount: number;
  };
  confirmedRevenue: number;
  excludedHoldOrPartnerCount: number;
  campaignPerformance: {
    id: string;
    code: string;
    name: string;
    platform: string;
    serviceCategory: string | null;
    status: CampaignStatus;
    startDate: string | null;
    endDate: string | null;
    budget: number;
    actualSpend: number;
    assignedTeam: string | null;
    notes: string | null;
    totalEnquiries: number;
    uniqueContacts: number;
    qualifiedCount: number;
    disqualifiedCount: number;
    wonCount: number;
    conversionRate: number;
    qualifiedRate: number;
    costPerLead: number | null;
    costPerQualifiedLead: number | null;
    customerAcquisitionCost: number | null;
    confirmedSalesRevenue: number;
    returnOnAdSpend: number | null;
  }[];
}

export interface CrmLeadFilterOptions {
  view?: "all" | "pipeline" | "b2b_partners" | "vendors" | "closed";
  campaignId?: string;
  contactType?: ContactType;
  salesStage?: SalesStage;
  priority?: LeadPriority;
  ownerId?: string;
  followUpDue?:boolean;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

function getISTTodayBounds(): { start: Date; end: Date; dateStr: string } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dateStr = formatter.format(new Date()); // YYYY-MM-DD
  return {
    dateStr,
    start: new Date(`${dateStr}T00:00:00.000+05:30`),
    end: new Date(`${dateStr}T23:59:59.999+05:30`),
  };
}

/**
 * Maps SalesStage -> legacy LeadStatus so existing modules (Dashboard, Lead convert, etc.) stay consistent.
 */
export function mapSalesStageToLegacyStatus(stage: SalesStage): LeadStatus {
  switch (stage) {
    case SalesStage.NEW:
    case SalesStage.QUALIFICATION_PENDING:
      return LeadStatus.NEW;
    case SalesStage.REQUIREMENT_GATHERING:
    case SalesStage.AWAITING_REFERRALS:
    case SalesStage.PARTNERSHIP_DEVELOPMENT:
    case SalesStage.VENDOR_RELATIONSHIP:
    case SalesStage.FUNDING_HOLD:
    case SalesStage.COMPLIANCE_HOLD:
    case SalesStage.UNRESPONSIVE:
    case SalesStage.DORMANT:
    case SalesStage.AWAITING_RESPONSE:
      return LeadStatus.CONTACTED;
    case SalesStage.MEETING_SCHEDULED:
    case SalesStage.MEETING_COMPLETED:
      return LeadStatus.MEETING;
    case SalesStage.PROTOTYPE_SHARED:
      return LeadStatus.QUALIFIED;
    case SalesStage.QUOTATION_SENT:
    case SalesStage.PROPOSAL_DISCUSSION:
      return LeadStatus.PROPOSAL_SENT;
    case SalesStage.NEGOTIATION:
      return LeadStatus.NEGOTIATION;
    case SalesStage.WON:
      return LeadStatus.WON;
    case SalesStage.LOST:
    case SalesStage.DISQUALIFIED:
      return LeadStatus.LOST;
    default:
      return LeadStatus.NEW;
  }
}

export async function resolveDefaultOwnerId(preferredId?: string | null): Promise<string | undefined> {
  if (preferredId) {
    const u = await prisma.user.findUnique({ where: { id: preferredId }, select: { id: true, isActive: true } });
    if (u?.isActive) return u.id;
  }
  const qusai = await prisma.user.findFirst({
    where: {
      isActive: true,
      OR: [{ email: "qusai@evolix.io" }, { name: { contains: "Qusai", mode: "insensitive" } }],
    },
    select: { id: true },
  });
  if (qusai) return qusai.id;
  const fallback = await prisma.user.findFirst({ where: { isActive: true, role: "CO_FOUNDER" }, select: { id: true } });
  return fallback?.id;
}

/**
 * Checks if a lead with normalized phone already exists within the organization.
 */
export async function findDuplicateLeadByPhone(rawPhone: string) {
  const norm = normalizePhone(rawPhone);
  if (!norm.isValid || !norm.e164) {
    return { isValid: false, error: norm.error, normalized: null, existingLead: null };
  }

  const candidates = await prisma.lead.findMany({
    where: {
      isArchived: false,
      OR: [
        { phoneNormalized: norm.e164 },
        { phone: norm.e164 },
        { alternatePhoneNormalized: norm.e164 },
      ],
    },
    select: {
      id: true,
      externalId: true,
      name: true,
      companyName: true,
      phone: true,
      salesStage: true,
      campaignLeads: { include: { campaign: { select: { id: true, code: true, name: true } } } },
    },
  });

  if (candidates.length > 0) {
    return { isValid: true, normalized: norm, existingLead: candidates[0] };
  }

  // Fallback check against legacy un-backfilled rows
  const legacyLeads = await prisma.lead.findMany({
    where: { phoneNormalized: null, phone: { not: null } },
    select: {
      id: true,
      externalId: true,
      name: true,
      companyName: true,
      phone: true,
      salesStage: true,
      campaignLeads: { include: { campaign: { select: { id: true, code: true, name: true } } } },
    },
  });

  const match = legacyLeads.find((l) => toNormalizedPhoneOrNull(l.phone) === norm.e164) || null;
  return { isValid: true, normalized: norm, existingLead: match };
}

/**
 * Computes real-DB CRM V2 Overview Metrics & Campaign Conversion Performance.
 * - Strictly excludes Funding Hold, Compliance Hold, Lost, Disqualified, Vendors,
 *   Job/Unqualified Enquiries, and Referral/Tech Partners without active project quotes.
 * - Never combines mutually exclusive Alternative Offers (e.g. Robert Buyout vs Rental).
 */
export async function getCrmOverviewMetrics(): Promise<CrmOverviewMetrics> {
  const { start: todayStartIST } = getISTTodayBounds();

  const [allLeads, campaigns, openFollowUps] = await Promise.all([
    prisma.lead.findMany({
      where: { isArchived: false },
      include: {
        campaign: true,
        campaignLeads: { include: { campaign: true } },
        commercialOptions: true,
        leadOpportunities: { where: { isArchived: false } },
      },
    }),
    prisma.campaign.findMany({
      where: { isArchived: false },
      orderBy: { createdAt: "desc" },
      include: {
        campaignLeads: true,
        leads: { where: { isArchived: false } },
      },
    }),
    prisma.leadFollowUp.findMany({
      where: {
        isArchived: false,
        isCompleted: false,
        taskStatus: FollowUpTaskStatus.OPEN,
        lead: { isArchived: false },
      },
    }),
  ]);

  const uniqueLeads = allLeads.length;
  const totalEnquiries = allLeads.reduce((acc, l) => {
    const entryCount =
      l.campaignLeads.length > 0
        ? l.campaignLeads.reduce((s, cl) => s + (cl.sourceEntry || 1), 0)
        : l.sourceEntryCount || 1;
    return acc + entryCount;
  }, 0);

  let qualifiedLeads = 0;
  let hotOpportunities = 0;
  let proposalsShared = 0;
  let negotiations = 0;
  let confirmedSales = 0;
  let confirmedRevenue = 0;
  let excludedHoldOrPartnerCount = 0;

  let oneTimeMin = 0;
  let oneTimeMax = 0;
  let oneTimeIncludedCount = 0;
  let arrMin = 0;
  let arrMax = 0;
  let arrIncludedCount = 0;

  for (const l of allLeads) {
    const stage = l.salesStage;
    const type = l.contactType;
    const priority = l.priority;

    const isWon = stage === SalesStage.WON || l.status === LeadStatus.WON || Number(l.confirmedRevenueInr || 0) > 0;
    if (isWon) {
      confirmedSales++;
      confirmedRevenue += Number(l.confirmedRevenueInr || l.receivedAmountInr || 0);
    }

    const isNonSalesType =
      type === ContactType.JOB_ENQUIRY ||
      type === ContactType.UNQUALIFIED_ENQUIRY ||
      VENDOR_CONTACT_TYPES.includes(type);
    const isPartnerWithoutProject =
      PARTNER_CONTACT_TYPES.includes(type) &&
      (l.leadOpportunities?.length || 0) === 0 &&
      (l.commercialOptions?.length || 0) === 0;

    if (
      !isNonSalesType &&
      stage !== SalesStage.DISQUALIFIED &&
      stage !== SalesStage.LOST
    ) {
      qualifiedLeads++;
    }

    const isHoldOrClosed = EXCLUDED_FORECAST_STAGES.includes(stage);
    if (!isHoldOrClosed && !isNonSalesType && !isPartnerWithoutProject) {
      if (
        priority === LeadPriority.HIGH ||
        priority === LeadPriority.URGENT ||
        stage === SalesStage.NEGOTIATION ||
        stage === SalesStage.PROPOSAL_DISCUSSION ||
        stage === SalesStage.QUOTATION_SENT ||
        stage === SalesStage.AWAITING_RESPONSE
      ) {
        hotOpportunities++;
      }
    }

    if (
      stage === SalesStage.PROPOSAL_DISCUSSION ||
      stage === SalesStage.QUOTATION_SENT ||
      l.quotationStatus?.toLowerCase() === "shared" ||
      l.quotationStatus?.toLowerCase().includes("agreed") ||
      l.quotationStatus?.toLowerCase().includes("discussed")
    ) {
      if (stage !== SalesStage.COMPLIANCE_HOLD && stage !== SalesStage.FUNDING_HOLD) {
        proposalsShared++;
      }
    }

    if (stage === SalesStage.NEGOTIATION) {
      negotiations++;
    }

    // Sales Revenue Forecast Guard
    if (isHoldOrClosed || isNonSalesType || isPartnerWithoutProject) {
      excludedHoldOrPartnerCount++;
      continue;
    }

    const opts = l.commercialOptions || [];
    if (opts.length === 0) {
      // Check standalone commercial fields if present on lead
      const quoted = Number(l.quotedValueInr || l.negotiatedValueInr || l.agreedValueInr || l.estimatedValue || 0);
      if (quoted > 0) {
        if (l.commercialModel === CommercialModel.ANNUAL) {
          arrMin += quoted;
          arrMax += quoted;
          arrIncludedCount++;
        } else {
          oneTimeMin += quoted;
          oneTimeMax += quoted;
          oneTimeIncludedCount++;
        }
      }
      continue;
    }

    // Handle CommercialOption alternatives cleanly:
    // If lead has mutually exclusive ONE_TIME + ANNUAL options (e.g. Robert buyout vs rental),
    // pick accepted option, or illustrativeDefault, or Annual preference without adding both together.
    const accepted = opts.filter((o) => o.isAccepted);
    const activePool = accepted.length > 0 ? accepted : opts;
    const explicitDefaults = activePool.filter((o) => o.illustrativeDefault);

    const hasMultipleModels =
      new Set(activePool.map((o) => o.billingModel)).size > 1;

    let selectedOpts = explicitDefaults.length > 0 ? explicitDefaults : activePool;
    if (hasMultipleModels && explicitDefaults.length === 0 && accepted.length === 0) {
      // Conservative choice: take Annual if present, otherwise first option — NEVER sum Buyout + Rental together
      const annualPref = activePool.find((o) => o.billingModel === CommercialModel.ANNUAL);
      selectedOpts = annualPref ? [annualPref] : [activePool[0]];
    } else if (selectedOpts.length > 1) {
      // Pick single option if alternatives exist within same model
      selectedOpts = [selectedOpts[0]];
    }

    for (const chosen of selectedOpts) {
      const min = Number(chosen.minInr || 0);
      const max = Number(chosen.maxInr || min);
      if (chosen.billingModel === CommercialModel.ANNUAL) {
        arrMin += min;
        arrMax += max;
        arrIncludedCount++;
      } else if (chosen.billingModel === CommercialModel.MONTHLY || chosen.billingModel === CommercialModel.RETAINER) {
        arrMin += min * 12;
        arrMax += max * 12;
        arrIncludedCount++;
      } else {
        oneTimeMin += min;
        oneTimeMax += max;
        oneTimeIncludedCount++;
      }
    }
  }

  let pendingFollowUps = 0;
  let overdueFollowUps = 0;
  for (const fu of openFollowUps) {
    if (fu.dueDate < todayStartIST) overdueFollowUps++;
    else pendingFollowUps++;
  }

  // Campaign conversion analytics using both Lead.campaignId and CampaignLead join rows (multi-campaign safe)
  const campaignPerformance = campaigns.map((c) => {
    const memberMap = new Map<string, (typeof allLeads)[number]>();
    for (const cl of c.campaignLeads) {
      const lead = allLeads.find((l) => l.id === cl.leadId);
      if (lead) memberMap.set(lead.id, lead);
    }
    for (const l of allLeads) {
      if (l.campaignId === c.id) memberMap.set(l.id, l);
    }

    const uniqueLeadList = Array.from(memberMap.values());
    const uniqueContacts = uniqueLeadList.length;
    const totalEnquiriesInCampaign = uniqueLeadList.reduce((sum, l) => {
      const joinRows = c.campaignLeads.filter((cl) => cl.leadId === l.id);
      if (joinRows.length > 0) {
        return sum + joinRows.reduce((s, jr) => s + (jr.sourceEntry || 1), 0);
      }
      return sum + (l.sourceEntryCount || 1);
    }, 0);

    let qualifiedCount = 0;
    let disqualifiedCount = 0;
    let wonCount = 0;
    let confirmedSalesRevenue = 0;

    for (const l of uniqueLeadList) {
      const isDisq =
        l.salesStage === SalesStage.DISQUALIFIED ||
        l.salesStage === SalesStage.LOST ||
        l.contactType === ContactType.JOB_ENQUIRY ||
        l.contactType === ContactType.UNQUALIFIED_ENQUIRY;
      if (isDisq) disqualifiedCount++;
      else qualifiedCount++;

      if (l.salesStage === SalesStage.WON || l.status === LeadStatus.WON) {
        wonCount++;
      }
      confirmedSalesRevenue += Number(l.confirmedRevenueInr || l.receivedAmountInr || 0);
    }

    const budget = Number(c.budget || 0);
    const actualSpend = Number(c.actualSpend || 0);
    const qualifiedRate = uniqueContacts > 0 ? Math.round((qualifiedCount / uniqueContacts) * 1000) / 10 : 0;
    const conversionRate = uniqueContacts > 0 ? Math.round((wonCount / uniqueContacts) * 1000) / 10 : 0;

    const costPerLead = actualSpend > 0 && totalEnquiriesInCampaign > 0 ? Math.round(actualSpend / totalEnquiriesInCampaign) : null;
    const costPerQualifiedLead = actualSpend > 0 && qualifiedCount > 0 ? Math.round(actualSpend / qualifiedCount) : null;
    const customerAcquisitionCost = actualSpend > 0 && wonCount > 0 ? Math.round(actualSpend / wonCount) : null;
    const returnOnAdSpend =
      actualSpend > 0 && confirmedSalesRevenue > 0 ? Math.round((confirmedSalesRevenue / actualSpend) * 100) / 100 : null;

    return {
      id: c.id,
      code: c.code,
      name: c.name,
      platform: c.platform,
      serviceCategory: c.serviceCategory,
      status: c.status,
      startDate: c.startDate ? c.startDate.toISOString().slice(0, 10) : null,
      endDate: c.endDate ? c.endDate.toISOString().slice(0, 10) : null,
      budget,
      actualSpend,
      assignedTeam: c.assignedTeam,
      notes: c.notes,
      totalEnquiries: totalEnquiriesInCampaign,
      uniqueContacts,
      qualifiedCount,
      disqualifiedCount,
      wonCount,
      conversionRate,
      qualifiedRate,
      costPerLead,
      costPerQualifiedLead,
      customerAcquisitionCost,
      confirmedSalesRevenue,
      returnOnAdSpend,
    };
  });

  const formatInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

  return {
    totalEnquiries,
    uniqueLeads,
    qualifiedLeads,
    hotOpportunities,
    pendingFollowUps,
    overdueFollowUps,
    proposalsShared,
    negotiations,
    confirmedSales,
    potentialOneTimeRevenue: {
      min: oneTimeMin,
      max: oneTimeMax,
      formatted: oneTimeMin === oneTimeMax ? formatInr(oneTimeMin) : `${formatInr(oneTimeMin)} – ${formatInr(oneTimeMax)}`,
      includedCount: oneTimeIncludedCount,
    },
    potentialArr: {
      min: arrMin,
      max: arrMax,
      formatted: arrMin === arrMax ? formatInr(arrMin) : `${formatInr(arrMin)} – ${formatInr(arrMax)}`,
      includedCount: arrIncludedCount,
    },
    confirmedRevenue,
    excludedHoldOrPartnerCount,
    campaignPerformance,
  };
}

/**
 * Lists leads with full filtering across view, campaign, owner, date range, priority, contact type, sales stage, search.
 */
export async function getCrmLeadsList(filters: CrmLeadFilterOptions = {}) {
  const page = Math.max(filters.page || 1, 1);
  const limit = Math.min(Math.max(filters.limit || 50, 1), 200);
  const skip = (page - 1) * limit;

  const where: Prisma.LeadWhereInput = { isArchived: false };

  if (filters.view === "b2b_partners") {
    where.contactType = { in: PARTNER_CONTACT_TYPES };
  } else if (filters.view === "vendors") {
    where.contactType = { in: VENDOR_CONTACT_TYPES };
  } else if (filters.view === "closed") {
    where.salesStage = { in: CLOSED_SALES_STAGES };
  } else if (filters.view === "pipeline") {
    where.salesStage = { notIn: CLOSED_SALES_STAGES };
  }

  if (filters.campaignId) {
    where.OR = [
      ...(where.OR || []),
      { campaignId: filters.campaignId },
      { campaignLeads: { some: { campaignId: filters.campaignId } } },
    ];
  }
  if (filters.contactType) where.contactType = filters.contactType;
  if (filters.salesStage) where.salesStage = filters.salesStage;
  if (filters.priority) where.priority = filters.priority;
  if(filters.ownerId)where.assignedToId=filters.ownerId==='UNASSIGNED'?null:filters.ownerId;
  if(filters.followUpDue){const {end}=getISTTodayBounds();where.nextFollowUpAt={lte:end};where.salesStage={notIn:CLOSED_SALES_STAGES};}

  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {};
    if (filters.dateFrom) where.createdAt.gte = new Date(`${filters.dateFrom}T00:00:00.000+05:30`);
    if (filters.dateTo) where.createdAt.lte = new Date(`${filters.dateTo}T23:59:59.999+05:30`);
  }

  if (filters.search) {
    const s = filters.search.trim();
    const digits = s.replace(/\D/g, "");
    const searchClauses: Prisma.LeadWhereInput[] = [
      { name: { contains: s, mode: "insensitive" } },
      { companyName: { contains: s, mode: "insensitive" } },
      { phone: { contains: s } },
      { email: {contains:s,mode:"insensitive"} },
      { externalId: { contains: s, mode: "insensitive" } },
      { requirement: { contains: s, mode: "insensitive" } },
    ];
    if (digits.length >= 4) {
      searchClauses.push({ phoneNormalized: { contains: digits } });
    }
    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchClauses }];
      delete where.OR;
    } else {
      where.OR = searchClauses;
    }
  }

  const [total, rawLeads] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ priority: "desc" }, { updatedAt: "desc" }],
      include: {
        campaign: true,
        campaignLeads: { include: { campaign: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        commercialOptions: true,
        leadOpportunities: { where: { isArchived: false } },
        followUps: {
          where: { isArchived: false, isCompleted: false, taskStatus: FollowUpTaskStatus.OPEN },
          orderBy: { dueDate: "asc" },
          take: 1,
        },
      },
    }),
  ]);

  const leads = rawLeads.map((l) => ({
    id: l.id,
    externalId: l.externalId,
    name: l.name,
    displayName: l.name,
    companyName: l.companyName,
    endClient: l.endClient,
    phone: l.phone,
    phoneNormalized: l.phoneNormalized || toNormalizedPhoneOrNull(l.phone),
    phoneDisplay: formatPhoneForDisplay(l.phoneNormalized || l.phone),
    alternatePhone: l.alternatePhone,
    alternatePhoneDisplay: l.alternatePhone ? formatPhoneForDisplay(l.alternatePhone) : null,
    campaign: l.campaign ? { id: l.campaign.id, code: l.campaign.code, name: l.campaign.name } : null,
    campaigns: l.campaignLeads.map((cl) => ({
      id: cl.campaign.id,
      code: cl.campaign.code,
      name: cl.campaign.name,
      externalId: cl.campaignLeadExternalId,
    })),
    contactType: l.contactType,
    salesStage: l.salesStage,
    status: l.status,
    priority: l.priority,
    requirement: l.requirement,
    interestLabel: l.interestLabel,
    meetingStatus: l.meetingStatus,
    prototypeStatus: l.prototypeStatus,
    prototypeUrl: l.prototypeUrl,
    quotationStatus: l.quotationStatus,
    commercialModel: l.commercialModel,
    estimatedValue: l.estimatedValue ? Number(l.estimatedValue) : null,
    quotedValueInr: l.quotedValueInr ? Number(l.quotedValueInr) : null,
    negotiatedValueInr: l.negotiatedValueInr ? Number(l.negotiatedValueInr) : null,
    agreedValueInr: l.agreedValueInr ? Number(l.agreedValueInr) : null,
    receivedAmountInr: Number(l.receivedAmountInr || 0),
    outstandingAmountInr: Number(l.outstandingAmountInr || 0),
    commercialNotes: l.commercialNotes,
    confirmedRevenueInr: Number(l.confirmedRevenueInr || 0),
    blocker: l.blocker,
    lastContactDetail: l.lastContactDetail,
    lastContactDate: l.lastContactDate ? l.lastContactDate.toISOString().slice(0, 10) : null,
    lastContactDateNote: l.lastContactDateNote,
    nextAction: l.nextAction,
    nextFollowUpAt: l.nextFollowUpAt ? l.nextFollowUpAt.toISOString().slice(0, 10) : null,
    preferredContactWindow: l.preferredContactWindow,
    assignedTo: l.assignedTo,
    nextFollowUp: l.followUps[0]
      ? {
          id: l.followUps[0].id,
          dueDate: l.followUps[0].dueDate.toISOString().slice(0, 10),
          action: l.followUps[0].action || l.followUps[0].notes,
          timeIST: l.followUps[0].timeIST,
          status: l.followUps[0].taskStatus,
        }
      : null,
    commercialOptions: l.commercialOptions.map((o) => ({
      id: o.id,
      billingModel: o.billingModel,
      plan: o.plan,
      minInr: Number(o.minInr),
      maxInr: Number(o.maxInr),
      status: o.status,
      illustrativeDefault: o.illustrativeDefault,
      isAccepted: o.isAccepted,
    })),
    commercialOptionsCount: l.commercialOptions.length,
    opportunitiesCount: l.leadOpportunities.length,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  }));

  return {
    leads,
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
  };
}

/**
 * Progressive Create Lead.
 * Only phone & campaignId are mandatory; email removed; company optional; default owner Qusai.
 * Supports linking existing contact to a new campaign without duplicating Contact record.
 */
export async function createCrmLead(
  data: {
    phone?: string | null;
    email?: string | null;
    campaignId?: string | null;
    name?: string | null;
    companyName?: string | null;
    alternatePhone?: string | null;
    endClient?: string | null;
    preferredContactWindow?: string | null;
    contactType?: ContactType;
    salesStage?: SalesStage;
    priority?: LeadPriority;
    assignedToId?: string | null;
    requirement?: string | null;
    meetingStatus?: string | null;
    prototypeStatus?: string | null;
    prototypeUrl?: string | null;
    quotationStatus?: string | null;
    commercialModel?: CommercialModel | null;
    estimatedValue?: number | null;
    quotedValueInr?: number | null;
    negotiatedValueInr?: number | null;
    agreedValueInr?: number | null;
    receivedAmountInr?: number | null;
    outstandingAmountInr?: number | null;
    commercialNotes?: string | null;
    lastContactDetail?: string | null;
    lastContactDate?: string | null;
    nextFollowUpDate?: string | null;
    nextAction?: string | null;
    commercialOptions?: {
      billingModel: CommercialModel;
      plan?: string | null;
      minInr: number;
      maxInr: number;
      status?: string | null;
      illustrativeDefault?: boolean;
      isAccepted?: boolean;
    }[];
    serviceOpportunities?: {
      serviceItemId?: string | null;
      businessLabel: string;
      requirement?: string | null;
      billingModel?: CommercialModel | null;
      estimatedValue?: number | null;
      quotedValueInr?: number | null;
      nextAction?: string | null;
      nextFollowUpDate?: string | null;
      thirdPartyRequirements?: {
        thirdPartyItemId?: string | null;
        customName?: string | null;
        billingMode?: ServiceBillingModel;
        quantity?: number;
        estimatedInternalCost?: number | null;
        estimatedClientCharge?: number | null;
        taxClassification?: TaxClassification;
        taxRate?: number;
        notes?: string | null;
      }[];
    }[];
    linkExistingToCampaign?: boolean;
  },
  actorUserId: string
) {
  const dupCheck = data.phone ? await findDuplicateLeadByPhone(data.phone) : null;
  if (dupCheck && (!dupCheck.isValid || !dupCheck.normalized?.e164)) {
    throw AppError.badRequest(dupCheck.error || "A valid phone number is required.");
  }

  const email = data.email?.trim().toLowerCase() || null;
  if (!dupCheck?.normalized?.e164 && !email) throw AppError.badRequest("Enter a phone number or email address.");
  const campaign = data.campaignId ? await prisma.campaign.findUnique({ where: { id: data.campaignId } }) : null;
  if (data.campaignId && !campaign) {
    throw AppError.notFound("Selected marketing campaign not found.");
  }

  if (dupCheck?.existingLead) {
    if (data.linkExistingToCampaign && campaign) {
      await linkLeadToCampaign(dupCheck.existingLead.id, campaign.id, actorUserId);
      return { lead: dupCheck.existingLead, linkedExisting: true };
    }
    throw AppError.conflict(
      `This phone belongs to an existing contact. Open that contact or explicitly link its campaign.`
    );
  }

  let alternateNormalized: string | null = null;
  if (data.alternatePhone) {
    const alt = normalizePhone(data.alternatePhone);
    if (!alt.isValid || !alt.e164) {
      throw AppError.badRequest(`Alternate phone invalid: ${alt.error}`);
    }
    alternateNormalized = alt.e164;
  }

  const assignedToId = await resolveDefaultOwnerId(data.assignedToId);
  const displayName = data.name?.trim() || data.companyName?.trim() || email || `Lead ${dupCheck?.normalized?.display}`;
  const stage = data.salesStage || SalesStage.NEW;

  const createdLead = await prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { role: true, isActive: true } });
    if (!actor?.isActive || actor.role !== "CO_FOUNDER") throw AppError.forbidden("Founder access is required.");
    const lead = await tx.lead.create({
      data: {
        name: displayName,
        companyName: data.companyName?.trim() || null,
        phone: dupCheck?.normalized?.e164 || null,
        phoneNormalized: dupCheck?.normalized?.e164 || null,
        email,
        alternatePhone: alternateNormalized,
        alternatePhoneNormalized: alternateNormalized,
        endClient: data.endClient || null,
        preferredContactWindow: data.preferredContactWindow || null,
        source: !campaign ? LeadSource.OTHER : campaign.platform.toLowerCase().includes("instagram")
          ? LeadSource.INSTAGRAM
          : campaign.platform.toLowerCase().includes("google")
          ? LeadSource.GOOGLE
          : campaign.platform.toLowerCase().includes("whatsapp")
          ? LeadSource.WHATSAPP
          : LeadSource.FACEBOOK,
        service: campaign?.serviceCategory || campaign?.name || null,
        campaignId: campaign?.id || null,
        contactType: data.contactType || ContactType.SALES_PROSPECT,
        salesStage: stage,
        status: mapSalesStageToLegacyStatus(stage),
        priority: data.priority || LeadPriority.MEDIUM,
        requirement: data.requirement || null,
        assignedToId: assignedToId || null,
        meetingStatus: data.meetingStatus || null,
        prototypeStatus: data.prototypeStatus || null,
        prototypeUrl: data.prototypeUrl || null,
        quotationStatus: data.quotationStatus || null,
        commercialModel: data.commercialModel || null,
        estimatedValue: data.estimatedValue != null ? new Prisma.Decimal(data.estimatedValue) : null,
        quotedValueInr: data.quotedValueInr != null ? new Prisma.Decimal(data.quotedValueInr) : null,
        negotiatedValueInr: data.negotiatedValueInr != null ? new Prisma.Decimal(data.negotiatedValueInr) : null,
        agreedValueInr: data.agreedValueInr != null ? new Prisma.Decimal(data.agreedValueInr) : null,
        receivedAmountInr: new Prisma.Decimal(data.receivedAmountInr || 0),
        outstandingAmountInr: new Prisma.Decimal(data.outstandingAmountInr || 0),
        confirmedRevenueInr: new Prisma.Decimal(data.receivedAmountInr || 0),
        commercialNotes: data.commercialNotes || null,
        lastContactDetail: data.lastContactDetail || null,
        lastContactDate: data.lastContactDate ? new Date(`${data.lastContactDate}T09:00:00+05:30`) : null,
        nextAction: data.nextAction || null,
        nextFollowUpAt: data.nextFollowUpDate ? new Date(`${data.nextFollowUpDate}T09:00:00+05:30`) : null,
      },
    });

    if (campaign) await tx.campaignLead.create({
      data: {
        campaignId: campaign.id,
        leadId: lead.id,
        sourceEntry: 1,
      },
    });

    if (data.commercialOptions && data.commercialOptions.length > 0) {
      for (const opt of data.commercialOptions) {
        await tx.commercialOption.create({
          data: {
            leadId: lead.id,
            billingModel: opt.billingModel,
            plan: opt.plan || null,
            minInr: new Prisma.Decimal(opt.minInr),
            maxInr: new Prisma.Decimal(Math.max(opt.minInr, opt.maxInr)),
            status: opt.status || "Shared",
            illustrativeDefault: Boolean(opt.illustrativeDefault),
            isAccepted: Boolean(opt.isAccepted),
          },
        });
      }
    }

    if (data.serviceOpportunities && data.serviceOpportunities.length > 0) {
      for (const oppInput of data.serviceOpportunities) {
        const oppNum = await allocateNextSequence("OPPORTUNITY", tx);
        const createdOpp = await tx.opportunity.create({
          data: {
            opportunityNumber: oppNum,
            leadId: lead.id,
            serviceItemId: oppInput.serviceItemId || null,
            businessLabel: oppInput.businessLabel,
            title: oppInput.businessLabel,
            description: oppInput.requirement || null,
            recordStatus: "IDENTIFIED",
            salesStage: stage,
            quotationStatus: data.quotationStatus || "Not shared",
            commercialModel: oppInput.billingModel || data.commercialModel || null,
            estimatedValue: oppInput.estimatedValue != null ? new Prisma.Decimal(oppInput.estimatedValue) : null,
            quotedValueInr: oppInput.quotedValueInr != null ? new Prisma.Decimal(oppInput.quotedValueInr) : null,
            serviceType: ProjectServiceType.OTHER,
            status: OpportunityStatus.REQUIREMENTS,
            assignedToId: assignedToId || actorUserId,
            createdById: actorUserId,
            nextAction: oppInput.nextAction || null,
          },
        });
        if (oppInput.thirdPartyRequirements && oppInput.thirdPartyRequirements.length > 0) {
          await tx.opportunityThirdPartyRequirement.createMany({
            data: oppInput.thirdPartyRequirements.map((tp) => ({
              opportunityId: createdOpp.id,
              thirdPartyItemId: tp.thirdPartyItemId || null,
              customName: tp.customName || null,
              billingMode: tp.billingMode || ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
              quantity: tp.quantity || 1,
              estimatedInternalCost:
                tp.estimatedInternalCost != null ? new Prisma.Decimal(tp.estimatedInternalCost) : null,
              estimatedClientCharge:
                tp.estimatedClientCharge != null ? new Prisma.Decimal(tp.estimatedClientCharge) : null,
              taxClassification: tp.taxClassification || TaxClassification.PASS_THROUGH_NON_TAXABLE,
              taxRate: new Prisma.Decimal(tp.taxRate ?? 0),
              notes: tp.notes || null,
            })),
          });
        }
        if (oppInput.nextFollowUpDate && assignedToId) {
          await tx.leadFollowUp.create({
            data: {
              leadId: lead.id,
              opportunityId: createdOpp.id,
              dueDate: new Date(`${oppInput.nextFollowUpDate}T09:00:00+05:30`),
              action: oppInput.nextAction || `Follow up on ${oppInput.businessLabel}`,
              notes: oppInput.nextAction || oppInput.requirement || null,
              assignedToId,
              createdById: actorUserId,
              taskStatus: FollowUpTaskStatus.OPEN,
              followUpMode: FollowUpMode.CLIENT_FOLLOW_UP,
            },
          });
        }
      }
    }

    if (data.nextFollowUpDate && assignedToId) {
      const dueDate = new Date(`${data.nextFollowUpDate}T09:00:00+05:30`);
      const isCompliance = stage === SalesStage.COMPLIANCE_HOLD;
      await tx.leadFollowUp.create({
        data: {
          leadId: lead.id,
          dueDate,
          action: data.nextAction || "Follow up with contact",
          assignedToId,
          createdById: actorUserId,
          taskStatus: FollowUpTaskStatus.OPEN,
          followUpMode: isCompliance ? FollowUpMode.INTERNAL_REVIEW : FollowUpMode.CLIENT_FOLLOW_UP,
        },
      });
    }

    await tx.leadActivity.create({
      data: {
        leadId: lead.id,
        userId: actorUserId,
        type: LeadActivityType.NOTE,
        content: `Lead created${campaign ? ` under campaign ${campaign.name}` : " manually"}${data.requirement ? `: ${data.requirement}` : ""}.`,
      },
    });

    if ((data.priority === LeadPriority.HIGH || data.priority === LeadPriority.URGENT) && assignedToId) {
      await tx.notification.create({
        data: {
          userId: assignedToId,
          type: NotificationType.LEAD_HIGH_PRIORITY,
          title: `High-Priority Lead: ${displayName}`,
          message: `${displayName}${campaign ? ` (${campaign.name})` : ""}${data.requirement ? ` — ${data.requirement}` : ""}`,
          entityType: EntityType.LEAD,
          entityId: lead.id,
          actionUrl: `/leads?leadId=${lead.id}`,
        },
      });
    }

    return lead;
  });

  return { lead: createdLead, linkedExisting: false };
}

/**
 * Links an existing contact/lead to an additional marketing campaign without duplicating the contact record.
 */
export async function linkLeadToCampaign(leadId: string, campaignId: string, actorUserId: string) {
  const [lead, campaign] = await Promise.all([
    prisma.lead.findUnique({ where: { id: leadId }, select: { id: true, name: true } }),
    prisma.campaign.findUnique({ where: { id: campaignId }, select: { id: true, name: true } }),
  ]);
  if (!lead || !campaign) throw AppError.notFound("Lead or campaign not found.");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.campaignLead.findUnique({
      where: { campaignId_leadId: { campaignId, leadId } },
    });
    if (existing) {
      await tx.campaignLead.update({
        where: { id: existing.id },
        data: {
          sourceEntry: { increment: 1 },
          lastEnquiryAt: new Date(),
        },
      });
    } else {
      await tx.campaignLead.create({
        data: { campaignId, leadId, sourceEntry: 1, lastEnquiryAt: new Date() },
      });
    }

    await tx.lead.update({
      where: { id: leadId },
      data: { sourceEntryCount: { increment: 1 } },
    });

    await tx.leadActivity.create({
      data: {
        leadId,
        userId: actorUserId,
        type: LeadActivityType.NOTE,
        content: `Contact associated with additional campaign: ${campaign.name}.`,
      },
    });

    return { leadId, campaignId, campaignName: campaign.name };
  });
}

/**
 * Updates lead details, syncs stage, and cancels obsolete open/conditional tasks on closure.
 */
export async function updateCrmLead(leadId: string, data: Record<string, any>, actorUserId: string) {
  const existing = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!existing) throw AppError.notFound("Lead not found.");

  const updateData: Prisma.LeadUpdateInput = {};
  if (data.email !== undefined) updateData.email = data.email;
  if (data.phone !== undefined) {
    const phone = data.phone ? normalizePhone(data.phone) : null;
    if (phone && !phone.isValid) throw AppError.badRequest("Enter a valid phone number.");
    updateData.phone = phone?.e164 || null;
    updateData.phoneNormalized = phone?.e164 || null;
  }
  if (data.name !== undefined) updateData.name = data.name;
  if (data.companyName !== undefined) updateData.companyName = data.companyName;
  if (data.endClient !== undefined) updateData.endClient = data.endClient;
  if (data.preferredContactWindow !== undefined) updateData.preferredContactWindow = data.preferredContactWindow;
  if (data.contactType !== undefined) updateData.contactType = data.contactType;
  if (data.priority !== undefined) updateData.priority = data.priority;
  if (data.requirement !== undefined) updateData.requirement = data.requirement;
  if (data.interestLabel !== undefined) updateData.interestLabel = data.interestLabel;
  if (data.meetingStatus !== undefined) updateData.meetingStatus = data.meetingStatus;
  if (data.prototypeStatus !== undefined) updateData.prototypeStatus = data.prototypeStatus;
  if (data.prototypeUrl !== undefined) updateData.prototypeUrl = data.prototypeUrl;
  if (data.quotationStatus !== undefined) updateData.quotationStatus = data.quotationStatus;
  if (data.commercialModel !== undefined) updateData.commercialModel = data.commercialModel;
  if (data.commercialNotes !== undefined) updateData.commercialNotes = data.commercialNotes;
  if (data.blocker !== undefined) updateData.blocker = data.blocker;
  if (data.lastContactDetail !== undefined) updateData.lastContactDetail = data.lastContactDetail;
  if (data.nextAction !== undefined) updateData.nextAction = data.nextAction;
  if (data.assignedToId !== undefined) {
    updateData.assignedTo = data.assignedToId ? { connect: { id: data.assignedToId } } : { disconnect: true };
  }
  if (data.campaignId !== undefined) {
    updateData.campaign = data.campaignId ? { connect: { id: data.campaignId } } : { disconnect: true };
  }
  if (data.lastContactDate !== undefined) {
    updateData.lastContactDate = data.lastContactDate ? new Date(`${data.lastContactDate}T09:00:00+05:30`) : null;
  }
  if (data.nextFollowUpAt !== undefined) {
    updateData.nextFollowUpAt = data.nextFollowUpAt ? new Date(`${data.nextFollowUpAt}T09:00:00+05:30`) : null;
  }
  if (data.estimatedValue !== undefined) {
    updateData.estimatedValue = data.estimatedValue != null ? new Prisma.Decimal(data.estimatedValue) : null;
  }
  if (data.quotedValueInr !== undefined) {
    updateData.quotedValueInr = data.quotedValueInr != null ? new Prisma.Decimal(data.quotedValueInr) : null;
  }
  if (data.negotiatedValueInr !== undefined) {
    updateData.negotiatedValueInr = data.negotiatedValueInr != null ? new Prisma.Decimal(data.negotiatedValueInr) : null;
  }
  if (data.agreedValueInr !== undefined) {
    updateData.agreedValueInr = data.agreedValueInr != null ? new Prisma.Decimal(data.agreedValueInr) : null;
  }
  if (data.receivedAmountInr !== undefined) {
    const rec = Number(data.receivedAmountInr || 0);
    updateData.receivedAmountInr = new Prisma.Decimal(rec);
    updateData.confirmedRevenueInr = new Prisma.Decimal(rec);
    const agreed = Number(data.agreedValueInr ?? existing.agreedValueInr ?? 0);
    if (agreed > 0) {
      updateData.outstandingAmountInr = new Prisma.Decimal(Math.max(0, agreed - rec));
    }
  }
  if (data.outstandingAmountInr !== undefined && data.receivedAmountInr === undefined) {
    updateData.outstandingAmountInr = new Prisma.Decimal(data.outstandingAmountInr || 0);
  }
  if (data.confirmedRevenueInr !== undefined && data.receivedAmountInr === undefined) {
    updateData.confirmedRevenueInr = new Prisma.Decimal(data.confirmedRevenueInr || 0);
  }

  let stageChangedTo: SalesStage | null = null;
  if (data.salesStage !== undefined && data.salesStage !== existing.salesStage) {
    stageChangedTo = data.salesStage as SalesStage;
    updateData.salesStage = stageChangedTo;
    updateData.status = mapSalesStageToLegacyStatus(stageChangedTo);
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"crm_lead_" + leadId}))`;
    const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { role: true, isActive: true } });
    if (!actor?.isActive || actor.role !== "CO_FOUNDER") throw AppError.forbidden("Founder access is required.");
    const current = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { phone: true, email: true } });
    if (!(data.phone !== undefined ? updateData.phone : current.phone) && !(data.email !== undefined ? data.email : current.email)) {
      throw AppError.badRequest("Keep a phone number or email address for this contact.");
    }
    const updated = await tx.lead.update({
      where: { id: leadId },
      data: updateData,
    });

    if (stageChangedTo) {
      await tx.leadActivity.create({
        data: {
          leadId,
          userId: actorUserId,
          type: LeadActivityType.STATUS_CHANGE,
          content: `Sales stage updated from ${existing.salesStage} to ${stageChangedTo}.`,
          metadata: { fromStage: existing.salesStage, toStage: stageChangedTo },
        },
      });

      // Cancel obsolete open/conditional reminders when closed
      if (CLOSED_SALES_STAGES.includes(stageChangedTo)) {
        await tx.leadFollowUp.updateMany({
          where: {
            leadId,
            isCompleted: false,
            taskStatus: { in: [FollowUpTaskStatus.OPEN, FollowUpTaskStatus.CONDITIONAL] },
          },
          data: {
            taskStatus: FollowUpTaskStatus.CANCELLED,
            notes: `Cancelled automatically after lead moved to ${stageChangedTo}.`,
          },
        });
        await tx.lead.update({
          where: { id: leadId },
          data: { nextFollowUpAt: null },
        });
      }
    }

    return updated;
  });
}

/**
 * Full 11-section CRM Lead Profile.
 */
export async function getLeadProfile(leadId: string) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: {
      campaign: true,
      assignedTo: { select: { id: true, name: true, email: true } },
      campaignLeads: {
        include: { campaign: true },
        orderBy: { enquiryDate: "desc" },
      },
      commercialOptions: {
        orderBy: { createdAt: "asc" },
      },
      leadOpportunities: {
        where: { isArchived: false },
        include: {
          commercialOptions: true,
          serviceItem: {
            select: {
              id: true,
              code: true,
              name: true,
              category: true,
              defaultAdvancePercent: true,
              primaryDepartment: { select: { id: true, name: true, defaultTrack: true } },
            },
          },
          thirdPartyRequirements: {
            where: { isArchived: false },
            include: {
              thirdPartyItem: {
                select: { id: true, code: true, name: true, category: true, responsibleTrack: true },
              },
            },
          },
        },
        orderBy: { opportunityNumber: "asc" },
      },
      convertedClients: {
        where: { isArchived: false },
        select: { id: true, name: true, companyName: true, isReferralEndClient: true, status: true },
      },
      referredClients: {
        where: { isArchived: false },
        select: { id: true, name: true, companyName: true, status: true },
      },
      followUps: {
        where: { isArchived: false },
        orderBy: { dueDate: "asc" },
        include: {
          assignedTo: { select: { id: true, name: true } },
          opportunity: { select: { id: true, opportunityNumber: true, title: true } },
        },
      },
      activities: {
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { user: { select: { id: true, name: true } } },
      },
      meetings: {
        orderBy: { meetingDate: "desc" },
        take: 15,
      },
      quotations: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      communications: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });

  if (!lead) return null;

  const attachments = await prisma.noteAttachment.findMany({
    where: { entityType: EntityType.LEAD, entityId: leadId },
    orderBy: { createdAt: "desc" },
    include: { uploadedBy: { select: { id: true, name: true } } },
  });

  return {
    ...lead,
    displayName: lead.name,
    phoneNormalized: lead.phoneNormalized || toNormalizedPhoneOrNull(lead.phone),
    phoneDisplay: formatPhoneForDisplay(lead.phoneNormalized || lead.phone),
    alternatePhoneDisplay: lead.alternatePhone ? formatPhoneForDisplay(lead.alternatePhone) : null,
    estimatedValue: lead.estimatedValue ? Number(lead.estimatedValue) : null,
    quotedValueInr: lead.quotedValueInr ? Number(lead.quotedValueInr) : null,
    negotiatedValueInr: lead.negotiatedValueInr ? Number(lead.negotiatedValueInr) : null,
    agreedValueInr: lead.agreedValueInr ? Number(lead.agreedValueInr) : null,
    receivedAmountInr: Number(lead.receivedAmountInr || 0),
    outstandingAmountInr: Number(lead.outstandingAmountInr || 0),
    confirmedRevenueInr: Number(lead.confirmedRevenueInr || 0),
    lastContactDate: lead.lastContactDate ? lead.lastContactDate.toISOString().slice(0, 10) : null,
    nextFollowUpAt: lead.nextFollowUpAt ? lead.nextFollowUpAt.toISOString().slice(0, 10) : null,
    commercialOptions: lead.commercialOptions.map((o) => ({
      ...o,
      minInr: Number(o.minInr),
      maxInr: Number(o.maxInr),
    })),
    leadOpportunities: lead.leadOpportunities.map((op) => ({
      ...op,
      estimatedValue: op.estimatedValue ? Number(op.estimatedValue) : null,
      quotedValueInr: op.quotedValueInr ? Number(op.quotedValueInr) : null,
      negotiatedValueInr: op.negotiatedValueInr ? Number(op.negotiatedValueInr) : null,
      agreedValueInr: op.agreedValueInr ? Number(op.agreedValueInr) : null,
      receivedAmountInr: Number(op.receivedAmountInr || 0),
      outstandingAmountInr: Number(op.outstandingAmountInr || 0),
      serviceItem: op.serviceItem
        ? { ...op.serviceItem, defaultAdvancePercent: Number(op.serviceItem.defaultAdvancePercent) }
        : null,
      thirdPartyRequirements: (op.thirdPartyRequirements || []).map((tp) => ({
        ...tp,
        estimatedInternalCost: tp.estimatedInternalCost ? Number(tp.estimatedInternalCost) : null,
        estimatedClientCharge: tp.estimatedClientCharge ? Number(tp.estimatedClientCharge) : null,
        taxRate: Number(tp.taxRate || 0),
      })),
    })),
    convertedClient: lead.convertedClients?.[0] || null,
    convertedClients: lead.convertedClients || [],
    referredClients: lead.referredClients || [],
    attachments,
  };
}

/**
 * Adds a project opportunity linked to a contact (supporting multi-service & third-party requirements).
 */
export async function createLeadOpportunity(
  leadId: string,
  data: {
    businessLabel: string;
    serviceItemId?: string | null;
    requirement?: string | null;
    salesStage?: SalesStage;
    quotationStatus?: string | null;
    commercialModel?: CommercialModel | null;
    estimatedValue?: number | null;
    quotedValueInr?: number | null;
    negotiatedValueInr?: number | null;
    agreedValueInr?: number | null;
    receivedAmountInr?: number | null;
    outstandingAmountInr?: number | null;
    nextAction?: string | null;
    nextFollowUpDate?: string | null;
    commercialOptions?: {
      billingModel: CommercialModel;
      plan?: string | null;
      minInr: number;
      maxInr: number;
      status?: string | null;
      illustrativeDefault?: boolean;
    }[];
    thirdPartyRequirements?: {
      thirdPartyItemId?: string | null;
      customName?: string | null;
      billingMode?: ServiceBillingModel;
      quantity?: number;
      estimatedInternalCost?: number | null;
      estimatedClientCharge?: number | null;
      taxClassification?: TaxClassification;
      taxRate?: number;
      notes?: string | null;
    }[];
  },
  actorUserId: string
) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw AppError.notFound("Parent lead not found.");

  return prisma.$transaction(async (tx) => {
    const oppNum = await allocateNextSequence("OPPORTUNITY", tx);
    const created = await tx.opportunity.create({
      data: {
        opportunityNumber: oppNum,
        leadId,
        serviceItemId: data.serviceItemId || null,
        businessLabel: data.businessLabel,
        title: data.businessLabel,
        description: data.requirement || null,
        recordStatus: "IDENTIFIED",
        salesStage: data.salesStage || SalesStage.REQUIREMENT_GATHERING,
        quotationStatus: data.quotationStatus || "Not shared",
        commercialModel: data.commercialModel || null,
        estimatedValue: data.estimatedValue != null ? new Prisma.Decimal(data.estimatedValue) : null,
        quotedValueInr: data.quotedValueInr != null ? new Prisma.Decimal(data.quotedValueInr) : null,
        negotiatedValueInr: data.negotiatedValueInr != null ? new Prisma.Decimal(data.negotiatedValueInr) : null,
        agreedValueInr: data.agreedValueInr != null ? new Prisma.Decimal(data.agreedValueInr) : null,
        receivedAmountInr: new Prisma.Decimal(data.receivedAmountInr || 0),
        outstandingAmountInr: new Prisma.Decimal(data.outstandingAmountInr || 0),
        serviceType: ProjectServiceType.DIGITAL_MARKETING,
        status: OpportunityStatus.REQUIREMENTS,
        assignedToId: lead.assignedToId || actorUserId,
        createdById: actorUserId,
        nextAction: data.nextAction || null,
      },
    });

    if (data.thirdPartyRequirements && data.thirdPartyRequirements.length > 0) {
      await tx.opportunityThirdPartyRequirement.createMany({
        data: data.thirdPartyRequirements.map((tp) => ({
          opportunityId: created.id,
          thirdPartyItemId: tp.thirdPartyItemId || null,
          customName: tp.customName || null,
          billingMode: tp.billingMode || ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
          quantity: tp.quantity || 1,
          estimatedInternalCost:
            tp.estimatedInternalCost != null ? new Prisma.Decimal(tp.estimatedInternalCost) : null,
          estimatedClientCharge:
            tp.estimatedClientCharge != null ? new Prisma.Decimal(tp.estimatedClientCharge) : null,
          taxClassification: tp.taxClassification || TaxClassification.PASS_THROUGH_NON_TAXABLE,
          taxRate: new Prisma.Decimal(tp.taxRate ?? 0),
          notes: tp.notes || null,
        })),
      });
    }

    if (data.nextFollowUpDate) {
      await tx.leadFollowUp.create({
        data: {
          leadId,
          opportunityId: created.id,
          dueDate: new Date(`${data.nextFollowUpDate}T09:00:00+05:30`),
          action: data.nextAction || `Follow up on ${data.businessLabel}`,
          notes: data.nextAction || data.requirement || null,
          assignedToId: lead.assignedToId || actorUserId,
          createdById: actorUserId,
          taskStatus: FollowUpTaskStatus.OPEN,
          followUpMode: FollowUpMode.CLIENT_FOLLOW_UP,
        },
      });
    }

    if (data.commercialOptions && data.commercialOptions.length > 0) {
      for (const opt of data.commercialOptions) {
        await tx.commercialOption.create({
          data: {
            leadId,
            opportunityId: created.id,
            billingModel: opt.billingModel,
            plan: opt.plan || null,
            minInr: new Prisma.Decimal(opt.minInr),
            maxInr: new Prisma.Decimal(Math.max(opt.minInr, opt.maxInr)),
            status: opt.status || "Indicative",
            illustrativeDefault: Boolean(opt.illustrativeDefault),
          },
        });
      }
    }

    await tx.leadActivity.create({
      data: {
        leadId,
        userId: actorUserId,
        type: LeadActivityType.NOTE,
        content: `Added opportunity [${created.opportunityNumber}] ${data.businessLabel}.`,
      },
    });

    return created;
  });
}

/**
 * Adds a commercial option to an existing lead or opportunity without summing alternatives together.
 */
export async function addLeadCommercialOption(
  leadId: string,
  opt: {
    opportunityId?: string | null;
    billingModel: CommercialModel;
    plan?: string | null;
    minInr: number;
    maxInr: number;
    status?: string | null;
    illustrativeDefault?: boolean;
    isAccepted?: boolean;
    notes?: string | null;
  },
  actorUserId: string
) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw AppError.notFound("Lead not found.");

  return prisma.$transaction(async (tx) => {
    if (opt.illustrativeDefault) {
      await tx.commercialOption.updateMany({
        where: { leadId, billingModel: opt.billingModel },
        data: { illustrativeDefault: false },
      });
    }

    const created = await tx.commercialOption.create({
      data: {
        leadId,
        opportunityId: opt.opportunityId || null,
        billingModel: opt.billingModel,
        plan: opt.plan || null,
        minInr: new Prisma.Decimal(opt.minInr),
        maxInr: new Prisma.Decimal(Math.max(opt.minInr, opt.maxInr)),
        status: opt.status || "Shared",
        illustrativeDefault: Boolean(opt.illustrativeDefault),
        isAccepted: Boolean(opt.isAccepted),
        notes: opt.notes || null,
      },
    });

    await tx.leadActivity.create({
      data: {
        leadId,
        userId: actorUserId,
        type: LeadActivityType.NOTE,
        content: `Added ${opt.billingModel} pricing offer${opt.plan ? ` (${opt.plan})` : ""}: ₹${opt.minInr.toLocaleString("en-IN")}${
          opt.maxInr > opt.minInr ? ` – ₹${opt.maxInr.toLocaleString("en-IN")}` : ""
        }.`,
      },
    });

    return created;
  });
}

/**
 * Updates Campaign metadata / budget / spend / status and returns refreshed record.
 */
export async function updateCrmCampaign(campaignId: string, data: Record<string, any>, actorUserId: string) {
  const existing = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!existing) throw AppError.notFound("Campaign not found.");

  const updated = await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      name: data.name ?? undefined,
      code: data.code ?? undefined,
      platform: data.platform ?? undefined,
      serviceCategory: data.serviceCategory !== undefined ? data.serviceCategory : undefined,
      status: data.status ?? undefined,
      budget: data.budget !== undefined ? (data.budget != null ? new Prisma.Decimal(data.budget) : null) : undefined,
      actualSpend:
        data.actualSpend !== undefined ? (data.actualSpend != null ? new Prisma.Decimal(data.actualSpend) : null) : undefined,
      startDate: data.startDate !== undefined ? (data.startDate ? new Date(data.startDate) : null) : undefined,
      endDate: data.endDate !== undefined ? (data.endDate ? new Date(data.endDate) : null) : undefined,
      assignedTeam: data.assignedTeam !== undefined ? data.assignedTeam : undefined,
      notes: data.notes !== undefined ? data.notes : undefined,
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: actorUserId,
      action: ActivityAction.LEAD_UPDATED,
      entityType: EntityType.CAMPAIGN,
      entityId: campaignId,
      metadata: { name: updated.name, status: updated.status },
    },
  });

  return updated;
}

/**
 * Returns aggregated CRM analytics for Stage distribution, Contact Mix, Owner Load, and Platform ROI.
 */
export async function getCrmAnalyticsData() {
  const [leads, followUps, overview] = await Promise.all([
    prisma.lead.findMany({
      where: { isArchived: false },
      include: { assignedTo: { select: { id: true, name: true } } },
    }),
    prisma.leadFollowUp.findMany({
      where: { isArchived: false, lead: { isArchived: false } },
      select: { taskStatus: true, followUpMode: true, isCompleted: true },
    }),
    getCrmOverviewMetrics(),
  ]);

  const byStage: Record<string, number> = {};
  const byContactType: Record<string, number> = {};
  const byOwner: Record<string, { name: string; total: number; qualified: number; hot: number }> = {};

  for (const l of leads) {
    byStage[l.salesStage] = (byStage[l.salesStage] || 0) + 1;
    byContactType[l.contactType] = (byContactType[l.contactType] || 0) + 1;

    const ownerName = l.assignedTo?.name || "Unassigned";
    if (!byOwner[ownerName]) {
      byOwner[ownerName] = { name: ownerName, total: 0, qualified: 0, hot: 0 };
    }
    byOwner[ownerName].total++;
    if (l.salesStage !== SalesStage.DISQUALIFIED && l.salesStage !== SalesStage.LOST) {
      byOwner[ownerName].qualified++;
    }
    if (l.priority === LeadPriority.HIGH || l.priority === LeadPriority.URGENT) {
      byOwner[ownerName].hot++;
    }
  }

  return {
    overview,
    stageBreakdown: Object.entries(byStage)
      .map(([stage, count]) => ({ stage, count }))
      .sort((a, b) => b.count - a.count),
    contactTypeBreakdown: Object.entries(byContactType)
      .map(([contactType, count]) => ({ contactType, count }))
      .sort((a, b) => b.count - a.count),
    ownerBreakdown: Object.values(byOwner).sort((a, b) => b.total - a.total),
    taskBreakdown: {
      total: followUps.length,
      open: followUps.filter((f) => !f.isCompleted && f.taskStatus === FollowUpTaskStatus.OPEN).length,
      conditional: followUps.filter((f) => !f.isCompleted && f.taskStatus === FollowUpTaskStatus.CONDITIONAL).length,
      completed: followUps.filter((f) => f.isCompleted || f.taskStatus === FollowUpTaskStatus.COMPLETED).length,
      internalCompliance: followUps.filter((f) => f.followUpMode === FollowUpMode.INTERNAL_REVIEW).length,
    },
  };
}

import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireAuth, requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  ActivityAction,
  CoFounderTrack,
  EntityType,
  Prisma,
  ServiceBillingModel,
  TaxClassification,
  UserRole,
} from "@prisma/client";
import { decimalToNumber, toDecimal } from "@/lib/utils/decimal";

export const DEFAULT_COFOUNDER_TRACK_EMAILS: Record<
  Exclude<CoFounderTrack, "GENERAL_OPERATIONS">,
  { email: string; defaultDesignation: string; label: string }
> = {
  BUSINESS_FINANCE: {
    email: "qusai@evolix.io",
    defaultDesignation: "Co-Founder — Business, Sales & Finance",
    label: "Business, Sales & Finance",
  },
  TECH_DELIVERY: {
    email: "taikhum@evolix.io",
    defaultDesignation: "Co-Founder — Technology & Development",
    label: "Technology & Development",
  },
  CREATIVE_MARKETING: {
    email: "saifuddin@evolix.io",
    defaultDesignation: "Co-Founder — Creative & Marketing",
    label: "Creative & Marketing",
  },
};

export interface CoFounderDirectoryEntry {
  id: string;
  name: string;
  email: string;
  operatingTrack: CoFounderTrack;
  designation: string | null;
}

/**
 * Resolves Qusai, Taikhum, and Saifuddin dynamically from DB User accounts
 * by email & operatingTrack rather than brittle name substrings.
 */
export async function resolveCoFounderDirectory(): Promise<{
  qusai: CoFounderDirectoryEntry | null;
  taikhum: CoFounderDirectoryEntry | null;
  saifuddin: CoFounderDirectoryEntry | null;
  allCoFounders: CoFounderDirectoryEntry[];
  byTrack: Record<CoFounderTrack, CoFounderDirectoryEntry | null>;
}> {
  const coFounders = await prisma.user.findMany({
    where: { role: UserRole.CO_FOUNDER, isActive: true },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      operatingTrack: true,
      designation: true,
    },
  });

  const normalized: CoFounderDirectoryEntry[] = coFounders.map((u) => {
    const emailLower = u.email.toLowerCase();
    let track = u.operatingTrack;
    if (!track) {
      if (emailLower === DEFAULT_COFOUNDER_TRACK_EMAILS.BUSINESS_FINANCE.email) {
        track = CoFounderTrack.BUSINESS_FINANCE;
      } else if (emailLower === DEFAULT_COFOUNDER_TRACK_EMAILS.TECH_DELIVERY.email) {
        track = CoFounderTrack.TECH_DELIVERY;
      } else if (emailLower === DEFAULT_COFOUNDER_TRACK_EMAILS.CREATIVE_MARKETING.email) {
        track = CoFounderTrack.CREATIVE_MARKETING;
      } else {
        track = CoFounderTrack.GENERAL_OPERATIONS;
      }
    }
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      operatingTrack: track,
      designation: u.designation,
    };
  });

  const findTrack = (track: CoFounderTrack, fallbackEmail?: string) =>
    normalized.find((u) => u.operatingTrack === track) ||
    (fallbackEmail ? normalized.find((u) => u.email.toLowerCase() === fallbackEmail) : undefined) ||
    null;

  const qusai = findTrack(CoFounderTrack.BUSINESS_FINANCE, DEFAULT_COFOUNDER_TRACK_EMAILS.BUSINESS_FINANCE.email);
  const taikhum = findTrack(CoFounderTrack.TECH_DELIVERY, DEFAULT_COFOUNDER_TRACK_EMAILS.TECH_DELIVERY.email);
  const saifuddin = findTrack(
    CoFounderTrack.CREATIVE_MARKETING,
    DEFAULT_COFOUNDER_TRACK_EMAILS.CREATIVE_MARKETING.email
  );

  return {
    qusai,
    taikhum,
    saifuddin,
    allCoFounders: normalized,
    byTrack: {
      BUSINESS_FINANCE: qusai,
      TECH_DELIVERY: taikhum,
      CREATIVE_MARKETING: saifuddin,
      GENERAL_OPERATIONS: qusai || normalized[0] || null,
    },
  };
}

function serializeSettings(row: any) {
  return {
    ...row,
    defaultTaxRate: decimalToNumber(row.defaultTaxRate),
    soloAmendmentMaxPercent: decimalToNumber(row.soloAmendmentMaxPercent),
    soloAmendmentMaxAmountInr: decimalToNumber(row.soloAmendmentMaxAmountInr),
    procurementOverrunTolerancePercent: decimalToNumber(row.procurementOverrunTolerancePercent),
  };
}

/**
 * Returns the singleton CompanySettings record, creating default policies if absent.
 */
export async function getCompanySettings(user?: AuthUser) {
  if (user) {
    await requireAuth(user);
  }
  const existing = await prisma.companySettings.findUnique({
    where: { code: "EVOLIX_DEFAULT" },
  });
  if (existing) return serializeSettings(existing);

  const created = await prisma.companySettings.create({
    data: {
      code: "EVOLIX_DEFAULT",
      companyName: "Evolix Studio",
      legalName: "Evolix Studio",
      tagline: "Software, Websites, Branding & Digital Growth",
      website: "https://evolix-studio.in",
      email: "hello@evolix.io",
      isGstRegistered: false,
      defaultTaxClassification: TaxClassification.EXEMPT_NONE,
      defaultTaxRate: new Prisma.Decimal(0),
      defaultCurrency: "INR",
      authorizedSignatoryName: "Qusai",
      authorizedSignatoryTitle: "Co-Founder — Business, Sales & Finance",
      defaultQuotationTerms:
        "1. Advance payment is due prior to project kickoff.\n2. Third-party domains, hosting, APIs, and ad budgets require 100% upfront provisioning unless client pays vendor directly.\n3. Scope changes beyond approved commercial lines require an approved Change Request / Commercial Amendment.",
      defaultInvoiceTerms:
        "Please remit payment via bank transfer or UPI referencing the Invoice Number.",
      soloAmendmentMaxPercent: new Prisma.Decimal(10),
      soloAmendmentMaxAmountInr: new Prisma.Decimal(15000),
      requireDualCofounderAboveLimit: true,
      procurementOverrunTolerancePercent: new Prisma.Decimal(0),
      dailyDigestTimeIst: "09:00",
    },
  });
  return serializeSettings(created);
}

export async function updateCompanySettings(user: AuthUser, data: Record<string, any>) {
  await requireCoFounder(user);
  await getCompanySettings();

  const updated = await prisma.companySettings.update({
    where: { code: "EVOLIX_DEFAULT" },
    data: {
      companyName: data.companyName ?? undefined,
      legalName: data.legalName ?? undefined,
      tagline: data.tagline !== undefined ? data.tagline : undefined,
      website: data.website !== undefined ? data.website : undefined,
      email: data.email !== undefined ? data.email : undefined,
      phone: data.phone !== undefined ? data.phone : undefined,
      address: data.address !== undefined ? data.address : undefined,
      cityStateCountry: data.cityStateCountry !== undefined ? data.cityStateCountry : undefined,
      gstin: data.gstin !== undefined ? data.gstin : undefined,
      pan: data.pan !== undefined ? data.pan : undefined,
      isGstRegistered: data.isGstRegistered ?? undefined,
      defaultTaxClassification: data.defaultTaxClassification ?? undefined,
      defaultTaxRate:
        data.defaultTaxRate !== undefined ? toDecimal(data.defaultTaxRate) : undefined,
      defaultCurrency: data.defaultCurrency ?? undefined,
      quotationPrefix: data.quotationPrefix ?? undefined,
      invoicePrefix: data.invoicePrefix ?? undefined,
      authorizedSignatoryName: data.authorizedSignatoryName ?? undefined,
      authorizedSignatoryTitle:
        data.authorizedSignatoryTitle !== undefined ? data.authorizedSignatoryTitle : undefined,
      bankName: data.bankName !== undefined ? data.bankName : undefined,
      bankAccountName: data.bankAccountName !== undefined ? data.bankAccountName : undefined,
      bankAccountNumber: data.bankAccountNumber !== undefined ? data.bankAccountNumber : undefined,
      bankIfsc: data.bankIfsc !== undefined ? data.bankIfsc : undefined,
      upiId: data.upiId !== undefined ? data.upiId : undefined,
      defaultQuotationTerms:
        data.defaultQuotationTerms !== undefined ? data.defaultQuotationTerms : undefined,
      defaultInvoiceTerms:
        data.defaultInvoiceTerms !== undefined ? data.defaultInvoiceTerms : undefined,
      soloAmendmentMaxPercent:
        data.soloAmendmentMaxPercent !== undefined
          ? toDecimal(data.soloAmendmentMaxPercent)
          : undefined,
      soloAmendmentMaxAmountInr:
        data.soloAmendmentMaxAmountInr !== undefined
          ? toDecimal(data.soloAmendmentMaxAmountInr)
          : undefined,
      requireDualCofounderAboveLimit: data.requireDualCofounderAboveLimit ?? undefined,
      procurementOverrunTolerancePercent:
        data.procurementOverrunTolerancePercent !== undefined
          ? toDecimal(data.procurementOverrunTolerancePercent)
          : undefined,
      dailyDigestTimeIst: data.dailyDigestTimeIst ?? undefined,
      updatedById: user.id,
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.SETTINGS_UPDATED,
      entityType: EntityType.SETTINGS,
      entityId: updated.id,
      metadata: {
        isGstRegistered: updated.isGstRegistered,
        defaultTaxClassification: updated.defaultTaxClassification,
        defaultTaxRate: updated.defaultTaxRate.toString(),
        soloAmendmentMaxPercent: updated.soloAmendmentMaxPercent.toString(),
        soloAmendmentMaxAmountInr: updated.soloAmendmentMaxAmountInr.toString(),
        procurementOverrunTolerancePercent: updated.procurementOverrunTolerancePercent.toString(),
      },
    },
  });

  return serializeSettings(updated);
}

export async function listDepartments(includeInactive = false) {
  const rows = await prisma.department.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      leadOwner: {
        select: { id: true, name: true, email: true, role: true, operatingTrack: true },
      },
      members: {
        where: includeInactive ? undefined : { isActive: true },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              operatingTrack: true,
              isActive: true,
            },
          },
        },
        orderBy: [{ isLead: "desc" }, { createdAt: "asc" }],
      },
      _count: { select: { primaryServices: true } },
    },
  });
  return rows;
}

export async function upsertDepartment(
  user: AuthUser,
  id: string | null,
  data: {
    code: string;
    name: string;
    description?: string | null;
    defaultTrack: CoFounderTrack;
    leadOwnerId?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  }
) {
  await requireCoFounder(user);

  if (data.leadOwnerId) {
    const owner = await prisma.user.findUnique({ where: { id: data.leadOwnerId } });
    if (!owner) throw AppError.notFound("Selected department lead user does not exist.");
  }

  const record = id
    ? await prisma.department.update({
        where: { id },
        data: {
          code: data.code,
          name: data.name,
          description: data.description ?? null,
          defaultTrack: data.defaultTrack,
          leadOwnerId: data.leadOwnerId ?? null,
          isActive: data.isActive ?? true,
          sortOrder: data.sortOrder ?? 0,
        },
      })
    : await prisma.department.upsert({
        where: { code: data.code },
        update: {
          name: data.name,
          description: data.description ?? null,
          defaultTrack: data.defaultTrack,
          leadOwnerId: data.leadOwnerId ?? null,
          isActive: data.isActive ?? true,
          sortOrder: data.sortOrder ?? 0,
        },
        create: {
          code: data.code,
          name: data.name,
          description: data.description ?? null,
          defaultTrack: data.defaultTrack,
          leadOwnerId: data.leadOwnerId ?? null,
          isActive: data.isActive ?? true,
          sortOrder: data.sortOrder ?? 0,
        },
      });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.DEPARTMENT_UPDATED,
      entityType: EntityType.DEPARTMENT,
      entityId: record.id,
      metadata: { code: record.code, name: record.name, defaultTrack: record.defaultTrack },
    },
  });

  return record;
}

export async function upsertDepartmentMember(
  user: AuthUser,
  departmentId: string,
  payload: { userId: string; roleLabel: string; isLead: boolean; isActive: boolean }
) {
  await requireCoFounder(user);
  const [dept, memberUser] = await Promise.all([
    prisma.department.findUnique({ where: { id: departmentId } }),
    prisma.user.findUnique({ where: { id: payload.userId } }),
  ]);
  if (!dept) throw AppError.notFound("Department not found.");
  if (!memberUser) throw AppError.notFound("User not found.");

  const membership = await prisma.departmentMember.upsert({
    where: {
      departmentId_userId: { departmentId, userId: payload.userId },
    },
    update: {
      roleLabel: payload.roleLabel,
      isLead: payload.isLead,
      isActive: payload.isActive,
    },
    create: {
      departmentId,
      userId: payload.userId,
      roleLabel: payload.roleLabel,
      isLead: payload.isLead,
      isActive: payload.isActive,
    },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.DEPARTMENT_UPDATED,
      entityType: EntityType.DEPARTMENT,
      entityId: departmentId,
      metadata: {
        operation: "UPSERT_MEMBER",
        memberUserId: payload.userId,
        roleLabel: payload.roleLabel,
        isLead: payload.isLead,
        isActive: payload.isActive,
      },
    },
  });

  return membership;
}

export async function updateUserOperatingTrack(
  user: AuthUser,
  targetUserId: string,
  data: {
    operatingTrack?: CoFounderTrack | null;
    designation?: string | null;
    department?: string | null;
  }
) {
  await requireCoFounder(user);
  const existing = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!existing) throw AppError.notFound("User not found.");

  const updated = await prisma.user.update({
    where: { id: targetUserId },
    data: {
      operatingTrack: data.operatingTrack !== undefined ? data.operatingTrack : undefined,
      designation: data.designation !== undefined ? data.designation : undefined,
      department: data.department !== undefined ? data.department : undefined,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      operatingTrack: true,
      designation: true,
      department: true,
      isActive: true,
    },
  });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.USER_UPDATED,
      entityType: EntityType.USER,
      entityId: targetUserId,
      metadata: {
        operatingTrack: updated.operatingTrack,
        designation: updated.designation,
        department: updated.department,
      },
    },
  });

  return updated;
}

function serializeServiceItem(item: any) {
  return {
    ...item,
    defaultAdvancePercent: decimalToNumber(item.defaultAdvancePercent),
    defaultTaxRate: decimalToNumber(item.defaultTaxRate),
    defaultBasePriceInr:
      item.defaultBasePriceInr != null ? decimalToNumber(item.defaultBasePriceInr) : null,
  };
}

export async function listServiceCatalogue(includeInactive = false) {
  const items = await prisma.serviceCatalogueItem.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { category: "asc" }, { name: "asc" }],
    include: {
      primaryDepartment: {
        include: {
          leadOwner: { select: { id: true, name: true, email: true, operatingTrack: true } },
        },
      },
    },
  });
  return items.map(serializeServiceItem);
}

export async function upsertServiceCatalogueItem(
  user: AuthUser,
  id: string | null,
  data: {
    code: string;
    name: string;
    category: string;
    description?: string | null;
    primaryDepartmentId: string;
    supportingDepartmentIds?: string[];
    projectTemplateCode: string;
    supportedBillingModels: ServiceBillingModel[];
    defaultAdvancePercent: number;
    defaultTaxClassification: TaxClassification;
    defaultTaxRate: number;
    defaultBasePriceInr?: number | null;
    defaultEstimatedDays?: number | null;
    defaultOnboardingChecklist?: string[];
    defaultDeliverableStages?: string[];
    suggestedFollowUpDays: number;
    isActive?: boolean;
    sortOrder?: number;
  }
) {
  await requireCoFounder(user);
  const dept = await prisma.department.findUnique({ where: { id: data.primaryDepartmentId } });
  if (!dept) throw AppError.notFound("Primary department not found.");

  const payload = {
    code: data.code,
    name: data.name,
    category: data.category,
    description: data.description ?? null,
    primaryDepartmentId: data.primaryDepartmentId,
    supportingDepartmentIds: data.supportingDepartmentIds ?? [],
    projectTemplateCode: data.projectTemplateCode,
    supportedBillingModels: data.supportedBillingModels,
    defaultAdvancePercent: toDecimal(data.defaultAdvancePercent),
    defaultTaxClassification: data.defaultTaxClassification,
    defaultTaxRate: toDecimal(data.defaultTaxRate),
    defaultBasePriceInr:
      data.defaultBasePriceInr != null ? toDecimal(data.defaultBasePriceInr) : null,
    defaultEstimatedDays: data.defaultEstimatedDays ?? null,
    defaultOnboardingChecklist: data.defaultOnboardingChecklist ?? [],
    defaultDeliverableStages: data.defaultDeliverableStages ?? [],
    suggestedFollowUpDays: data.suggestedFollowUpDays,
    isActive: data.isActive ?? true,
    sortOrder: data.sortOrder ?? 0,
  };

  const saved = id
    ? await prisma.serviceCatalogueItem.update({
        where: { id },
        data: payload,
        include: { primaryDepartment: true },
      })
    : await prisma.serviceCatalogueItem.upsert({
        where: { code: data.code },
        update: payload,
        create: payload,
        include: { primaryDepartment: true },
      });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.SERVICE_CATALOGUE_UPDATED,
      entityType: EntityType.SERVICE_CATALOGUE,
      entityId: saved.id,
      metadata: { code: saved.code, name: saved.name, isActive: saved.isActive },
    },
  });

  return serializeServiceItem(saved);
}

function serializeThirdPartyItem(item: any) {
  return {
    ...item,
    defaultTaxRate: decimalToNumber(item.defaultTaxRate),
    defaultEstimatedCostInr:
      item.defaultEstimatedCostInr != null ? decimalToNumber(item.defaultEstimatedCostInr) : null,
    defaultClientChargeInr:
      item.defaultClientChargeInr != null ? decimalToNumber(item.defaultClientChargeInr) : null,
  };
}

export async function listThirdPartyServices(includeInactive = false) {
  const items = await prisma.thirdPartyServiceItem.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { category: "asc" }, { name: "asc" }],
  });
  return items.map(serializeThirdPartyItem);
}

export async function upsertThirdPartyServiceItem(
  user: AuthUser,
  id: string | null,
  data: {
    code: string;
    name: string;
    category: string;
    providerExamples?: string[];
    responsibleTrack: CoFounderTrack;
    defaultBillingMode: ServiceBillingModel;
    isClientBilledDirectly?: boolean;
    requiresAdvancePurchase?: boolean;
    defaultTaxClassification: TaxClassification;
    defaultTaxRate: number;
    defaultEstimatedCostInr?: number | null;
    defaultClientChargeInr?: number | null;
    notes?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  }
) {
  await requireCoFounder(user);

  const payload = {
    code: data.code,
    name: data.name,
    category: data.category,
    providerExamples: data.providerExamples ?? [],
    responsibleTrack: data.responsibleTrack,
    defaultBillingMode: data.defaultBillingMode,
    isClientBilledDirectly: data.isClientBilledDirectly ?? false,
    requiresAdvancePurchase: data.requiresAdvancePurchase ?? true,
    defaultTaxClassification: data.defaultTaxClassification,
    defaultTaxRate: toDecimal(data.defaultTaxRate),
    defaultEstimatedCostInr:
      data.defaultEstimatedCostInr != null ? toDecimal(data.defaultEstimatedCostInr) : null,
    defaultClientChargeInr:
      data.defaultClientChargeInr != null ? toDecimal(data.defaultClientChargeInr) : null,
    notes: data.notes ?? null,
    isActive: data.isActive ?? true,
    sortOrder: data.sortOrder ?? 0,
  };

  const saved = id
    ? await prisma.thirdPartyServiceItem.update({ where: { id }, data: payload })
    : await prisma.thirdPartyServiceItem.upsert({
        where: { code: data.code },
        update: payload,
        create: payload,
      });

  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.SERVICE_CATALOGUE_UPDATED,
      entityType: EntityType.THIRD_PARTY_ITEM,
      entityId: saved.id,
      metadata: { code: saved.code, name: saved.name, isActive: saved.isActive },
    },
  });

  return serializeThirdPartyItem(saved);
}

import {workflowActor} from "./project-workflow.service";
import {withSequenceRetry} from "@/lib/db/sequence";
import {recurringPeriods} from "@/lib/workflows/recurring-periods";
import {recurringContractCreateSchema} from "@/lib/validation/recurring";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  RecurringContractItem,
  RecurringBillingPeriodItem,
  RecurringFilterOptions,
  PaginatedRecurringContractsResponse,
} from "@/types/recurring";
import { generateInvoiceNumber } from "@/lib/services/invoice.service";
import { ActivityAction, EntityType, NotificationType, Prisma } from "@prisma/client";

/**
 * Format raw Prisma RecurringContract object into frontend RecurringContractItem
 */
function formatRecurringContract(contract: any): RecurringContractItem {
  const mAmount = Number(contract.monthlyAmount || 0);
  const dur = contract.durationMonths || 12;
  const totalVal = mAmount * dur;

  const periodsList: RecurringBillingPeriodItem[] = (contract.billingPeriods || []).map((p: any) => ({
    id: p.id,
    contractId: p.contractId,
    periodNumber: p.periodNumber,
    periodStartDate: p.periodStartDate.toISOString(),
    periodEndDate: p.periodEndDate.toISOString(),
    dueDate: p.dueDate.toISOString(),
    amount: Number(p.amount),
    invoiceId: p.invoiceId || null,
    invoiceNumber: p.invoice ? p.invoice.invoiceNumber : null,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));

  const invoicesCount = periodsList.filter((p) => p.invoiceId !== null).length;

  return {
    id: contract.id,
    title: contract.title,
    clientId: contract.clientId,
    client: {
      id: contract.client.id,
      name: contract.client.name,
      companyName: contract.client.companyName,
      email: contract.client.email,
    },
    projectId: contract.projectId || null,
    project: contract.project
      ? {
          id: contract.project.id,
          name: contract.project.name,
          serviceType: contract.project.serviceType,
        }
      : null,
    createdById: contract.createdById,
    createdBy: contract.createdBy
      ? {
          id: contract.createdBy.id,
          name: contract.createdBy.name,
          email: contract.createdBy.email,
        }
      : undefined,
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate.toISOString(),
    durationMonths: dur,
    billingFrequency: contract.billingFrequency || "MONTHLY",
    monthlyAmount: mAmount,
    totalContractValue: totalVal,
    currency: contract.currency || "INR",
    status: contract.status || "ACTIVE",
    notes: contract.notes || null,
    billingPeriods: periodsList,
    generatedInvoicesCount: invoicesCount,
    createdAt: contract.createdAt.toISOString(),
    updatedAt: contract.updatedAt.toISOString(),
  };
}

/**
 * Fetch paginated recurring contracts (Co-Founder only)
 */
export async function getRecurringContracts(
  user: AuthUser,
  options: RecurringFilterOptions
): Promise<PaginatedRecurringContractsResponse> {
  await requireCoFounder(user);

  const page = options.page || 1;
  const limit = options.limit || 10;
  const skip = (page - 1) * limit;

  const where: Prisma.RecurringContractWhereInput = { isArchived: false };

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { client: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  if (options.status) where.status = options.status;
  if (options.clientId) where.clientId = options.clientId;
  if (options.projectId) where.projectId = options.projectId;

  const [total, rawContracts] = await Promise.all([
    prisma.recurringContract.count({ where }),
    prisma.recurringContract.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        client: { select: { id: true, name: true, companyName: true, email: true } },
        project: { select: { id: true, name: true, serviceType: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        billingPeriods: {
          orderBy: { periodNumber: "asc" },
          include: { invoice: { select: { id: true, invoiceNumber: true } } },
        },
      },
    }),
  ]);

  const contracts = rawContracts.map((c) => formatRecurringContract(c));
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    contracts,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Get recurring contract by ID
 */
export async function getRecurringContractById(
  user: AuthUser,
  contractId: string
): Promise<RecurringContractItem> {
  await requireCoFounder(user);

  const contract = await prisma.recurringContract.findUnique({
    where: { id: contractId },
    include: {
      client: { select: { id: true, name: true, companyName: true, email: true } },
      project: { select: { id: true, name: true, serviceType: true } },
      createdBy: { select: { id: true, name: true, email: true } },
      billingPeriods: {
        orderBy: { periodNumber: "asc" },
        include: { invoice: { select: { id: true, invoiceNumber: true } } },
      },
    },
  });

  if (!contract) {
    throw AppError.notFound("Recurring brand deal contract not found.");
  }

  return formatRecurringContract(contract);
}

/**
 * Create a new Recurring Brand Deal Contract with pre-generated unique billing periods
 */
export async function createRecurringContract(user: AuthUser, data: any) {
  await requireCoFounder(user);
  data=recurringContractCreateSchema.parse(data);

  const quote=await prisma.quotation.findFirst({where:{id:data.quotationId,clientId:data.clientId,isArchived:false,isReversed:false,status:'ACCEPTED'},include:{opportunity:true}});
  if(!quote||quote.opportunity?.classification!=='RECURRING_SERVICE')throw AppError.conflict('Choose an accepted recurring quotation belonging to this business.');
  const {convertQuotationToProjectData}=await import('./quotation.service');
  const result=await convertQuotationToProjectData(user,quote.id);
  if(!('contractId' in result)||!result.contractId)throw AppError.conflict('The quotation did not create a recurring contract. Review its linked work.');
  return getRecurringContractById(user,result.contractId);
}

/**
 * AUTO INVOICE GENERATION ENGINE (IDEMPOTENT / ANTI-DUPLICATION)
 * Generates monthly invoice records for due/scheduled billing periods.
 * Strictly guarantees NO DUPLICATE INVOICES are generated.
 */
export async function generateScheduledInvoices(user: AuthUser, contractId?: string) {
  await requireCoFounder(user);

  const whereClause: Prisma.RecurringBillingPeriodWhereInput = {
    invoiceId: null, status:"PENDING", periodStartDate:{lte:new Date()},contract:{status:"ACTIVE",isArchived:false},
  };

  if (contractId) {
    whereClause.contractId = contractId;
  }

  const pendingPeriods = await prisma.recurringBillingPeriod.findMany({
    where: whereClause,
    include: {
      contract: {
        include: {
          client: true,
        },
      },
    },
    orderBy: { periodNumber: "asc" },
  });

  const generatedInvoices = [];

  for (const period of pendingPeriods) {
    const invoice=await withSequenceRetry(()=>prisma.$transaction(async tx=>{
      await workflowActor(tx,user.id,true);
      await tx.$queryRaw`SELECT id FROM recurring_contracts WHERE id=${period.contractId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM recurring_billing_periods WHERE id=${period.id}::uuid FOR UPDATE`;
      const current=await tx.recurringBillingPeriod.findUniqueOrThrow({where:{id:period.id},include:{contract:true}});
      if(current.invoiceId||current.status!=='PENDING'||current.periodStartDate>new Date()||current.contract.status!=='ACTIVE'||current.contract.isArchived)return null;
      const invNumber = await generateInvoiceNumber(tx);

      const inv = await tx.invoice.create({
        data: {
          invoiceNumber: invNumber,
          projectId: current.contract.projectId || null,
          clientId: current.contract.clientId,
          createdById: user.id,
          issueDate: current.periodStartDate,
          dueDate: current.dueDate,
          status: "DRAFT",
          currency: current.contract.currency || "INR",
          subtotal: current.amount,
          discountAmount: new Prisma.Decimal(0),
          taxRate: new Prisma.Decimal(0),
          totalAmount: current.amount,
          notes: `Recurring Brand Deal: ${current.contract.title} (Period #${current.periodNumber})`,
          items: {
            create: [
              {
                description: `${current.contract.title} - Billing Period #${current.periodNumber} (${current.periodStartDate.toISOString().split("T")[0]} to ${current.periodEndDate.toISOString().split("T")[0]})`,
                quantity: 1,
                unitRate: current.amount,
                amount: current.amount,
                order: 0,
              },
            ],
          },
        },
      });

      // Update period with invoiceId and status INVOICED
      await tx.recurringBillingPeriod.update({
        where: { id: period.id },
        data: {
          invoiceId: inv.id,
          status: "INVOICED",
        },
      });

      return inv;
    },{timeout:20000}));
    if(!invoice)continue;
    generatedInvoices.push({
      contractId: period.contractId,
      periodNumber: period.periodNumber,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      amount: Number(invoice.totalAmount),
    });
  }

  return {
    success: true,
    generatedCount: generatedInvoices.length,
    invoices: generatedInvoices,
  };
}

/**
 * REMINDERS ENGINE
 * Creates internal reminders and notifications for:
 * - Upcoming billing (due within 3 days)
 * - Due Today billing
 * - Overdue billing
 */
export async function checkAndTriggerReminders(user: AuthUser) {
  await requireCoFounder(user);

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  const threeDaysFromNow = new Date();
  threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

  const allPeriods = await prisma.recurringBillingPeriod.findMany({
    include: {
      contract: {
        include: { client: true },
      },
      invoice: true,
    },
    orderBy: { dueDate: "asc" },
  });

  const upcoming: any[] = [];
  const dueToday: any[] = [];
  const overdue: any[] = [];

  const cofounders = await prisma.user.findMany({ where: { role: "CO_FOUNDER" }, select: { id: true } });

  for (const period of allPeriods) {
    const dueStr = period.dueDate.toISOString().split("T")[0];
    const isPaid = period.invoice?.status === "PAID" || period.status === "PAID";

    if (isPaid) continue;

    const info = {
      periodId: period.id,
      contractTitle: period.contract.title,
      clientName: period.contract.client.name,
      periodNumber: period.periodNumber,
      amount: Number(period.amount),
      dueDate: dueStr,
      invoiceNumber: period.invoice?.invoiceNumber || null,
    };

    if (dueStr < todayStr) {
      overdue.push(info);
      // Update period status to OVERDUE if not paid
      if (period.status !== "OVERDUE") {
        await prisma.recurringBillingPeriod.update({
          where: { id: period.id },
          data: { status: "OVERDUE" },
        });
      }
    } else if (dueStr === todayStr) {
      dueToday.push(info);
    } else if (period.dueDate <= threeDaysFromNow) {
      upcoming.push(info);
    }
  }

  // Generate internal notifications for Co-Founders for Overdue & Due Today
  for (const item of overdue) {
    for (const cf of cofounders) {
      await prisma.notification.create({
        data: {
          userId: cf.id,
          type: NotificationType.PAYMENT_OVERDUE,
          title: "⚠️ Overdue Recurring Brand Deal Invoice",
          message: `Period #${item.periodNumber} for '${item.contractTitle}' (₹${item.amount.toLocaleString("en-IN")}) is OVERDUE (Due: ${item.dueDate}).`,
          entityType: EntityType.PAYMENT,
          entityId: item.periodId,
        },
      });
    }
  }

  for (const item of dueToday) {
    for (const cf of cofounders) {
      await prisma.notification.create({
        data: {
          userId: cf.id,
          type: NotificationType.PAYMENT_OVERDUE,
          title: "🔔 Recurring Brand Deal Payment Due Today",
          message: `Period #${item.periodNumber} for '${item.contractTitle}' (₹${item.amount.toLocaleString("en-IN")}) is DUE TODAY.`,
          entityType: EntityType.PAYMENT,
          entityId: item.periodId,
        },
      });
    }
  }

  return {
    summary: {
      upcomingCount: upcoming.length,
      dueTodayCount: dueToday.length,
      overdueCount: overdue.length,
    },
    upcoming,
    dueToday,
    overdue,
  };
}

/**
 * Update recurring contract status
 */
export async function updateRecurringContractStatus(
  user: AuthUser,
  contractId: string,
  status: string
) {
  await requireCoFounder(user);

  const updated = await prisma.recurringContract.update({
    where: { id: contractId },
    data: { status },
  });

  return getRecurringContractById(user, updated.id);
}

/**
 * Archive recurring contract safely without permanent deletion
 */
export async function deleteRecurringContract(user: AuthUser, contractId: string, reason = "Recurring contract archived") {
  await requireCoFounder(user);

  await prisma.recurringContract.update({
    where: { id: contractId },
    data: {
      status: "ARCHIVED",
      isArchived: true,
      archivedAt: new Date(),
      archivedById: user.id,
      archiveReason: reason,
    },
  });

  return { success: true, archived: true };
}

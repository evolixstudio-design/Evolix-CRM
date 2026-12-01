import { prisma } from "@/lib/db/prisma";
import {assertProjectWorkMutable,invalidateDeliveryApproval} from './project-workflow.service';
import {syncTaskPhase} from './task.service';
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { withSequenceRetry } from "@/lib/db/sequence";
import {
  ActivityAction,
  ArchiveEntryStatus,
  EntityType,
  InvoiceStatus,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { ARCHIVABLE_ENTITY_TYPES } from "@/lib/validation/archive";

export const ARCHIVABLE_ENTITY_SET = new Set<EntityType>(ARCHIVABLE_ENTITY_TYPES);

/**
 * Checks whether an invoice/phase balance remains synchronized with non-reversed, non-archived payments.
 */
async function recalculateInvoiceBalance(tx: Prisma.TransactionClient, invoiceId: string | null) {
  if (!invoiceId) return;
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, totalAmount: true, status: true, isArchived: true, isReversed: true },
  });
  if (!inv || inv.status === InvoiceStatus.CANCELLED) return;

  const paidSum = await tx.payment.aggregate({
    where: {
      invoiceId,
      isArchived: false,
      isReversed: false,
      status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] },
    },
    _sum: { amount: true },
  });

  const paid = new Prisma.Decimal(paidSum._sum.amount || 0);
  const total = new Prisma.Decimal(inv.totalAmount || 0);

  let nextStatus = inv.status;
  if (paid.greaterThanOrEqualTo(total) && total.greaterThan(0)) {
    nextStatus = InvoiceStatus.PAID;
  } else if (paid.greaterThan(0)) {
    nextStatus = InvoiceStatus.PARTIALLY_PAID;
  } else if (inv.status === InvoiceStatus.PAID || inv.status === InvoiceStatus.PARTIALLY_PAID) {
    nextStatus = InvoiceStatus.SENT;
  }

  if (nextStatus !== inv.status) {
    await tx.invoice.update({ where: { id: invoiceId }, data: { status: nextStatus } });
  }
}

async function resolveEntitySummary(
  tx: Prisma.TransactionClient,
  entityType: EntityType,
  entityId: string
): Promise<{
  title: string;
  subtitle: string | null;
  snapshot: Prisma.InputJsonValue;
  alreadyArchived: boolean;
}> {
  switch (entityType) {
    case EntityType.LEAD: {
      const r = await tx.lead.findUnique({
        where: { id: entityId },
        select: { id: true, name: true, companyName: true, phone: true, salesStage: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Lead not found.");
      return {
        title: r.name,
        subtitle: r.companyName || r.phone || r.salesStage,
        snapshot: { salesStage: r.salesStage, phone: r.phone },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.CAMPAIGN: {
      const r = await tx.campaign.findUnique({
        where: { id: entityId },
        select: { id: true, code: true, name: true, platform: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Campaign not found.");
      return {
        title: `${r.code} — ${r.name}`,
        subtitle: r.platform,
        snapshot: { code: r.code, platform: r.platform },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.OPPORTUNITY: {
      const r = await tx.opportunity.findUnique({
        where: { id: entityId },
        select: { id: true, opportunityNumber: true, title: true, businessLabel: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Opportunity not found.");
      return {
        title: `${r.opportunityNumber} — ${r.businessLabel || r.title}`,
        subtitle: r.title,
        snapshot: { opportunityNumber: r.opportunityNumber },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.CLIENT: {
      const r = await tx.client.findUnique({
        where: { id: entityId },
        select: { id: true, name: true, companyName: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Client not found.");
      return {
        title: r.name,
        subtitle: r.companyName || "Client Account",
        snapshot: { companyName: r.companyName },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.PROJECT: {
      const r = await tx.project.findUnique({
        where: { id: entityId },
        select: { id: true, name: true, status: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Project not found.");
      return {
        title: r.name,
        subtitle: r.status,
        snapshot: { status: r.status },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.PHASE: {
      const r = await tx.projectPhase.findUnique({
        where: { id: entityId },
        select: { id: true, name: true, projectId: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Project milestone/phase not found.");
      return {
        title: r.name,
        subtitle: "Project Milestone",
        snapshot: { projectId: r.projectId },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.TASK: {
      const r = await tx.task.findUnique({
        where: { id: entityId },
        select: { id: true, title: true, status: true, projectId: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Task not found.");
      return {
        title: r.title,
        subtitle: r.status,
        snapshot: { projectId: r.projectId, status: r.status },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.QUOTATION: {
      const r = await tx.quotation.findUnique({
        where: { id: entityId },
        select: { id: true, quotationNumber: true, contactName: true, totalAmount: true, status: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Quotation not found.");
      return {
        title: `Quotation #${r.quotationNumber}`,
        subtitle: `${r.contactName} — ₹${Number(r.totalAmount).toLocaleString("en-IN")}`,
        snapshot: { quotationNumber: r.quotationNumber, status: r.status, totalAmount: r.totalAmount.toString() },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.INVOICE: {
      const r = await tx.invoice.findUnique({
        where: { id: entityId },
        select: { id: true, invoiceNumber: true, totalAmount: true, status: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Invoice not found.");
      return {
        title: `Invoice #${r.invoiceNumber}`,
        subtitle: `₹${Number(r.totalAmount).toLocaleString("en-IN")} (${r.status})`,
        snapshot: { invoiceNumber: r.invoiceNumber, status: r.status, totalAmount: r.totalAmount.toString() },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.PAYMENT: {
      const r = await tx.payment.findUnique({
        where: { id: entityId },
        select: { id: true, amount: true, method: true, reference: true, invoiceId: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Payment not found.");
      return {
        title: `Payment ₹${Number(r.amount).toLocaleString("en-IN")}`,
        subtitle: `${r.method}${r.reference ? ` (${r.reference})` : ""}`,
        snapshot: { amount: r.amount.toString(), method: r.method, invoiceId: r.invoiceId },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.EXPENSE: {
      const r = await tx.expense.findUnique({
        where: { id: entityId },
        select: { id: true, category: true, description: true, amount: true, isArchived: true,payrollPayslipId:true },
      });
      if (!r) throw AppError.notFound("Expense not found.");
      if(r.payrollPayslipId)throw AppError.conflict('Payroll expenses preserve locked salary history. Use a payroll adjustment.');
      return {
        title: `${r.category}: ${r.description}`,
        subtitle: `₹${Number(r.amount).toLocaleString("en-IN")}`,
        snapshot: { category: r.category, amount: r.amount.toString() },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.DOMAIN: {
      const r = await tx.domainRecord.findUnique({
        where: { id: entityId },
        select: { id: true, domainName: true, registrar: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Domain record not found.");
      return {
        title: r.domainName,
        subtitle: r.registrar,
        snapshot: { registrar: r.registrar },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.SITE: {
      const r = await tx.site.findUnique({
        where: { id: entityId },
        select: { id: true, name: true, primaryUrl: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Site not found.");
      return {
        title: r.name,
        subtitle: r.primaryUrl,
        snapshot: { primaryUrl: r.primaryUrl },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.CREDENTIAL: {
      const r = await tx.credentialRegistry.findUnique({
        where: { id: entityId },
        select: { id: true, accountTitle: true, providerName: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Credential record not found.");
      return {
        title: r.accountTitle,
        subtitle: r.providerName,
        snapshot: { providerName: r.providerName },
        alreadyArchived: r.isArchived,
      };
    }
    case EntityType.IMPORT_BATCH: {
      const r = await tx.importBatch.findUnique({
        where: { id: entityId },
        select: { id: true, batchCode: true, fileName: true, isArchived: true },
      });
      if (!r) throw AppError.notFound("Import batch not found.");
      return {
        title: `Import Batch ${r.batchCode}`,
        subtitle: r.fileName,
        snapshot: { batchCode: r.batchCode },
        alreadyArchived: r.isArchived,
      };
    }
    default:
      throw AppError.badRequest(`Archival is not configured for entity type ${entityType}.`);
  }
}

async function applyArchiveState(
  tx: Prisma.TransactionClient,
  entityType: EntityType,
  entityId: string,
  archive: boolean,
  userId: string,
  reason: string
) {
  const now = new Date();
  const payload = archive
    ? { isArchived: true, archivedAt: now, archivedById: userId, archiveReason: reason }
    : { isArchived: false, archivedAt: null, archivedById: null, archiveReason: null };

  switch (entityType) {
    case EntityType.LEAD:
      await tx.lead.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.CAMPAIGN:
      await tx.campaign.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.OPPORTUNITY:
      await tx.opportunity.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.CLIENT:
      await tx.client.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.PROJECT:
      await tx.project.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.PHASE:
      await tx.projectPhase.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.TASK: {
      const task=await tx.task.findUniqueOrThrow({where:{id:entityId},select:{projectId:true,phaseId:true}});
      await assertProjectWorkMutable(tx,task.projectId);
      await invalidateDeliveryApproval(tx,task.projectId);
      await tx.task.update({ where: { id: entityId }, data: payload });
      if(task.phaseId)await syncTaskPhase(tx,task.phaseId);
      break;
    }
    case EntityType.QUOTATION:
      await tx.quotation.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.INVOICE: {
      const existing = await tx.invoice.findUnique({
        where: { id: entityId },
        select: { status: true },
      });
      await tx.invoice.update({
        where: { id: entityId },
        data: {
          ...payload,
          ...(archive && existing?.status === InvoiceStatus.DRAFT
            ? { status: InvoiceStatus.CANCELLED }
            : {}),
        },
      });
      break;
    }
    case EntityType.PAYMENT: {
      const existing = await tx.payment.findUnique({
        where: { id: entityId },
        select: { invoiceId: true },
      });
      await tx.payment.update({
        where: { id: entityId },
        data: archive
          ? {
              ...payload,
              isReversed: true,
              reversedAt: now,
              reversedById: userId,
              reversalReason: reason,
              status: PaymentStatus.REFUNDED,
            }
          : {
              ...payload,
              isReversed: false,
              reversedAt: null,
              reversedById: null,
              reversalReason: null,
              status: PaymentStatus.PAID,
            },
      });
      await recalculateInvoiceBalance(tx, existing?.invoiceId ?? null);
      break;
    }
    case EntityType.EXPENSE:
      await tx.expense.update({
        where: { id: entityId },
        data: archive
          ? {
              ...payload,
              isReversed: true,
              reversedAt: now,
              reversedById: userId,
              reversalReason: reason,
            }
          : {
              ...payload,
              isReversed: false,
              reversedAt: null,
              reversedById: null,
              reversalReason: null,
            },
      });
      break;
    case EntityType.DOMAIN:
      await tx.domainRecord.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.SITE:
      await tx.site.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.CREDENTIAL:
      await tx.credentialRegistry.update({ where: { id: entityId }, data: payload });
      break;
    case EntityType.IMPORT_BATCH:
      await tx.importBatch.update({ where: { id: entityId }, data: payload });
      break;
    default:
      throw AppError.badRequest(`Unsupported entity type ${entityType}`);
  }
}

/**
 * Non-destructive Archive operation enforcing Strict No-Deletion Policy across Evolix OS.
 */
export async function archiveBusinessRecord(
  user: AuthUser,
  input: { entityType: EntityType; entityId: string; reason: string }
) {
  await requireCoFounder(user);

  return withSequenceRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const meta = await resolveEntitySummary(tx, input.entityType, input.entityId);
        if (meta.alreadyArchived) {
          throw AppError.conflict(`${meta.title} is already archived.`);
        }

        // Prevent silent archival of paid/partially paid invoices unless cancelled/reversed explicitly
        if (input.entityType === EntityType.INVOICE) {
          const inv = await tx.invoice.findUnique({
            where: { id: input.entityId },
            include: {
              payments: {
                where: { isArchived: false, isReversed: false },
                select: { id: true },
              },
            },
          });
          if (inv && inv.payments.length > 0) {
            throw AppError.conflict(
              "Cannot archive an invoice with active linked payments. Reverse its payment allocations first."
            );
          }
        }

        await applyArchiveState(tx, input.entityType, input.entityId, true, user.id, input.reason);

        const entry = await tx.archiveEntry.create({
          data: {
            entityType: input.entityType,
            entityId: input.entityId,
            title: meta.title,
            subtitle: meta.subtitle,
            reason: input.reason,
            snapshotSummary: meta.snapshot,
            status: ArchiveEntryStatus.ARCHIVED,
            archivedById: user.id,
          },
          include: {
            archivedBy: { select: { id: true, name: true, email: true } },
          },
        });

        await tx.activityLog.create({
          data: {
            userId: user.id,
            action: ActivityAction.RECORD_ARCHIVED,
            entityType: input.entityType,
            entityId: input.entityId,
            metadata: {
              operation: "ARCHIVE",
              title: meta.title,
              reason: input.reason,
              archiveEntryId: entry.id,
            },
          },
        });

        return entry;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )
  );
}

/**
 * Restores an archived business record with mandatory audit reason.
 */
export async function restoreBusinessRecord(
  user: AuthUser,
  input: { entityType: EntityType; entityId: string; reason: string }
) {
  await requireCoFounder(user);

  return withSequenceRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const meta = await resolveEntitySummary(tx, input.entityType, input.entityId);
        if (!meta.alreadyArchived) {
          throw AppError.conflict(`${meta.title} is not archived.`);
        }

        await applyArchiveState(tx, input.entityType, input.entityId, false, user.id, input.reason);

        const latestArchived = await tx.archiveEntry.findFirst({
          where: {
            entityType: input.entityType,
            entityId: input.entityId,
            status: ArchiveEntryStatus.ARCHIVED,
          },
          orderBy: { archivedAt: "desc" },
        });

        const updatedEntry = latestArchived
          ? await tx.archiveEntry.update({
              where: { id: latestArchived.id },
              data: {
                status: ArchiveEntryStatus.RESTORED,
                restoredById: user.id,
                restoredAt: new Date(),
                restoreReason: input.reason,
              },
              include: {
                archivedBy: { select: { id: true, name: true, email: true } },
                restoredBy: { select: { id: true, name: true, email: true } },
              },
            })
          : await tx.archiveEntry.create({
              data: {
                entityType: input.entityType,
                entityId: input.entityId,
                title: meta.title,
                subtitle: meta.subtitle,
                reason: "Legacy archived record",
                status: ArchiveEntryStatus.RESTORED,
                archivedById: user.id,
                restoredById: user.id,
                restoredAt: new Date(),
                restoreReason: input.reason,
              },
            });

        await tx.activityLog.create({
          data: {
            userId: user.id,
            action: ActivityAction.RECORD_RESTORED,
            entityType: input.entityType,
            entityId: input.entityId,
            metadata: {
              operation: "RESTORE",
              title: meta.title,
              reason: input.reason,
            },
          },
        });

        return updatedEntry;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    )
  );
}

/**
 * Reverses a financial transaction/document without permanently deleting its audit history.
 */
export async function reverseFinancialRecord(
  user: AuthUser,
  input: {
    entityType: "PAYMENT" | "EXPENSE" | "INVOICE" | "QUOTATION";
    entityId: string;
    reason: string;
  }
) {
  await requireCoFounder(user);
  const res = await archiveBusinessRecord(user, {
    entityType: input.entityType as EntityType,
    entityId: input.entityId,
    reason: `REVERSAL: ${input.reason}`,
  });
  await prisma.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.RECORD_REVERSED,
      entityType: input.entityType as EntityType,
      entityId: input.entityId,
      metadata: { reason: input.reason, archiveEntryId: res.id },
    },
  });
  return res;
}

export async function listArchiveEntries(
  user: AuthUser,
  filters: { entityType?: EntityType; status?: ArchiveEntryStatus; search?: string; limit?: number } = {}
) {
  await requireCoFounder(user);
  const where: Prisma.ArchiveEntryWhereInput = {};
  if (filters.entityType) where.entityType = filters.entityType;
  if (filters.status) where.status = filters.status;
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { subtitle: { contains: q, mode: "insensitive" } },
      { reason: { contains: q, mode: "insensitive" } },
    ];
  }

  const [entries, countsByType] = await Promise.all([
    prisma.archiveEntry.findMany({
      where,
      orderBy: { archivedAt: "desc" },
      take: Math.min(filters.limit || 100, 250),
      include: {
        archivedBy: { select: { id: true, name: true, email: true } },
        restoredBy: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.archiveEntry.groupBy({
      by: ["entityType", "status"],
      _count: { id: true },
    }),
  ]);

  return { entries, countsByType };
}

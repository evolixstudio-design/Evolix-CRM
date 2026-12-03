import {workflowActor} from './project-workflow.service';
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { InvoiceFilterOptions, PaginatedInvoicesResponse, InvoiceItem } from "@/types/invoice";
import { InvoiceStatus, PaymentStatus, Prisma } from "@prisma/client";
import { invoiceCreateSchema } from "@/lib/validation/invoice";
import { allocateNextSequence, withSequenceRetry } from "@/lib/db/sequence";

/**
 * Generate predictable sequential invoice number: INV-YYYY-XXXX
 * Atomically allocated using PostgreSQL advisory transaction lock.
 */
export async function generateInvoiceNumber(tx?: Prisma.TransactionClient): Promise<string> {
  if (tx) {
    return allocateNextSequence("INVOICE", tx);
  }
  return prisma.$transaction((t) => allocateNextSequence("INVOICE", t));
}

/**
 * Format raw Prisma Invoice object into clean InvoiceItem interface
 */
function formatInvoice(inv: any): InvoiceItem {
  const received = (inv.payments || []).reduce((sum: Prisma.Decimal, payment: any) => sum.add(payment.amount), new Prisma.Decimal(0)) as Prisma.Decimal;
  const total = new Prisma.Decimal(inv.totalAmount || 0);
  const expected = received.gt(0) ? (received.gte(total) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID) : null;
  const requiresReconciliation = expected ? inv.status !== expected || received.gt(total) : [InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID].includes(inv.status);
  return {
    isWorkflowLinked:Boolean(inv.advanceWorkflow||inv.finalWorkflow),
    receivedAmount: received.toNumber(),
    outstandingAmount: Prisma.Decimal.max(0, total.sub(received)).toNumber(),
    requiresReconciliation,
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    projectId: inv.projectId || null,
    project: inv.project
      ? {
          id: inv.project.id,
          name: inv.project.name,
          serviceType: inv.project.serviceType,
          contractValue: inv.project.contractValue ? Number(inv.project.contractValue) : null,
        }
      : null,
    clientId: inv.clientId,
    client: {
      id: inv.client.id,
      name: inv.client.name,
      companyName: inv.client.companyName,
      email: inv.client.email,
      phone: inv.client.phone,
    },
    createdById: inv.createdById,
    createdBy: {
      id: inv.createdBy.id,
      name: inv.createdBy.name,
      email: inv.createdBy.email,
      avatarUrl: inv.createdBy.avatarUrl,
    },
    issueDate: inv.issueDate.toISOString(),
    dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
    status: inv.status,
    currency: inv.currency || "INR",
    discountAmount: inv.discountAmount ? Number(inv.discountAmount) : 0,
    taxRate: inv.taxRate ? Number(inv.taxRate) : 0,
    subtotal: inv.subtotal ? Number(inv.subtotal) : 0,
    totalAmount: inv.totalAmount ? Number(inv.totalAmount) : 0,
    terms: inv.terms || null,
    notes: inv.notes || null,
    items: (inv.items || []).map((it: any) => ({
      id: it.id,
      description: it.description,
      quantity: it.quantity,
      unitRate: it.unitRate ? Number(it.unitRate) : 0,
      amount: it.amount ? Number(it.amount) : 0,
      order: it.order || 0,
    })),
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
  };
}

/**
 * Fetch paginated invoices with search and filters (Co-Founder Only)
 */
export async function getInvoices(
  user: AuthUser,
  options: InvoiceFilterOptions
): Promise<PaginatedInvoicesResponse> {
  // FINANCIAL SECURITY REQUIREMENT: HTTP 403 Rejection for Interns
  await requireCoFounder(user);

  const page = options.page || 1;
  const limit = options.limit || 50;
  const skip = (page - 1) * limit;

  const where: Prisma.InvoiceWhereInput = { isArchived: false,isReversed:false };

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      { client: { name: { contains: q, mode: "insensitive" } } },
      { client: { companyName: { contains: q, mode: "insensitive" } } },
    ];
  }

  if (options.status) where.status = options.status;
  if (options.projectId) where.projectId = options.projectId;
  if (options.clientId) where.clientId = options.clientId;

  const [total, rawInvoices, paidAgg, pendingInvoicesForStats, draftCount] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        invoiceNumber: true,
      advanceWorkflow:{select:{id:true}},finalWorkflow:{select:{id:true}},
        projectId: true,
        clientId: true,
        createdById: true,
        issueDate: true,
        dueDate: true,
        status: true,
        currency: true,
        discountAmount: true,
        taxRate: true,
        subtotal: true,
        totalAmount: true,
        terms: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        project: { select: { id: true, name: true, serviceType: true, contractValue: true } },
        client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
        createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
        payments: { where: { isArchived:false,isReversed:false,status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } }, select: { amount: true } },
        items: {
          orderBy: { order: "asc" },
          select: { id: true, description: true, quantity: true, unitRate: true, amount: true, order: true },
        },
      },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: {isArchived:false,isReversed:false,invoice:{AND:[where,{isReversed:false,currency:'INR',status:{in:[InvoiceStatus.SENT,InvoiceStatus.OVERDUE,InvoiceStatus.PARTIALLY_PAID,InvoiceStatus.PAID]}}]}, invoiceId: { not: null }, status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } },
    }),
    prisma.invoice.findMany({
      where: {AND:[where,{isReversed:false,currency:'INR',status: { in: [InvoiceStatus.SENT, InvoiceStatus.OVERDUE, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.PAID] }}]},
      select: {
        totalAmount: true,
        payments: {
          where: { isArchived:false,isReversed:false,status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } },
          select: { amount: true },
        },
      },
    }),
    prisma.invoice.count({ where: {AND:[where,{status:InvoiceStatus.DRAFT,isReversed:false}]} }),
  ]);

  const paidAmount = Number(paidAgg._sum.amount || 0);
  const pendingAmount = pendingInvoicesForStats.reduce((sum, invoice) => {
    const paid = invoice.payments.reduce((amount, payment) => amount.add(payment.amount), new Prisma.Decimal(0));
    return sum.add(Prisma.Decimal.max(0, invoice.totalAmount.sub(paid)));
  }, new Prisma.Decimal(0)).toNumber();

  const invoices = rawInvoices.map(formatInvoice);
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    invoices,
    total,
    page,
    limit,
    totalPages,
    stats: {
      totalCount: total,
      draftCount,
      pendingAmount,
      paidAmount,
    },
  };
}

/**
 * Fetch Invoice details by ID (Co-Founder Only)
 */
export async function getInvoiceById(user: AuthUser, id: string): Promise<InvoiceItem> {
  // FINANCIAL SECURITY REQUIREMENT: HTTP 403 Rejection for Interns
  await requireCoFounder(user);

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    select: {
      id: true,
      invoiceNumber: true,
      advanceWorkflow:{select:{id:true}},finalWorkflow:{select:{id:true}},
      projectId: true,
      clientId: true,
      createdById: true,
      issueDate: true,
      dueDate: true,
      status: true,
      currency: true,
      discountAmount: true,
      taxRate: true,
      subtotal: true,
      totalAmount: true,
      terms: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
      project: { select: { id: true, name: true, serviceType: true, contractValue: true } },
      client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
      createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
      payments: { where: { isArchived:false,isReversed:false,status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } }, select: { amount: true } },
      items: {
        orderBy: { order: "asc" },
        select: { id: true, description: true, quantity: true, unitRate: true, amount: true, order: true },
      },
    },
  });

  if (!invoice) {
    throw AppError.notFound("Invoice not found.");
  }

  return formatInvoice(invoice);
}

function calculateInvoiceAmounts(data: ReturnType<typeof invoiceCreateSchema.parse>) {
  // Round currency only at line and tax boundaries, using exact decimal arithmetic.
  let subtotal = new Prisma.Decimal(0);
  const itemCreateInputs = data.items.map((item: any, index: number) => {
    const unitRate = new Prisma.Decimal(item.unitRate);
    const amount = unitRate.mul(item.quantity).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    subtotal = subtotal.add(amount);
    return { description: item.description, quantity: item.quantity, unitRate, amount, order: index };
  });
  const discountAmount = new Prisma.Decimal(data.discountAmount);
  const taxRate = new Prisma.Decimal(data.taxRate);
  if (discountAmount.gt(subtotal)) throw AppError.unprocessableEntity("Discount cannot exceed the invoice subtotal.");
  const taxableSubtotal = subtotal.sub(discountAmount);
  const tax = taxableSubtotal.mul(taxRate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const totalAmount = taxableSubtotal.add(tax);
  if (totalAmount.gt("9999999999.99") || subtotal.gt("9999999999.99")) throw AppError.unprocessableEntity("Invoice total exceeds the supported currency limit.");

  return {itemCreateInputs,discountAmount,taxRate,subtotal,totalAmount};
}

/**
 * Create a new Invoice (Co-Founder Only)
 */
export async function createInvoice(user: AuthUser, data: any) {
  // FINANCIAL SECURITY REQUIREMENT: HTTP 403 Rejection for Interns
  await requireCoFounder(user);

  data = invoiceCreateSchema.parse(data);

  if (!data.clientId) {
    throw AppError.unprocessableEntity("Client ID is required for invoice creation.");
  }

  const client = await prisma.client.findUnique({ where: { id: data.clientId } });
  if (!client) {
    throw AppError.notFound("Client not found.");
  }

  if (data.projectId) {
    const project = await prisma.project.findUnique({ where: { id: data.projectId } });
    if (!project) {
      throw AppError.notFound("Associated project not found.");
    }
    if (project.clientId !== data.clientId) throw AppError.unprocessableEntity("The invoice project must belong to the selected client.");
  }

  const {itemCreateInputs,discountAmount,taxRate,subtotal,totalAmount}=calculateInvoiceAmounts(data);

  const defaultDueDate = new Date();
  defaultDueDate.setDate(defaultDueDate.getDate() + 14); // Default 14 days payment terms

  const newInvoice = await prisma.$transaction(async (tx) => {
    const invoiceNumber = await allocateNextSequence("INVOICE", tx);

    return tx.invoice.create({
      data: {
        invoiceNumber,
        projectId: data.projectId || null,
        clientId: data.clientId,
        createdById: user.id,
        issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
        dueDate: data.dueDate ? new Date(data.dueDate) : defaultDueDate,
        status: data.status || InvoiceStatus.DRAFT,
        currency: data.currency || "INR",
        discountAmount: discountAmount,
        taxRate: taxRate,
        subtotal: subtotal,
        totalAmount: totalAmount,
        terms: data.terms || null,
        notes: data.notes || null,
        items: {
          createMany: {
            data: itemCreateInputs,
          },
        },
      },
      select: { id: true },
    });
  });

  return getInvoiceById(user, newInvoice.id);
}

/**
 * Update Invoice status (Co-Founder Only)
 */
export async function updateInvoiceStatus(user: AuthUser, id: string, status: InvoiceStatus) {
  await requireCoFounder(user);

  if (status === InvoiceStatus.PAID || status === InvoiceStatus.PARTIALLY_PAID) {
    throw AppError.unprocessableEntity("Paid status is calculated from reconciled payment records. Record or reconcile the payment in Finance.");
  }
  await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findUnique({ where: { id }, include: { payments: { where: { isArchived:false,isReversed:false,status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } } } } });
    if (!existing||existing.isArchived||existing.isReversed) throw AppError.notFound("Invoice not found.");
    if(existing.status!==InvoiceStatus.DRAFT&&status===InvoiceStatus.DRAFT)throw AppError.conflict("An issued invoice cannot return to draft. Preserve its history and create a reviewed replacement instead.");
    if (existing.payments.length || existing.status === InvoiceStatus.PAID || existing.status === InvoiceStatus.PARTIALLY_PAID) {
      throw AppError.conflict("This invoice has payments or requires reconciliation. Resolve payment records before changing its status.");
    }
    await tx.invoice.update({ where: { id }, data: { status } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));

  return getInvoiceById(user, id);
}

/**
 * Archive / reverse an unpaid Invoice without permanent deletion (Co-Founder Only)
 */
export async function deleteInvoice(user: AuthUser, id: string, reason = "Invoice cancelled and archived") {
  await requireCoFounder(user);
  const { EntityType } = await import("@prisma/client");
  const { archiveBusinessRecord } = await import("@/lib/services/archive.service");
  const entry = await archiveBusinessRecord(user, {
    entityType: EntityType.INVOICE,
    entityId: id,
    reason,
  });
  return { success: true, id, archived: true, archiveEntryId: entry.id };
}

/** Only an unpaid draft is editable. Published financial history stays immutable. */
export async function updateInvoiceDraft(user:AuthUser,id:string,input:unknown){
 await requireCoFounder(user);
 const data=invoiceCreateSchema.parse(input);
 if(data.status!=='DRAFT')throw AppError.conflict('Save the draft first. Issuing is a separate status action.');
 const amounts=calculateInvoiceAmounts(data);
 await withSequenceRetry(()=>prisma.$transaction(async tx=>{
  await workflowActor(tx,user.id,true);
  await tx.$queryRaw`SELECT id FROM invoices WHERE id=${id}::uuid FOR UPDATE`;
  const current=await tx.invoice.findFirst({where:{id,isArchived:false,isReversed:false},include:{advanceWorkflow:{select:{id:true}},finalWorkflow:{select:{id:true}},payments:{where:{isArchived:false,isReversed:false},select:{id:true}}}});
  if(!current)throw AppError.notFound('Invoice unavailable.');
  if(current.status!=='DRAFT'||current.payments.length)throw AppError.conflict('Only an unpaid draft can be edited. Review the existing invoice history.');
  if((current.advanceWorkflow||current.finalWorkflow)&&(current.clientId!==data.clientId||current.projectId!==(data.projectId||null)||current.currency!==data.currency||!current.totalAmount.equals(amounts.totalAmount)))throw AppError.conflict('The accepted project controls this invoice recipient, currency and amount. Revise the commercial agreement before changing them.');
  if(!await tx.client.findFirst({where:{id:data.clientId,isArchived:false},select:{id:true}}))throw AppError.notFound('Client unavailable.');
  if(data.projectId&&!await tx.project.findFirst({where:{id:data.projectId,clientId:data.clientId,isArchived:false},select:{id:true}}))throw AppError.badRequest('Select a project belonging to this client.');
  await tx.invoice.update({where:{id},data:{clientId:data.clientId,projectId:data.projectId||null,issueDate:data.issueDate?new Date(data.issueDate):current.issueDate,dueDate:data.dueDate?new Date(data.dueDate):null,currency:data.currency,discountAmount:amounts.discountAmount,taxRate:amounts.taxRate,subtotal:amounts.subtotal,totalAmount:amounts.totalAmount,terms:data.terms||null,notes:data.notes||null,items:{deleteMany:{},createMany:{data:amounts.itemCreateInputs}}}});
  await tx.activityLog.create({data:{userId:user.id,action:'INVOICE_UPDATED',entityType:'INVOICE',entityId:id,metadata:{operation:'DRAFT_EDITED',issued:false}}});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));
 return getInvoiceById(user,id);
}

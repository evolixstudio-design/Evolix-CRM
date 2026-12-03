import {readExpenseEvidence,expenseEvidenceNotes} from '@/lib/workflows/expense-evidence';
import { prisma } from "@/lib/db/prisma";
import {evidenceHash} from '@/lib/workflows/work-calendar';
import {workflowActor,lockProjectWorkflow} from './project-workflow.service';
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import {
  FinanceSummary,
  FinanceChartPoint,
  PaymentItem,
  ExpenseItem,
  PaymentFilterOptions,
  ExpenseFilterOptions,
  PaginatedPaymentsResponse,
  PaginatedExpensesResponse,
} from "@/types/finance";
import {z} from "zod";
import { paymentCreateSchema, paymentUpdateSchema, expenseCreateSchema, expenseUpdateSchema } from "@/lib/validation/finance";
import { withSequenceRetry } from "@/lib/db/sequence";
import { ActivityAction, EntityType, PaymentStatus, InvoiceStatus, NotificationType, Prisma } from "@prisma/client";

/**
 * Format raw Prisma Payment object to frontend PaymentItem
 */
function formatPayment(payment: any): PaymentItem {
  return {
    id: payment.id,
    clientId: payment.clientId,
    client: {
      id: payment.client.id,
      name: payment.client.name,
      companyName: payment.client.companyName,
    },
    projectId: payment.projectId,
    invoiceId: payment.invoiceId || null,
    phaseId: payment.phaseId || null,
    project: payment.project
      ? {
          id: payment.project.id,
          name: payment.project.name,
          serviceType: payment.project.serviceType,
        }
      : null,
    amount: Number(payment.amount),
    paymentDate: payment.paymentDate.toISOString(),
    method: payment.method,
    status: payment.status,
    reference: payment.reference,
    notes: payment.notes,
    recordedById: payment.recordedById,
    recordedBy: {
      id: payment.recordedBy.id,
      name: payment.recordedBy.name,
      email: payment.recordedBy.email,
    },
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

/**
 * Format raw Prisma Expense object to frontend ExpenseItem
 */
function formatExpense(expense: any): ExpenseItem {
  return {
    payrollPayslipId:expense.payrollPayslipId||null,
    id: expense.id,
    description: expense.description,
    category: expense.category,
    amount: Number(expense.amount),
    expenseDate: expense.expenseDate.toISOString(),
    vendor: expense.vendor,
    paymentMethod: expense.paymentMethod,
    notes: readExpenseEvidence(expense.notes).notes,payerName:readExpenseEvidence(expense.notes).payerName,reimbursementStatus:readExpenseEvidence(expense.notes).reimbursementStatus,
    projectId: expense.projectId,
    project: expense.project
      ? {
          id: expense.project.id,
          name: expense.project.name,
          serviceType: expense.project.serviceType,
        }
      : null,
    clientId: expense.clientId,
    client: expense.client
      ? {
          id: expense.client.id,
          name: expense.client.name,
          companyName: expense.client.companyName,
        }
      : null,
    recordedById: expense.recordedById,
    recordedBy: {
      id: expense.recordedBy.id,
      name: expense.recordedBy.name,
      email: expense.recordedBy.email,
    },
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
  };
}

/**
 * Aggregate real-time financial metrics (Co-Founder only)
 */
export async function getFinanceSummary(user: AuthUser): Promise<FinanceSummary> {
  await requireCoFounder(user);

  const [paidAggregate, pendingInvoices, expenseAggregate] = await Promise.all([
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { isArchived: false, isReversed: false, status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } },
    }),
    prisma.invoice.findMany({
      where: {
        isArchived: false,
        isReversed: false,
        currency: "INR",
        status: { in: [InvoiceStatus.SENT, InvoiceStatus.OVERDUE, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.PAID] },
      },
      select: {
        totalAmount: true,
        payments: {
          where: { isArchived: false, isReversed: false, status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } },
          select: { amount: true },
        },
      },
    }),
    prisma.expense.aggregate({
      where: { isArchived: false, isReversed: false },
      _sum: { amount: true },
    }),
  ]);

  const paidRevenue = paidAggregate._sum.amount || new Prisma.Decimal(0);
  const expenses = expenseAggregate._sum.amount || new Prisma.Decimal(0);

  // Outstanding unpaid balance of pending invoices awaiting clearance
  const totalPendingInvoices = pendingInvoices.reduce((sum, invoice) => {
    const paid = invoice.payments.reduce((amount, payment) => amount.add(payment.amount), new Prisma.Decimal(0));
    return sum.add(Prisma.Decimal.max(0, invoice.totalAmount.sub(paid)));
  }, new Prisma.Decimal(0));

  // PROFIT = PAID REVENUE - EXPENSES
  const netProfit = paidRevenue.sub(expenses);

  return {
    totalPaidRevenue: paidRevenue.toNumber(),
    totalExpenses: expenses.toNumber(),
    netProfit: netProfit.toNumber(),
    totalPendingPayments: totalPendingInvoices.toNumber(),
  };
}

/**
 * Aggregate monthly time-series financial chart data (Co-Founder only)
 */
export async function getFinanceChartData(user: AuthUser): Promise<FinanceChartPoint[]> {
  await requireCoFounder(user);

  const [rawPayments, rawExpenses] = await Promise.all([
    prisma.payment.findMany({
      where: { isArchived: false, isReversed: false, status: { in: [PaymentStatus.PAID, PaymentStatus.PARTIAL] } },
      select: { amount: true, paymentDate: true },
    }),
    prisma.expense.findMany({
      where: { isArchived: false, isReversed: false },
      select: { amount: true, expenseDate: true },
    }),
  ]);

  const monthlyMap = new Map<string, { revenue: Prisma.Decimal; expenses: Prisma.Decimal }>();

  // Group revenue by YYYY-MM
  rawPayments.forEach((p) => {
    const key = p.paymentDate.toISOString().slice(0, 7); // e.g. "2026-08"
    const current = monthlyMap.get(key) || { revenue: new Prisma.Decimal(0), expenses: new Prisma.Decimal(0) };
    current.revenue = current.revenue.add(p.amount);
    monthlyMap.set(key, current);
  });

  // Group expenses by YYYY-MM
  rawExpenses.forEach((e) => {
    const key = e.expenseDate.toISOString().slice(0, 7);
    const current = monthlyMap.get(key) || { revenue: new Prisma.Decimal(0), expenses: new Prisma.Decimal(0) };
    current.expenses = current.expenses.add(e.amount);
    monthlyMap.set(key, current);
  });

  const sortedKeys = Array.from(monthlyMap.keys()).sort();

  return sortedKeys.map((key) => {
    const data = monthlyMap.get(key)!;
    return {
      month: key,
      revenue: data.revenue.toNumber(),
      expenses: data.expenses.toNumber(),
      profit: data.revenue.sub(data.expenses).toNumber(),
    };
  });
}

/**
 * Fetch paginated payments (Co-Founder only)
 */
export async function getPayments(
  user: AuthUser,
  options: PaymentFilterOptions
): Promise<PaginatedPaymentsResponse> {
  await requireCoFounder(user);

  const page = options.page || 1;
  const limit = options.limit || 50;
  const skip = (page - 1) * limit;

  const where: Prisma.PaymentWhereInput = { isArchived: false };
  if(options.dateFrom||options.dateTo){if(options.dateFrom&&options.dateTo&&options.dateFrom>options.dateTo)throw AppError.badRequest('Start date must be before end date.');where.paymentDate={...(options.dateFrom?{gte:new Date(options.dateFrom+'T00:00:00+05:30')}:{}),...(options.dateTo?{lte:new Date(options.dateTo+'T23:59:59.999+05:30')}:{})};}

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { reference: { contains: q, mode: "insensitive" } },
      { client: { name: { contains: q, mode: "insensitive" } } },
      { project: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  if (options.status) where.status = options.status;
  if (options.method) where.method = options.method;
  if (options.clientId) where.clientId = options.clientId;
  if (options.projectId) where.projectId = options.projectId;

  const [total, rawPayments] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { paymentDate: "desc" },
      select: {
        id: true,
        clientId: true,
        projectId: true,
        invoiceId: true,
        phaseId: true,
        amount: true,
        paymentDate: true,
        method: true,
        status: true,
        reference: true,
        notes: true,
        recordedById: true,
        createdAt: true,
        updatedAt: true,
        client: { select: { id: true, name: true, companyName: true } },
        project: { select: { id: true, name: true, serviceType: true } },
        recordedBy: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  const payments = rawPayments.map(formatPayment);
  const totalPages = Math.ceil(total / limit) || 1;

  return { payments, total, page, limit, totalPages };
}

/**
 * Fetch payment by ID (Co-Founder only)
 */
export async function getPaymentById(user: AuthUser, paymentId: string): Promise<PaymentItem> {
  await requireCoFounder(user);

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      clientId: true,
      projectId: true,
      invoiceId: true,
      phaseId: true,
      amount: true,
      paymentDate: true,
      method: true,
      status: true,
      reference: true,
      notes: true,
      recordedById: true,
      createdAt: true,
      updatedAt: true,
      client: { select: { id: true, name: true, companyName: true } },
      project: { select: { id: true, name: true, serviceType: true } },
      recordedBy: { select: { id: true, name: true, email: true } },
    },
  });

  if (!payment) {
    throw AppError.notFound("Payment record not found.");
  }

  return formatPayment(payment);
}

const RECEIVED_PAYMENT_STATUSES = [PaymentStatus.PAID, PaymentStatus.PARTIAL];

type PaymentLinks = { clientId: string; projectId?: string | null; invoiceId?: string | null; phaseId?: string | null };

async function validatePaymentLinks(tx: Prisma.TransactionClient, data: PaymentLinks) {
  const client = await tx.client.findUnique({ where: { id: data.clientId }, select: { id: true } });
  if (!client) throw AppError.notFound("Payment client not found.");
  let projectId = data.projectId || null;
  let invoiceId = data.invoiceId || null;
  const phaseId = data.phaseId || null;
  if (phaseId) {
    const phase = await tx.projectPhase.findUnique({ where: { id: phaseId } });
    if (!phase) throw AppError.notFound("Payment milestone not found.");
    if (projectId && projectId !== phase.projectId) throw AppError.unprocessableEntity("Payment milestone must belong to the selected project.");
    if (phase.invoiceId && invoiceId && phase.invoiceId !== invoiceId) throw AppError.unprocessableEntity("Payment milestone belongs to a different invoice.");
    projectId = phase.projectId;
    invoiceId = invoiceId || phase.invoiceId;
  }
  if (invoiceId) {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw AppError.notFound("Payment invoice not found.");
    if (invoice.clientId !== data.clientId || (invoice.projectId && projectId && invoice.projectId !== projectId)) {
      throw AppError.unprocessableEntity("Payment invoice must match the selected client and project.");
    }
    if (invoice.status === InvoiceStatus.CANCELLED) throw AppError.conflict("A cancelled invoice cannot receive payments.");
    if (invoice.currency !== "INR") throw AppError.unprocessableEntity("The payment ledger records INR only. Foreign-currency invoices require reconciliation outside this workflow.");
    projectId = projectId || invoice.projectId;
  }
  if (projectId) {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { clientId: true } });
    if (!project || project.clientId !== data.clientId) throw AppError.unprocessableEntity("Payment project must belong to the selected client.");
  }
  return { projectId, invoiceId, phaseId };
}

async function assertInvoiceReconciled(tx: Prisma.TransactionClient, invoiceIds: (string | null | undefined)[]) {
  for (const id of Array.from(new Set(invoiceIds.filter((value): value is string => Boolean(value))))) {
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
    const received = await tx.payment.aggregate({
      where: { invoiceId: id, isArchived: false, isReversed: false, status: { in: RECEIVED_PAYMENT_STATUSES } },
      _sum: { amount: true },
    });
    const paid = received._sum.amount || new Prisma.Decimal(0);
    const expected = paid.gt(0) ? (paid.gte(invoice.totalAmount) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID) : null;
    if ((expected && invoice.status !== expected) || (!expected && (invoice.status === InvoiceStatus.PAID || invoice.status === InvoiceStatus.PARTIALLY_PAID))) {
      throw AppError.conflict("Invoice status and recorded payments disagree. Review the existing discrepancy before recording changes.");
    }
  }
}

async function getPhasePaymentState(tx: Prisma.TransactionClient, id: string) {
  const phase = await tx.projectPhase.findUniqueOrThrow({ where: { id } });
  const aggregate = await tx.payment.aggregate({
    where: { phaseId: id, isArchived: false, isReversed: false, status: { in: RECEIVED_PAYMENT_STATUSES } },
    _sum: { amount: true },
    _max: { paymentDate: true },
  });
  const paid = aggregate._sum.amount || new Prisma.Decimal(0);
  const fullyPaid = paid.gt(0) && paid.gte(phase.amount || 0);
  return {
    phase,
    data: {
      paymentStatus: fullyPaid ? PaymentStatus.PAID : paid.gt(0) ? PaymentStatus.PARTIAL : PaymentStatus.UNPAID,
      paymentReceivedDate: fullyPaid ? aggregate._max.paymentDate : null,
    },
  };
}

async function assertPhasesReconciled(tx: Prisma.TransactionClient, phaseIds: (string | null | undefined)[]) {
  for (const id of Array.from(new Set(phaseIds.filter((value): value is string => Boolean(value))))) {
    const { phase, data } = await getPhasePaymentState(tx, id);
    if (phase.paymentStatus !== data.paymentStatus || (phase.paymentReceivedDate?.getTime() ?? null) !== (data.paymentReceivedDate?.getTime() ?? null)) {
      throw AppError.conflict("Milestone payment status or received date disagrees with recorded receipts. Review the existing discrepancy before recording changes.");
    }
  }
}

async function reconcilePaymentTargets(tx: Prisma.TransactionClient, invoiceIds: (string | null | undefined)[], phaseIds: (string | null | undefined)[]) {
  for (const id of Array.from(new Set(invoiceIds.filter((value): value is string => Boolean(value))))) {
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
    const aggregate = await tx.payment.aggregate({
      where: { invoiceId: id, isArchived: false, isReversed: false, status: { in: RECEIVED_PAYMENT_STATUSES } },
      _sum: { amount: true },
    });
    const paid = aggregate._sum.amount || new Prisma.Decimal(0);
    const status = paid.gt(0)
      ? (paid.gte(invoice.totalAmount) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID)
      : (invoice.status === InvoiceStatus.DRAFT ? InvoiceStatus.DRAFT : invoice.dueDate && invoice.dueDate < new Date() ? InvoiceStatus.OVERDUE : InvoiceStatus.SENT);
    await tx.invoice.update({ where: { id }, data: { status } });
  }
  for (const id of Array.from(new Set(phaseIds.filter((value): value is string => Boolean(value))))) {
    const { data } = await getPhasePaymentState(tx, id);
    await tx.projectPhase.update({ where: { id }, data });
  }
}

/** Record a payment and reconcile its invoice/milestone atomically. */
export async function createPayment(user: AuthUser, input: unknown) {
  await requireCoFounder(user);
  const data = paymentCreateSchema.parse(input);
  const payment = await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    if(data.requestKey){
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'payment_request_'+data.requestKey}))`;
      const saved=await tx.payment.findUnique({where:{requestKey:data.requestKey}});
      if(saved){if(saved.recordedById!==user.id||saved.requestHash!==evidenceHash(data))throw AppError.conflict('Payment retry key belongs to a different request.');return saved;}
    }
    if(data.reference?.trim()&&['PAID','PARTIAL'].includes(data.status)){
      const duplicate=await tx.payment.findFirst({where:{clientId:data.clientId,method:data.method,reference:{equals:data.reference.trim(),mode:'insensitive'},isArchived:false,isReversed:false,status:{in:['PAID','PARTIAL']}},select:{id:true}});
      if(duplicate)throw AppError.conflict('This receipt reference is already recorded. Review the existing receipt instead of posting it again.');
    }
    const links = await validatePaymentLinks(tx, data);
    if(links.projectId)await lockProjectWorkflow(tx,links.projectId);
    await assertInvoiceReconciled(tx, [links.invoiceId]);
    await assertPhasesReconciled(tx, [links.phaseId]);
    const created = await tx.payment.create({ data: {
      ...data, ...links, requestHash:data.requestKey?evidenceHash(data):null,amount: new Prisma.Decimal(data.amount), paymentDate: new Date(data.paymentDate), recordedById: user.id,
    } });
    await reconcilePaymentTargets(tx, [links.invoiceId], [links.phaseId]);
    await tx.activityLog.create({ data: {
      userId: user.id, action: ActivityAction.PAYMENT_CREATED, entityType: EntityType.PAYMENT, entityId: created.id,
      metadata: { amount: data.amount, clientId: data.clientId, invoiceId: links.invoiceId, phaseId: links.phaseId },
    } });
    if (data.status === PaymentStatus.PAID || data.status === PaymentStatus.PARTIAL) {
      const founders = await tx.user.findMany({ where: { role: "CO_FOUNDER", isActive: true }, select: { id: true } });
      await tx.notification.createMany({ data: founders.map((founder) => ({
        userId: founder.id, type: NotificationType.PAYMENT_RECEIVED, title: "Payment Recorded",
        message: `Payment of ₹${data.amount} recorded.`, entityType: EntityType.PAYMENT, entityId: created.id,
      })) });
    }
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable,timeout:30000,maxWait:10000 }));
  return getPaymentById(user, payment.id);
}

/** Updating a linked payment reconciles both its former and current targets. */
export async function updatePayment(user: AuthUser, paymentId: string, input: unknown) {
  await requireCoFounder(user);
  const changes = paymentUpdateSchema.parse(input);
  await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    await workflowActor(tx,user.id,true);
    const existing = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!existing) throw AppError.notFound("Payment record not found.");
    const data = paymentCreateSchema.parse({ ...existing, ...changes, amount: changes.amount ?? Number(existing.amount), paymentDate: changes.paymentDate ?? existing.paymentDate.toISOString() });
    if(data.reference?.trim()&&['PAID','PARTIAL'].includes(data.status)){
      const duplicate=await tx.payment.findFirst({where:{clientId:data.clientId,method:data.method,reference:{equals:data.reference.trim(),mode:'insensitive'},isArchived:false,isReversed:false,status:{in:['PAID','PARTIAL']}},select:{id:true}});
      if(duplicate)throw AppError.conflict('This receipt reference is already recorded. Review the existing receipt instead of posting it again.');
    }
    const links = await validatePaymentLinks(tx, data);
    for(const projectId of Array.from(new Set([existing.projectId,links.projectId].filter((id):id is string=>Boolean(id)))).sort())await lockProjectWorkflow(tx,projectId);
    await assertInvoiceReconciled(tx, [existing.invoiceId, links.invoiceId]);
    await assertPhasesReconciled(tx, [existing.phaseId, links.phaseId]);
    await tx.payment.update({ where: { id: paymentId }, data: {
      ...data, ...links, amount: new Prisma.Decimal(data.amount), paymentDate: new Date(data.paymentDate),
    } });
    await reconcilePaymentTargets(tx, [existing.invoiceId, links.invoiceId], [existing.phaseId, links.phaseId]);
    await tx.activityLog.create({ data: {
      userId: user.id, action: ActivityAction.PAYMENT_UPDATED, entityType: EntityType.PAYMENT, entityId: paymentId,
      metadata: { changes: Object.keys(changes) },
    } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable,timeout:30000,maxWait:10000 }));
  return getPaymentById(user, paymentId);
}

/**
 * Fetch paginated expenses (Co-Founder only)
 */
export async function getExpenses(
  user: AuthUser,
  options: ExpenseFilterOptions
): Promise<PaginatedExpensesResponse> {
  await requireCoFounder(user);

  const page = options.page || 1;
  const limit = options.limit || 50;
  const skip = (page - 1) * limit;

  const where: Prisma.ExpenseWhereInput = { isArchived: false };
  if(options.dateFrom||options.dateTo){if(options.dateFrom&&options.dateTo&&options.dateFrom>options.dateTo)throw AppError.badRequest('Start date must be before end date.');where.expenseDate={...(options.dateFrom?{gte:new Date(options.dateFrom+'T00:00:00+05:30')}:{}),...(options.dateTo?{lte:new Date(options.dateTo+'T23:59:59.999+05:30')}:{})};}

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { description: { contains: q, mode: "insensitive" } },
      { vendor: { contains: q, mode: "insensitive" } },
      { client: { name: { contains: q, mode: "insensitive" } } },
      { project: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  if (options.category) {
    where.category = { equals: options.category, mode: "insensitive" };
  }
  if (options.paymentMethod) where.paymentMethod = options.paymentMethod;
  if (options.clientId) where.clientId = options.clientId;
  if (options.projectId) where.projectId = options.projectId;

  const [total, rawExpenses] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      skip,
      take: limit,
      orderBy: { expenseDate: "desc" },
      select: {
        id: true,
        payrollPayslipId:true,
        description: true,
        category: true,
        amount: true,
        expenseDate: true,
        vendor: true,
        paymentMethod: true,
        notes: true,
        projectId: true,
        clientId: true,
        recordedById: true,
        createdAt: true,
        updatedAt: true,
        project: { select: { id: true, name: true, serviceType: true } },
        client: { select: { id: true, name: true, companyName: true } },
        recordedBy: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  const expenses = rawExpenses.map(formatExpense);
  const totalPages = Math.ceil(total / limit) || 1;

  return { expenses, total, page, limit, totalPages };
}

/**
 * Fetch expense by ID (Co-Founder only)
 */
export async function getExpenseById(user: AuthUser, expenseId: string): Promise<ExpenseItem> {
  await requireCoFounder(user);

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    select: {
      id: true,
      payrollPayslipId:true,
      description: true,
      category: true,
      amount: true,
      expenseDate: true,
      vendor: true,
      paymentMethod: true,
      notes: true,
      projectId: true,
      clientId: true,
      recordedById: true,
      createdAt: true,
      updatedAt: true,
      project: { select: { id: true, name: true, serviceType: true } },
      client: { select: { id: true, name: true, companyName: true } },
      recordedBy: { select: { id: true, name: true, email: true } },
    },
  });

  if (!expense) {
    throw AppError.notFound("Expense record not found.");
  }

  return formatExpense(expense);
}

/**
 * Create expense record (Co-Founder only)
 */
async function expenseContext(tx:Prisma.TransactionClient,projectId:string|null|undefined,clientId:string|null|undefined){
 if(projectId){
  await lockProjectWorkflow(tx,projectId);
  const project=await tx.project.findFirst({where:{id:projectId,isArchived:false},select:{clientId:true}});
  if(!project)throw AppError.notFound('Select an active project for this expense.');
  if(clientId&&clientId!==project.clientId)throw AppError.unprocessableEntity('Expense client must match the linked project.');
  clientId=project.clientId;
 }
 if(clientId&&!await tx.client.findFirst({where:{id:clientId,isArchived:false},select:{id:true}}))throw AppError.notFound('Select an active client for this expense.');
 return {projectId:projectId||null,clientId:clientId||null};
}
export async function createExpense(user:AuthUser,data:unknown){
 const input=expenseCreateSchema.parse(data);const {payerName,reimbursementStatus,requestKey,...stored}=input;
 const id=await prisma.$transaction(async tx=>{
  await workflowActor(tx,user.id,true);
  if(requestKey){await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'expense_'+user.id+'_'+requestKey}))`;const prior=await tx.activityLog.findFirst({where:{userId:user.id,entityType:'EXPENSE',metadata:{path:['requestKey'],equals:requestKey}},select:{entityId:true,metadata:true}});if(prior){if((prior.metadata as {requestHash?:string}).requestHash!==evidenceHash({...stored,payerName:payerName??'',reimbursementStatus:reimbursementStatus??'NOT_RECORDED'}))throw AppError.conflict('This expense retry has different details. Review the saved record.');return prior.entityId!;}}
  const context=await expenseContext(tx,input.projectId,input.clientId);
  const expense=await tx.expense.create({data:{...stored,...context,notes:expenseEvidenceNotes({notes:input.notes,payerName,reimbursementStatus}),amount:new Prisma.Decimal(input.amount),expenseDate:new Date(input.expenseDate),recordedById:user.id},select:{id:true}});
  await tx.activityLog.create({data:{userId:user.id,action:ActivityAction.EXPENSE_CREATED,entityType:EntityType.EXPENSE,entityId:expense.id,metadata:{description:input.description,amount:input.amount,...(requestKey?{requestKey,requestHash:evidenceHash({...stored,payerName:payerName??'',reimbursementStatus:reimbursementStatus??'NOT_RECORDED'})}:{})}}});
  return expense.id;
 },{maxWait:10000,timeout:30000});
 return getExpenseById(user,id);
}
export async function updateExpense(user:AuthUser,expenseId:string,data:unknown){
 z.string().uuid().parse(expenseId);const input=expenseUpdateSchema.parse(data);const {payerName,reimbursementStatus,requestKey,...stored}=input;
 await prisma.$transaction(async tx=>{
  await workflowActor(tx,user.id,true);
  await tx.$queryRaw`SELECT id FROM expenses WHERE id=${expenseId}::uuid FOR UPDATE`;
  const existing=await tx.expense.findUnique({where:{id:expenseId}});
  if(!existing)throw AppError.notFound('Expense record not found.');
  if(existing.payrollPayslipId)throw AppError.conflict('Payroll expenses follow the locked payslip. Use an audited payroll adjustment.');
  if(existing.isArchived||existing.isReversed)throw AppError.conflict('Preserve archived and reversed expense history.');
  const context=await expenseContext(tx,input.projectId===undefined?existing.projectId:input.projectId,input.clientId===undefined?existing.clientId:input.clientId);
  await tx.expense.update({where:{id:expenseId},data:{...stored,...context,notes:expenseEvidenceNotes({notes:input.notes,payerName,reimbursementStatus},existing.notes),amount:input.amount===undefined?undefined:new Prisma.Decimal(input.amount),expenseDate:input.expenseDate===undefined?undefined:new Date(input.expenseDate)}});
  await tx.activityLog.create({data:{userId:user.id,action:ActivityAction.EXPENSE_UPDATED,entityType:EntityType.EXPENSE,entityId:expenseId,metadata:{changes:Object.keys(input)}}});
 },{maxWait:10000,timeout:30000});
 return getExpenseById(user,expenseId);
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  "Software",
  "Marketing",
  "Travel",
  "Office",
  "Salary",
  "Equipment",
  "Client Expense",
  "Hosting",
  "Advertising",
  "Freelancer",
  "Intern Stipend",
  "Tools",
  "Other",
];

/**
 * Fetch all expense categories (predefined + custom).
 * Auto-seeds default predefined categories if none exist.
 */
export async function getExpenseCategories() {
  let categories = await prisma.expenseCategory.findMany({
    orderBy: [{ isPredefined: "desc" }, { name: "asc" }],
  });

  if (categories.length === 0) {
    // Seed default categories
    await prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        name,
        isPredefined: true,
      })),
      skipDuplicates: true,
    });

    categories = await prisma.expenseCategory.findMany({
      orderBy: [{ isPredefined: "desc" }, { name: "asc" }],
    });
  }

  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    isPredefined: c.isPredefined,
    createdAt: c.createdAt.toISOString(),
  }));
}

/**
 * Create a new custom expense category (Co-Founder only).
 */
export async function createExpenseCategory(user: AuthUser, name: string) {
  await requireCoFounder(user);

  const cleanName = name.trim();
  if (!cleanName) {
    throw AppError.unprocessableEntity("Category name cannot be empty.");
  }

  const existing = await prisma.expenseCategory.findFirst({
    where: { name: { equals: cleanName, mode: "insensitive" } },
  });

  if (existing) {
    throw AppError.conflict(`Expense category "${existing.name}" already exists.`);
  }

  const newCategory = await prisma.expenseCategory.create({
    data: {
      name: cleanName,
      isPredefined: false,
    },
  });

  return {
    id: newCategory.id,
    name: newCategory.name,
    isPredefined: newCategory.isPredefined,
    createdAt: newCategory.createdAt.toISOString(),
  };
}

/**
 * Archive & reverse an expense record (Co-Founder only; strict no-deletion policy)
 */
export async function deleteExpense(user: AuthUser, expenseId: string, reason = "Expense reversed and archived") {
  const { reverseFinancialRecord } = await import("@/lib/services/archive.service");
  const entry = await reverseFinancialRecord(user, {
    entityType: "EXPENSE",
    entityId: expenseId,
    reason,
  });
  return { success: true, id: expenseId, archived: true, archiveEntryId: entry.id };
}

/**
 * Archive & reverse a payment record cleanly while recalculating balances (Co-Founder only; zero deletion)
 */
export async function deletePayment(user: AuthUser, paymentId: string, reason = "Payment reversed and archived") {
  const { reverseFinancialRecord } = await import("@/lib/services/archive.service");
  const entry = await reverseFinancialRecord(user, {
    entityType: "PAYMENT",
    entityId: paymentId,
    reason,
  });
  return { success: true, id: paymentId, archived: true, archiveEntryId: entry.id };
}



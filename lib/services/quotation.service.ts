import {lockQuotationRevision,assertCurrentQuotationRevision} from './quotation-revision';
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { QuotationFilterOptions, PaginatedQuotationsResponse, QuotationItem } from "@/types/quotation";
import { QuotationStatus, EntityType, ActivityAction, Prisma, ProjectServiceType } from "@prisma/client";
import { z } from "zod";
import { quotationCreateSchema, quotationConversionSchema, quotationClientLinkSchema } from "@/lib/validation/quotation";
import { allocateNextSequence, withSequenceRetry } from "@/lib/db/sequence";
import { activateQuotation, freezeQuotation, workflowActor } from "./project-workflow.service";

/**
 * Generate sequential quotation number: QUO-YYYY-XXXX
 * Atomically allocated using PostgreSQL advisory transaction lock.
 */
export async function generateQuotationNumber(tx?: Prisma.TransactionClient): Promise<string> {
  if (tx) {
    return allocateNextSequence("QUOTATION", tx);
  }
  return prisma.$transaction((t) => allocateNextSequence("QUOTATION", t));
}

/**
 * Format raw Prisma Quotation object into clean QuotationItem interface
 */
function formatQuotation(q: any): QuotationItem {
  return {
    id: q.id,
    quotationNumber: q.quotationNumber,
    revisionNumber:q.revisionNumber,
    parentQuotationId:q.parentQuotationId||null,
    acceptedAt:q.scopeSnapshot?.acceptedAt?.toISOString()||null,
    publishedAt:q.scopeSnapshot?.createdAt?.toISOString()||null,
    convertedProjectId: q.convertedProjectId || null,
    recurringContractId:q.opportunity?.recurringContract?.id||null,
    isRecurring:q.opportunity?.classification==='RECURRING_SERVICE',
    leadId: q.leadId || null,
    lead: q.lead ? { id: q.lead.id, name: q.lead.name, companyName: q.lead.companyName, email: q.lead.email, phone: q.lead.phone } : null,
    clientId: q.clientId || null,
    client: q.client ? { id: q.client.id, name: q.client.name, companyName: q.client.companyName, email: q.client.email, phone: q.client.phone } : null,
    createdById: q.createdById,
    createdBy: {
      id: q.createdBy.id,
      name: q.createdBy.name,
      email: q.createdBy.email,
      avatarUrl: q.createdBy.avatarUrl,
    },
    contactName: q.contactName,
    companyName: q.companyName || null,
    email: q.email || null,
    phone: q.phone || null,
    status: q.status,
    currency: q.currency || "INR",
    discountAmount: q.discountAmount ? Number(q.discountAmount) : 0,
    taxRate: q.taxRate ? Number(q.taxRate) : 0,
    subtotal: q.subtotal ? Number(q.subtotal) : 0,
    totalAmount: q.totalAmount ? Number(q.totalAmount) : 0,
    validUntil: q.validUntil ? q.validUntil.toISOString() : null,
    terms: q.terms || null,
    notes: q.notes || null,
    items: (q.items || []).map((it: any) => ({
      id: it.id,
      description: it.description,
      quantity: it.quantity,
      unitRate: it.unitRate ? Number(it.unitRate) : 0,
      amount: it.amount ? Number(it.amount) : 0,
      order: it.order || 0,
    })),
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
  };
}

/**
 * Fetch paginated quotations with search and filters
 */
export async function getQuotations(
  user: AuthUser,
  options: QuotationFilterOptions
): Promise<PaginatedQuotationsResponse> {
  await requireCoFounder(user);

  const page = options.page || 1;
  const limit = options.limit || 10;
  const skip = (page - 1) * limit;

  const where: Prisma.QuotationWhereInput = { isArchived: false };

  if (options.search) {
    const q = options.search.trim();
    where.OR = [
      { quotationNumber: { contains: q, mode: "insensitive" } },
      { contactName: { contains: q, mode: "insensitive" } },
      { companyName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }

  if (options.status) where.status = options.status;
  if (options.leadId) where.leadId = options.leadId;
  if (options.clientId) where.clientId = options.clientId;
  if (options.view === 'DRAFT') where.status = 'DRAFT';
  if (options.view === 'AWAITING_REPLY') where.status = {in: ['SENT','VIEWED']};
  if (options.view === 'EXPIRING') {where.status={in:['SENT','VIEWED']};where.validUntil={gte:new Date(),lte:new Date(Date.now()+7*86400000)};}

  const [total, rawQuotations] = await Promise.all([
    prisma.quotation.count({ where }),
    prisma.quotation.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        quotationNumber: true,
      revisionNumber:true, parentQuotationId:true, scopeSnapshot:{select:{acceptedAt:true,createdAt:true}},
        convertedProjectId: true,
      opportunity:{select:{classification:true,recurringContract:{select:{id:true}}}},
        leadId: true,
        clientId: true,
        createdById: true,
        contactName: true,
        companyName: true,
        email: true,
        phone: true,
        status: true,
        currency: true,
        discountAmount: true,
        taxRate: true,
        subtotal: true,
        totalAmount: true,
        validUntil: true,
        terms: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
        lead: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
        client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
        createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
        items: {
          orderBy: { order: "asc" },
          select: { id: true, description: true, quantity: true, unitRate: true, amount: true, order: true },
        },
      },
    }),
  ]);

  const quotations = rawQuotations.map(formatQuotation);
  const totalPages = Math.ceil(total / limit) || 1;

  return {
    quotations,
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Fetch quotation by ID
 */
export async function getQuotationById(user: AuthUser, id: string): Promise<QuotationItem> {
  await requireCoFounder(user);
  const quotation = await prisma.quotation.findUnique({
    where: { id },
    select: {
      id: true,
      quotationNumber: true,
      revisionNumber:true, parentQuotationId:true, scopeSnapshot:{select:{acceptedAt:true,createdAt:true}},
      convertedProjectId: true,
      opportunity:{select:{classification:true,recurringContract:{select:{id:true}}}},
      leadId: true,
      clientId: true,
      createdById: true,
      contactName: true,
      companyName: true,
      email: true,
      phone: true,
      status: true,
      currency: true,
      discountAmount: true,
      taxRate: true,
      subtotal: true,
      totalAmount: true,
      validUntil: true,
      terms: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
      lead: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
      client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
      createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
      items: {
        orderBy: { order: "asc" },
        select: { id: true, description: true, quantity: true, unitRate: true, amount: true, order: true },
      },
    },
  });

  if (!quotation) {
    throw AppError.notFound("Quotation not found.");
  }

  return formatQuotation(quotation);
}

/**
 * Create a new Quotation
 * Auto-populates Lead info if leadId is provided.
 */
export async function createQuotation(user: AuthUser, data: any, revisionOf?: string) {
  await requireCoFounder(user);
  if (data.status === QuotationStatus.CONVERTED) throw AppError.unprocessableEntity("Use quotation conversion to create a linked project.");
  data = quotationCreateSchema.parse(data);

  let contactName = data.contactName;
  let companyName = data.companyName;
  let email = data.email;
  let phone = data.phone;

  // Auto-populate from Lead if leadId is provided and contact details not explicitly filled
  if (data.leadId) {
    const lead = await prisma.lead.findUnique({ where: { id: data.leadId } });
    if (lead) {
      if (!contactName) contactName = lead.name;
      if (!companyName) companyName = lead.companyName || undefined;
      if (!email) email = lead.email || undefined;
      if (!phone) phone = lead.phone || undefined;
    }
  }

  if (!contactName) {
    throw AppError.unprocessableEntity("Contact name is required.");
  }

  // Calculate items amounts & subtotal
  const items = data.items || [];
  let subtotal = new Prisma.Decimal(0);

  const itemCreateInputs = items.map((it: any, index: number) => {
    const qty = it.quantity;
    const rate = new Prisma.Decimal(it.unitRate);
    const amount = rate.mul(qty);
    subtotal = subtotal.add(amount);

    return {
      description: it.description,
      quantity: qty,
      unitRate: rate,
      amount,
      order: index,
    };
  });

  const discount = new Prisma.Decimal(data.discountAmount);
  if (subtotal.greaterThan("9999999999.99")) throw AppError.unprocessableEntity("Quotation total exceeds the supported monetary limit.");
  if(discount.gt(subtotal))throw AppError.unprocessableEntity('Discount cannot exceed the quotation subtotal.');
  const taxRate=new Prisma.Decimal(data.taxRate);
  const net=subtotal.sub(discount);
  const totalAmount=net.add(net.mul(taxRate).div(100).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_UP));
  if(totalAmount.gt('9999999999.99'))throw AppError.unprocessableEntity('Quotation total exceeds the supported monetary limit.');

  const newQuotation = await prisma.$transaction(async (tx) => {
    await workflowActor(tx, user.id, true);
    let parentQuotationId:string|undefined;let revisionNumber=1;
    if(revisionOf){
      z.string().uuid().parse(revisionOf);
      const source=await tx.quotation.findFirst({where:{id:revisionOf,isArchived:false}});
      if(!source)throw AppError.notFound('Original quotation unavailable.');
      if(source.clientId&&data.clientId&&source.clientId!==data.clientId)throw AppError.conflict('A revision must retain its original business. Create a separate quotation for another client.');
      if(source.leadId&&data.leadId&&source.leadId!==data.leadId)throw AppError.conflict('A revision must retain its originating lead.');
      data={...data,clientId:data.clientId||source.clientId,leadId:data.leadId||source.leadId};
      parentQuotationId=source.parentQuotationId||source.id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'quotation_revision_'+parentQuotationId}))`;
      const latest=await tx.quotation.aggregate({where:{OR:[{id:parentQuotationId},{parentQuotationId}]},_max:{revisionNumber:true}});
      revisionNumber=(latest._max.revisionNumber||1)+1;
      if(data.status!==QuotationStatus.DRAFT)throw AppError.conflict('Review the revision as a draft before publishing it.');
    }
    const quotationNumber = await allocateNextSequence("QUOTATION", tx);

    const created = await tx.quotation.create({
      data: {
        quotationNumber,
        parentQuotationId,
        revisionNumber,
        leadId: data.leadId || null,
        clientId: data.clientId || null,
        createdById: user.id,
        contactName,
        companyName: companyName || null,
        email: email || null,
        phone: phone || null,
        status: data.status || QuotationStatus.DRAFT,
        currency: data.currency || "INR",
        discountAmount: discount,
        taxRate,
        subtotal,
        totalAmount,
        validUntil: data.validUntil ? new Date(data.validUntil) : null,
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
    if (data.status === QuotationStatus.SENT || data.status === QuotationStatus.ACCEPTED) await freezeQuotation(tx, created.id, data.status === QuotationStatus.ACCEPTED);
    return created;
  },{timeout:20000});

  return getQuotationById(user, newQuotation.id);
}

/**
 * Update Quotation status
 */
export async function updateQuotationStatus(user: AuthUser, id: string, status: QuotationStatus) {
  await requireCoFounder(user);

  if (status === QuotationStatus.CONVERTED) throw AppError.unprocessableEntity("Use quotation conversion to create a linked project.");
  await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    await workflowActor(tx, user.id, true);
    await tx.$queryRaw`SELECT id FROM quotations WHERE id = ${id}::uuid FOR UPDATE`;
    const existing = await tx.quotation.findUnique({ where: { id } });
    if (!existing) throw AppError.notFound("Quotation not found.");
    await lockQuotationRevision(tx,existing);
    if([QuotationStatus.SENT,QuotationStatus.VIEWED,QuotationStatus.ACCEPTED].includes(status as any))await assertCurrentQuotationRevision(tx,existing);
    if (existing.status === QuotationStatus.ACCEPTED && status !== QuotationStatus.ACCEPTED) throw AppError.conflict("Accepted quotations are preserved. Create a revision for changes.");
    if (existing.status === QuotationStatus.SENT && status === QuotationStatus.DRAFT) throw AppError.conflict("Published quotations are preserved. Create a revision for changes.");
    if (existing.convertedProjectId || existing.status === QuotationStatus.CONVERTED) throw AppError.conflict("Converted quotations must retain their project history.");
    await tx.quotation.update({ where: { id }, data: { status } });
    if (status === QuotationStatus.SENT || status === QuotationStatus.ACCEPTED) await freezeQuotation(tx, id, status === QuotationStatus.ACCEPTED);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));

  return getQuotationById(user, id);
}

/** Link an existing CRM client explicitly; conversion does not create client records. */
export async function linkQuotationClient(user: AuthUser, id: string, clientId: string) {
  await requireCoFounder(user);
  quotationClientLinkSchema.parse({ clientId });
  await withSequenceRetry(() => prisma.$transaction(async (tx) => {
    const quotation = await tx.quotation.findUnique({ where: { id } });
    if (!quotation) throw AppError.notFound("Quotation not found.");
    if (quotation.convertedProjectId || quotation.status === QuotationStatus.CONVERTED) throw AppError.conflict("Converted quotations must retain their original client and project history.");
    const client = await tx.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) throw AppError.notFound("CRM client not found.");
    if(quotation.clientId&&quotation.clientId!==clientId&&quotation.status!=='DRAFT')throw AppError.conflict('The published quotation belongs to another client. Create a revision instead of relinking it.');
    await tx.quotation.update({ where: { id }, data: { clientId } });
    await tx.activityLog.create({ data: { userId: user.id, action: ActivityAction.QUOTATION_UPDATED, entityType: EntityType.QUOTATION, entityId: id, metadata: { linkedClientId: clientId } } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  return getQuotationById(user, id);
}

/** Create and persist exactly one planning project from an accepted, client-linked quotation. */
export async function convertQuotationToProjectData(user: AuthUser, id: string, input: { serviceType?: ProjectServiceType; clientId?: string; advancePercent?: number } = {}) {
  await requireCoFounder(user);
  z.string().uuid().parse(id);
  const source=await prisma.quotation.findUnique({where:{id},include:{opportunity:true}});
  if(source?.opportunity?.classification==='RECURRING_SERVICE'){
    if(source.status!=='ACCEPTED')throw AppError.conflict('Accept the recurring quotation before activation.');
    const latest=await prisma.quotation.findFirst({where:{opportunityId:source.opportunityId,status:'ACCEPTED',isArchived:false},orderBy:{revisionNumber:'desc'},select:{id:true}});
    if(latest?.id!==id)throw AppError.conflict('Activate the latest accepted recurring quotation.');
    const {convertOpportunity}=await import('./opportunity.service');
    const result=await convertOpportunity(source.opportunity.id,user.id);
    const contract=result.contract;if(!contract)throw AppError.conflict('The recurring activation requires reconciliation.');
    return {quotationId:id,quotationNumber:source.quotationNumber,clientId:contract.clientId,leadId:source.leadId,projectId:null,projectUrl:`/recurring?contractId=${contract.id}`,projectName:contract.title,contractId:contract.id,contractValue:Number(contract.monthlyAmount),currency:contract.currency,contractType:'RECURRING',notes:contract.notes,serviceType:source.opportunity.serviceType,onboardingId:null,advanceInvoiceId:null};
  }
  const change=await prisma.changeRequest.findFirst({where:{quotationId:id},select:{id:true,projectId:true}});
  if(change){const {approveChangeRequest}=await import('./change-request.service');await approveChangeRequest(change.id,user.id);const project=await prisma.project.findUniqueOrThrow({where:{id:change.projectId}});return {quotationId:id,quotationNumber:'Supplementary quotation',clientId:project.clientId,leadId:null,projectId:project.id,projectUrl:`/projects?projectId=${project.id}`,projectName:project.name,contractValue:Number(project.contractValue||0),currency:project.currency,contractType:project.contractType,notes:project.notes,serviceType:project.serviceType,onboardingId:null,advanceInvoiceId:null}}
  return activateQuotation(user.id, id, quotationConversionSchema.parse(input));
}

/**
 * Archive a Quotation safely without permanent deletion (Co-Founder only)
 */
export async function deleteQuotation(user: AuthUser, id: string, reason = "Quotation archived") {
  await requireCoFounder(user);

  const existing = await prisma.quotation.findUnique({ where: { id } });
  if (!existing) {
    throw AppError.notFound("Quotation not found.");
  }

  if (existing.convertedProjectId || existing.status === QuotationStatus.CONVERTED) {
    throw AppError.conflict("Converted quotations must be preserved with their project history.");
  }

  const { archiveBusinessRecord } = await import("@/lib/services/archive.service");
  const entry = await archiveBusinessRecord(user, {
    entityType: EntityType.QUOTATION,
    entityId: id,
    reason,
  });
  return { success: true, id, archived: true, archiveEntryId: entry.id };
}

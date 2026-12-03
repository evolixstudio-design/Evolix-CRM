import {workflowActor} from './project-workflow.service';
import {clientCreateSchema} from '@/lib/validation/client';
import {normalizePhone} from '@/lib/utils/phone';
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireClientAccess } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { ClientFilterOptions, PaginatedClientsResponse, ClientItem } from "@/types/client";
import { ClientStatus, ActivityAction, EntityType, Prisma } from "@prisma/client";

function calculateClientProgress(tasks: any[]): number {
  if (!tasks || tasks.length === 0) return 0;

  let totalWeight = 0;
  let completedWeight = 0;

  tasks.forEach((t) => {
    totalWeight += 1;
    if (t.status === "COMPLETED") {
      completedWeight += 1;
    } else if (t.status === "IN_PROGRESS" || t.status === "SUBMITTED" || t.status === "ACCEPTED") {
      completedWeight += 0.5;
    }
  });

  return totalWeight > 0 ? Math.round((completedWeight / totalWeight) * 100) : 0;
}

/** Paginate first, then summarize only the visible clients in one authorized database snapshot. */
export async function getClients(user:AuthUser,options:ClientFilterOptions):Promise<PaginatedClientsResponse>{
 if(!user?.isActive)throw AppError.unauthorized('Active authentication required.');
 const page=options.page||1,limit=options.limit||10,skip=(page-1)*limit;
 const founder=user.role==='CO_FOUNDER';
 const filters:Prisma.Sql[]=[Prisma.sql`NOT c."isArchived"`];
 if(!founder)filters.push(Prisma.sql`(c."assignedToId"=${user.id}::uuid OR c."assignedInternId"=${user.id}::uuid
   OR EXISTS(SELECT 1 FROM projects p WHERE p."clientId"=c.id AND (p."ownerId"=${user.id}::uuid OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=${user.id}::uuid)))
   OR EXISTS(SELECT 1 FROM tasks t WHERE t."clientId"=c.id AND (t."assignedToId"=${user.id}::uuid OR t."assignedInternId"=${user.id}::uuid OR t."createdById"=${user.id}::uuid)))`);
 if(options.search){
  const pattern='%'+options.search.trim().replace(/[\\%_]/g,'\\$&')+'%';
  filters.push(Prisma.sql`(c.name ILIKE ${pattern} OR c."companyName" ILIKE ${pattern} OR c.email ILIKE ${pattern} OR c.phone ILIKE ${pattern} OR c.industry ILIKE ${pattern})`);
 }
 if(options.status)filters.push(Prisma.sql`c.status::text=${options.status}`);
 if(options.assignedToId&&founder)filters.push(Prisma.sql`c."assignedToId"=${options.assignedToId}::uuid`);
 const taskScope=founder?Prisma.empty:Prisma.sql`AND (t."assignedToId"=${user.id}::uuid OR t."assignedInternId"=${user.id}::uuid OR t."createdById"=${user.id}::uuid)`;
 const financials=founder?Prisma.sql`, 'financials',jsonb_build_object(
   'totalPayments',(SELECT COALESCE(SUM(amount),0) FROM payments WHERE "clientId"=c.id AND NOT "isArchived" AND NOT "isReversed" AND status IN ('PAID','PARTIAL')),
   'totalExpenses',(SELECT COALESCE(SUM(amount),0) FROM expenses WHERE "clientId"=c.id AND NOT "isArchived" AND NOT "isReversed"))`:Prisma.empty;
 const [{total,clients}]=await prisma.$queryRaw<{total:number;clients:ClientItem[]}[]>(Prisma.sql`
 WITH filtered AS (SELECT c.* FROM clients c WHERE ${Prisma.join(filters,' AND ')}),
 visible AS (SELECT * FROM filtered ORDER BY "createdAt" DESC,id LIMIT ${limit} OFFSET ${skip})
 SELECT (SELECT COUNT(*)::integer FROM filtered) total,
 (SELECT COALESCE(jsonb_agg(item ORDER BY "createdAt" DESC,id),'[]'::jsonb) FROM (
   SELECT c.id,c."createdAt",jsonb_build_object(
     'openRequestCount',CASE WHEN ${founder} THEN (SELECT COUNT(*) FROM opportunities req WHERE req."clientId"=c.id AND NOT req."isArchived" AND req.status::text IN ('NEW','REQUIREMENTS','QUOTATION_REQUIRED','QUOTATION_SENT','NEGOTIATION','APPROVED')) ELSE NULL END,
     'id',c.id,'name',c.name,'companyName',c."companyName",'email',c.email,'phone',c.phone,'whatsapp',c.whatsapp,
     'address',c.address,'website',c.website,'industry',c.industry,'status',c.status,'source',c.source,
     'assignedToId',c."assignedToId",'assignedInternId',c."assignedInternId",'convertedFromLeadId',c."convertedFromLeadId",'notes',c.notes,
     'createdAt',c."createdAt" AT TIME ZONE 'UTC','updatedAt',c."updatedAt" AT TIME ZONE 'UTC',
     'assignedTo',CASE WHEN owner.id IS NULL THEN NULL ELSE jsonb_build_object('id',owner.id,'name',owner.name,'email',owner.email,'avatarUrl',owner."avatarUrl") END,
     'assignedIntern',CASE WHEN staff.id IS NULL THEN NULL ELSE jsonb_build_object('id',staff.id,'name',staff.name,'email',staff.email,'avatarUrl',staff."avatarUrl") END,
     'onboarding',CASE WHEN o.id IS NULL THEN NULL ELSE jsonb_build_object('id',o.id,'clientId',c.id,'status',o.status,'notes',o.notes,
       'startDate',o."startDate" AT TIME ZONE 'UTC','completedAt',o."completedAt" AT TIME ZONE 'UTC','createdAt',c."createdAt" AT TIME ZONE 'UTC','updatedAt',c."updatedAt" AT TIME ZONE 'UTC') END,
     'progressPercentage',(SELECT ROUND(COALESCE(AVG(CASE WHEN t.status='COMPLETED' THEN 1 WHEN t.status IN ('IN_PROGRESS','SUBMITTED','ACCEPTED') THEN 0.5 ELSE 0 END),0)*100)
       FROM tasks t WHERE t."clientId"=c.id AND NOT t."isArchived" AND t.status!='CANCELLED' ${taskScope})
     ${financials}) item
   FROM visible c LEFT JOIN users owner ON owner.id=c."assignedToId" LEFT JOIN users staff ON staff.id=c."assignedInternId" LEFT JOIN onboardings o ON o."clientId"=c.id
 ) rows) clients`);
 return {clients:clients.map(c=>({...c,createdAt:new Date(c.createdAt).toISOString(),updatedAt:new Date(c.updatedAt).toISOString(),onboarding:c.onboarding?{...c.onboarding,createdAt:new Date(c.onboarding.createdAt).toISOString(),updatedAt:new Date(c.onboarding.updatedAt).toISOString(),startDate:c.onboarding.startDate?new Date(c.onboarding.startDate).toISOString():null,completedAt:c.onboarding.completedAt?new Date(c.onboarding.completedAt).toISOString():null}:null})),total,page,limit,totalPages:Math.ceil(total/limit)||1};
}


/**
 * Fetch detailed client profile by ID with strict access control and financial masking
 */
export async function getClientById(user: AuthUser, clientId: string): Promise<ClientItem> {
  await requireClientAccess(user.id, clientId, user.role);

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
      companyName: true,
      email: true,
      phone: true,
      whatsapp: true,
      address: true,
      website: true,
      industry: true,
      status: true,
      source: true,
      assignedToId: true,
      convertedFromLeadId: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
      assignedTo: {
        select: { id: true, name: true, email: true, avatarUrl: true },
      },
      assignedInternId: true,
      assignedIntern: {
        select: { id: true, name: true, email: true, avatarUrl: true },
      },
      onboarding: {
        select: {
          id: true,
          status: true,
          startDate: true,
          completedAt: true,
          notes: true,
        },
      },
      projects: {
        where:
          user.role !== "CO_FOUNDER"
            ? {
                OR: [
                  { ownerId: user.id },
                  { members: { some: { userId: user.id } } },
                ],
              }
            : undefined,
        select: {
          id: true,
          name: true,
          serviceType: true,
          status: true,
          deadline: true,
        },
      },
      tasks: {
        where: {isArchived:false,status:{not:"CANCELLED"},...(user.role !== "CO_FOUNDER" ? { OR: [{ assignedToId: user.id }, { assignedInternId: user.id }, { createdById: user.id }] } : {})},
        select: {
          id: true,
          title: true,
          status: true,
          dueDate: true,
          assignedTo: {
            select: { id: true, name: true, email: true, avatarUrl: true },
          },
          subtasks: {
            select: { id: true, title: true, isCompleted: true },
          },
        },
      },
      ...(user.role === "CO_FOUNDER"
        ? {
            payments: {
              where: { status: {in:["PAID","PARTIAL"]}, isArchived:false,isReversed:false },
              select: { amount: true },
            },
            expenses: {
              where:{isArchived:false,isReversed:false},
              select: { amount: true },
            },
          }
        : {}),
    },
  });

  if (!client) {
    throw AppError.notFound("Client not found.");
  }

  let financials: { totalPayments: number; totalExpenses: number } | undefined = undefined;

  if (user.role === "CO_FOUNDER") {
    const totalPayments = (client.payments || []).reduce(
      (sum: Prisma.Decimal, p: any) => sum.plus(p.amount),
      new Prisma.Decimal(0)
    );
    const totalExpenses = (client.expenses || []).reduce(
      (sum: Prisma.Decimal, e: any) => sum.plus(e.amount),
      new Prisma.Decimal(0)
    );
    financials = { totalPayments:totalPayments.toNumber(), totalExpenses:totalExpenses.toNumber() };
  }

  return {
    id: client.id,
    name: client.name,
    companyName: client.companyName,
    email: client.email,
    phone: client.phone,
    whatsapp: client.whatsapp,
    address: client.address,
    website: client.website,
    industry: client.industry,
    status: client.status,
    source: client.source,
    assignedToId: client.assignedToId,
    assignedTo: client.assignedTo,
    assignedInternId: client.assignedInternId,
    assignedIntern: client.assignedIntern,
    convertedFromLeadId: client.convertedFromLeadId,
    notes: client.notes,
    createdAt: client.createdAt.toISOString(),
    updatedAt: client.updatedAt.toISOString(),
    onboarding: client.onboarding
      ? {
          ...client.onboarding,
          clientId: client.id,
          startDate: client.onboarding.startDate ? client.onboarding.startDate.toISOString() : null,
          completedAt: client.onboarding.completedAt ? client.onboarding.completedAt.toISOString() : null,
          createdAt: client.createdAt.toISOString(),
          updatedAt: client.updatedAt.toISOString(),
        }
      : null,
    projects: client.projects.map((p) => ({
      ...p,
      deadline: p.deadline ? p.deadline.toISOString() : null,
    })),
    tasks: client.tasks.map((t) => ({
      ...t,
      dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    })),
    progressPercentage: calculateClientProgress(client.tasks || []),
    financials,
  };
}

/**
 * Create a new Client and automatically initialize associated Onboarding record
 */
async function resolveBusinessContact(tx:Prisma.TransactionClient,data:{contactId?:string|null;newContactName?:string;email?:string|null;phone?:string|null}){
 if(data.contactId){const contact=await tx.contact.findUnique({where:{id:data.contactId},select:{id:true}});if(!contact)throw AppError.notFound('Selected contact is unavailable.');return contact.id;}
 if(!data.newContactName)return null;
 const contact=await tx.contact.create({data:{name:data.newContactName,email:data.email||null,normalizedEmail:data.email?.trim().toLowerCase()||null,phone:data.phone||null,normalizedPhone:data.phone?normalizePhone(data.phone).e164:null}});return contact.id;
}

export async function createClient(user: AuthUser, data: any) {
  data=clientCreateSchema.parse(data);
  if (user.role !== "CO_FOUNDER") {
    throw AppError.forbidden("Only Co-Founders can create new client accounts.");
  }

  const client=await prisma.$transaction(async tx=>{await workflowActor(tx,user.id,true);const contactId=await resolveBusinessContact(tx,data);
  const client = await tx.client.create({
    data: {
      name: data.name,...(contactId?{contactLinks:{create:{contactId,isPrimary:true}}}:{}),
      companyName: data.companyName || null,
      email: data.email || null,
      phone: data.phone || null,
      whatsapp: data.whatsapp || null,
      address: data.address || null,
      website: data.website || null,
      industry: data.industry || null,
      status: data.status || ClientStatus.ONBOARDING,
      source: data.source || null,
      assignedToId: data.assignedToId || null,
      assignedInternId: data.assignedInternId || null,
      notes: data.notes || null,
      onboarding: {
        create: {
          status: "NOT_STARTED",
          startDate: new Date(),
        },
      },
    },
    select: { id: true },
  });

  await tx.activityLog.create({
    data: {
      userId: user.id,
      action: ActivityAction.CLIENT_CREATED,
      entityType: EntityType.CLIENT,
      entityId: client.id,
      metadata: { name: data.name, companyName: data.companyName },
    },
  });

 return client;});

  return getClientById(user, client.id);
}

/**
 * Update client details
 */
export async function updateClient(user: AuthUser, clientId: string, data: any) {
  await requireClientAccess(user.id, clientId, user.role);

  const existingClient = await prisma.client.findUnique({ where: { id: clientId } });
  if (!existingClient) {
    throw AppError.notFound("Client not found.");
  }

  const updatePayload: Prisma.ClientUpdateInput = {};

  if (data.name !== undefined) updatePayload.name = data.name;
  if (data.companyName !== undefined) updatePayload.companyName = data.companyName;
  if (data.email !== undefined) updatePayload.email = data.email;
  if (data.phone !== undefined) updatePayload.phone = data.phone;
  if (data.whatsapp !== undefined) updatePayload.whatsapp = data.whatsapp;
  if (data.address !== undefined) updatePayload.address = data.address;
  if (data.website !== undefined) updatePayload.website = data.website;
  if (data.industry !== undefined) updatePayload.industry = data.industry;
  if (data.status !== undefined) updatePayload.status = data.status;
  if (data.source !== undefined) updatePayload.source = data.source;
  if (data.notes !== undefined) updatePayload.notes = data.notes;
  if (data.assignedToId !== undefined && user.role === "CO_FOUNDER") {
    updatePayload.assignedTo = data.assignedToId
      ? { connect: { id: data.assignedToId } }
      : { disconnect: true };
  }
  if (data.assignedInternId !== undefined && user.role === "CO_FOUNDER") {
    updatePayload.assignedIntern = data.assignedInternId
      ? { connect: { id: data.assignedInternId } }
      : { disconnect: true };
  }

  await prisma.$transaction(async tx=>{
   await workflowActor(tx,user.id);
   if(data.contactId||data.newContactName)await workflowActor(tx,user.id,true);
  await tx.client.update({
    where: { id: clientId },
    data: updatePayload,
  });

   const contactId=await resolveBusinessContact(tx,data);
   if(contactId){await tx.clientBusinessContact.updateMany({where:{clientId},data:{isPrimary:false}});await tx.clientBusinessContact.upsert({where:{clientId_contactId:{clientId,contactId}},create:{clientId,contactId,isPrimary:true},update:{isPrimary:true}});}
  });

  return getClientById(user, clientId);
}

/**
 * Archive a client record safely without permanent deletion (Co-Founder only)
 */
export async function deleteClient(user: AuthUser, clientId: string, reason = "Client archived") {
  if (user.role !== "CO_FOUNDER") {
    throw AppError.forbidden("Only Co-Founders can archive client accounts.");
  }
  const { archiveBusinessRecord } = await import("@/lib/services/archive.service");
  const entry = await archiveBusinessRecord(user, {
    entityType: EntityType.CLIENT,
    entityId: clientId,
    reason,
  });
  return { success: true, id: clientId, archived: true, archiveEntryId: entry.id };
}

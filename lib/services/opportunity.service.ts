import {lockQuotationRevision,assertCurrentQuotationRevision} from './quotation-revision';
import {workflowActor,activateQuotation,lockProjectWorkflow,freezeQuotation} from "./project-workflow.service";
import {z} from "zod";
import {opportunityCreateSchema,opportunityClassificationSchema} from '@/lib/validation/opportunity';
import {checklistSchema} from '@/lib/workflows/project-readiness';
import {recurringPeriods} from '@/lib/workflows/recurring-periods';
import {AppError} from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  OpportunityClassification,
  OpportunityStatus,
  ProjectServiceType,
  ChangeRequestStatus,
  SupportTicketCoverage,
  SupportTicketStatus,
  QuotationStatus,
  ProjectStatus,
  OnboardingStatus,
  InvoiceStatus,
  ActivityAction,
  EntityType,
  Prisma,
} from "@prisma/client";
import { allocateNextSequence } from "@/lib/db/sequence";

/**
 * Generate sequential opportunity number: OPP-YYYY-XXXX
 * Atomically allocated using PostgreSQL advisory transaction lock.
 */
export async function generateOpportunityNumber(tx?: Prisma.TransactionClient): Promise<string> {
  if (tx) {
    return allocateNextSequence("OPPORTUNITY", tx);
  }
  return prisma.$transaction((t) => allocateNextSequence("OPPORTUNITY", t));
}

export interface CreateOpportunityInput {
  clientId: string;
  relatedProjectId?: string;
  title: string;
  description?: string;
  serviceType?: ProjectServiceType;
  classification?: OpportunityClassification;
  estimatedValue?: number;
  estimatedDays?: number;
  assignedToId?: string;
  nextAction?: string;
  nextActionAt?: Date;
}

export async function createOpportunity(input: CreateOpportunityInput, userId: string) {
  input=opportunityCreateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    await workflowActor(tx,userId,true);
    if(input.relatedProjectId){const p=await tx.project.findUnique({where:{id:input.relatedProjectId}});if(!p||p.clientId!==input.clientId)throw AppError.badRequest("Choose a project belonging to this business.");}
    const opportunityNumber = await allocateNextSequence("OPPORTUNITY", tx);

    const opp = await tx.opportunity.create({
      data: {
        opportunityNumber,
        clientId: input.clientId,
        relatedProjectId: input.relatedProjectId,
        title: input.title,
        description: input.description,
        serviceType: input.serviceType || ProjectServiceType.OTHER,
        classification: input.classification,
        status: OpportunityStatus.NEW,
        estimatedValue: input.estimatedValue !== undefined ? new Prisma.Decimal(input.estimatedValue) : null,
        estimatedDays: input.estimatedDays,
        assignedToId: input.assignedToId,
        createdById: userId,
        nextAction: input.nextAction,
        nextActionAt: input.nextActionAt,
      },
      include: {
        client: true,
        relatedProject: true,
        assignedTo: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    await tx.activityLog.create({
      data: {
        userId,
        action: ActivityAction.OPPORTUNITY_CREATED,
        entityType: EntityType.OPPORTUNITY,
        entityId: opp.id,
        metadata: {
          opportunityNumber: opp.opportunityNumber,
          title: opp.title,
          clientId: opp.clientId,
        },
      },
    });

    return opp;
  });
}

export interface ClassifyOpportunityOptions {
  classification: OpportunityClassification;
  additionalAmount?: number;
  additionalDays?: number;
  reason?: string;
  coverage?: SupportTicketCoverage;
  monthlyAmount?: number;
  billingFrequency?: string;
  durationMonths?: number;
}

export async function classifyOpportunity(
  opportunityId: string,
  options: ClassifyOpportunityOptions,
  userId: string
) {
  options=opportunityClassificationSchema.parse(options);
  const opp = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
    include: { client: true, lead: true, relatedProject: true },
  });

  if (!opp) {
    throw new Error("Opportunity not found");
  }

  const contactName = opp.client?.name || opp.lead?.name || opp.businessLabel || opp.title;
  const contactCompany = opp.client?.companyName ?? opp.lead?.companyName ?? undefined;
  const contactEmail = opp.client?.email ?? opp.lead?.email ?? undefined;
  const contactPhone = opp.client?.phone ?? opp.lead?.phone ?? undefined;

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,userId,true);
    await tx.$queryRaw`SELECT id FROM opportunities WHERE id=${opportunityId}::uuid FOR UPDATE`;
    const fresh=await tx.opportunity.findUniqueOrThrow({where:{id:opportunityId}});
    if(fresh.status!=='NEW'&&fresh.classification)throw AppError.conflict('This request has already been classified. Open its linked work.');
    if(opp.relatedProjectId){await lockProjectWorkflow(tx,opp.relatedProjectId);const p=await tx.project.findUnique({where:{id:opp.relatedProjectId}});if(!p||p.clientId!==opp.clientId)throw AppError.conflict('Request business and project do not match.');}
    switch (options.classification) {
      case OpportunityClassification.INCLUDED_SCOPE: {
        if (!opp.relatedProjectId || !opp.clientId) {
          throw new Error("Related project and client are required for Included Scope classification.");
        }
        const project=await tx.project.findUniqueOrThrow({where:{id:opp.relatedProjectId}});
        if(project.status==='CANCELLED')throw AppError.conflict('Use a new project for a cancelled engagement.');
        const workflow=await tx.projectOnboarding.findUnique({where:{projectId:project.id}});
        if(project.status==='COMPLETED'&&!workflow)throw AppError.conflict('Reconcile this legacy project before reopening included work.');

        // Increment project revisions used
        await tx.project.update({
          where: { id: opp.relatedProjectId },
          data: {
            freeRevisionsUsed: { increment: 1 },
            ...(project.status==='COMPLETED'?{status:'IN_PROGRESS',completedAt:null}:{}),
          },
        });
        if(workflow)await tx.projectOnboarding.update({where:{id:workflow.id},data:{deliveryApprovedAt:null,deliveryApprovedById:null,handoverChecklist:checklistSchema.parse(workflow.handoverChecklist).map(item=>({...item,done:false}))}});
        const phase=await tx.projectPhase.create({data:{projectId:project.id,name:`Included revision: ${opp.title}`,order:await tx.projectPhase.count({where:{projectId:project.id}})}});

        // Create revision task in current project
        const task = await tx.task.create({
          data: {
            projectId: opp.relatedProjectId,
            clientId: opp.clientId,
            phaseId:phase.id,
            title: `[Included Scope] ${opp.title}`,
            description: opp.description || "Included revision work requested by client.",
            status: "ASSIGNED",
            createdById: userId,
            assignedToId: opp.assignedToId || userId,
          },
        });

        const updated = await tx.opportunity.update({
          where: { id: opportunityId },
          data: {
            classification: OpportunityClassification.INCLUDED_SCOPE,
            status: OpportunityStatus.CONVERTED,
            convertedAt: new Date(),
            nextAction: "Execute included revision task",
          },
          include: { client: true, relatedProject: true },
        });

        await tx.activityLog.create({
          data: {
            userId,
            action: ActivityAction.OPPORTUNITY_CLASSIFIED,
            entityType: EntityType.OPPORTUNITY,
            entityId: opp.id,
            metadata: {
              classification: "INCLUDED_SCOPE",
              taskId: task.id,
              projectId: opp.relatedProjectId,
            },
          },
        });

        return { opportunity: updated, task, createdType: "TASK" };
      }

      case OpportunityClassification.CHANGE_REQUEST: {
        if (!opp.relatedProjectId) {
          throw new Error("Related project is required for Change Request classification.");
        }

        const changeRequestNumber = await allocateNextSequence("CHANGE_REQUEST", tx);
        const quotationNumber = await allocateNextSequence("QUOTATION", tx);

        const addAmount = options.additionalAmount || Number(opp.estimatedValue || 0);
        const addDays = options.additionalDays || opp.estimatedDays || 0;

        const quotation = await tx.quotation.create({
          data: {
            quotationNumber,
            clientId: opp.clientId ?? undefined,
            leadId: opp.leadId ?? undefined,
            opportunityId: opp.id,
            contactName,
            companyName: contactCompany,
            email: contactEmail,
            phone: contactPhone,
            subtotal: new Prisma.Decimal(addAmount),
            totalAmount: new Prisma.Decimal(addAmount),
            status: QuotationStatus.DRAFT,
            createdById: userId,
            notes: JSON.stringify({
              isChangeRequest: true,
              changeRequestNumber,
              relatedProjectId: opp.relatedProjectId,
              additionalWorkingDays: addDays,
              serviceTitle: `CHANGE REQUEST — ${opp.title.toUpperCase()}`,
              packageName: `Supplementary Scope (${opp.relatedProject?.name || "Project"})`,
              deliverablesSummary: opp.description || "Additional change request deliverables",
            }),
            items: {
              create: [
                {
                  description: opp.title,
                  quantity: 1,
                  unitRate: new Prisma.Decimal(addAmount),
                  amount: new Prisma.Decimal(addAmount),
                  order: 0,
                },
              ],
            },
          },
        });

        const changeRequest = await tx.changeRequest.create({
          data: {
            changeRequestNumber,
            projectId: opp.relatedProjectId,
            opportunityId: opp.id,
            title: opp.title,
            description: opp.description,
            reason: options.reason || "Client requested additional project scope.",
            additionalAmount: new Prisma.Decimal(addAmount),
            additionalWorkingDays: addDays,
            status: ChangeRequestStatus.QUOTED,
            quotationId: quotation.id,
          },
        });

        const updated = await tx.opportunity.update({
          where: { id: opportunityId },
          data: {
            classification: OpportunityClassification.CHANGE_REQUEST,
            status: OpportunityStatus.QUOTATION_SENT,
            estimatedValue: new Prisma.Decimal(addAmount),
            estimatedDays: addDays,
            nextAction: `Await client approval on supplementary quotation ${quotation.quotationNumber}`,
          },
          include: { client: true, relatedProject: true, changeRequest: true },
        });

        await tx.activityLog.create({
          data: {
            userId,
            action: ActivityAction.CHANGE_REQUEST_CREATED,
            entityType: EntityType.CHANGE_REQUEST,
            entityId: changeRequest.id,
            metadata: {
              changeRequestNumber,
              quotationNumber: quotation.quotationNumber,
              additionalAmount: addAmount,
              additionalDays: addDays,
            },
          },
        });

        return { opportunity: updated, changeRequest, quotation, createdType: "CHANGE_REQUEST" };
      }

      case OpportunityClassification.NEW_PROJECT: {
        const quotationNumber = await allocateNextSequence("QUOTATION", tx);
        const estValue = options.additionalAmount || Number(opp.estimatedValue || 0);

        const quotation = await tx.quotation.create({
          data: {
            quotationNumber,
            clientId: opp.clientId ?? undefined,
            leadId: opp.leadId ?? undefined,
            opportunityId: opp.id,
            contactName,
            companyName: contactCompany,
            email: contactEmail,
            phone: contactPhone,
            subtotal: new Prisma.Decimal(estValue),
            totalAmount: new Prisma.Decimal(estValue),
            status: QuotationStatus.DRAFT,
            createdById: userId,
            notes: JSON.stringify({
              isNewProject: true,
              serviceTitle: `${opp.serviceType.replace(/_/g, " ")} QUOTATION`,
              packageName: opp.title,
              deliverablesSummary: opp.description || "New project deliverables",
            }),
            items: {
              create: [
                {
                  description: opp.title,
                  quantity: 1,
                  unitRate: new Prisma.Decimal(estValue),
                  amount: new Prisma.Decimal(estValue),
                  order: 0,
                },
              ],
            },
          },
        });

        const updated = await tx.opportunity.update({
          where: { id: opportunityId },
          data: {
            classification: OpportunityClassification.NEW_PROJECT,
            status: OpportunityStatus.QUOTATION_SENT,
            estimatedValue: new Prisma.Decimal(estValue),
            nextAction: `Present new project quotation ${quotation.quotationNumber} to client`,
          },
          include: { client: true, quotations: true },
        });

        return { opportunity: updated, quotation, createdType: "NEW_PROJECT_QUOTATION" };
      }

      case OpportunityClassification.RECURRING_SERVICE: {
        const quotationNumber = await allocateNextSequence("QUOTATION", tx);
        const terms=z.object({monthlyAmount:z.number().positive().max(999999999),billingFrequency:z.enum(['MONTHLY','QUARTERLY','ANNUALLY']),durationMonths:z.number().int().min(1).max(120)}).parse({monthlyAmount:options.monthlyAmount??Number(opp.estimatedValue||0),billingFrequency:options.billingFrequency||'MONTHLY',durationMonths:options.durationMonths??12});
        const monthlyAmt = terms.monthlyAmount;

        const quotation = await tx.quotation.create({
          data: {
            quotationNumber,
            clientId: opp.clientId ?? undefined,
            leadId: opp.leadId ?? undefined,
            opportunityId: opp.id,
            contactName,
            companyName: contactCompany,
            email: contactEmail,
            phone: contactPhone,
            subtotal: new Prisma.Decimal(monthlyAmt),
            totalAmount: new Prisma.Decimal(monthlyAmt),
            terms: `Monthly retainer: ${new Prisma.Decimal(monthlyAmt).toFixed(2)} INR. Billing frequency: ${terms.billingFrequency}. Contract duration: ${terms.durationMonths} months. Each billing period charges the monthly retainer multiplied by the months in that period. Invoices and payments remain subject to review.`,
            status: QuotationStatus.DRAFT,
            createdById: userId,
            notes: JSON.stringify({
              isRecurring: true,
              monthlyAmount: monthlyAmt,
              billingFrequency: terms.billingFrequency,
              durationMonths: terms.durationMonths,
              serviceTitle: `RECURRING SERVICE — ${opp.title.toUpperCase()}`,
              packageName: `Retainer (${options.billingFrequency || "MONTHLY"})`,
            }),
            items: {
              create: [
                {
                  description: `${opp.title} (Monthly Retainer)`,
                  quantity: 1,
                  unitRate: new Prisma.Decimal(monthlyAmt),
                  amount: new Prisma.Decimal(monthlyAmt),
                  order: 0,
                },
              ],
            },
          },
        });

        const updated = await tx.opportunity.update({
          where: { id: opportunityId },
          data: {
            classification: OpportunityClassification.RECURRING_SERVICE,
            status: OpportunityStatus.QUOTATION_SENT,
            estimatedValue: new Prisma.Decimal(monthlyAmt),
            nextAction: `Confirm retainer agreement for ${quotation.quotationNumber}`,
          },
          include: { client: true },
        });

        return { opportunity: updated, quotation, createdType: "RECURRING_SERVICE_QUOTATION" };
      }

      case OpportunityClassification.SUPPORT_REQUEST: {
        if (!opp.clientId) {
          throw new Error("A converted client record is required to open a support ticket.");
        }
        const ticketNumber = await allocateNextSequence("SUPPORT_TICKET", tx);

        const coverage = options.coverage || SupportTicketCoverage.WARRANTY;
        const amount = coverage === SupportTicketCoverage.CHARGEABLE ? (options.additionalAmount || 0) : 0;
        const initialStatus = coverage === SupportTicketCoverage.CHARGEABLE ? SupportTicketStatus.APPROVAL_REQUIRED : SupportTicketStatus.OPEN;

        const ticket = await tx.supportTicket.create({
          data: {
            ticketNumber,
            clientId: opp.clientId,
            projectId: opp.relatedProjectId,
            opportunityId: opp.id,
            title: opp.title,
            description: opp.description,
            coverage,
            status: initialStatus,
            amount: new Prisma.Decimal(amount),
            assignedToId: opp.assignedToId || userId,
            createdById: userId,
          },
        });

        const updated = await tx.opportunity.update({
          where: { id: opportunityId },
          data: {
            classification: OpportunityClassification.SUPPORT_REQUEST,
            status: coverage === SupportTicketCoverage.CHARGEABLE ? OpportunityStatus.REQUIREMENTS : OpportunityStatus.APPROVED,
            nextAction: coverage === SupportTicketCoverage.CHARGEABLE ? "Obtain client approval for chargeable ticket" : "Resolve support ticket",
          },
          include: { client: true, supportTicket: true },
        });

        await tx.activityLog.create({
          data: {
            userId,
            action: ActivityAction.TICKET_CREATED,
            entityType: EntityType.SUPPORT_TICKET,
            entityId: ticket.id,
            metadata: {
              ticketNumber,
              coverage,
              status: initialStatus,
            },
          },
        });

        return { opportunity: updated, ticket, createdType: "SUPPORT_TICKET" };
      }

      default:
        throw new Error(`Unsupported classification: ${options.classification}`);
    }
  });
}

export interface ConvertOpportunityResult {
  success: boolean;
  message?: string;
  alreadyConverted?: boolean;
  project?: any;
  invoice?: any;
  contract?: any;
  createdType?: string;
}

export async function convertOpportunity(
  opportunityId: string,
  userId: string
): Promise<ConvertOpportunityResult> {
  const opp = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
    include: {
      client: true,
      quotations: { where: { status: QuotationStatus.ACCEPTED } },
    },
  });

  if (!opp) {
    throw new Error("Opportunity not found");
  }

  if(opp.classification===OpportunityClassification.NEW_PROJECT){
    const quote=await prisma.quotation.findFirst({where:{opportunityId,status:{in:['ACCEPTED','CONVERTED']},isArchived:false},orderBy:{createdAt:'desc'}});
    if(!quote)throw AppError.conflict('Accept the project quotation before conversion.');
    const result=await activateQuotation(userId,quote.id,{serviceType:opp.serviceType,clientId:opp.clientId||undefined});
    await prisma.opportunity.update({where:{id:opp.id},data:{status:'CONVERTED',convertedAt:opp.convertedAt||new Date(),relatedProjectId:result.projectId}});
    return {success:true,project:{id:result.projectId,name:result.projectName},invoice:result.advanceInvoiceId?{id:result.advanceInvoiceId}:null,createdType:'NEW_PROJECT'};
  }
  // Idempotency: if already converted, return existing state
  if (opp.status === OpportunityStatus.CONVERTED && opp.convertedAt) {
    const contract=await prisma.recurringContract.findUnique({where:{sourceOpportunityId:opportunityId}});
    return { success: true, message: "Opportunity was already converted.", alreadyConverted: true, ...(contract?{contract}: {}) };
  }

  return await prisma.$transaction(async (tx) => {
    await workflowActor(tx,userId,true);
    await tx.$queryRaw`SELECT id FROM opportunities WHERE id=${opportunityId}::uuid FOR UPDATE`;
    const fresh=await tx.opportunity.findUniqueOrThrow({where:{id:opportunityId}});
    if(fresh.status==='CONVERTED')return {success:true,alreadyConverted:true,contract:await tx.recurringContract.findUnique({where:{sourceOpportunityId:opportunityId}})};
    if (opp.classification === OpportunityClassification.RECURRING_SERVICE) {
      const accepted=await tx.quotation.findFirst({where:{opportunityId,status:'ACCEPTED',isArchived:false},orderBy:{revisionNumber:'desc'}});
      if(!accepted)throw AppError.conflict('Accept the retainer quotation before activating recurring work.');
      await lockQuotationRevision(tx,accepted);await assertCurrentQuotationRevision(tx,accepted);
      if (!opp.clientId) {
        throw new Error("Convert the parent lead to a Client before creating an active recurring contract.");
      }
      if(accepted.clientId!==opp.clientId)throw AppError.conflict('The accepted quotation belongs to a different business.');
      const terms=z.object({isRecurring:z.literal(true),billingFrequency:z.enum(['MONTHLY','QUARTERLY','ANNUALLY']),durationMonths:z.number().int().min(1).max(120)}).passthrough().parse(JSON.parse(accepted.notes||'{}'));
      await freezeQuotation(tx,accepted.id,true);
      const monthlyAmount = accepted.totalAmount;
      if(monthlyAmount.lte(0))throw AppError.conflict('Approve a positive monthly retainer amount.');
      const startDate = new Date();
      const {endDate,periods}=recurringPeriods(startDate,terms.durationMonths,terms.billingFrequency,monthlyAmount);

      const contract = await tx.recurringContract.create({
        data: {
          clientId: opp.clientId,
          title: opp.title,
            sourceOpportunityId:opportunityId,
            projectId:opp.relatedProjectId,
            monthlyAmount,
            currency:accepted.currency,
          startDate,
          endDate,
            durationMonths: terms.durationMonths,
            billingFrequency: terms.billingFrequency,
            notes:JSON.stringify({acceptedQuotationId:accepted.id}),
            billingPeriods:{create:periods},
          status: "ACTIVE",
          createdById: userId,
        },
      });

      await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          status: OpportunityStatus.CONVERTED,
          convertedAt: new Date(),
        },
      });

      return { success: true, contract, createdType: "RECURRING_SERVICE" };
    }

    // Default status update
    await tx.opportunity.update({
      where: { id: opportunityId },
      data: {
        status: OpportunityStatus.CONVERTED,
        convertedAt: new Date(),
      },
    });

    return { success: true };
  });
}

export async function listOpportunities(params?: {
  clientId?: string;
  status?: OpportunityStatus;
  classification?: OpportunityClassification;
  assignedToId?: string;
  search?: string;
}) {
  const where: Prisma.OpportunityWhereInput = {};

  if (params?.clientId) where.clientId = params.clientId;
  if (params?.status) where.status = params.status;
  if (params?.classification) where.classification = params.classification;
  if (params?.assignedToId) where.assignedToId = params.assignedToId;

  if (params?.search) {
    where.OR = [
      { title: { contains: params.search, mode: "insensitive" } },
      { opportunityNumber: { contains: params.search, mode: "insensitive" } },
      { description: { contains: params.search, mode: "insensitive" } },
    ];
  }

  return prisma.opportunity.findMany({
    where,
    include: {
      client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
      relatedProject: { select: { id: true, name: true, contractValue: true, status: true } },
      assignedTo: { select: { id: true, name: true, email: true, role: true } },
      changeRequest: true,
      supportTicket: true,
      quotations: { select: { id: true, quotationNumber: true, status: true, totalAmount: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getOpportunityById(id: string) {
  return prisma.opportunity.findUnique({
    where: { id },
    include: {
      client: true,
      relatedProject: {
        include: {
          phases: true,
          changeRequests: true,
        },
      },
      assignedTo: { select: { id: true, name: true, email: true, role: true } },
      changeRequest: {
        include: {
          quotation: true,
          invoice: true,
        },
      },
      supportTicket: true,
      quotations: true,
      communications: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

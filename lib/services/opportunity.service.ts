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
  return prisma.$transaction(async (tx) => {
    const opportunityNumber = await allocateNextSequence("OPPORTUNITY", tx);

    const opp = await tx.opportunity.create({
      data: {
        opportunityNumber,
        clientId: input.clientId,
        relatedProjectId: input.relatedProjectId,
        title: input.title,
        description: input.description,
        serviceType: input.serviceType || ProjectServiceType.WEBSITE,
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
    switch (options.classification) {
      case OpportunityClassification.INCLUDED_SCOPE: {
        if (!opp.relatedProjectId || !opp.clientId) {
          throw new Error("Related project and client are required for Included Scope classification.");
        }

        // Increment project revisions used
        await tx.project.update({
          where: { id: opp.relatedProjectId },
          data: {
            freeRevisionsUsed: { increment: 1 },
          },
        });

        // Create revision task in current project
        const task = await tx.task.create({
          data: {
            projectId: opp.relatedProjectId,
            clientId: opp.clientId,
            title: `[Included Scope] ${opp.title}`,
            description: opp.description || "Included revision work requested by client.",
            status: "IN_PROGRESS",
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
        const monthlyAmt = options.monthlyAmount || Number(opp.estimatedValue || 0);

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
            status: QuotationStatus.DRAFT,
            createdById: userId,
            notes: JSON.stringify({
              isRecurring: true,
              monthlyAmount: monthlyAmt,
              billingFrequency: options.billingFrequency || "MONTHLY",
              durationMonths: options.durationMonths || 12,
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

  // Idempotency: if already converted, return existing state
  if (opp.status === OpportunityStatus.CONVERTED && opp.convertedAt) {
    return { success: true, message: "Opportunity was already converted.", alreadyConverted: true };
  }

  return await prisma.$transaction(async (tx) => {
    if (opp.classification === OpportunityClassification.NEW_PROJECT) {
      if (!opp.clientId) {
        throw new Error("Convert the parent lead to a Client before converting this opportunity into a live Project.");
      }
      const acceptedQuotation = opp.quotations[0] || (await tx.quotation.findFirst({
        where: { opportunityId: opp.id },
      }));

      const projectValue = acceptedQuotation ? Number(acceptedQuotation.totalAmount) : Number(opp.estimatedValue || 0);

      // Create new Project under the same existing client
      const project = await tx.project.create({
        data: {
          clientId: opp.clientId,
          name: opp.title,
          description: opp.description,
          serviceType: opp.serviceType,
          status: ProjectStatus.PLANNING,
          contractValue: new Prisma.Decimal(projectValue),
          originalContractValue: new Prisma.Decimal(projectValue),
          ownerId: userId,
          freeRevisionLimit: 2,
          freeRevisionsUsed: 0,
        },
      });

      // Default phases
      await tx.projectPhase.createMany({
        data: [
          {
            projectId: project.id,
            name: "Discovery & Planning",
            order: 1,
            progress: 0,
            status: "IN_PROGRESS",
          },
          {
            projectId: project.id,
            name: "Design & Development",
            order: 2,
            progress: 0,
            status: "NOT_STARTED",
          },
          {
            projectId: project.id,
            name: "Review & Quality Assurance",
            order: 3,
            progress: 0,
            status: "NOT_STARTED",
          },
          {
            projectId: project.id,
            name: "Final Handover & Deployment",
            order: 4,
            progress: 0,
            status: "NOT_STARTED",
          },
        ],
      });

      // Draft advance invoice
      const invoiceNumber = await allocateNextSequence("INVOICE", tx);

      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          clientId: opp.clientId,
          projectId: project.id,
          createdById: userId,
          status: InvoiceStatus.DRAFT,
          subtotal: new Prisma.Decimal(projectValue),
          totalAmount: new Prisma.Decimal(projectValue),
          items: {
            create: [
              {
                description: `${opp.title} — Project Advance / Full Fee`,
                quantity: 1,
                unitRate: new Prisma.Decimal(projectValue),
                amount: new Prisma.Decimal(projectValue),
                order: 0,
              },
            ],
          },
        },
      });

      await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          status: OpportunityStatus.CONVERTED,
          convertedAt: new Date(),
          relatedProjectId: project.id,
        },
      });

      await tx.activityLog.create({
        data: {
          userId,
          action: ActivityAction.OPPORTUNITY_CONVERTED,
          entityType: EntityType.OPPORTUNITY,
          entityId: opp.id,
          metadata: {
            projectId: project.id,
            invoiceId: invoice.id,
          },
        },
      });

      return { success: true, project, invoice, createdType: "NEW_PROJECT" };
    }

    if (opp.classification === OpportunityClassification.RECURRING_SERVICE) {
      if (!opp.clientId) {
        throw new Error("Convert the parent lead to a Client before creating an active recurring contract.");
      }
      const monthlyAmount = Number(opp.estimatedValue || 0);
      const startDate = new Date();
      const endDate = new Date(startDate);
      endDate.setFullYear(endDate.getFullYear() + 1);

      const contract = await tx.recurringContract.create({
        data: {
          clientId: opp.clientId,
          title: opp.title,
          monthlyAmount: new Prisma.Decimal(monthlyAmount),
          startDate,
          endDate,
          durationMonths: 12,
          billingFrequency: "MONTHLY",
          status: "ACTIVE",
          createdById: userId,
        },
      });

      // Generate Period 1
      const periodEndDate = new Date(startDate);
      periodEndDate.setMonth(periodEndDate.getMonth() + 1);
      const dueDate = new Date(startDate);
      dueDate.setDate(dueDate.getDate() + 7);

      await tx.recurringBillingPeriod.create({
        data: {
          contractId: contract.id,
          periodNumber: 1,
          periodStartDate: startDate,
          periodEndDate,
          dueDate,
          amount: new Prisma.Decimal(monthlyAmount),
          status: "PENDING",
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

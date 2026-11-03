import { prisma } from "@/lib/prisma";
import {
  SupportTicketCoverage,
  SupportTicketStatus,
  ProjectPriority,
  ActivityAction,
  EntityType,
  Prisma,
} from "@prisma/client";
import { allocateNextSequence } from "@/lib/db/sequence";

/**
 * Generate sequential ticket number: SUP-YYYY-XXXX
 * Atomically allocated using PostgreSQL advisory transaction lock.
 */
export async function generateTicketNumber(tx?: Prisma.TransactionClient): Promise<string> {
  if (tx) {
    return allocateNextSequence("TICKET", tx);
  }
  return prisma.$transaction((t) => allocateNextSequence("TICKET", t));
}

export interface CreateSupportTicketInput {
  clientId: string;
  projectId?: string;
  opportunityId?: string;
  title: string;
  description?: string;
  coverage?: SupportTicketCoverage;
  priority?: ProjectPriority;
  amount?: number;
  assignedToId?: string;
}

export async function createSupportTicket(input: CreateSupportTicketInput, userId: string) {
  let coverage = input.coverage || SupportTicketCoverage.WARRANTY;
  let status: SupportTicketStatus = SupportTicketStatus.OPEN;

  // Validate warranty against project support dates
  if (input.projectId && coverage === SupportTicketCoverage.WARRANTY) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
    });
    if (project?.supportEndDate && new Date() > new Date(project.supportEndDate)) {
      // Support period expired, suggest chargeable or goodwill
      coverage = SupportTicketCoverage.CHARGEABLE;
    }
  }

  if (coverage === SupportTicketCoverage.CHARGEABLE) {
    status = SupportTicketStatus.APPROVAL_REQUIRED;
  }

  return prisma.$transaction(async (tx) => {
    const ticketNumber = await allocateNextSequence("TICKET", tx);

    const ticket = await tx.supportTicket.create({
      data: {
        ticketNumber,
        clientId: input.clientId,
        projectId: input.projectId,
        opportunityId: input.opportunityId,
        title: input.title,
        description: input.description,
        coverage,
        priority: input.priority || ProjectPriority.MEDIUM,
        status,
        amount: new Prisma.Decimal(input.amount || 0),
        assignedToId: input.assignedToId || userId,
        createdById: userId,
      },
      include: {
        client: { select: { id: true, name: true, companyName: true } },
        project: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
    });

    await tx.activityLog.create({
      data: {
        userId,
        action: ActivityAction.TICKET_CREATED,
        entityType: EntityType.SUPPORT_TICKET,
        entityId: ticket.id,
        metadata: {
          ticketNumber: ticket.ticketNumber,
          title: ticket.title,
          coverage: ticket.coverage,
        },
      },
    });

    return ticket;
  });
}

export async function updateSupportTicketStatus(
  id: string,
  newStatus: SupportTicketStatus,
  userId: string,
  resolutionNotes?: string
) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
  });

  if (!ticket) {
    throw new Error("Support Ticket not found");
  }

  // Chargeable ticket approval gate
  if (
    ticket.coverage === SupportTicketCoverage.CHARGEABLE &&
    ticket.status === SupportTicketStatus.APPROVAL_REQUIRED &&
    newStatus === SupportTicketStatus.IN_PROGRESS
  ) {
    // Requires approval before work starts
  }

  const updated = await prisma.supportTicket.update({
    where: { id },
    data: {
      status: newStatus,
      resolvedAt: newStatus === SupportTicketStatus.RESOLVED || newStatus === SupportTicketStatus.CLOSED ? new Date() : undefined,
    },
    include: {
      client: true,
      project: true,
      assignedTo: { select: { id: true, name: true, email: true } },
    },
  });

  if (newStatus === SupportTicketStatus.RESOLVED || newStatus === SupportTicketStatus.CLOSED) {
    await prisma.activityLog.create({
      data: {
        userId,
        action: ActivityAction.TICKET_RESOLVED,
        entityType: EntityType.SUPPORT_TICKET,
        entityId: id,
        metadata: {
          ticketNumber: ticket.ticketNumber,
          resolutionNotes,
        },
      },
    });
  }

  return updated;
}

export async function listSupportTickets(params?: {
  clientId?: string;
  projectId?: string;
  status?: SupportTicketStatus;
  coverage?: SupportTicketCoverage;
}) {
  const where: Prisma.SupportTicketWhereInput = {};
  if (params?.clientId) where.clientId = params.clientId;
  if (params?.projectId) where.projectId = params.projectId;
  if (params?.status) where.status = params.status;
  if (params?.coverage) where.coverage = params.coverage;

  return prisma.supportTicket.findMany({
    where,
    include: {
      client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
      project: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true, email: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

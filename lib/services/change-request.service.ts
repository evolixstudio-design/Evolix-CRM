import { prisma } from "@/lib/prisma";
import {
  ChangeRequestStatus,
  QuotationStatus,
  InvoiceStatus,
  ActivityAction,
  EntityType,
  Prisma,
} from "@prisma/client";

export async function approveChangeRequest(changeRequestId: string, userId: string) {
  const cr = await prisma.changeRequest.findUnique({
    where: { id: changeRequestId },
    include: {
      project: true,
      quotation: true,
      opportunity: true,
    },
  });

  if (!cr) {
    throw new Error("Change Request not found");
  }

  if (cr.status === ChangeRequestStatus.APPROVED) {
    return { success: true, message: "Change request was already approved.", alreadyApproved: true, changeRequest: cr };
  }

  return await prisma.$transaction(async (tx) => {
    // 1. Mark Change Request as Approved
    const updatedCr = await tx.changeRequest.update({
      where: { id: changeRequestId },
      data: {
        status: ChangeRequestStatus.APPROVED,
        approvedAt: new Date(),
        approvedById: userId,
      },
    });

    // 2. Mark Linked Quotation as Accepted
    if (cr.quotationId) {
      await tx.quotation.update({
        where: { id: cr.quotationId },
        data: { status: QuotationStatus.ACCEPTED },
      });
    }

    // 3. Recalculate Project Financial Ledger
    const project = await tx.project.findUnique({
      where: { id: cr.projectId },
      include: {
        changeRequests: { where: { status: ChangeRequestStatus.APPROVED } },
      },
    });

    if (project) {
      const originalValue = Number(project.originalContractValue || project.contractValue || 0);
      const totalApprovedChanges = project.changeRequests.reduce(
        (sum, item) => sum + Number(item.additionalAmount || 0),
        0
      );
      const revisedContractValue = originalValue + totalApprovedChanges;

      let revisedTargetDate = project.revisedTargetDate || project.deadline;
      if (cr.additionalWorkingDays > 0 && revisedTargetDate) {
        const newDate = new Date(revisedTargetDate);
        newDate.setDate(newDate.getDate() + cr.additionalWorkingDays);
        revisedTargetDate = newDate;
      }

      await tx.project.update({
        where: { id: project.id },
        data: {
          originalContractValue: project.originalContractValue || new Prisma.Decimal(originalValue),
          contractValue: new Prisma.Decimal(revisedContractValue),
          revisedTargetDate,
        },
      });

      // 4. Create New Phase for Change Request
      const phaseCount = await tx.projectPhase.count({ where: { projectId: project.id } });
      const phase = await tx.projectPhase.create({
        data: {
          projectId: project.id,
          name: `Change Request: ${cr.title}`,
          description: cr.description || "Approved additional scope",
          order: phaseCount + 1,
          amount: cr.additionalAmount,
          status: "IN_PROGRESS",
          progress: 0,
        },
      });

      // 5. Create Task for Change Request
      await tx.task.create({
        data: {
          projectId: project.id,
          clientId: project.clientId,
          phaseId: phase.id,
          title: `[CRQ] ${cr.title}`,
          description: cr.description || "Deliverable for approved change request",
          status: "IN_PROGRESS",
          createdById: userId,
        },
      });

      // 6. Draft Supplementary Invoice
      const year = new Date().getFullYear();
      const invCount = await tx.invoice.count({
        where: { invoiceNumber: { startsWith: `INV-${year}-` } },
      });
      const invoiceNumber = `INV-${year}-${(invCount + 1).toString().padStart(4, "0")}`;

      const invoice = await tx.invoice.create({
        data: {
          invoiceNumber,
          clientId: project.clientId,
          projectId: project.id,
          createdById: userId,
          status: InvoiceStatus.DRAFT,
          subtotal: cr.additionalAmount,
          totalAmount: cr.additionalAmount,
          notes: `Supplementary invoice for Change Request ${cr.changeRequestNumber}`,
          items: {
            create: [
              {
                description: `Change Request Scope: ${cr.title}`,
                quantity: 1,
                unitRate: cr.additionalAmount,
                amount: cr.additionalAmount,
                order: 0,
              },
            ],
          },
        },
      });

      await tx.changeRequest.update({
        where: { id: changeRequestId },
        data: { invoiceId: invoice.id },
      });
    }

    await tx.activityLog.create({
      data: {
        userId,
        action: ActivityAction.CHANGE_REQUEST_APPROVED,
        entityType: EntityType.CHANGE_REQUEST,
        entityId: cr.id,
        metadata: {
          changeRequestNumber: cr.changeRequestNumber,
          additionalAmount: Number(cr.additionalAmount),
          additionalDays: cr.additionalWorkingDays,
        },
      },
    });

    return { success: true, changeRequest: updatedCr };
  });
}

export async function listProjectChangeRequests(projectId: string) {
  return prisma.changeRequest.findMany({
    where: { projectId },
    include: {
      quotation: { select: { id: true, quotationNumber: true, status: true, totalAmount: true } },
      invoice: { select: { id: true, invoiceNumber: true, status: true, totalAmount: true } },
      approvedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

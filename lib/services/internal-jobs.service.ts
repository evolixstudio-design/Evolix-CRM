import { prisma } from "@/lib/prisma";
import { JobRunStatus, InvoiceStatus, NotificationType } from "@prisma/client";

export async function runFollowUpRemindersJob() {
  const startedAt = new Date();
  const jobRun = await prisma.scheduledJobRun.create({
    data: {
      jobName: "follow-up-reminders",
      status: JobRunStatus.RUNNING,
      startedAt,
    },
  });

  try {
    const now = new Date();
    const dueFollowUps = await prisma.leadFollowUp.findMany({
      where: {
        isCompleted: false,
        dueDate: { lte: now },
      },
      include: {
        lead: true,
        assignedTo: true,
      },
    });

    let notifiedCount = 0;
    for (const f of dueFollowUps) {
      if (f.assignedToId) {
        // Check if notification already sent today for this follow-up
        const existing = await prisma.notification.findFirst({
          where: {
            userId: f.assignedToId,
            type: NotificationType.FOLLOW_UP_DUE,
            entityId: f.id,
          },
        });

        if (!existing) {
          await prisma.notification.create({
            data: {
              userId: f.assignedToId,
              type: NotificationType.FOLLOW_UP_DUE,
              title: `Follow-Up Due: ${f.lead.name}`,
              message: `Follow-up (${f.type}) for ${f.lead.name} (${f.lead.companyName || "No Company"}) is due.`,
              entityType: "LEAD",
              entityId: f.leadId,
            },
          });
          notifiedCount++;
        }
      }
    }

    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.SUCCESS,
        completedAt: new Date(),
        resultCounts: {
          dueFollowUpsFound: dueFollowUps.length,
          notificationsSent: notifiedCount,
        },
      },
    });

    return { success: true, dueFollowUpsFound: dueFollowUps.length, notifiedCount };
  } catch (err: any) {
    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.FAILED,
        completedAt: new Date(),
        errorDetails: err.message,
      },
    });
    throw err;
  }
}

export async function runOverdueInvoicesJob() {
  const startedAt = new Date();
  const jobRun = await prisma.scheduledJobRun.create({
    data: {
      jobName: "overdue-invoices",
      status: JobRunStatus.RUNNING,
      startedAt,
    },
  });

  try {
    const now = new Date();
    const unpaidInvoices = await prisma.invoice.findMany({
      where: {
        status: { in: [InvoiceStatus.SENT, InvoiceStatus.PARTIALLY_PAID] },
        dueDate: { lt: now },
      },
      include: {
        client: true,
      },
    });

    let updatedCount = 0;
    for (const inv of unpaidInvoices) {
      await prisma.invoice.update({
        where: { id: inv.id },
        data: { status: InvoiceStatus.OVERDUE },
      });
      updatedCount++;
    }

    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.SUCCESS,
        completedAt: new Date(),
        resultCounts: {
          overdueInvoicesIdentified: updatedCount,
        },
      },
    });

    return { success: true, updatedCount };
  } catch (err: any) {
    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.FAILED,
        completedAt: new Date(),
        errorDetails: err.message,
      },
    });
    throw err;
  }
}

export async function runRecurringPeriodsJob() {
  const startedAt = new Date();
  const jobRun = await prisma.scheduledJobRun.create({
    data: {
      jobName: "recurring-periods",
      status: JobRunStatus.RUNNING,
      startedAt,
    },
  });

  try {
    const activeContracts = await prisma.recurringContract.findMany({
      where: { status: "ACTIVE" },
      include: {
        billingPeriods: { orderBy: { periodNumber: "desc" } },
      },
    });

    let createdPeriods = 0;
    const now = new Date();

    for (const contract of activeContracts) {
      const latestPeriod = contract.billingPeriods[0];
      const nextPeriodNum = latestPeriod ? latestPeriod.periodNumber + 1 : 1;

      if (nextPeriodNum <= contract.durationMonths) {
        // Calculate start date
        const startDate = latestPeriod ? new Date(latestPeriod.periodEndDate) : new Date(contract.startDate);
        const endDate = new Date(startDate);
        endDate.setMonth(endDate.getMonth() + 1);

        // Check idempotency: period should not already exist
        const existing = await prisma.recurringBillingPeriod.findFirst({
          where: {
            contractId: contract.id,
            periodNumber: nextPeriodNum,
          },
        });

        if (!existing && startDate <= now) {
          const dueDate = new Date(startDate);
          dueDate.setDate(dueDate.getDate() + 7);

          await prisma.recurringBillingPeriod.create({
            data: {
              contractId: contract.id,
              periodNumber: nextPeriodNum,
              periodStartDate: startDate,
              periodEndDate: endDate,
              dueDate,
              amount: contract.monthlyAmount,
              status: "PENDING",
            },
          });
          createdPeriods++;
        }
      }
    }

    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.SUCCESS,
        completedAt: new Date(),
        resultCounts: {
          activeContractsScanned: activeContracts.length,
          newPeriodsCreated: createdPeriods,
        },
      },
    });

    return { success: true, activeContractsScanned: activeContracts.length, createdPeriods };
  } catch (err: any) {
    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: JobRunStatus.FAILED,
        completedAt: new Date(),
        errorDetails: err.message,
      },
    });
    throw err;
  }
}

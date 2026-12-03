import { workflowActor } from './project-workflow.service';
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { formatPhoneForDisplay, getWhatsAppLink, getTelLink } from "@/lib/utils/phone";
import { mapSalesStageToLegacyStatus } from "@/lib/services/crm.service";
import { CLOSED_SALES_STAGES } from "@/lib/crm/constants";
import {
  FollowUpTaskStatus,
  FollowUpMode,
  FollowUpType,
  SalesStage,
  LeadActivityType,
} from "@prisma/client";

export type FollowUpOutcome =
  | "HOT_LEAD"
  | "NEGOTIATION"
  | "QUOTATION_SHARED"
  | "PROTOTYPE_SHARED"
  | "UNRESPONSIVE"
  | "B2B_PARTNER"
  | "VENDOR"
  | "FUNDING_HOLD"
  | "WON"
  | "LOST"
  | "DISQUALIFIED";

const RESOLVED_OUTCOMES = new Set<FollowUpOutcome>(["WON", "LOST", "DISQUALIFIED"]);

function getISTTodayBounds(): { todayStr: string; todayStart: Date; todayEnd: Date } {
  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return {
    todayStr,
    todayStart: new Date(`${todayStr}T00:00:00.000+05:30`),
    todayEnd: new Date(`${todayStr}T23:59:59.999+05:30`),
  };
}

function addDaysIST(baseDate: Date, days: number): Date {
  const baseStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(baseDate);
  const d = new Date(`${baseStr}T09:00:00.000+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/**
 * Calculates recommended next follow-up date per outcome rules.
 * - Hot lead: +2 days (1–2 days window)
 * - Negotiation: +2 days
 * - Quotation shared: +3 days
 * - Prototype shared: +3 days (2–3 days window)
 * - Unresponsive: +7 days
 * - B2B referral partner: +15 days (recurring)
 * - Vendor relationship: +30 days (recurring)
 * - Funding hold: Client-agreed date or no automatic reminder
 * - Lost / Disqualified / Won: No further reminders
 */
export function calculateNextFollowUpDate(
  outcome: FollowUpOutcome,
  baseDate: Date = new Date()
): { nextDate: Date | null; daysAdded: number | null; repeatDays: number | null; recommendation: string } {
  switch (outcome) {
    case "HOT_LEAD":
      return {
        nextDate: addDaysIST(baseDate, 2),
        daysAdded: 2,
        repeatDays: null,
        recommendation: "Follow up in 2 days (Hot Lead priority check-in)",
      };
    case "NEGOTIATION":
      return {
        nextDate: addDaysIST(baseDate, 2),
        daysAdded: 2,
        repeatDays: null,
        recommendation: "Follow up in 2 days (Commercial negotiation closure)",
      };
    case "QUOTATION_SHARED":
      return {
        nextDate: addDaysIST(baseDate, 3),
        daysAdded: 3,
        repeatDays: null,
        recommendation: "Follow up in 3 days (Quotation review & feedback)",
      };
    case "PROTOTYPE_SHARED":
      return {
        nextDate: addDaysIST(baseDate, 3),
        daysAdded: 3,
        repeatDays: null,
        recommendation: "Follow up in 3 days (Prototype walkthrough & feedback)",
      };
    case "UNRESPONSIVE":
      return {
        nextDate: addDaysIST(baseDate, 7),
        daysAdded: 7,
        repeatDays: null,
        recommendation: "Retry contact in 7 days before marking dormant",
      };
    case "B2B_PARTNER":
      return {
        nextDate: addDaysIST(baseDate, 15),
        daysAdded: 15,
        repeatDays: 15,
        recommendation: "Recurring partner check-in every 15 days",
      };
    case "VENDOR":
      return {
        nextDate: addDaysIST(baseDate, 30),
        daysAdded: 30,
        repeatDays: 30,
        recommendation: "Recurring vendor portfolio check-in every 30 days",
      };
    case "FUNDING_HOLD":
      return {
        nextDate: null,
        daysAdded: null,
        repeatDays: null,
        recommendation: "Funding hold — await client-agreed confirmation date",
      };
    case "WON":
    case "LOST":
    case "DISQUALIFIED":
      return {
        nextDate: null,
        daysAdded: null,
        repeatDays: null,
        recommendation: "Lead closed — obsolete reminders cleared",
      };
    default:
      return {
        nextDate: addDaysIST(baseDate, 3),
        daysAdded: 3,
        repeatDays: null,
        recommendation: "Standard 3-day follow-up",
      };
  }
}

/**
 * Returns today's and upcoming/conditional follow-up queues for the Today's Follow-ups Work Area.
 * Strictly isolates internal compliance reviews from client calls/WhatsApp links.
 */
export async function getTodayFollowUpsWorkArea(ownerId?: string | null) {
  const { todayStart, todayEnd } = getISTTodayBounds();

  const baseWhere: any = {
    isArchived: false,
    isCompleted: false,
    taskStatus: { in: [FollowUpTaskStatus.OPEN, FollowUpTaskStatus.CONDITIONAL] },
    lead: { isArchived: false },
  };
  if (ownerId && ownerId !== "ALL") {
    baseWhere.assignedToId = ownerId;
  }

  const tasks = await prisma.leadFollowUp.findMany({
    where: baseWhere,
    orderBy: { dueDate: "asc" },
    include: {
      assignedTo: { select: { id: true, name: true } },
      lead: {
        include: {
          campaign: true,
          commercialOptions: true,
          leadOpportunities: true,
        },
      },
    },
  });

  const internalComplianceReviews: any[] = [];
  const clientOutreachDueToday: any[] = [];
  const clientOutreachOverdue: any[] = [];
  const upcomingTasks: any[] = [];
  const conditionalTasks: any[] = [];

  for (const t of tasks) {
    const lead = t.lead;
    const isCompliance =
      t.followUpMode === FollowUpMode.INTERNAL_REVIEW ||
      lead.salesStage === SalesStage.COMPLIANCE_HOLD ||
      t.action?.toLowerCase().includes("internal compliance review");

    const phoneDisplay = formatPhoneForDisplay(lead.phoneNormalized || lead.phone);
    const whatsAppLink = isCompliance ? null : getWhatsAppLink(lead.phoneNormalized || lead.phone);
    const telLink = isCompliance ? null : getTelLink(lead.phoneNormalized || lead.phone);

    const isOverdue = t.dueDate < todayStart;
    const isDueToday = t.dueDate >= todayStart && t.dueDate <= todayEnd;

    const item = {
      id: t.id,
      importTaskId: t.importTaskId,
      dependsOnTaskId: t.dependsOnTaskId,
      dueDate: t.dueDate.toISOString().slice(0, 10),
      timeIST: t.timeIST,
      repeatDays: t.repeatDays,
      type: t.type,
      action: t.action || t.notes || "Follow up with contact",
      notes: t.notes,
      isOverdue,
      isDueToday,
      taskStatus: t.taskStatus,
      followUpMode: t.followUpMode,
      ownerName: t.assignedTo?.name || "Qusai",
      lead: {
        id: lead.id,
        externalId: lead.externalId,
        name: lead.name,
        companyName: lead.companyName,
        phone: lead.phone,
        phoneDisplay,
        whatsAppLink,
        telLink,
        salesStage: lead.salesStage,
        contactType: lead.contactType,
        priority: lead.priority,
        requirement: lead.requirement,
        commercialNotes: lead.commercialNotes,
        lastContactDetail: lead.lastContactDetail,
        nextAction: lead.nextAction,
        campaign: lead.campaign?.name || null,
        commercialOptions: lead.commercialOptions.map((c) => ({
          id: c.id,
          billingModel: c.billingModel,
          plan: c.plan,
          minInr: Number(c.minInr),
          maxInr: Number(c.maxInr),
          status: c.status,
        })),
        opportunities: lead.leadOpportunities.length,
      },
    };

    if (t.taskStatus === FollowUpTaskStatus.CONDITIONAL) {
      conditionalTasks.push(item);
      continue;
    }

    if (isCompliance) {
      internalComplianceReviews.push(item);
    } else if (isOverdue) {
      clientOutreachOverdue.push(item);
    } else if (isDueToday) {
      clientOutreachDueToday.push(item);
    } else {
      upcomingTasks.push(item);
    }
  }

  return {
    summary: {
      total:
        internalComplianceReviews.length +
        clientOutreachDueToday.length +
        clientOutreachOverdue.length,
      dueTodayCount: clientOutreachDueToday.length,
      overdueCount: clientOutreachOverdue.length,
      complianceReviewCount: internalComplianceReviews.length,
      upcomingCount: upcomingTasks.length,
      conditionalCount: conditionalTasks.length,
    },
    internalComplianceReviews,
    clientOutreachDueToday,
    clientOutreachOverdue,
    upcomingTasks,
    conditionalTasks,
  };
}

/**
 * Completes a follow-up with mandatory outcome, prevents duplicate open reminders,
 * unlocks dependent conditional tasks ONLY when unresolved, and auto-cancels obsolete tasks on close.
 */
export async function completeFollowUpWithOutcome(params: {
  followUpId: string;
  outcome: FollowUpOutcome;
  notes?: string | null;
  customNextDate?: string | null;
  customNextAction?: string | null;
  noFollowUpNeeded?: boolean;
  newSalesStage?: SalesStage;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
  await workflowActor(tx,params.actorUserId,true);
  const initial=await tx.leadFollowUp.findUnique({where:{id:params.followUpId},select:{leadId:true}});
  if(!initial)throw AppError.notFound('Follow-up task not found.');
  await tx.$queryRaw`SELECT id FROM leads WHERE id=${initial.leadId}::uuid FOR UPDATE`;
  const followUp = await tx.leadFollowUp.findUnique({
    where: { id: params.followUpId },
    include: { lead: true },
  });
  if (!followUp) throw AppError.notFound("Follow-up task not found.");

  if(followUp.isArchived||followUp.lead.isArchived)throw AppError.conflict('This follow-up is archived.');
  if(followUp.isCompleted)return {completedTaskId:followUp.id,outcome:followUp.outcome,alreadyCompleted:true};
  if(followUp.taskStatus!==FollowUpTaskStatus.OPEN)throw AppError.conflict('Only an active open follow-up can be completed.');
  const now = new Date();
  const recommendation = calculateNextFollowUpDate(params.outcome, now);
  const nextDate = params.noFollowUpNeeded ? null : params.customNextDate
    ? new Date(`${params.customNextDate}T09:00:00.000+05:30`)
    : recommendation.nextDate;

  let nextStage = params.newSalesStage || followUp.lead.salesStage;
  if (!params.newSalesStage) {
    if (params.outcome === "WON") nextStage = SalesStage.WON;
    else if (params.outcome === "LOST") nextStage = SalesStage.LOST;
    else if (params.outcome === "DISQUALIFIED") nextStage = SalesStage.DISQUALIFIED;
    else if (params.outcome === "NEGOTIATION") nextStage = SalesStage.NEGOTIATION;
    else if (params.outcome === "QUOTATION_SHARED") nextStage = SalesStage.QUOTATION_SENT;
    else if (params.outcome === "PROTOTYPE_SHARED") nextStage = SalesStage.PROTOTYPE_SHARED;
    else if (params.outcome === "FUNDING_HOLD") nextStage = SalesStage.FUNDING_HOLD;
    else if (params.outcome === "UNRESPONSIVE") nextStage = SalesStage.UNRESPONSIVE;
    else if (params.outcome === "B2B_PARTNER") nextStage = SalesStage.AWAITING_REFERRALS;
    else if (params.outcome === "VENDOR") nextStage = SalesStage.VENDOR_RELATIONSHIP;
  }

  const isClosing = RESOLVED_OUTCOMES.has(params.outcome) || CLOSED_SALES_STAGES.includes(nextStage);


    await tx.leadFollowUp.update({
      where: { id: followUp.id },
      data: {
        isCompleted: true,
        completedAt: now,
        taskStatus: FollowUpTaskStatus.COMPLETED,
        outcome: params.outcome,
        notes: params.notes
          ? `${followUp.notes ? followUp.notes + "\n" : ""}[${params.outcome}] ${params.notes}`
          : followUp.notes,
      },
    });

    await tx.leadActivity.create({
      data: {
        leadId: followUp.leadId,
        userId: params.actorUserId,
        type: LeadActivityType.FOLLOW_UP,
        content: `Follow-up completed (${params.outcome}): ${followUp.action || "Task"}${
          params.notes ? ` — Notes: ${params.notes}` : ""
        }`,
        metadata: {
          followUpId: followUp.id,
          importTaskId: followUp.importTaskId,
          outcome: params.outcome,
          nextFollowUpDate: nextDate ? nextDate.toISOString().slice(0, 10) : null,
        },
      },
    });

    const unlockedIds: string[] = [];
    if (isClosing) {
      // Cancel all remaining open & conditional follow-ups on closure
      await tx.leadFollowUp.updateMany({
        where: {
          leadId: followUp.leadId,
          isCompleted: false,
          taskStatus: { in: [FollowUpTaskStatus.OPEN, FollowUpTaskStatus.CONDITIONAL] },
        },
        data: {
          taskStatus: FollowUpTaskStatus.CANCELLED,
          notes: `Cancelled automatically when lead moved to ${nextStage}.`,
        },
      });
    } else if (followUp.importTaskId) {
      // Unlock conditional tasks ONLY when preceding task resolved in an unresolved/needs-followup state
      const shouldUnlock =
        params.outcome === "UNRESPONSIVE" ||
        params.outcome === "HOT_LEAD" ||
        params.outcome === "PROTOTYPE_SHARED" ||
        params.outcome === "QUOTATION_SHARED" ||
        params.outcome === "NEGOTIATION";

      if (shouldUnlock) {
        const dependent = await tx.leadFollowUp.findMany({
          where: {
            leadId: followUp.leadId,
            dependsOnTaskId: followUp.importTaskId,
            taskStatus: FollowUpTaskStatus.CONDITIONAL,
            isCompleted: false,
          },
        });
        for (const dt of dependent) {
          await tx.leadFollowUp.update({
            where: { id: dt.id },
            data: { taskStatus: FollowUpTaskStatus.OPEN },
          });
          unlockedIds.push(dt.id);
        }
      }
    }

    let createdNextTask = null;
    if (!isClosing && nextDate) {
      // Prevent duplicate OPEN reminder on the same lead & same IST day
      const dayPrefix = nextDate.toISOString().slice(0, 10);
      const dayStart = new Date(`${dayPrefix}T00:00:00.000+05:30`);
      const dayEnd = new Date(`${dayPrefix}T23:59:59.999+05:30`);
      const existingSameDay = await tx.leadFollowUp.findFirst({
        where: {
          leadId: followUp.leadId,
          isCompleted: false,
          taskStatus: FollowUpTaskStatus.OPEN,
          dueDate: { gte: dayStart, lte: dayEnd },
        },
      });

      if (!existingSameDay) {
        const mode =
          nextStage === SalesStage.COMPLIANCE_HOLD
            ? FollowUpMode.INTERNAL_REVIEW
            : params.outcome === "B2B_PARTNER" || params.outcome === "VENDOR"
            ? FollowUpMode.PARTNER_REVIEW
            : followUp.followUpMode;

        createdNextTask = await tx.leadFollowUp.create({
          data: {
            leadId: followUp.leadId,
            dueDate: nextDate,
            action: params.customNextAction || recommendation.recommendation,
            assignedToId: followUp.assignedToId || followUp.lead.assignedToId || params.actorUserId,
            createdById: params.actorUserId,
            taskStatus: FollowUpTaskStatus.OPEN,
            followUpMode: mode,
            repeatDays: followUp.repeatDays || recommendation.repeatDays,
            type: followUp.type,
          },
        });
      }
    }

    const nextOpen=await tx.leadFollowUp.findFirst({where:{leadId:followUp.leadId,isArchived:false,isCompleted:false,taskStatus:FollowUpTaskStatus.OPEN},orderBy:[{dueDate:'asc'},{id:'asc'}]});
    await tx.lead.update({
      where: { id: followUp.leadId },
      data: {
        salesStage: nextStage,
        status: mapSalesStageToLegacyStatus(nextStage),
        nextFollowUpAt: isClosing ? null : nextOpen?.dueDate || null,
        nextAction: isClosing ? "Closed" : nextOpen?.action || "No follow-up scheduled",
        lastContactDate: now,
        lastContactDetail: params.notes?.trim()
          ? params.notes.trim()
          : `Completed follow-up (${params.outcome}) on ${now.toISOString().slice(0, 10)}`,
      },
    });

    return {
      completedTaskId: followUp.id,
      outcome: params.outcome,
      salesStage: nextStage,
      unlockedConditionalIds: unlockedIds,
      nextFollowUpScheduled: createdNextTask ? createdNextTask.dueDate.toISOString().slice(0, 10) : null,
      recommendation: recommendation.recommendation,
    };
  });
}

/**
 * Reschedules a follow-up without creating duplicate tasks.
 */
export async function rescheduleFollowUp(params: {
  followUpId: string;
  dueDate: string;
  timeIST?: string | null;
  notes?: string | null;
  actorUserId: string;
}) {
  return prisma.$transaction(async(tx)=>{
    await workflowActor(tx,params.actorUserId,true);
    const initial=await tx.leadFollowUp.findUnique({where:{id:params.followUpId},select:{leadId:true}});
    if(!initial)throw AppError.notFound('Follow-up task not found.');
    await tx.$queryRaw`SELECT id FROM leads WHERE id=${initial.leadId}::uuid FOR UPDATE`;
    const existing=await tx.leadFollowUp.findUniqueOrThrow({where:{id:params.followUpId}});
    if(existing.isCompleted||existing.isArchived||existing.taskStatus!==FollowUpTaskStatus.OPEN)throw AppError.conflict('Only an open follow-up can be rescheduled.');
    const nextTime=params.timeIST!==undefined?params.timeIST||'09:00':existing.timeIST||'09:00';
    const nextDue=new Date(`${params.dueDate}T${nextTime}:00+05:30`);
    const updated = await tx.leadFollowUp.update({
      where: { id: params.followUpId },
      data: {
        dueDate: nextDue,
        timeIST: params.timeIST !== undefined ? params.timeIST : existing.timeIST,
        taskStatus: FollowUpTaskStatus.OPEN,
        notes: params.notes ? `${existing.notes ? existing.notes + "\n" : ""}[Rescheduled] ${params.notes}` : existing.notes,
      },
    });

    const nextOpen=await tx.leadFollowUp.findFirst({where:{leadId:existing.leadId,isArchived:false,isCompleted:false,taskStatus:FollowUpTaskStatus.OPEN},orderBy:[{dueDate:'asc'},{id:'asc'}]});
    await tx.lead.update({where:{id:existing.leadId},data:{nextFollowUpAt:nextOpen?.dueDate||null,nextAction:nextOpen?.action||'No follow-up scheduled'}});

    await tx.leadActivity.create({
      data: {
        leadId: existing.leadId,
        userId: params.actorUserId,
        type: LeadActivityType.FOLLOW_UP,
        content: `Follow-up rescheduled to ${params.dueDate}${params.timeIST ? ` at ${params.timeIST} IST` : ""}.`,
      },
    });

    return updated;
  });
}

/**
 * Creates a follow-up manually, preventing same-day duplicates for the same lead/mode.
 */
export async function createCrmFollowUp(params: {
  leadId: string;
  opportunityId?: string | null;
  dueDate: string;
  action: string;
  type?: FollowUpType;
  followUpMode?: FollowUpMode;
  timeIST?: string | null;
  repeatDays?: number | null;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
  await workflowActor(tx,params.actorUserId,true);
  await tx.$queryRaw`SELECT id FROM leads WHERE id=${params.leadId}::uuid FOR UPDATE`;
  const lead = await tx.lead.findUnique({ where: { id: params.leadId } });
  if (!lead||lead.isArchived) throw AppError.notFound("Lead not found.");
  if(params.opportunityId&&!await tx.opportunity.findFirst({where:{id:params.opportunityId,leadId:params.leadId,isArchived:false},select:{id:true}}))throw AppError.badRequest('Choose an opportunity belonging to this lead.');

  const dayStart = new Date(`${params.dueDate}T00:00:00.000+05:30`);
  const dayEnd = new Date(`${params.dueDate}T23:59:59.999+05:30`);
  const duplicate = await tx.leadFollowUp.findFirst({
    where: {
      leadId: params.leadId,
      opportunityId: params.opportunityId ?? null,
      isArchived: false,
      isCompleted: false,
      taskStatus: FollowUpTaskStatus.OPEN,
      dueDate: { gte: dayStart, lte: dayEnd },
    },
  });
  if (duplicate) {
    throw AppError.conflict(`An active follow-up is already scheduled on ${params.dueDate} for ${lead.name}.`);
  }

  const dueDateObj = new Date(`${params.dueDate}T${params.timeIST || "09:00"}:00+05:30`);
  const mode = lead.salesStage === SalesStage.COMPLIANCE_HOLD ? FollowUpMode.INTERNAL_REVIEW : params.followUpMode || FollowUpMode.CLIENT_FOLLOW_UP;


    const created = await tx.leadFollowUp.create({
      data: {
        leadId: params.leadId,
        opportunityId: params.opportunityId ?? null,
        dueDate: dueDateObj,
        action: params.action,
        timeIST: params.timeIST || null,
        repeatDays: params.repeatDays || null,
        type: params.type || FollowUpType.CALL,
        followUpMode: mode,
        taskStatus: FollowUpTaskStatus.OPEN,
        assignedToId: lead.assignedToId || params.actorUserId,
        createdById: params.actorUserId,
      },
    });

    const nextOpen=await tx.leadFollowUp.findFirst({where:{leadId:params.leadId,isArchived:false,isCompleted:false,taskStatus:FollowUpTaskStatus.OPEN},orderBy:[{dueDate:'asc'},{id:'asc'}]});
    await tx.lead.update({where:{id:params.leadId},data:{nextFollowUpAt:nextOpen?.dueDate||null,nextAction:nextOpen?.action||'No follow-up scheduled'}});

    return created;
  });
}

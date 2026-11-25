import { prisma } from "@/lib/db/prisma";
import { formatPhoneForDisplay } from "@/lib/utils/phone";
import { dispatchWebPushSubscriptions, prepareWhatsAppBusinessDigestNotification } from "@/lib/services/crm-notification-dispatcher.service";
import { NotificationType, EntityType, FollowUpType, FollowUpTaskStatus, FollowUpMode, SalesStage } from "@prisma/client";

export interface DigestItem {
  id: string;
  importTaskId: string | null;
  leadId: string;
  leadName: string;
  leadPhone: string | null;
  leadPhoneDisplay: string;
  companyName: string | null;
  requirement: string | null;
  lastConversation: string | null;
  pricingDiscussed: string | null;
  recommendedAction: string;
  dueDate: string;
  timeIST: string | null;
  type: FollowUpType;
  priority: string;
  isComplianceReview: boolean;
  isOverdue: boolean;
  dependsOnTaskId: string | null;
}

export interface DailyDigestResult {
  dateIST: string;
  ownerId: string;
  ownerName: string;
  notificationId?: string;
  alreadyGenerated: boolean;
  summary: {
    totalEligibleDueOrOverdue: number;
    dueTodayCount: number;
    overdueCount: number;
    complianceReviewCount: number;
    clientOutreachCount: number;
    dormantConditionalCount: number;
    upcomingAlertCount: number;
    quotationExpiryAlertCount: number;
  };
  internalComplianceReviews: DigestItem[];
  clientOutreach: {
    highPriority: DigestItem[];
    mediumPriority: DigestItem[];
    lowPriority: DigestItem[];
  };
  whatsAppAdapterStatus?: { mode: string; ready: boolean };
  pushDispatch?: { endpointCount: number; providerConfigured: boolean };
}

/**
 * Returns current date/time components in Asia/Kolkata (IST).
 */
export function getISTDateInfo(date: Date = new Date()): {
  dateStr: string;
  hours: number;
  minutes: number;
} {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const partMap: Record<string, string> = {};
  for (const p of parts) partMap[p.type] = p.value;

  return {
    dateStr: `${partMap.year}-${partMap.month}-${partMap.day}`,
    hours: parseInt(partMap.hour || "0", 10),
    minutes: parseInt(partMap.minute || "0", 10),
  };
}

/**
 * Generates personalized 09:00 AM IST morning briefing + overdue + upcoming + quotation expiry notifications.
 * Uses native relational Prisma fields with zero duplicate alerts on repeat execution.
 */
export async function generateDailyFollowUpDigest(params?: {
  ownerId?: string;
  forceDateIST?: string;
  dryRun?: boolean;
}): Promise<DailyDigestResult> {
  const istInfo = getISTDateInfo();
  const dateIST = params?.forceDateIST || istInfo.dateStr;

  let targetUser = null;
  if (params?.ownerId) {
    targetUser = await prisma.user.findUnique({ where: { id: params.ownerId } });
  } else {
    targetUser = await prisma.user.findFirst({
      where: {
        isActive: true,
        OR: [{ email: "qusai@evolix.io" }, { name: { contains: "Qusai", mode: "insensitive" } }],
      },
    });
  }

  if (!targetUser) {
    throw new Error("Target owner (Qusai) could not be resolved in the database.");
  }

  const allIncomplete = await prisma.leadFollowUp.findMany({
    where: {
      isCompleted: false,
      taskStatus: { in: [FollowUpTaskStatus.OPEN, FollowUpTaskStatus.CONDITIONAL] },
      OR: [{ assignedToId: targetUser.id }, { assignedToId: null }],
    },
    include: {
      lead: {
        include: {
          commercialOptions: true,
        },
      },
    },
    orderBy: { dueDate: "asc" },
  });

  const completedTasks = await prisma.leadFollowUp.findMany({
    where: { isCompleted: true },
    select: { id: true, importTaskId: true },
  });

  const completedIds = new Set<string>();
  for (const c of completedTasks) {
    if (c.importTaskId) completedIds.add(c.importTaskId);
    completedIds.add(c.id);
  }

  const internalComplianceReviews: DigestItem[] = [];
  const clientOutreachHigh: DigestItem[] = [];
  const clientOutreachMedium: DigestItem[] = [];
  const clientOutreachLow: DigestItem[] = [];
  let dormantConditionalCount = 0;
  let upcomingAlertCount = 0;

  // Next 2 days for upcoming preview
  const targetDateObj = new Date(`${dateIST}T00:00:00.000+05:30`);
  const inTwoDaysStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(targetDateObj.getTime() + 2 * 86400000));

  for (const fu of allIncomplete) {
    const dueStr = getISTDateInfo(fu.dueDate).dateStr;

    // Bypass dormant conditional tasks unless parent already completed unresolved
    if (fu.taskStatus === FollowUpTaskStatus.CONDITIONAL) {
      if (!fu.dependsOnTaskId || !completedIds.has(fu.dependsOnTaskId)) {
        dormantConditionalCount++;
        continue;
      }
    }

    if (dueStr > dateIST) {
      if (dueStr <= inTwoDaysStr) upcomingAlertCount++;
      continue;
    }

    const isOverdue = dueStr < dateIST;
    const isCompliance =
      fu.followUpMode === FollowUpMode.INTERNAL_REVIEW ||
      fu.lead.salesStage === SalesStage.COMPLIANCE_HOLD ||
      Boolean(fu.action?.toLowerCase().includes("internal compliance review"));

    const pricingSummary =
      fu.lead.commercialOptions.length > 0
        ? fu.lead.commercialOptions
            .map(
              (o) =>
                `${o.plan ? o.plan + ": " : ""}₹${Number(o.minInr).toLocaleString("en-IN")}${
                  Number(o.maxInr) > Number(o.minInr) ? `–₹${Number(o.maxInr).toLocaleString("en-IN")}` : ""
                } (${o.billingModel})`
            )
            .join(" OR ")
        : fu.lead.commercialNotes || null;

    const item: DigestItem = {
      id: fu.id,
      importTaskId: fu.importTaskId,
      leadId: fu.lead.id,
      leadName: fu.lead.name,
      leadPhone: fu.lead.phone,
      leadPhoneDisplay: formatPhoneForDisplay(fu.lead.phoneNormalized || fu.lead.phone),
      companyName: fu.lead.companyName,
      requirement: fu.lead.requirement,
      lastConversation: fu.lead.lastContactDetail,
      pricingDiscussed: pricingSummary,
      recommendedAction: fu.action || fu.lead.nextAction || "Follow up with contact",
      dueDate: dueStr,
      timeIST: fu.timeIST,
      type: fu.type,
      priority: fu.lead.priority,
      isComplianceReview: isCompliance,
      isOverdue,
      dependsOnTaskId: fu.dependsOnTaskId,
    };

    if (isCompliance) {
      internalComplianceReviews.push(item);
    } else if (fu.lead.priority === "HIGH" || fu.lead.priority === "URGENT") {
      clientOutreachHigh.push(item);
    } else if (fu.lead.priority === "LOW") {
      clientOutreachLow.push(item);
    } else {
      clientOutreachMedium.push(item);
    }
  }

  // Quotation expiry check (quotations validWithin next 3 days)
  const threeDaysFromNow = new Date(targetDateObj.getTime() + 3 * 86400000);
  const expiringQuotes = await prisma.quotation.findMany({
    where: {
      status: { in: ["SENT", "VIEWED"] },
      validUntil: { gte: targetDateObj, lte: threeDaysFromNow },
    },
    select: { id: true, quotationNumber: true, contactName: true, validUntil: true, leadId: true },
  });

  const clientOutreachCount = clientOutreachHigh.length + clientOutreachMedium.length + clientOutreachLow.length;
  const totalEligible = internalComplianceReviews.length + clientOutreachCount;

  let dueTodayCount = 0;
  let overdueCount = 0;
  for (const item of [...internalComplianceReviews, ...clientOutreachHigh, ...clientOutreachMedium, ...clientOutreachLow]) {
    if (item.isOverdue) overdueCount++;
    else dueTodayCount++;
  }

  const digestTitle = `Daily 9:00 AM Sales Briefing (${dateIST})`;
  const existingNotification = await prisma.notification.findFirst({
    where: { userId: targetUser.id, title: digestTitle },
  });

  let notificationId: string | undefined = existingNotification?.id;
  const alreadyGenerated = Boolean(existingNotification);

  const lines: string[] = [
    `Good morning ${targetUser.name}, ${totalEligible} active follow-up(s) need attention (${dueTodayCount} due today, ${overdueCount} overdue).`,
  ];

  if (clientOutreachCount > 0) {
    lines.push(`\nCLIENT OUTREACH (${clientOutreachCount}):`);
    for (const item of [...clientOutreachHigh, ...clientOutreachMedium, ...clientOutreachLow].slice(0, 12)) {
      const tag = item.isOverdue ? "OVERDUE" : "TODAY";
      const timeTxt = item.timeIST ? ` [${item.timeIST} IST]` : "";
      lines.push(
        `• [${tag} | ${item.priority}] ${item.leadName} (${item.leadPhoneDisplay})${timeTxt}\n  Req: ${
          item.requirement || "Pending discovery"
        }\n  Last: ${item.lastConversation || "No notes"} | Pricing: ${item.pricingDiscussed || "Not quoted"}\n  Action: ${
          item.recommendedAction
        }`
      );
    }
  }

  if (internalComplianceReviews.length > 0) {
    lines.push(`\nINTERNAL COMPLIANCE REVIEWS (${internalComplianceReviews.length} — NO CLIENT OUTREACH):`);
    for (const cr of internalComplianceReviews) {
      lines.push(`• [${cr.importTaskId || "REVIEW"}] ${cr.leadName} — ${cr.recommendedAction} (Due ${cr.dueDate})`);
    }
  }

  if (expiringQuotes.length > 0) {
    lines.push(`\nQUOTATIONS EXPIRING SOON (${expiringQuotes.length}):`);
    for (const q of expiringQuotes) {
      lines.push(`• ${q.quotationNumber} (${q.contactName}) expires ${q.validUntil?.toISOString().slice(0, 10)}`);
    }
  }

  const messageText = lines.join("\n");

  let pushDispatch: { endpointCount: number; providerConfigured: boolean } | undefined;
  let whatsAppAdapterStatus: { mode: string; ready: boolean } | undefined;

  if (!alreadyGenerated && !params?.dryRun && (totalEligible > 0 || expiringQuotes.length > 0)) {
    const createdNotif = await prisma.notification.create({
      data: {
        userId: targetUser.id,
        type: overdueCount > 0 ? NotificationType.FOLLOW_UP_OVERDUE : NotificationType.FOLLOW_UP_DUE,
        title: digestTitle,
        message: messageText,
        entityType: EntityType.LEAD,
        actionUrl: "/leads?view=today_followups",
        metadata: {
          dateIST,
          dueTodayCount,
          overdueCount,
          complianceReviewCount: internalComplianceReviews.length,
        },
      },
    });
    notificationId = createdNotif.id;

    // Quotation expiry individual reminders (deduplicated)
    for (const q of expiringQuotes) {
      const qTitle = `Quotation Expiring: ${q.quotationNumber} (${dateIST})`;
      const existsQ = await prisma.notification.findFirst({ where: { userId: targetUser.id, title: qTitle } });
      if (!existsQ) {
        await prisma.notification.create({
          data: {
            userId: targetUser.id,
            type: NotificationType.QUOTATION_EXPIRING,
            title: qTitle,
            message: `${q.contactName} quotation expires on ${q.validUntil?.toISOString().slice(0, 10)}. Review before validity lapses.`,
            entityType: EntityType.QUOTATION,
            entityId: q.id,
            actionUrl: q.leadId ? `/leads?leadId=${q.leadId}` : "/quotations",
          },
        });
      }
    }

    pushDispatch = await dispatchWebPushSubscriptions({
      userId: targetUser.id,
      title: digestTitle,
      body: `${dueTodayCount} due today, ${overdueCount} overdue follow-ups`,
      url: "/leads?view=today_followups",
    });

    whatsAppAdapterStatus = await prepareWhatsAppBusinessDigestNotification({
      recipientPhone: targetUser.phone || "+910000000000",
      recipientName: targetUser.name,
      ownerName: targetUser.name,
      messagePreview: messageText.slice(0, 500),
      metadata: { dateIST, totalEligible },
    });
  }

  return {
    dateIST,
    ownerId: targetUser.id,
    ownerName: targetUser.name || "Qusai",
    notificationId,
    alreadyGenerated,
    summary: {
      totalEligibleDueOrOverdue: totalEligible,
      dueTodayCount,
      overdueCount,
      complianceReviewCount: internalComplianceReviews.length,
      clientOutreachCount,
      dormantConditionalCount,
      upcomingAlertCount,
      quotationExpiryAlertCount: expiringQuotes.length,
    },
    internalComplianceReviews,
    clientOutreach: {
      highPriority: clientOutreachHigh,
      mediumPriority: clientOutreachMedium,
      lowPriority: clientOutreachLow,
    },
    whatsAppAdapterStatus,
    pushDispatch,
  };
}

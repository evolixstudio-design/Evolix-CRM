import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { AuthUser } from "@/types";
import { sendcorexClient } from "./sendcorex.client";
import {
  checkEmailSuppression,
  checkDailySendingLimits,
  analyzeSpamRisk,
} from "./deliverability.service";
import {
  sendEmailSchema,
  SendEmailInput,
  SendEmailResult,
  EmailDeliveryStatus,
  EmailCampaignStatus,
  SendcorexSuppressedError,
} from "./types";
import { LeadActivityType } from "@prisma/client";

/**
 * Generate cryptographically secure idempotency key
 */
export function generateEmailIdempotencyKey(leadId?: string, toEmail?: string): string {
  const seed = `${leadId || "email"}-${toEmail || ""}-${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
  return crypto.createHash("sha256").update(seed).digest("hex").slice(0, 32);
}

/**
 * Replace merge variables e.g. {{name}}, {{company}}, {{email}}
 */
export function interpolateEmailContent(
  template: string,
  variables: Record<string, string | number | undefined | null>
): string {
  let result = template;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`{{\\s*${key}\\s*}}`, "gi");
    result = result.replace(regex, value !== undefined && value !== null ? String(value) : "");
  }
  return result;
}

/**
 * Check if live sending is enabled via environment flag or explicit test parameter
 */
export function isLiveSendingActive(isTestMode = false): boolean {
  // If explicitly in test mode or server env flag enabled
  const envFlag = process.env.SENDCOREX_SEND_ENABLED === "true";
  return envFlag || isTestMode;
}

/**
 * Core Service: Send an email to a lead/contact via Sendcorex with full CRM persistence & activity logging
 */
export async function sendEmailMessage(
  user: AuthUser,
  input: SendEmailInput
): Promise<SendEmailResult> {
  const validated = sendEmailSchema.parse(input);
  const normalizedTo = validated.to.trim().toLowerCase();

  // 1. Deliverability Check: Suppression List
  const suppression = await checkEmailSuppression(normalizedTo);
  if (suppression.isSuppressed) {
    throw new SendcorexSuppressedError(normalizedTo, suppression.reason!);
  }

  // 2. Deliverability Check: Daily Sending Caps
  const limits = await checkDailySendingLimits();
  if (!limits.canSend && !validated.isTest) {
    throw AppError.badRequest(limits.reason || "Daily email quota reached.");
  }

  // 3. Sender Identity & Idempotency Key
  const sender = sendcorexClient.getSenderIdentity();
  const fromEmail = validated.from || sender.email;
  const fromName = validated.fromName || sender.name;
  const replyTo = validated.replyTo || sender.replyTo;
  const idempotencyKey = validated.idempotencyKey || generateEmailIdempotencyKey(validated.leadId, normalizedTo);

  // Check for duplicate send using idempotencyKey
  const existing = await prisma.emailMessage.findUnique({
    where: { idempotencyKey },
  });
  if (existing) {
    return {
      success: true,
      messageId: existing.id,
      providerMessageId: existing.providerMessageId || undefined,
      status: existing.status,
      toEmail: existing.toEmail,
      subject: existing.subject,
      isTest: existing.isTest,
      isDraftOnly: false,
      message: "Duplicate request detected. Retrieved existing email record.",
      sentAt: existing.sentAt ? existing.sentAt.toISOString() : null,
    };
  }

  // 4. Determine if sending is enabled or draft-only mode
  const liveSendAllowed = isLiveSendingActive(validated.isTest);

  // 5. Create EmailMessage in Database with initial status
  const initialStatus: EmailDeliveryStatus = liveSendAllowed
    ? EmailDeliveryStatus.QUEUED
    : EmailDeliveryStatus.DRAFT;

  const emailRecord = await prisma.emailMessage.create({
    data: {
      idempotencyKey,
      fromEmail,
      fromName,
      toEmail: normalizedTo,
      toName: validated.toName || null,
      replyTo,
      subject: validated.subject,
      htmlBody: validated.html,
      textBody: validated.text || null,
      status: initialStatus,
      isTest: Boolean(validated.isTest),
      leadId: validated.leadId || null,
      clientId: validated.clientId || null,
      contactId: validated.contactId || null,
      campaignId: validated.campaignId || null,
      templateId: validated.templateId || null,
      createdById: user.id,
    },
  });

  // If live sending is disabled and not in test mode, return safe Draft confirmation
  if (!liveSendAllowed) {
    // Record CRM Lead Activity for the draft
    if (validated.leadId) {
      await prisma.leadActivity.create({
        data: {
          leadId: validated.leadId,
          userId: user.id,
          type: LeadActivityType.EMAIL,
          content: `[DRAFT EMAIL PREPARED] Subject: ${validated.subject} (Sendcorex live sending currently in draft mode)`,
          metadata: {
            emailMessageId: emailRecord.id,
            toEmail: normalizedTo,
            status: "DRAFT",
          },
        },
      });
    }

    return {
      success: true,
      messageId: emailRecord.id,
      status: EmailDeliveryStatus.DRAFT,
      toEmail: normalizedTo,
      subject: validated.subject,
      isTest: Boolean(validated.isTest),
      isDraftOnly: true,
      message: "Email saved as draft in CRM. Live Sendcorex dispatch is currently in protected evaluation mode (SENDCOREX_SEND_ENABLED=false).",
      sentAt: null,
    };
  }

  // 6. Live Sendcorex Dispatch
  try {
    const providerResponse = await sendcorexClient.sendEmail({
      to: normalizedTo,
      subject: validated.subject,
      html: validated.html,
      text: validated.text,
      fromEmail,
      fromName,
      replyTo,
      idempotencyKey,
    });

    const now = new Date();

    // 7. Update Email Record with Provider Message ID
    const updated = await prisma.emailMessage.update({
      where: { id: emailRecord.id },
      data: {
        providerMessageId: providerResponse.id,
        status: EmailDeliveryStatus.QUEUED, // Accurately set to QUEUED until webhook confirms delivery
        sentAt: now,
      },
    });

    // 8. Record CRM Lead Activity
    if (validated.leadId) {
      await prisma.leadActivity.create({
        data: {
          leadId: validated.leadId,
          userId: user.id,
          type: LeadActivityType.EMAIL,
          content: `Sent email via Sendcorex: "${validated.subject}" to ${normalizedTo} (Message ID: ${providerResponse.id})`,
          metadata: {
            emailMessageId: updated.id,
            providerMessageId: providerResponse.id,
            toEmail: normalizedTo,
            status: "QUEUED",
            sentAt: now.toISOString(),
          },
        },
      });

      // Update lead updatedAt timestamp
      await prisma.lead.update({
        where: { id: validated.leadId },
        data: { updatedAt: now },
      });
    }

    return {
      success: true,
      messageId: updated.id,
      providerMessageId: providerResponse.id,
      status: EmailDeliveryStatus.QUEUED,
      toEmail: normalizedTo,
      subject: validated.subject,
      isTest: Boolean(validated.isTest),
      isDraftOnly: false,
      message: `Email accepted by Sendcorex and queued for delivery (Message ID: ${providerResponse.id}).`,
      sentAt: now.toISOString(),
    };
  } catch (err: any) {
    // Record Failure in Email Record
    await prisma.emailMessage.update({
      where: { id: emailRecord.id },
      data: {
        status: EmailDeliveryStatus.FAILED,
        errorMessage: err.message || "Sendcorex API dispatch failed",
        errorCode: err.errorCode || "API_ERROR",
      },
    });

    if (validated.leadId) {
      await prisma.leadActivity.create({
        data: {
          leadId: validated.leadId,
          userId: user.id,
          type: LeadActivityType.EMAIL,
          content: `[FAILED EMAIL ATTEMPT] Subject: "${validated.subject}" to ${normalizedTo}. Error: ${err.message}`,
          metadata: {
            emailMessageId: emailRecord.id,
            error: err.message,
            status: "FAILED",
          },
        },
      });
    }

    throw AppError.badRequest(`Sendcorex failed to send email: ${err.message}`);
  }
}

/**
 * List Email Messages with filters and pagination
 */
export async function listEmailMessages(params: {
  page?: number;
  limit?: number;
  leadId?: string;
  clientId?: string;
  campaignId?: string;
  status?: EmailDeliveryStatus;
  search?: string;
}) {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 25));
  const skip = (page - 1) * limit;

  const where: any = {};
  if (params.leadId) where.leadId = params.leadId;
  if (params.clientId) where.clientId = params.clientId;
  if (params.campaignId) where.campaignId = params.campaignId;
  if (params.status) where.status = params.status;
  if (params.search) {
    where.OR = [
      { toEmail: { contains: params.search, mode: "insensitive" } },
      { subject: { contains: params.search, mode: "insensitive" } },
      { providerMessageId: { contains: params.search, mode: "insensitive" } },
    ];
  }

  const [records, total] = await Promise.all([
    prisma.emailMessage.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        lead: { select: { id: true, name: true, companyName: true } },
        client: { select: { id: true, name: true, companyName: true } },
        campaign: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.emailMessage.count({ where }),
  ]);

  return {
    records,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Get single email message by ID with events audit trail
 */
export async function getEmailMessageById(id: string) {
  const message = await prisma.emailMessage.findUnique({
    where: { id },
    include: {
      lead: { select: { id: true, name: true, email: true, phone: true } },
      client: { select: { id: true, name: true, email: true } },
      campaign: true,
      template: true,
      createdBy: { select: { id: true, name: true, email: true } },
      events: { orderBy: { processedAt: "asc" } },
    },
  });

  if (!message) {
    throw AppError.notFound("Email message record not found.");
  }

  return message;
}

/**
 * Email Studio Overview Metrics & Deliverability Status
 */
export async function getEmailStudioOverview() {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const [
    totalMessages,
    todayMessages,
    monthMessages,
    statusCounts,
    suppressionCount,
    campaignCount,
    recentMessages,
    recentEvents,
  ] = await Promise.all([
    prisma.emailMessage.count(),
    prisma.emailMessage.count({ where: { createdAt: { gte: startOfDay } } }),
    prisma.emailMessage.count({ where: { createdAt: { gte: startOfMonth } } }),
    prisma.emailMessage.groupBy({
      by: ["status"],
      _count: true,
    }),
    prisma.emailSuppression.count(),
    prisma.emailCampaign.count(),
    prisma.emailMessage.findMany({
      take: 10,
      orderBy: { createdAt: "desc" },
      include: {
        lead: { select: { id: true, name: true } },
      },
    }),
    prisma.emailWebhookEvent.findMany({
      take: 10,
      orderBy: { processedAt: "desc" },
    }),
  ]);

  const counts: Record<string, number> = {};
  for (const item of statusCounts) {
    counts[item.status] = item._count;
  }

  const delivered = counts[EmailDeliveryStatus.DELIVERED] || 0;
  const sent = (counts[EmailDeliveryStatus.SENT] || 0) + (counts[EmailDeliveryStatus.DELIVERED] || 0);
  const bounced = counts[EmailDeliveryStatus.BOUNCED] || 0;
  const deliveryRate = sent > 0 ? Number(((delivered / sent) * 100).toFixed(1)) : 100.0;
  const bounceRate = sent > 0 ? Number(((bounced / sent) * 100).toFixed(1)) : 0.0;

  return {
    metrics: {
      totalMessages,
      todayMessages,
      monthMessages,
      dailyQuotaUsed: todayMessages,
      dailyQuotaLimit: 100,
      dailyColdQuotaLimit: 30,
      delivered,
      bounced,
      deliveryRate,
      bounceRate,
      suppressionCount,
      campaignCount,
      counts,
    },
    senderConfig: {
      fromEmail: process.env.SENDCOREX_FROM_EMAIL || "hello@outreach.evolix-studio.in",
      senderName: process.env.SENDCOREX_SENDER_NAME || "EVOLIX STUDIO",
      isLiveSendingEnabled: process.env.SENDCOREX_SEND_ENABLED === "true",
      apiUrl: process.env.SENDCOREX_API_URL || "https://mail.sendcorex.com/v3.0/send",
      isConfigured: Boolean(process.env.SENDCOREX_API_KEY && process.env.SENDCOREX_API_KEY.length > 0),
    },
    recentMessages,
    recentEvents,
  };
}

/**
 * Initialize Default Email Templates
 */
export async function initializeDefaultEmailTemplates(): Promise<void> {
  const defaults = [
    {
      key: "LEAD_INTRO_OUTREACH",
      name: "Cold Outreach — Web & Digital Studio",
      category: "OUTREACH",
      subject: "Quick question regarding {{company}}'s digital presence",
      htmlContent: `<p>Hi {{name}},</p>
<p>I came across <strong>{{company}}</strong> and was really impressed by the work you're doing.</p>
<p>At <strong>Evolix Studio</strong>, we specialize in high-converting web applications, software design, and digital brand elevation. We've helped companies scale their customer pipeline with bespoke digital experiences.</p>
<p>Would you be open to a brief 10-minute chat this week to explore if we can add value to your roadmap?</p>
<p>Best regards,<br/><strong>EVOLIX STUDIO</strong><br/><a href="https://evolix-studio.in">evolix-studio.in</a></p>
<hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0 12px 0;"/>
<p style="font-size:11px;color:#888;">If you prefer not to receive future emails from us, reply with 'Unsubscribe' or <a href="{{unsubscribe_url}}">click here to opt out</a>.</p>`,
      textContent: `Hi {{name}},

I came across {{company}} and was really impressed by the work you're doing.

At Evolix Studio, we specialize in high-converting web applications, software design, and digital brand elevation.

Would you be open to a brief 10-minute chat this week to explore if we can add value to your roadmap?

Best regards,
EVOLIX STUDIO
https://evolix-studio.in

Opt-out: reply with Unsubscribe to opt out.`,
      allowedVariables: ["name", "company", "unsubscribe_url"],
      isDefault: true,
    },
    {
      key: "LEAD_FOLLOW_UP_QUICK",
      name: "Follow-Up — 3 Days After Initial Message",
      category: "FOLLOW_UP",
      subject: "Following up: {{company}} x Evolix Studio",
      htmlContent: `<p>Hi {{name}},</p>
<p>Just floating this back to the top of your inbox in case it slipped past you.</p>
<p>We'd love to share a few customized thoughts on how <strong>{{company}}</strong> can optimize its web performance and customer conversion.</p>
<p>Let me know if you have 10 minutes available this Thursday or Friday.</p>
<p>Warmly,<br/><strong>EVOLIX STUDIO</strong></p>
<hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0 12px 0;"/>
<p style="font-size:11px;color:#888;"><a href="{{unsubscribe_url}}">Unsubscribe from these emails</a></p>`,
      textContent: `Hi {{name}},

Just floating this back to the top of your inbox in case it slipped past you.

Let me know if you have 10 minutes available this Thursday or Friday.

Warmly,
EVOLIX STUDIO`,
      allowedVariables: ["name", "company", "unsubscribe_url"],
      isDefault: true,
    },
    {
      key: "PROPOSAL_SHARED_NOTIFICATION",
      name: "Proposal & Quotation Notification",
      category: "TRANSACTIONAL",
      subject: "Your project quotation is ready — Evolix Studio",
      htmlContent: `<p>Dear {{name}},</p>
<p>Thank you for taking the time to discuss your project requirements with us.</p>
<p>We have prepared your detailed project proposal and quotation for <strong>{{company}}</strong>.</p>
<p>You can review the scope of work and milestones in your client portal or via the attached proposal.</p>
<p>We are ready to kick off as soon as you approve.</p>
<p>Best regards,<br/><strong>The Evolix Studio Team</strong></p>`,
      textContent: `Dear {{name}},

Thank you for discussing your project requirements with us.
Your detailed proposal and quotation are ready for review.

Best regards,
The Evolix Studio Team`,
      allowedVariables: ["name", "company"],
      isDefault: true,
    },
  ];

  for (const def of defaults) {
    const existing = await prisma.emailTemplate.findUnique({
      where: { key: def.key },
    });
    if (!existing) {
      await prisma.emailTemplate.create({
        data: def,
      });
    }
  }
}

import crypto from "crypto";
import { controlledEmailMode, emailDailyLimit } from "./policy";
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
import { requireEmailSender } from './access';
import { sendingAllowance } from './quota';
import {replyInMailbox} from './mailbox.service';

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
export function isLiveSendingActive(_isTestMode = false): boolean {
  return process.env.SENDCOREX_SEND_ENABLED === "true";
}

function escapeEmailText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderEmailHtml(input:Pick<SendEmailInput,'html'|'text'|'isColdOutreach'>){
 let html=input.html||`<p>${escapeEmailText(input.text||'').replace(/\n/g,'<br />')}</p>`;
 if(input.isColdOutreach&&!/\[(unsubscribe_url|unsubscribe|unsub_url|opt_out_url)\]/.test(html))html+='<p><a href="[unsubscribe_url]">Unsubscribe</a></p>';
 return html;
}
/** Founder-controlled single-recipient acceptance. Bulk/cold sends remain blocked. */
export async function sendEmailMessage(user: AuthUser, input: SendEmailInput, approvedRecipientId?:string): Promise<SendEmailResult> {
  const validated = sendEmailSchema.parse(input);
  const normalizedTo = validated.to.toLowerCase();
  const sender = sendcorexClient.getSenderIdentity();
  if (validated.campaignId&&!approvedRecipientId) throw AppError.forbidden("Launch bulk email from its approved campaign.");
  if ((validated.from && validated.from !== sender.email) || (validated.fromName && validated.fromName !== sender.name) ||
      (validated.replyTo && validated.replyTo !== sender.replyTo)) throw AppError.badRequest("Use the registered server sender.");
  const html = renderEmailHtml(validated);
  const key = validated.idempotencyKey;
  if (!key) throw AppError.badRequest("A stable idempotency key is required.");
  const live = isLiveSendingActive() && !validated.saveDraft;
  if(validated.inReplyTo&&!validated.replyToInboxId)throw AppError.badRequest('Choose the original message from the CRM inbox before replying.');
  if(validated.replyToInboxId&&(validated.isColdOutreach||validated.campaignId||validated.scheduledAt))throw AppError.badRequest('Use individual, immediate correspondence for mailbox replies.');
  if(validated.replyToInboxId&&live&&process.env.SENDCOREX_INBOX_ENABLED!=='true')throw AppError.forbidden('Connect and enable the mailbox before sending a reply.');
  const controlled = controlledEmailMode();
  const allowed = (process.env.SENDCOREX_TEST_RECIPIENTS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  if (live && controlled && (!allowed.includes(normalizedTo) || allowed.length !== 1)) throw AppError.forbidden("Only the one server-approved test recipient may receive email.");
  if(validated.scheduledAt&&new Date(validated.scheduledAt)<=new Date())throw AppError.badRequest('Choose a future send time.');

  const reservation = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('evolix_email_dispatch'))`;
    const actor=await requireEmailSender(tx,user.id,Boolean(approvedRecipientId));
    const replySource=validated.replyToInboxId?await tx.emailInboxMessage.findFirst({where:{id:validated.replyToInboxId,mailbox:{email:sender.email}},include:{mailbox:{select:{connectionState:true}}}}):null;
    if(validated.replyToInboxId&&(!replySource||actor.role!=='CO_FOUNDER'))throw AppError.forbidden('Choose an available founder mailbox message.');
    if(replySource&&(replySource.fromEmail!==normalizedTo||live&&replySource.mailbox.connectionState!=='CONNECTED'))throw AppError.conflict('The reply recipient or mailbox connection changed. Refresh the inbox.');
    if(replySource&&validated.subject!==(/^re:/i.test(replySource.subject)?replySource.subject:'Re: '+replySource.subject))throw AppError.badRequest('A reply keeps the original subject. Start a new conversation to change it.');
    const inReplyTo=replySource?.internetMessageId||(replySource?'mailbox:'+replySource.providerUid:null);
    if(approvedRecipientId){
      const recipient=await tx.emailCampaignRecipient.findUnique({where:{id:approvedRecipientId},include:{campaign:true}});
      if(!recipient||recipient.campaignId!==validated.campaignId||recipient.email!==normalizedTo||!['PENDING','WAITING_QUOTA'].includes(recipient.state)||!['SENDING','SCHEDULED'].includes(recipient.campaign.status)||!recipient.campaign.approvedHash)throw AppError.conflict('Campaign is paused, cancelled or no longer approved.');
    }
    if(actor.role!=='CO_FOUNDER'&&(validated.leadId||validated.clientId||validated.contactId))throw AppError.forbidden('Staff can send unlinked individual email. A founder must link private CRM records.');
    if (validated.leadId) {
      const lead = await tx.lead.findUnique({ where: { id: validated.leadId }, select: { email: true } });
      if (!lead || lead.email?.trim().toLowerCase() !== normalizedTo) throw AppError.badRequest("Recipient does not match this CRM lead.");
    }
    if (validated.clientId) {
      const client = await tx.client.findUnique({ where: { id: validated.clientId }, select: { email: true } });
      if (!client || client.email?.trim().toLowerCase() !== normalizedTo) throw AppError.badRequest("Recipient does not match this CRM client.");
    }
    if (validated.contactId) {
      const contact = await tx.contact.findUnique({ where: { id: validated.contactId }, select: { email: true } });
      if (!contact || contact.email?.trim().toLowerCase() !== normalizedTo) throw AppError.badRequest("Recipient does not match this CRM contact.");
    }
    const existing = await tx.emailMessage.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      if (existing.createdById !== user.id || existing.toEmail !== normalizedTo || existing.subject !== validated.subject ||
          existing.htmlBody !== html || existing.leadId !== (validated.leadId || null) || existing.clientId !== (validated.clientId || null) ||
          existing.contactId !== (validated.contactId || null)||existing.isMarketing!==validated.isColdOutreach||existing.campaignId!==(validated.campaignId||null)||existing.inReplyTo!==inReplyTo) throw AppError.badRequest("Idempotency key belongs to a different request.");
      if(existing.status!=='DRAFT'||!live)return { record: existing, dispatch: false };
    }
    if (await tx.emailSuppression.findFirst({ where: { email: { equals: normalizedTo, mode: 'insensitive' } } })) throw AppError.forbidden("Recipient is suppressed.");
    if (live) {
      if (!sendcorexClient.isConfigured()) throw AppError.badRequest("Sendcorex API key is not configured.");
      const quota=await sendingAllowance(tx);
      if(!quota.totalRemaining||validated.isColdOutreach&&!quota.marketingRemaining)throw AppError.conflict('Waiting for quota. The next daily recovery check will reconsider pending recipients.');
    }
    const record = existing?await tx.emailMessage.update({where:{id:existing.id},data:{status:'PROCESSING',reservedAt:new Date(),scheduledAt:validated.scheduledAt?new Date(validated.scheduledAt):null}}):await tx.emailMessage.create({ data: {
      idempotencyKey: key, fromEmail: sender.email, fromName: sender.name, replyTo: sender.replyTo,
      toEmail: normalizedTo, toName: validated.toName, subject: validated.subject, htmlBody: html, textBody: validated.text,
      status: live ? EmailDeliveryStatus.PROCESSING : EmailDeliveryStatus.DRAFT, isTest: live && controlled,
      leadId: validated.leadId, clientId: validated.clientId, contactId: validated.contactId,
      templateId: validated.templateId, createdById: user.id,
      campaignId:validated.campaignId,isMarketing:validated.isColdOutreach,reservedAt:live?new Date():null,scheduledAt:validated.scheduledAt?new Date(validated.scheduledAt):null,inReplyTo,metadata:replySource?{replyToInboxId:replySource.id}:undefined,
    } });
    if(approvedRecipientId)await tx.emailCampaignRecipient.update({where:{id:approvedRecipientId},data:{messageId:record.id,state:live?'SUBMITTING':'PENDING'}});
    if (record.leadId) await tx.leadActivity.create({ data: {
      leadId: record.leadId, userId: user.id, type: LeadActivityType.EMAIL,
      content: live ? "Email submission started; provider acceptance pending." : "Email saved as draft; no email sent.",
      metadata: { emailMessageId: record.id, status: record.status },
    } });
    return { record, dispatch: live };
  }, { maxWait: 15000, timeout: 15000 });
  let record = reservation.record;
  if (reservation.dispatch) {
    let response;
    try {
      response = validated.replyToInboxId?await replyInMailbox(user.id,validated.replyToInboxId,record.htmlBody):await sendcorexClient.sendEmail({ to: normalizedTo, subject: record.subject, html: record.htmlBody, idempotencyKey: key,isMarketing:record.isMarketing,scheduledAt:record.scheduledAt?.toISOString() });
    } catch (error) {
      const providerCode = error instanceof Error && "errorCode" in error ? String(error.errorCode) : "UNKNOWN_OUTCOME";
      const providerStatus = error instanceof Error && "statusCode" in error ? Number(error.statusCode) : 0;
      const quotaBlocked = ['DAILY_LIMIT', 'MARKETING_LIMIT_REACHED'].includes(providerCode) || providerStatus === 429;
      const known = error instanceof Error && "isRetryable" in error && !(error as { isRetryable: boolean }).isRetryable &&
        "statusCode" in error && Number(error.statusCode) >= 400 && Number(error.statusCode) < 500;
      record = await prisma.emailMessage.update({ where: { id: record.id }, data: {
        status: known ? EmailDeliveryStatus.FAILED : EmailDeliveryStatus.RETRYING,
        errorCode: known ? providerCode : "UNKNOWN_OUTCOME",
        errorMessage: quotaBlocked ? "Waiting for provider quota. Submission was rejected; no email was queued." : known ? `Provider rejected submission (${providerCode}).` : "Provider outcome unknown. Review before any resend.",
      } });
      if(approvedRecipientId) {
        const retryAfter = error instanceof Error && "retryAfterMs" in error ? Number(error.retryAfterMs) : 0;
        const delay = providerStatus === 429 ? Math.max(300000, retryAfter || 0) : 86400000;
        await prisma.emailCampaignRecipient.update({where:{id:approvedRecipientId},data:{state:quotaBlocked?'WAITING_QUOTA':known?'FAILED':'UNKNOWN_OUTCOME',lastError:record.errorMessage,...(quotaBlocked?{attempt:{increment:1},scheduledFor:new Date(Date.now()+delay)}:{})}});
      }
      if (record.leadId) await prisma.leadActivity.updateMany({ where: { leadId: record.leadId, metadata: { path: ["emailMessageId"], equals: record.id } }, data: {
        content: record.errorMessage!, metadata: { emailMessageId: record.id, status: record.status },
      } });
      throw AppError.badRequest(record.errorMessage!);
    }
    // Never classify a successful provider submission as FAILED if database persistence fails.
    record = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`email_event_${response.id}`}))`;
      const saved = await tx.emailMessage.update({ where: { id: record.id }, data: {
        providerMessageId: response.id, status: EmailDeliveryStatus.QUEUED, sentAt: new Date(),
        ...('threadId' in response?{providerThreadId:String(response.threadId),internetMessageId:response.internetMessageId}:{}),
      } });
      if(approvedRecipientId){const recipient=await tx.emailCampaignRecipient.findUniqueOrThrow({where:{id:approvedRecipientId},select:{campaign:{select:{status:true}}}});const cancel=record.scheduledAt&&['PAUSED','CANCELLED'].includes(recipient.campaign.status);await tx.emailCampaignRecipient.update({where:{id:approvedRecipientId},data:{state:cancel?'CANCEL_PENDING':record.scheduledAt?'SCHEDULED':'QUEUED',lastError:cancel?'Provider cancellation is pending; it may still send until confirmed.':null}});}
      if (saved.leadId) await tx.leadActivity.updateMany({ where: { leadId: saved.leadId, metadata: { path: ["emailMessageId"], equals: saved.id } }, data: {
        content: "Sendcorex accepted the email; queued for delivery.",
        metadata: { emailMessageId: saved.id, providerMessageId: response.id, status: "QUEUED" },
      } });
      return saved;
    });
    const pending = await prisma.emailWebhookEvent.findMany({ where: { providerMessageId: response.id, status: "PENDING" } });
    const { processSendcorexWebhook } = await import("./webhook.service");
    for (const event of pending) await processSendcorexWebhook(JSON.stringify(event.payload), event.signature, true);
    record = (await prisma.emailMessage.findUnique({ where: { id: record.id } }))!;
  }
  return {
    success: ![EmailDeliveryStatus.FAILED, EmailDeliveryStatus.RETRYING, EmailDeliveryStatus.PROCESSING].includes(record.status as never),
    messageId: record.id, providerMessageId: record.providerMessageId || undefined, status: record.status,
    toEmail: record.toEmail, subject: record.subject, isTest: record.isTest, isDraftOnly: record.status === EmailDeliveryStatus.DRAFT,
    message: record.status === EmailDeliveryStatus.DRAFT ? "Saved as draft. No email sent." : record.errorMessage || `Email status: ${record.status}.`,
    sentAt: record.sentAt?.toISOString() || null,
  };
}

/**
 * List Email Messages with filters and pagination
 */
export async function listEmailMessages(params: {
  createdById?:string;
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
  if(params.createdById)where.createdById=params.createdById;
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
  const deliveryRate = sent > 0 ? Number(((delivered / sent) * 100).toFixed(1)) : 0;
  const bounceRate = sent > 0 ? Number(((bounced / sent) * 100).toFixed(1)) : 0.0;

  return {
    metrics: {
      totalMessages,
      todayMessages,
      monthMessages,
      dailyQuotaUsed: todayMessages,
      dailyQuotaLimit: emailDailyLimit(),
      dailyColdQuotaLimit: 0,
      delivered,
      bounced,
      deliveryRate,
      bounceRate,
      suppressionCount,
      campaignCount,
      counts,
    },
    senderConfig: {
      isControlledTest: controlledEmailMode(),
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

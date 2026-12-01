import crypto from "crypto";
import { controlledEmailMode } from "./policy";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { EmailDeliveryStatus, EmailSuppressionReason } from "@prisma/client";

export function verifySendcorexWebhookSignature(rawBody: string, signature: string | null, secret?: string | null): boolean {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest();
  return crypto.timingSafeEqual(Buffer.from(signature.slice(7), "hex"), expected);
}

const eventSchema = z.object({
  event: z.string().min(1).max(80), emailId: z.string().min(1).max(255).optional(),
  timestamp: z.iso.datetime({ offset: true }),
  data: z.object({ recipientEmail: z.email().transform(v => v.toLowerCase()), reason: z.string().max(2000).optional() }).passthrough(),
}).passthrough();

export interface WebhookProcessResult {
  success: boolean; messageId?: string; eventType?: string; statusUpdatedTo?: EmailDeliveryStatus;
  suppressed?: boolean; ignored?: boolean; reason?: string;
}

export async function processSendcorexWebhook(raw: string, signature: string | null, replayPending = false): Promise<WebhookProcessResult> {
  // Internal replays are accepted only for the exact verified, previously persisted pending event.
  if (!replayPending && !verifySendcorexWebhookSignature(raw, signature, process.env.SENDCOREX_WEBHOOK_SECRET)) {
    return { success: false, reason: "Signature verification failed" };
  }
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { success: false, reason: "Invalid JSON payload" }; }
  const parsed = eventSchema.safeParse(json);
  if (!parsed.success) return { success: false, reason: "Invalid event payload" };
  const value = parsed.data;
  // The account-wide webhook must not import other recipients during controlled acceptance.
  const approved = (process.env.SENDCOREX_TEST_RECIPIENTS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  if (controlledEmailMode() && (approved.length !== 1 || approved[0] !== value.data.recipientEmail)) {
    return { success: true, ignored: true, eventType: value.event };
  }
  if (!controlledEmailMode()) {
    const known = value.emailId && await prisma.emailMessage.findUnique({ where: { providerMessageId: value.emailId }, select: { id: true } });
    const submitting = !known && await prisma.emailMessage.findFirst({ where: { toEmail: value.data.recipientEmail, status: "PROCESSING" }, select: { id: true } });
    if (!known && !submitting) return { success: true, ignored: true, eventType: value.event };
  }

  const eventId = crypto.createHash("sha256").update(JSON.stringify([value.event, value.emailId || null, value.timestamp, value.data])).digest("hex");
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`email_event_${value.emailId || value.data.recipientEmail}`}))`;
    const existing = await tx.emailWebhookEvent.findUnique({ where: { eventId } });
    if (replayPending && (!existing || existing.status !== "PENDING" || existing.signature !== signature)) return { success: false, reason: "Invalid pending replay" };
    if (existing?.status === "PROCESSED") return { success: true, ignored: true, eventType: value.event };
    const message = value.emailId ? await tx.emailMessage.findUnique({ where: { providerMessageId: value.emailId } }) : null;
    if (message && message.toEmail.toLowerCase() !== value.data.recipientEmail) return { success: false, reason: "Recipient does not match provider message" };
    const event = await tx.emailWebhookEvent.upsert({ where: { eventId }, create: {
      eventId, eventType: value.event, providerMessageId: value.emailId, recipient: value.data.recipientEmail,
      emailMessageId: message?.id, payload: JSON.parse(raw), signature,
      status: message || !value.emailId ? "PROCESSED" : "PENDING",
    }, update: { emailMessageId: message?.id, status: message || !value.emailId ? "PROCESSED" : "PENDING" } });
    const suppression = value.event === "unsubscribe" ? EmailSuppressionReason.UNSUBSCRIBED :
      value.event === "bounced" ? EmailSuppressionReason.BOUNCED :
      value.event === "fbl_complaint" ? EmailSuppressionReason.SPAM_COMPLAINT : null;
    if (suppression) await tx.emailSuppression.upsert({ where: { email: value.data.recipientEmail }, create: {
      email: value.data.recipientEmail, reason: suppression, providerMessageId: value.emailId,
    }, update: { reason: suppression } });
    if (!message) return { success: true, eventType: value.event, suppressed: Boolean(suppression) };
    const at = new Date(value.timestamp);
    const statusMap: Record<string, EmailDeliveryStatus> = {
      queued: "QUEUED", processing: "PROCESSING", retrying: "RETRYING", delivered: "DELIVERED",
      failed: "FAILED", bounced: "BOUNCED", spam: "FAILED", fbl_complaint: "COMPLAINED",
    };
    const next = statusMap[value.event];
    const events = await tx.emailWebhookEvent.findMany({ where: { emailMessageId: message.id, status: "PROCESSED" } });
    const latest = Math.max(0, ...events.filter(e => statusMap[e.eventType] && e.id !== event.id).map(e => {
      const payload = e.payload as { timestamp?: string }; return Date.parse(payload.timestamp || "") || 0;
    }));
    const final = ["DELIVERED", "BOUNCED", "FAILED", "COMPLAINED"].includes(message.status);
    const terminal = next && ["DELIVERED", "BOUNCED", "FAILED", "COMPLAINED"].includes(next);
    const updateStatus = Boolean(next && at.getTime() >= latest && (!final || terminal));
    const updated = await tx.emailMessage.update({ where: { id: message.id }, data: {
      ...(updateStatus ? { status: next } : {}),
      ...(value.event === "delivered" ? { deliveredAt: message.deliveredAt || at } : {}),
      ...(value.event === "bounced" ? { bouncedAt: message.bouncedAt || at } : {}),
      ...(value.event === "fbl_complaint" ? { complainedAt: message.complainedAt || at } : {}),
      ...(value.event === "email_opened" ? { openedAt: message.openedAt || at } : {}),
      ...(value.event === "email_clicked" ? { clickedAt: message.clickedAt || at } : {}),
    } });
    if(updateStatus)await tx.emailCampaignRecipient.updateMany({where:{messageId:message.id},data:{state:updated.status,lastError:null}});
    if (message.leadId && updateStatus) await tx.leadActivity.updateMany({ where: {
      leadId: message.leadId, metadata: { path: ["emailMessageId"], equals: message.id },
    }, data: { content: `Sendcorex email status: ${updated.status}.`, metadata: {
      emailMessageId: message.id, providerMessageId: message.providerMessageId, status: updated.status,
    } } });
    return { success: true, eventType: value.event, messageId: message.id,
      statusUpdatedTo: updateStatus ? updated.status : undefined, suppressed: Boolean(suppression) };
  }, { maxWait: 15000, timeout: 15000 });
}

export async function getRecentWebhookEvents(limit: number = 20) {
  return prisma.emailWebhookEvent.findMany({
    take: limit,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      eventId: true,
      provider: true,
      eventType: true,
      providerMessageId: true,
      recipient: true,
      status: true,
      errorMessage: true,
      processedAt: true,
      createdAt: true,

    },
  });
}

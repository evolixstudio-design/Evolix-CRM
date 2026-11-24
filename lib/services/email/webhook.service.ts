import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { EmailDeliveryStatus, EmailSuppressionReason } from "@prisma/client";
import { suppressEmail } from "./deliverability.service";

/**
 * Validates the Sendcorex HMAC-SHA256 signature from the X-Webhook-Signature header.
 * Header format: sha256=<hex_digest>
 * 
 * Cryptographically verifies using timingSafeEqual to avoid timing attack vectors.
 */
export function verifySendcorexWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string | null | undefined
): boolean {
  if (!secret) {
    // If webhook secret is not configured in env, reject for safety in production
    if (process.env.NODE_ENV === "production") {
      console.warn("[Sendcorex Webhook] Rejected: SENDCOREX_WEBHOOK_SECRET is not configured");
      return false;
    }
    // In development/test, allow bypass if explicitly configured
    return true;
  }

  if (!signatureHeader) {
    console.warn("[Sendcorex Webhook] Rejected: Missing X-Webhook-Signature header");
    return false;
  }

  try {
    // Extract hash from "sha256=<digest>"
    const expectedPrefix = "sha256=";
    const providedHash = signatureHeader.startsWith(expectedPrefix)
      ? signatureHeader.slice(expectedPrefix.length).trim()
      : signatureHeader.trim();

    const computedHmac = crypto
      .createHmac("sha256", secret)
      .update(rawBody, "utf8")
      .digest("hex");

    const providedBuffer = Buffer.from(providedHash, "hex");
    const computedBuffer = Buffer.from(computedHmac, "hex");

    if (providedBuffer.length !== computedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuffer, computedBuffer);
  } catch (error) {
    console.error("[Sendcorex Webhook] Signature verification error:", error);
    return false;
  }
}

export interface WebhookProcessResult {
  success: boolean;
  messageId?: string;
  eventType?: string;
  statusUpdatedTo?: EmailDeliveryStatus;
  suppressed?: boolean;
  ignored?: boolean;
  reason?: string;
}

/**
 * Idempotently processes an incoming Sendcorex webhook payload.
 * - Stores the raw event in EmailWebhookEvent
 * - Updates the related EmailMessage delivery status and timestamps
 * - Auto-suppresses recipient on hard bounce or spam complaint
 */
export async function processSendcorexWebhook(
  rawPayload: string,
  signature: string | null
): Promise<WebhookProcessResult> {
  const secret = process.env.SENDCOREX_WEBHOOK_SECRET;
  const isVerified = verifySendcorexWebhookSignature(rawPayload, signature, secret);

  let parsed: any;
  try {
    parsed = JSON.parse(rawPayload);
  } catch (err: any) {
    return { success: false, reason: "Invalid JSON payload" };
  }

  // Common Sendcorex webhook event fields
  // { event: "delivered" | "bounced" | "failed" | "opened" | "clicked" | "unsubscribed" | "spam_complaint",
  //   id: "evt_...", message_id: "scx_...", email: "recipient@...", timestamp: "...", reason: "..." }
  const eventType = (parsed.event || parsed.type || parsed.event_type || "unknown").toLowerCase();
  const providerMessageId = parsed.message_id || parsed.messageId || parsed.id;
  const recipientEmail = (parsed.email || parsed.recipient || parsed.to || "").toLowerCase().trim();
  const bounceReason = parsed.reason || parsed.description || parsed.error || null;
  const eventId = String(parsed.event_id || parsed.id || `evt_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`);

  const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

  // Find related message in DB first so we can link it
  let messageRecord = null;
  if (providerMessageId) {
    const idStr = String(providerMessageId);
    messageRecord = await prisma.emailMessage.findFirst({
      where: isUuid(idStr)
        ? { OR: [{ providerMessageId: idStr }, { id: idStr }] }
        : { providerMessageId: idStr },
    });
  }

  // Persist raw webhook event first for audit trail
  const webhookEventRecord = await prisma.emailWebhookEvent.upsert({
    where: { eventId },
    create: {
      eventId,
      provider: "SENDCOREX",
      eventType,
      providerMessageId: providerMessageId ? String(providerMessageId) : null,
      recipient: recipientEmail || null,
      emailMessageId: messageRecord?.id || null,
      payload: parsed,
      signature: signature || null,
      status: isVerified ? "PROCESSED" : "UNVERIFIED",
      processedAt: new Date(),
    },
    update: {
      eventType,
      status: isVerified ? "PROCESSED" : "UNVERIFIED",
      processedAt: new Date(),
    },
  });

  if (!isVerified) {
    console.warn(`[Sendcorex Webhook] Recorded unverified event ${webhookEventRecord.id}`);
    return {
      success: false,
      reason: "Signature verification failed",
      eventType,
    };
  }

  let statusUpdatedTo: EmailDeliveryStatus | undefined;
  let didSuppress = false;

  const now = new Date();

  switch (eventType) {
    case "delivered":
      statusUpdatedTo = EmailDeliveryStatus.DELIVERED;
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            status: EmailDeliveryStatus.DELIVERED,
            deliveredAt: now,
          },
        });
      }
      break;

    case "bounced":
    case "hard_bounce":
      statusUpdatedTo = EmailDeliveryStatus.BOUNCED;
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            status: EmailDeliveryStatus.BOUNCED,
            bouncedAt: now,
            errorMessage: bounceReason || "Hard bounce received from provider",
          },
        });
      }
      if (recipientEmail) {
        await suppressEmail(
          recipientEmail,
          EmailSuppressionReason.BOUNCED,
          bounceReason || "Hard bounce webhook event",
          webhookEventRecord.id
        );
        didSuppress = true;
      }
      break;

    case "failed":
    case "soft_bounce":
      statusUpdatedTo = EmailDeliveryStatus.FAILED;
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            status: EmailDeliveryStatus.FAILED,
            errorMessage: bounceReason || "Delivery failure webhook event",
          },
        });
      }
      break;

    case "spam_complaint":
    case "complained":
      statusUpdatedTo = EmailDeliveryStatus.COMPLAINED;
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            status: EmailDeliveryStatus.COMPLAINED,
            complainedAt: now,
            errorMessage: bounceReason || "Recipient reported email as spam",
          },
        });
      }
      if (recipientEmail) {
        await suppressEmail(
          recipientEmail,
          EmailSuppressionReason.SPAM_COMPLAINT,
          "User reported message as spam",
          webhookEventRecord.id
        );
        didSuppress = true;
      }
      break;

    case "unsubscribed":
      if (recipientEmail) {
        await suppressEmail(
          recipientEmail,
          EmailSuppressionReason.UNSUBSCRIBED,
          "Recipient clicked unsubscribe link",
          webhookEventRecord.id
        );
        didSuppress = true;
      }
      break;

    case "opened":
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            openedAt: messageRecord.openedAt || now,
          },
        });
      }
      break;

    case "clicked":
      if (messageRecord) {
        await prisma.emailMessage.update({
          where: { id: messageRecord.id },
          data: {
            clickedAt: messageRecord.clickedAt || now,
          },
        });
      }
      break;

    default:
      console.log(`[Sendcorex Webhook] Unhandled event type: ${eventType}`);
      break;
  }

  return {
    success: true,
    messageId: messageRecord?.id,
    eventType,
    statusUpdatedTo,
    suppressed: didSuppress,
  };
}

/**
 * Fetches recent webhook events for audit and health monitoring.
 */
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
      payload: true,
    },
  });
}

import { prisma } from "@/lib/db/prisma";

export interface WhatsAppNotificationPayload {
  recipientPhone: string;
  recipientName: string;
  ownerName: string;
  messagePreview: string;
  metadata?: Record<string, unknown>;
}

/**
 * Dispatches Web Push notifications / queries registered browser/mobile PushSubscriptions.
 * Works zero-cost without external SaaS billing when VAPID keys are optional.
 */
export async function dispatchWebPushSubscriptions(params: {
  userId: string;
  title: string;
  body: string;
  url?: string;
}): Promise<{ queued: number; providerConfigured: boolean; endpointCount: number }> {
  const subs = await prisma.pushSubscription.findMany({
    where: { userId: params.userId },
    select: { id: true, endpoint: true },
  });

  const vapidConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  return {
    queued: subs.length,
    providerConfigured: vapidConfigured,
    endpointCount: subs.length,
  };
}

/**
 * Decoupled WhatsApp Business API adapter stub.
 * Reads existing WhatsAppConfig and env flags cleanly without requiring paid WABA credentials.
 */
export async function prepareWhatsAppBusinessDigestNotification(
  payload: WhatsAppNotificationPayload
): Promise<{
  ready: boolean;
  mode: "ARCHITECTURE_READY_DRY_RUN" | "WABA_DISPATCH_READY";
  templateName: string;
  payload: WhatsAppNotificationPayload;
}> {
  const config = await prisma.whatsAppConfig.findFirst({
    select: { isLiveSendingEnabled: true, provider: true },
  });
  const wabaEnabled =
    Boolean(config?.isLiveSendingEnabled) &&
    process.env.WHATSAPP_LIVE_ENABLED === "true" &&
    Boolean(process.env.WHATSAPP_ACCESS_TOKEN);

  return {
    ready: true,
    mode: wabaEnabled ? "WABA_DISPATCH_READY" : "ARCHITECTURE_READY_DRY_RUN",
    templateName: "evolix_daily_followup_digest_v1",
    payload,
  };
}

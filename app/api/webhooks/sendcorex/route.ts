import { NextRequest, NextResponse } from "next/server";
import { processSendcorexWebhook } from "@/lib/services/email/webhook.service";

export const dynamic = "force-dynamic";

/**
 * Sendcorex Delivery & Event Webhook Receiver
 * Endpoint: POST /api/webhooks/sendcorex
 * 
 * Verifies HMAC-SHA256 signature in X-Webhook-Signature header.
 * Idempotently updates message statuses and applies auto-suppression on hard bounces or spam complaints.
 */
export async function POST(req: NextRequest) {
  try {
    // Read raw body as text for cryptographic HMAC verification
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-webhook-signature") || req.headers.get("X-Webhook-Signature");

    if (!rawBody) {
      return NextResponse.json(
        { success: false, error: "Empty request body" },
        { status: 400 }
      );
    }

    const result = await processSendcorexWebhook(rawBody, signatureHeader);

    if (!result.success) {
      console.warn(`[Webhook Route] Webhook processing completed with warning: ${result.reason}`);
      return NextResponse.json(
        {
          success: false,
          error: result.reason,
          eventType: result.eventType,
        },
        { status: result.reason === "Signature verification failed" ? 401 : 400 }
      );
    }

    return NextResponse.json({
      success: true,
      processed: true,
      eventType: result.eventType,
      messageId: result.messageId,
      statusUpdatedTo: result.statusUpdatedTo,
    });
  } catch (error: any) {
    console.error("[Webhook Route] Unhandled exception:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}

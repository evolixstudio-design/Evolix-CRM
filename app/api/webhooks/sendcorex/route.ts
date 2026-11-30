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
    if (Number(req.headers.get("content-length") || 0) > 220000) return NextResponse.json({ success: false }, { status: 413 });
    const reader = req.body?.getReader();
    if (!reader) return NextResponse.json({ success: false }, { status: 400 });
    const chunks: Uint8Array[] = []; let size = 0;
    try { for (;;) {
      const chunk = await reader.read(); if (chunk.done) break;
      size += chunk.value.length;
      if (size > 220000) { await reader.cancel(); return NextResponse.json({ success: false }, { status: 413 }); }
      chunks.push(chunk.value);
    } } finally { reader.releaseLock(); }
    const rawBody = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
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

    return NextResponse.json(
      { success: false, error: "Webhook could not be processed" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { AppError, handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — Meta Webhook Handshake Verification
 * Meta WhatsApp Cloud API sends a GET request to verify the webhook endpoint URL.
 * It provides:
 * - hub.mode = "subscribe"
 * - hub.verify_token = token set in Meta App Dashboard
 * - hub.challenge = string that must be echoed back in the response
 */
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  if (expectedToken && mode === "subscribe" && token === expectedToken) {
    // Challenge must be returned as plain text with HTTP 200
    return new NextResponse(challenge || "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Forbidden: Webhook verification token mismatch." },
    { status: 403 }
  );
}

/**
 * POST — Inbound Webhook Event Processor
 * Receives signed delivery receipts, read statuses, and inbound messages from WhatsApp.
 * Verifies HMAC SHA-256 signature, ensures replay protection, and synchronizes status.
 */
export async function POST(req: NextRequest) {
  try {
    if (Number(req.headers.get("content-length") || 0) > 1_048_576) {
      throw AppError.badRequest("Webhook payload exceeds the supported size.");
    }
    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, "utf8") > 1_048_576) throw AppError.badRequest("Webhook payload exceeds the supported size.");

    // Check Meta signature (X-Hub-Signature-256) or Gateway signature (X-Webhook-Signature)
    const signature =
      req.headers.get("x-hub-signature-256") ||
      req.headers.get("x-webhook-signature");

    const result = await WhatsAppPlatformService.processWebhook(rawBody, signature);

    return NextResponse.json({
      success: true,
      processed: result.processedCount,
      ignored: result.ignoredCount,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


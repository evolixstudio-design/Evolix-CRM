import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { getRecentWebhookEvents } from "@/lib/services/email/webhook.service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Webhook Health & Event Stream
 * GET /api/email/webhooks/status
 */
export async function GET(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "25", 10), 100);

    const events = await getRecentWebhookEvents(limit);

    // Calculate aggregated statistics
    const [totalEvents, verifiedCount, deliveredCount, bouncedCount] = await Promise.all([
      prisma.emailWebhookEvent.count(),
      prisma.emailWebhookEvent.count({ where: { status: "PROCESSED" } }),
      prisma.emailWebhookEvent.count({ where: { eventType: "delivered" } }),
      prisma.emailWebhookEvent.count({ where: { eventType: { in: ["bounced", "hard_bounce"] } } }),
    ]);

    const secretConfigured = Boolean(process.env.SENDCOREX_WEBHOOK_SECRET);

    return NextResponse.json({
      success: true,
      data: {
        health: {
          secretConfigured,
          totalEvents,
          verifiedCount,
          deliveredCount,
          bouncedCount,
          verificationRate: totalEvents > 0 ? Math.round((verifiedCount / totalEvents) * 100) : 0,
        },
        events,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

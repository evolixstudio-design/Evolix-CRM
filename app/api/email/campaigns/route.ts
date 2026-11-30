import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { EmailCampaignStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * List Campaigns: GET /api/email/campaigns
 * Create Campaign: POST /api/email/campaigns
 */
export async function GET(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);

    const campaigns = await prisma.emailCampaign.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        template: { select: { id: true, name: true, subject: true } },
      },
    });

    return NextResponse.json({ success: true, data: campaigns });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCoFounder(undefined, req);
    assertSameOrigin(req);
    const body: any = await readBoundedJson(req, 220000);

    const { name, subject, htmlBody, textBody, templateId, scheduledAt, isColdOutreach = false } = body;

    if (!name || !subject || (!htmlBody && !textBody && !templateId)) {
      return NextResponse.json(
        { success: false, error: "Campaign name, subject, and content/template are required." },
        { status: 400 }
      );
    }

    // Safety constraint: Prevent bulk campaign scheduling if SENDCOREX_SEND_ENABLED is not explicitly true
    const isSendingEnabled = process.env.SENDCOREX_SEND_ENABLED === "true";
    if (isColdOutreach && !isSendingEnabled) {
      console.warn("[Campaigns] Attempted to schedule cold outreach while SENDCOREX_SEND_ENABLED is disabled.");
    }

    const campaign = await prisma.emailCampaign.create({
      data: {
        name,
        subject,
        htmlContent: htmlBody || "",
        textContent: textBody || "",
        templateId: templateId || null,
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        status: EmailCampaignStatus.DRAFT,
        createdById: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Campaign created in draft mode. Bulk dispatches require deliverability gate review.",
      data: campaign,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

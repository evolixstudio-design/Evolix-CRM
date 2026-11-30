import { assertSameOrigin } from "@/lib/http/same-origin";
import { readBoundedJson } from "@/lib/http/read-bounded-json";
import { NextRequest, NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import { handleApiError } from "@/lib/errors";
import { getAuthoritativeDnsAudit, analyzeSpamRisk, checkDailySendingLimits } from "@/lib/services/email/deliverability.service";

export const dynamic = "force-dynamic";

/**
 * Deliverability & DNS Audit Endpoint
 * GET /api/email/deliverability?domain=outreach.evolix-studio.in
 * POST /api/email/deliverability (Test spam score of subject/body)
 */
export async function GET(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);

    const { searchParams } = new URL(req.url);
    const domain = searchParams.get("domain") || process.env.SENDCOREX_FROM_EMAIL?.split("@")[1] || "outreach.evolix-studio.in";

    const dnsAudit = await getAuthoritativeDnsAudit(domain);
    const limits = await checkDailySendingLimits(false);

    return NextResponse.json({
      success: true,
      data: {
        ...dnsAudit,
        dnsAudit,
        limits,
        warmupRecommended: true,
        warmupGuidance: {
          status: "NOT_VERIFIED",
          dailyLimit: 1,
          recommendation: "Only one approved test recipient. Campaign sending is disabled.",
        },
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireCoFounder(undefined, req);
    assertSameOrigin(req);
    const body: any = await readBoundedJson(req, 220000);

    const { subject = "", text = "", html = "" } = body;
    const spamAnalysis = analyzeSpamRisk(subject, text || html);

    return NextResponse.json({
      success: true,
      data: spamAnalysis,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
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
    await requireAuth(undefined, req);

    const { searchParams } = new URL(req.url);
    const domain = searchParams.get("domain") || process.env.SENDCOREX_FROM_EMAIL?.split("@")[1] || "outreach.evolix-studio.in";

    const dnsAudit = await getAuthoritativeDnsAudit(domain);
    const limits = await checkDailySendingLimits(false);

    return NextResponse.json({
      success: true,
      data: {
        domain,
        dnsAudit,
        limits,
        warmupRecommended: true,
        warmupGuidance: {
          status: "ACTIVE",
          dailyLimit: 30,
          recommendation: "Send <= 10 warm emails daily for week 1. Gradually scale up to 30/day in week 2.",
        },
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAuth(undefined, req);
    const body = await req.json();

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

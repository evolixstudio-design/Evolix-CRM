import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import { WhatsAppPricingService } from "@/lib/services/whatsapp/pricing";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET — Query WhatsApp Meta Cloud API Costs and Delivered Message Billing
 * Strictly restricted to CO_FOUNDER role (Financial RBAC guard).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(undefined, req);

    if (user.role !== "CO_FOUNDER") {
      throw AppError.forbidden("Access denied: WhatsApp cost and billing reports are strictly restricted to Co-Founders.");
    }

    const searchParams = req.nextUrl.searchParams;
    const yearParam = searchParams.get("year");
    const monthParam = searchParams.get("month");

    const date = new Date();
    if (yearParam && monthParam) {
      date.setFullYear(Number(yearParam), Number(monthParam) - 1, 1);
    }

    const analytics = await WhatsAppPricingService.getMonthlyCostAnalytics(date);

    return NextResponse.json({
      success: true,
      data: analytics,
    });
  } catch (error) {
    return handleApiError(error);
  }
}


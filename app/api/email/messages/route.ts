import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/permissions";
import {prisma} from '@/lib/db/prisma';
import {requireEmailSender} from '@/lib/services/email/access';
import { handleApiError } from "@/lib/errors";
import { listEmailMessages, getEmailStudioOverview } from "@/lib/services/email/email.service";
import { EmailDeliveryStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * List Email Messages & Metrics
 * GET /api/email/messages
 */
export async function GET(req: NextRequest) {
  try {
    const user=await requireAuth(undefined, req);
    const actor=await prisma.$transaction(tx=>requireEmailSender(tx,user.id));

    const { searchParams } = new URL(req.url);
    const overviewOnly = searchParams.get("overview") === "true";

    if (overviewOnly && actor.role==='CO_FOUNDER') {
      const overview = await getEmailStudioOverview();
      return NextResponse.json({ success: true, data: overview });
    }

    const leadId = searchParams.get("leadId") || undefined;
    const clientId = searchParams.get("clientId") || undefined;
    const contactId = searchParams.get("contactId") || undefined;
    const statusParam = searchParams.get("status") || undefined;
    const search = searchParams.get("search") || undefined;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 100);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10), 1);

    const deliveryStatus = statusParam && Object.values(EmailDeliveryStatus).includes(statusParam as any)
      ? (statusParam as EmailDeliveryStatus)
      : undefined;

    const data = await listEmailMessages({
      leadId,
      clientId,
      status: deliveryStatus,
      search,
      limit,
      page,
      createdById:actor.role==='CO_FOUNDER'?undefined:actor.id,
    });

    return NextResponse.json({ success: true, ...data, messages: data.records, total: data.pagination.total }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions";
import {
  runFollowUpRemindersJob,
  runOverdueInvoicesJob,
  runRecurringPeriodsJob,
} from "@/lib/services/internal-jobs.service";
import { handleApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    // Protected: Co-Founder or local cron worker
    await requireCoFounder();
    const body = await req.json().catch(() => ({}));
    const job = body.job || "all";

    const results: Record<string, any> = {};

    if (job === "all" || job === "follow-up-reminders") {
      results.followUpReminders = await runFollowUpRemindersJob();
    }
    if (job === "all" || job === "overdue-invoices") {
      results.overdueInvoices = await runOverdueInvoicesJob();
    }
    if (job === "all" || job === "recurring-periods") {
      results.recurringPeriods = await runRecurringPeriodsJob();
    }

    return NextResponse.json({ success: true, results });
  } catch (error) {
    return handleApiError(error);
  }
}


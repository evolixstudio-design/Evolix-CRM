import { NextResponse } from "next/server";
import { requireCoFounder } from "@/lib/permissions/guards";
import { handleApiError, AppError } from "@/lib/errors";
import { generateDailyFollowUpDigest } from "@/lib/services/followup-reminder.service";
import { prisma } from "@/lib/db/prisma";
import { JobRunStatus } from "@prisma/client";
import { recoverEmailCampaigns } from '@/lib/services/email/campaign.service';

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 45;

/**
 * 09:00 AM IST Follow-Up Digest Cron
 * Secured via Bearer CRON_SECRET (for Vercel Cron / external scheduler) OR authenticated Co-Founder session.
 */
export async function GET(request: Request) {
  let jobRunId: string | null = null;
  try {
    const authHeader = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;
    const hasValidCronToken = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

    if (!hasValidCronToken) {
      // Fall back strictly to authenticated Co-Founder session; never allow unauthenticated access
      await requireCoFounder(undefined, request);
    }

    const { searchParams } = new URL(request.url);
    const forceDate = searchParams.get("date") || undefined;
    const ownerId = searchParams.get("ownerId") || undefined;
    const isDryRun = searchParams.get("dryRun") === "true";

    if (!isDryRun) {
      const run = await prisma.scheduledJobRun.create({
        data: {
          jobName: "crm_daily_followup_digest_0900_ist",
          status: JobRunStatus.RUNNING,
        },
      });
      jobRunId = run.id;
    }

    const digest = await generateDailyFollowUpDigest({
      ownerId,
      forceDateIST: forceDate,
      dryRun: isDryRun,
    });
    const emailRecovery=isDryRun?{processed:0}:await recoverEmailCampaigns();

    if (jobRunId) {
      await prisma.scheduledJobRun.update({
        where: { id: jobRunId },
        data: {
          status: JobRunStatus.SUCCESS,
          completedAt: new Date(),
          resultCounts: digest.summary as any,
        },
      });
    }

    return NextResponse.json(
      { success: true, data: {...digest,emailRecovery} },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    if (jobRunId) {
      await prisma.scheduledJobRun
        .update({
          where: { id: jobRunId },
          data: {
            status: JobRunStatus.FAILED,
            completedAt: new Date(),
            errorDetails: error?.message || "Unknown cron error",
          },
        })
        .catch(() => {});
    }
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  return GET(request);
}

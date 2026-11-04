import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // 30 seconds max execution (Netlify / container safe)

const WORKER_TIMEOUT_MS = 24000; // 24s execution limit before clean abort
const COARSE_LOCK_WINDOW_MS = 25000; // 25s window for overlapping cron trigger guard

/**
 * POST /api/cron/whatsapp-outbox
 * Scheduled Outbox Delivery Worker with:
 * 1. Bearer CRON_SECRET or CoFounder session authentication
 * 2. Database table-backed coarse-grained run check in ScheduledJobRun
 * 3. Atomic PostgreSQL FOR UPDATE SKIP LOCKED batch claiming (no unsafe session advisory locks)
 * 4. AbortController cancellation signal (24s limit for Netlify / container compatibility)
 * 5. Bounded batch execution with lease-fencing
 */
export async function POST(req: NextRequest) {
  const startTime = Date.now();
  const cronSecret = process.env.CRON_SECRET || "evolix_cron_default_staging_secret";
  const authHeader = req.headers.get("authorization");
  const cronKeyHeader = req.headers.get("x-cron-key");

  let isAuthorized = false;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    if (token === cronSecret) {
      isAuthorized = true;
    }
  } else if (cronKeyHeader && cronKeyHeader === cronSecret) {
    isAuthorized = true;
  }

  // Fallback: Check if active user is Co-Founder
  if (!isAuthorized) {
    try {
      const user = await getCurrentUser(req);
      if (user && user.role === "CO_FOUNDER") {
        isAuthorized = true;
      }
    } catch {
      // Ignore session errors
    }
  }

  if (!isAuthorized) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: Invalid CRON_SECRET token or insufficient role." },
      { status: 401 }
    );
  }

  // 1. Atomic Coarse-Grained Concurrency Guard via pg_try_advisory_xact_lock + ScheduledJobRun
  // Transaction-scoped lock guarantees zero race conditions between simultaneous invocations,
  // releasing immediately upon commit with ZERO risk of connection pool lock leakage.
  const ADVISORY_XACT_LOCK_KEY = 8829104;
  let jobRunId: string | null = null;

  try {
    const guardResult = await prisma.$transaction(async (tx) => {
      const lockRes = await tx.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${ADVISORY_XACT_LOCK_KEY}) AS acquired;
      `;
      const acquired = Boolean(lockRes?.[0]?.acquired);
      if (!acquired) {
        return { success: false, reason: "CONCURRENT_LOCK_HELD" };
      }

      // Clean up any stale orphaned runs older than COARSE_LOCK_WINDOW_MS
      await tx.scheduledJobRun.updateMany({
        where: {
          jobName: "WHATSAPP_OUTBOX_WORKER",
          status: "RUNNING",
          startedAt: { lte: new Date(Date.now() - COARSE_LOCK_WINDOW_MS) },
        },
        data: {
          status: "FAILED",
          errorDetails: "Timed out or terminated unexpectedly (exceeded 25s execution window).",
          completedAt: new Date(),
        },
      });

      const activeRun = await tx.scheduledJobRun.findFirst({
        where: {
          jobName: "WHATSAPP_OUTBOX_WORKER",
          status: "RUNNING",
          startedAt: { gt: new Date(Date.now() - COARSE_LOCK_WINDOW_MS) },
        },
        orderBy: { startedAt: "desc" },
      });

      if (activeRun) {
        return { success: false, reason: "ACTIVE_RUN_EXISTS", activeRunId: activeRun.id };
      }

      const jobRun = await tx.scheduledJobRun.create({
        data: {
          jobName: "WHATSAPP_OUTBOX_WORKER",
          status: "RUNNING",
          startedAt: new Date(),
        },
      });

      return { success: true, jobRunId: jobRun.id };
    });

    if (!guardResult.success) {
      return NextResponse.json(
        {
          success: true,
          message: "Another WhatsApp Outbox worker is currently executing. Coarse-grained guard prevented overlapping execution.",
          activeRunId: (guardResult as any).activeRunId || null,
          skipped: true,
        },
        { status: 200 }
      );
    }

    jobRunId = (guardResult as any)?.jobRunId || null;
  } catch (err: any) {
    console.error("[CRON] Warning checking coarse-grained concurrency guard:", err.message);
  }

  // 3. Execution with AbortController for clean serverless timeout
  const abortController = new AbortController();
  const timeoutTimer = setTimeout(() => {
    abortController.abort();
  }, WORKER_TIMEOUT_MS);

  try {
    let totalProcessed = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;
    let totalUnknown = 0;
    let totalDeadLettered = 0;

    const workerId = `cron_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    // Run up to 5 batches (up to 50 messages) per cron tick
    for (let batch = 0; batch < 5; batch++) {
      if (Date.now() - startTime > 20000 || abortController.signal.aborted) {
        break; // Leave headroom for response finalization
      }

      const result = await WhatsAppPlatformService.processPendingOutbox({
        workerId,
        batchSize: 10,
        leaseSeconds: 60,
        signal: abortController.signal,
      });

      totalProcessed += result.processed;
      totalSucceeded += result.succeeded;
      totalFailed += result.failed;
      totalUnknown += result.unknownOutcome;
      totalDeadLettered += result.deadLettered;

      if (result.processed === 0) {
        break; // Queue is currently empty
      }
    }

    const durationMs = Date.now() - startTime;
    const timedOut = abortController.signal.aborted;

    if (jobRunId) {
      await prisma.scheduledJobRun.update({
        where: { id: jobRunId },
        data: {
          status: timedOut ? "FAILED" : "SUCCESS",
          resultCounts: {
            processed: totalProcessed,
            succeeded: totalSucceeded,
            failed: totalFailed,
            unknownOutcome: totalUnknown,
            deadLettered: totalDeadLettered,
            durationMs,
            timedOut,
          },
          errorDetails: timedOut ? "Execution aborted cleanly by timeout guard after 24s." : null,
          completedAt: new Date(),
        },
      });
    }

    return NextResponse.json({
      success: !timedOut,
      data: {
        totalProcessed,
        totalSucceeded,
        totalFailed,
        totalUnknown,
        totalDeadLettered,
        durationMs,
        timedOut,
      },
    });
  } catch (err: any) {
    if (jobRunId) {
      await prisma.scheduledJobRun.update({
        where: { id: jobRunId },
        data: {
          status: "FAILED",
          errorDetails: err.message,
          completedAt: new Date(),
        },
      });
    }

    return NextResponse.json(
      { success: false, error: err.message || "Outbox worker execution failed." },
      { status: 500 }
    );
  } finally {
    clearTimeout(timeoutTimer);
  }
}

/**
 * GET /api/cron/whatsapp-outbox
 * Health check & status endpoint
 */
export async function GET(req: NextRequest) {
  try {
    const recentRuns = await prisma.scheduledJobRun.findMany({
      where: { jobName: "WHATSAPP_OUTBOX_WORKER" },
      orderBy: { startedAt: "desc" },
      take: 5,
    });

    const deadLetters = await WhatsAppPlatformService.getDeadLetterQueue({ limit: 5 });

    return NextResponse.json({
      success: true,
      service: "WHATSAPP_OUTBOX_WORKER",
      status: "HEALTHY",
      recentRuns,
      deadLetterCount: deadLetters.total,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

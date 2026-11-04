import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { WhatsAppPlatformService } from "@/lib/services/whatsapp";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // 60 seconds max on serverless

const ADVISORY_LOCK_KEY = 8829104; // Unique 32-bit lock key for WhatsApp Outbox Worker

/**
 * POST /api/cron/whatsapp-outbox
 * Scheduled Outbox Delivery Worker with:
 * 1. Bearer CRON_SECRET or CoFounder session authentication
 * 2. PostgreSQL advisory lock (pg_try_advisory_lock) for single-worker mutual exclusion
 * 3. 50-second timeout guard
 * 4. Audit execution logging in ScheduledJobRun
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
  } else if (cronKeyHeader && cronKeyHeader === cronKeyHeader) {
    if (cronKeyHeader === cronSecret) {
      isAuthorized = true;
    }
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

  // 1. Acquire PostgreSQL Advisory Lock
  let lockAcquired = false;
  try {
    const lockResult = await prisma.$queryRaw<Array<{ acquired: boolean }>>`
      SELECT pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) AS acquired;
    `;
    lockAcquired = Boolean(lockResult?.[0]?.acquired);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: `Failed to acquire advisory lock: ${err.message}` },
      { status: 500 }
    );
  }

  if (!lockAcquired) {
    return NextResponse.json(
      {
        success: true,
        message: "Another WhatsApp Outbox worker is currently executing. Advisory lock prevented overlapping execution.",
        lockAcquired: false,
      },
      { status: 200 }
    );
  }

  // 2. Create ScheduledJobRun entry
  let jobRunId: string | null = null;
  try {
    const jobRun = await prisma.scheduledJobRun.create({
      data: {
        jobName: "WHATSAPP_OUTBOX_WORKER",
        status: "RUNNING",
        startedAt: new Date(),
      },
    });
    jobRunId = jobRun.id;
  } catch (e: any) {
    console.error("[CRON] Failed to initialize ScheduledJobRun record:", e.message);
  }

  try {
    // 3. Execution with 50-second timeout guard
    const timeoutPromise = new Promise<{ isTimeout: true }>((resolve) => {
      setTimeout(() => resolve({ isTimeout: true }), 50000);
    });

    const executionPromise = (async () => {
      // Process batches of outbox messages until time limit or empty
      let totalProcessed = 0;
      let totalSucceeded = 0;
      let totalFailed = 0;
      let totalUnknown = 0;
      let totalDeadLettered = 0;

      const workerId = `cron_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      // Run up to 5 batches (up to 50 messages) per cron tick
      for (let batch = 0; batch < 5; batch++) {
        if (Date.now() - startTime > 45000) break; // Safeguard 45s

        const result = await WhatsAppPlatformService.processPendingOutbox({
          workerId,
          batchSize: 10,
          leaseSeconds: 60,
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

      return {
        isTimeout: false,
        totalProcessed,
        totalSucceeded,
        totalFailed,
        totalUnknown,
        totalDeadLettered,
      };
    })();

    const outcome = await Promise.race([executionPromise, timeoutPromise]);

    const durationMs = Date.now() - startTime;

    if (outcome.isTimeout) {
      if (jobRunId) {
        await prisma.scheduledJobRun.update({
          where: { id: jobRunId },
          data: {
            status: "FAILED",
            errorDetails: "Execution timed out after 50 seconds.",
            completedAt: new Date(),
          },
        });
      }

      return NextResponse.json({
        success: false,
        error: "Outbox processing timed out after 50 seconds.",
        durationMs,
      }, { status: 504 });
    }

    const { totalProcessed, totalSucceeded, totalFailed, totalUnknown, totalDeadLettered } = outcome as any;

    if (jobRunId) {
      await prisma.scheduledJobRun.update({
        where: { id: jobRunId },
        data: {
          status: "SUCCESS",
          resultCounts: {
            processed: totalProcessed,
            succeeded: totalSucceeded,
            failed: totalFailed,
            unknownOutcome: totalUnknown,
            deadLettered: totalDeadLettered,
            durationMs,
          },
          completedAt: new Date(),
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        totalProcessed,
        totalSucceeded,
        totalFailed,
        totalUnknown,
        totalDeadLettered,
        durationMs,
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
    // 4. Release PostgreSQL Advisory Lock
    try {
      await prisma.$executeRaw`
        SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY});
      `;
    } catch (e: any) {
      console.error("[CRON] Failed to release advisory lock:", e.message);
    }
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

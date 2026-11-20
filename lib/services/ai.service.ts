import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { AuthUser } from "@/types";
import { ActivityAction, AiJobStatus, AiTaskType, EntityType, LeadActivityType, Prisma } from "@prisma/client";
import { requireCoFounder } from "@/lib/permissions";
import { withSequenceRetry } from "@/lib/db/sequence";
import { formatLeadSummaryNote } from "@/lib/utils/ai-summary";
import {
  AiJobCreateInput,
  AiWorkerClaimInput,
  AiWorkerHeartbeatInput,
  AiWorkerCompleteInput,
  AiWorkerFailInput,
  aiLeadSummaryApprovalSchema,
  aiWorkerCompleteSchema,
  leadSummaryResultSchema,
} from "@/lib/validation/ai";

export class AiService {
  /** Explicit founder review creates one audited note on the completed job's authoritative lead. */
  public static async approveLeadSummary(actor: AuthUser, jobId: string, input: unknown) {
    await requireCoFounder(actor);
    const parsed = aiLeadSummaryApprovalSchema.safeParse(input);
    if (!parsed.success || !aiWorkerCompleteSchema.shape.jobId.safeParse(jobId).success) {
      throw AppError.unprocessableEntity("A valid job ID and reviewed note text are required; extra fields are not accepted.");
    }
    return withSequenceRetry(() => prisma.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true, isActive: true } });
      if (!currentActor?.isActive || currentActor.role !== "CO_FOUNDER") throw AppError.forbidden("Only an active founder may approve AI lead notes.");
      await tx.$queryRaw`SELECT "id" FROM "ai_jobs" WHERE "id" = ${jobId}::uuid FOR UPDATE`;
      const job = await tx.aiJob.findUnique({ where: { id: jobId } });
      if (!job) throw AppError.notFound("AI job not found.");
      if (job.taskType !== AiTaskType.LEAD_SUMMARY || job.status !== AiJobStatus.COMPLETED) {
        throw AppError.conflict("Only a completed lead-summary job can be approved here.");
      }
      const leadId = (job.payload as { leadId?: unknown } | null)?.leadId;
      if (!aiWorkerCompleteSchema.shape.jobId.safeParse(leadId).success) throw AppError.conflict("The job has no valid authoritative lead association.");
      const result = leadSummaryResultSchema.safeParse(job.result);
      if (!result.success) throw AppError.conflict("The persisted AI result is invalid and cannot be approved.");
      const lead = await tx.lead.findUnique({ where: { id: leadId as string }, select: { id: true } });
      if (!lead) throw AppError.notFound("The job's original lead no longer exists.");
      const existing = await tx.leadActivity.findFirst({ where: {
        leadId: lead.id, type: LeadActivityType.NOTE,
        metadata: { path: ["aiJobId"], equals: job.id },
      }, orderBy: { createdAt: "asc" } });
      if (existing) {
        if (existing.content !== parsed.data.content) throw AppError.conflict("This job was already approved with different text. Its saved note has been preserved.");
        return { activity: existing, alreadySaved: true };
      }
      const approvedAt = new Date().toISOString();
      const humanEdited = parsed.data.content !== formatLeadSummaryNote(result.data);
      const activity = await tx.leadActivity.create({ data: {
        leadId: lead.id, userId: actor.id, type: LeadActivityType.NOTE, content: parsed.data.content,
        metadata: { source: "AI_LEAD_INTELLIGENCE", aiJobId: job.id, verifiedLeadId: lead.id, dataIntegrityVerified: true, approvedByUserId: actor.id, approvedAt, humanEdited },
      } });
      await tx.activityLog.create({ data: {
        userId: actor.id, action: ActivityAction.APPROVAL_GRANTED, entityType: EntityType.LEAD, entityId: lead.id,
        metadata: { operation: "AI_LEAD_SUMMARY_APPROVED", aiJobId: job.id, activityId: activity.id, humanEdited },
      } });
      return { activity, alreadySaved: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000, maxWait: 10_000 }));
  }

  /**
   * Creates a new AI job in the QUEUED state.
   * Supports idempotency via unique idempotencyKey.
   */
  public static async createJob(input: AiJobCreateInput, createdById: string) {
    const matchesRequest = (job: { createdById: string; taskType: AiTaskType; payload: Prisma.JsonValue }) => {
      const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
        : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, canonical(entry)])) : value;
      if (job.createdById !== createdById || job.taskType !== input.taskType ||
          JSON.stringify(canonical(job.payload)) !== JSON.stringify(canonical(JSON.parse(JSON.stringify(input.payload))))) {
        throw AppError.conflict("This idempotency key belongs to a different AI request.");
      }
      return job;
    };
    if (input.idempotencyKey) {
      const existing = await prisma.aiJob.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) {
        matchesRequest(existing);
        return existing;
      }
    }

    try { return await prisma.aiJob.create({
      data: {
        taskType: input.taskType,
        payload: input.payload as Prisma.InputJsonValue,
        createdById,
        status: AiJobStatus.QUEUED,
        availableAt: new Date(),
        idempotencyKey: input.idempotencyKey || null,
      },
    }); } catch (error) {
      if (!input.idempotencyKey || (error as { code?: string }).code !== "P2002") throw error;
      const winner = await prisma.aiJob.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (!winner) throw error;
      matchesRequest(winner);
      return winner;
    }
  }

  /**
   * Retrieves an AI job by ID with authorization checks.
   * Co-Founders can view any job; standard users can only view their own jobs.
   */
  public static async getJobById(jobId: string, user: AuthUser) {
    const job = await prisma.aiJob.findUnique({
      where: { id: jobId },
      include: {
        createdBy: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!job) {
      throw AppError.notFound("AI Job not found.");
    }

    if (user.role !== "CO_FOUNDER" && job.createdById !== user.id) {
      throw AppError.forbidden("You do not have permission to view this AI job.");
    }

    return job;
  }

  /**
   * Atomically claims the next eligible QUEUED job using PostgreSQL FOR UPDATE SKIP LOCKED.
   * Recovers expired leases before claiming. Assigns an unpredictable fencing token.
   */
  public static async claimPendingJob(input: AiWorkerClaimInput) {
    const leaseSeconds = Math.max(input.leaseSeconds || 60, 10);
    const workerId = input.workerId;
    const leaseToken = crypto.randomUUID();

    // 1. Recover expired leases: Reset orphaned PROCESSING jobs whose lease has elapsed
    await prisma.$executeRaw`
      UPDATE "ai_jobs"
      SET status = 'QUEUED'::"AiJobStatus",
          "leaseOwner" = NULL,
          "leaseToken" = NULL,
          "leaseExpiresAt" = NULL,
          "errorMessage" = 'Lease expired while worker was processing. Returned to queue.',
          "updatedAt" = NOW()
      WHERE status = 'PROCESSING'::"AiJobStatus"
        AND "leaseExpiresAt" <= NOW()
        AND "attempts" < "maxAttempts";
    `;

    // Mark exhausted expired jobs as FAILED
    await prisma.$executeRaw`
      UPDATE "ai_jobs"
      SET status = 'FAILED'::"AiJobStatus",
          "leaseOwner" = NULL,
          "leaseToken" = NULL,
          "leaseExpiresAt" = NULL,
          "errorMessage" = 'Job attempts exhausted due to repeated lease expirations.',
          "completedAt" = NOW(),
          "updatedAt" = NOW()
      WHERE status = 'PROCESSING'::"AiJobStatus"
        AND "leaseExpiresAt" <= NOW()
        AND "attempts" >= "maxAttempts";
    `;

    // 2. Build task filter if specified
    const taskTypes = input.supportedTasks && input.supportedTasks.length > 0
      ? input.supportedTasks
      : Object.values(AiTaskType);

    // 3. Atomically select and claim next candidate using FOR UPDATE SKIP LOCKED
    const claimedRows = await prisma.$queryRaw<any[]>`
      WITH candidates AS (
        SELECT id
        FROM "ai_jobs"
        WHERE status = 'QUEUED'::"AiJobStatus"
          AND "availableAt" <= NOW()
          AND "taskType"::text = ANY(${taskTypes}::text[])
        ORDER BY "createdAt" ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "ai_jobs" j
      SET status = 'PROCESSING'::"AiJobStatus",
          "leaseOwner" = ${workerId},
          "leaseToken" = ${leaseToken},
          "leaseExpiresAt" = NOW() + (${leaseSeconds} || ' seconds')::INTERVAL,
          "lastHeartbeatAt" = NOW(),
          "startedAt" = COALESCE(j."startedAt", NOW()),
          "attempts" = j."attempts" + 1,
          "updatedAt" = NOW()
      FROM candidates c
      WHERE j.id = c.id
      RETURNING j.*;
    `;

    if (!claimedRows || claimedRows.length === 0) {
      return null;
    }

    const claimed = claimedRows[0];
    return {
      id: claimed.id,
      taskType: claimed.taskType,
      payload: claimed.payload,
      attempts: claimed.attempts,
      maxAttempts: claimed.maxAttempts,
      leaseToken: claimed.leaseToken,
      leaseExpiresAt: claimed.leaseExpiresAt,
      createdAt: claimed.createdAt,
    };
  }

  /**
   * Renews the lease for an actively processing job using fencing token verification.
   */
  public static async renewLease(input: AiWorkerHeartbeatInput) {
    const leaseSeconds = Math.max(input.leaseSeconds || 60, 10);

    const renewed = await prisma.$queryRaw<any[]>`
      UPDATE "ai_jobs"
      SET "leaseExpiresAt" = NOW() + (${leaseSeconds} || ' seconds')::INTERVAL,
          "lastHeartbeatAt" = NOW(),
          "updatedAt" = NOW()
      WHERE id = ${input.jobId}::uuid
        AND "leaseToken" = ${input.leaseToken}
        AND status = 'PROCESSING'::"AiJobStatus"
        AND "leaseExpiresAt" > NOW()
      RETURNING id, "leaseExpiresAt", "lastHeartbeatAt";
    `;

    if (!renewed || renewed.length === 0) {
      throw AppError.conflict("Heartbeat rejected: Lease expired, invalid token, or job is not in PROCESSING state.");
    }

    return renewed[0];
  }

  /**
   * Accepts and validates the result of an AI job.
   * Guaranteed fencing: only succeeds if the worker holds the active lease token.
   */
  public static async completeJob(input: AiWorkerCompleteInput) {
    const completedRows = await prisma.$queryRaw<any[]>`
      UPDATE "ai_jobs"
      SET status = 'COMPLETED'::"AiJobStatus",
          result = ${JSON.stringify(input.result)}::jsonb,
          "completedAt" = NOW(),
          "leaseOwner" = NULL,
          "leaseToken" = NULL,
          "leaseExpiresAt" = NULL,
          "updatedAt" = NOW()
      WHERE id = ${input.jobId}::uuid
        AND "leaseToken" = ${input.leaseToken}
        AND status = 'PROCESSING'::"AiJobStatus"
        AND "leaseExpiresAt" > NOW()
      RETURNING id, status, "completedAt";
    `;

    if (!completedRows || completedRows.length === 0) {
      // Idempotency check: if job was already marked COMPLETED, return current state
      const existing = await prisma.aiJob.findUnique({
        where: { id: input.jobId },
      });
      if (existing?.status === AiJobStatus.COMPLETED) {
        return existing;
      }

      throw AppError.conflict(
        "Completion rejected: Lease token is invalid or has expired, or job is no longer processing."
      );
    }

    return completedRows[0];
  }

  /**
   * Records a failed attempt for an AI job with automatic retry scheduling.
   */
  public static async failJob(input: AiWorkerFailInput) {
    const job = await prisma.aiJob.findUnique({
      where: { id: input.jobId },
    });

    if (!job) {
      throw AppError.notFound("AI Job not found.");
    }

    if (job.leaseToken !== input.leaseToken || job.status !== AiJobStatus.PROCESSING) {
      throw AppError.conflict("Failure reporting rejected: Lease token mismatch or job not in PROCESSING state.");
    }

    const shouldRetry = input.retryable && job.attempts < job.maxAttempts;

    if (shouldRetry) {
      // Exponential backoff: 10s, 30s, 90s
      const backoffSeconds = Math.min(Math.pow(3, job.attempts) * 10, 300);
      return await prisma.aiJob.update({
        where: { id: input.jobId },
        data: {
          status: AiJobStatus.QUEUED,
          errorCode: input.errorCode || "RETRYABLE_FAILURE",
          errorMessage: input.errorMessage.slice(0, 2000),
          availableAt: new Date(Date.now() + backoffSeconds * 1000),
          leaseOwner: null,
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
    } else {
      return await prisma.aiJob.update({
        where: { id: input.jobId },
        data: {
          status: AiJobStatus.FAILED,
          errorCode: input.errorCode || "UNRECOVERABLE_FAILURE",
          errorMessage: input.errorMessage.slice(0, 2000),
          completedAt: new Date(),
          leaseOwner: null,
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
    }
  }

  /**
   * Retrieves overall worker health, queue counts, and connection status.
   */
  public static async getWorkerHealthStatus() {
    // 1. Group counts by status
    const counts = await prisma.aiJob.groupBy({
      by: ["status"],
      _count: { id: true },
    });

    const statusCounts: Record<string, number> = {
      QUEUED: 0,
      PROCESSING: 0,
      COMPLETED: 0,
      FAILED: 0,
      CANCELLED: 0,
    };

    for (const c of counts) {
      statusCounts[c.status] = c._count.id;
    }

    // 2. Find most recent heartbeat
    const lastActiveJob = await prisma.aiJob.findFirst({
      where: { lastHeartbeatAt: { not: null } },
      orderBy: { lastHeartbeatAt: "desc" },
      select: {
        lastHeartbeatAt: true,
        leaseOwner: true,
      },
    });

    const lastHeartbeatAt = lastActiveJob?.lastHeartbeatAt || null;
    const now = Date.now();
    const isOnline = lastHeartbeatAt
      ? now - new Date(lastHeartbeatAt).getTime() < 90 * 1000 // 90 seconds threshold
      : false;

    // 3. Recent jobs for audit
    const recentJobs = await prisma.aiJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        taskType: true,
        status: true,
        attempts: true,
        createdAt: true,
        completedAt: true,
        errorCode: true,
        errorMessage: true,
        createdBy: {
          select: { name: true },
        },
      },
    });

    return {
      workerOnline: isOnline,
      lastHeartbeatAt,
      activeWorkerId: lastActiveJob?.leaseOwner || null,
      queue: statusCounts,
      recentJobs,
    };
  }
}


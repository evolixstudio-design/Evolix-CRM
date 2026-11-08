import { z } from "zod";
import { AiJobStatus, AiTaskType } from "@prisma/client";

export const aiTaskTypeSchema = z.nativeEnum(AiTaskType);
export const aiJobStatusSchema = z.nativeEnum(AiJobStatus);

export const aiJobCreateSchema = z.object({
  taskType: aiTaskTypeSchema,
  payload: z.record(z.any()).refine(
    (val) => JSON.stringify(val).length <= 50000,
    { message: "Payload size exceeds 50KB limit" }
  ),
  idempotencyKey: z.string().max(100).optional(),
});

export type AiJobCreateInput = z.infer<typeof aiJobCreateSchema>;

export const aiWorkerClaimSchema = z.object({
  workerId: z.string().min(3).max(100),
  supportedTasks: z.array(aiTaskTypeSchema).optional(),
  leaseSeconds: z.number().int().min(10).max(300).default(60),
});

export type AiWorkerClaimInput = z.infer<typeof aiWorkerClaimSchema>;

export const aiWorkerHeartbeatSchema = z.object({
  jobId: z.string().uuid(),
  leaseToken: z.string().uuid(),
  leaseSeconds: z.number().int().min(10).max(300).default(60),
});

export type AiWorkerHeartbeatInput = z.infer<typeof aiWorkerHeartbeatSchema>;

export const aiWorkerCompleteSchema = z.object({
  jobId: z.string().uuid(),
  leaseToken: z.string().uuid(),
  result: z.record(z.any()),
});

export type AiWorkerCompleteInput = z.infer<typeof aiWorkerCompleteSchema>;

export const aiWorkerFailSchema = z.object({
  jobId: z.string().uuid(),
  leaseToken: z.string().uuid(),
  errorCode: z.string().max(50).optional(),
  errorMessage: z.string().min(1).max(2000),
  retryable: z.boolean().default(true),
});

export type AiWorkerFailInput = z.infer<typeof aiWorkerFailSchema>;

export const leadSummaryResultSchema = z.object({
  summary: z.string().min(1),
  customerRequirements: z.array(z.string()).default([]),
  servicesRequested: z.array(z.string()).default([]),
  budget: z.string().nullable().default(null),
  suggestedFollowUp: z.string().min(1),
  actionItems: z.array(z.string()).default([]),
  unansweredQuestions: z.array(z.string()).default([]),
});

export type LeadSummaryResult = z.infer<typeof leadSummaryResultSchema>;


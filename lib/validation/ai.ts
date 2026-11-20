import { z } from "zod";
import { AiJobStatus, AiTaskType } from "@prisma/client";

export const aiTaskTypeSchema = z.nativeEnum(AiTaskType);
export const aiJobStatusSchema = z.nativeEnum(AiJobStatus);

export const aiJobCreateSchema = z.object({
  taskType: aiTaskTypeSchema,
  payload: z.record(z.string(), z.any()).refine(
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
  result: z.record(z.string(), z.any()),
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

export const aiLeadSummaryApprovalSchema = z.object({
  content: z.string().trim().min(1, "Review text is required.").max(20_000),
}).strict();

export const callTranscriptSegmentSchema = z.object({
  speaker: z.string(),
  text: z.string(),
  startSecond: z.number().nonnegative(),
  endSecond: z.number().nonnegative(),
  confidence: z.number().min(0).max(1),
  language: z.string(),
});

export type CallTranscriptSegment = z.infer<typeof callTranscriptSegmentSchema>;

export const callSummaryResultSchema = z.object({
  executiveSummary: z.string().min(1),
  detectedLanguage: z.string(),
  averageConfidence: z.number().min(0).max(1),
  durationSeconds: z.number().nonnegative(),
  customerRequirements: z.array(z.string()).default([]),
  servicesDiscussed: z.array(z.string()).default([]),
  suggestedRecommendations: z.array(z.string()).default([]),
  statedBudget: z.string().nullable().default(null),
  agreedDecisions: z.array(z.string()).default([]),
  followUpCommitments: z.array(z.string()).default([]),
  actionItems: z.array(z.string()).default([]),
  unansweredQuestions: z.array(z.string()).default([]),
  sentiment: z.enum(["POSITIVE", "NEUTRAL", "HESITANT", "NEGATIVE"]).default("NEUTRAL"),
  uncertaintyFlags: z.array(z.string()).default([]),
  evidenceReferences: z.array(
    z.object({
      claim: z.string(),
      quote: z.string(),
      speaker: z.string().optional(),
      timestamp: z.string().optional(),
    })
  ).default([]),
  speakerAttributionMethod: z.string().default("TURN_INFERRED_UNVERIFIED"),
  diarizationNotice: z.string().optional(),
  transcript: z.object({
    rawText: z.string(),
    segments: z.array(callTranscriptSegmentSchema).default([]),
  }),
  humanReviewRequired: z.literal(true).default(true),
  requiresHumanAbstention: z.boolean().default(false).optional(),
  abstentionReason: z.string().nullable().optional(),
  privacyNotice: z.string().optional(),
});

export type CallSummaryResult = z.infer<typeof callSummaryResultSchema>;

export const callSummaryPayloadSchema = z.object({
  leadId: z.string().min(1),
  recordingId: z.string().min(1, "recordingId is required"),
  activityId: z.string().optional(),
  audioUrl: z.string().optional(),
  durationSeconds: z.number().positive().optional(),
  consentObtained: z.literal(true, {
    error: "Call recording transcription requires explicit participant consent.",
  }),
  languageHint: z.enum(["auto", "hi", "en", "hinglish"]).default("auto").optional(),
});

export type CallSummaryPayload = z.infer<typeof callSummaryPayloadSchema>;



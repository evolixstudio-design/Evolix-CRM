export interface WorkerConfig {
  evolixApiUrl: string;
  workerId: string;
  workerSecret: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  pollIntervalSeconds: number;
  requestTimeoutSeconds: number;
  leaseSeconds: number;
}

export type AiTaskType = "LEAD_SUMMARY" | "MEETING_SUMMARY" | "PROPOSAL_DRAFT";

export interface ClaimedJob {
  id: string;
  taskType: AiTaskType;
  payload: Record<string, any>;
  attempts: number;
  maxAttempts: number;
  leaseToken: string;
  leaseExpiresAt: string;
  createdAt: string;
}

export interface LeadSummaryResult {
  summary: string;
  customerRequirements: string[];
  servicesRequested: string[];
  budget: string | null;
  suggestedFollowUp: string;
  actionItems: string[];
  unansweredQuestions: string[];
}


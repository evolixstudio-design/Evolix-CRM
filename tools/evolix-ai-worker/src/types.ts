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

export type AiTaskType = "LEAD_SUMMARY" | "CALL_SUMMARY" | "MEETING_SUMMARY" | "PROPOSAL_DRAFT";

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

export interface CallTranscriptSegment {
  speaker: string; // e.g. "Speaker A (Unverified)" or "Speaker B (Unverified)"
  text: string;
  startSecond: number;
  endSecond: number;
  confidence: number;
  language: string;
}

export interface EvidenceReference {
  claim: string;
  quote: string;
  speaker?: string;
  timestamp?: string;
}

export interface CallSummaryResult {
  executiveSummary: string;
  detectedLanguage: string;
  averageConfidence: number;
  durationSeconds: number;
  customerRequirements: string[];
  servicesDiscussed: string[];
  suggestedRecommendations?: string[];
  statedBudget: string | null;
  agreedDecisions: string[];
  followUpCommitments: string[];
  actionItems: string[];
  unansweredQuestions: string[];
  sentiment: "POSITIVE" | "NEUTRAL" | "HESITANT" | "NEGATIVE";
  uncertaintyFlags: string[];
  evidenceReferences?: EvidenceReference[];
  speakerAttributionMethod?: string;
  diarizationNotice?: string;
  transcript: {
    rawText: string;
    segments: CallTranscriptSegment[];
  };
  humanReviewRequired: true;
  requiresHumanAbstention?: boolean;
  abstentionReason?: string | null;
  privacyNotice: string;
}



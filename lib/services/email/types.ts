import { z } from "zod";
import { EmailDeliveryStatus, EmailCampaignStatus, EmailSuppressionReason } from "@prisma/client";

export { EmailDeliveryStatus, EmailCampaignStatus, EmailSuppressionReason };

// Zod Schema for Send Email Input
export const sendEmailSchema = z.object({
  to: z.string().trim().email("Please provide a valid recipient email address."),
  toName: z.string().trim().max(100).optional(),
  from: z.string().trim().email().optional(),
  fromName: z.string().trim().max(100).optional(),
  replyTo: z.string().trim().email().optional(),
  subject: z.string().trim().min(1, "Email subject is required.").max(250, "Subject must be under 250 characters."),
  html: z.string().trim().max(100000).optional(),
  text: z.string().trim().max(100000).optional(),
  leadId: z.string().uuid().optional(),
  clientId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  templateId: z.string().uuid().optional(),
  scheduledAt: z.string().datetime().optional(),
  inReplyTo: z.string().max(1000).regex(/^[^\r\n]+$/).optional(),
  replyToInboxId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(1).max(255).regex(/^[A-Za-z0-9_:.-]+$/).optional(),
  isColdOutreach: z.boolean().default(false),
  saveDraft: z.boolean().default(false),
  isTest: z.boolean().optional().default(false),
}).strict().refine((value) => Boolean(value.html || value.text), "Email content is required.");

export type SendEmailInput = z.infer<typeof sendEmailSchema>;

// Sendcorex API Payload & Response Types
export interface SendcorexSendPayload {
  scheduled_at?: string;
  unsubscribe?: boolean;
  headers?: Record<string,string>;
  from: string;
  to: string | string[];
  subject: string;
  senderName: string;
  body: string;
  replyTo?: string;
  transactional: boolean;
}

export interface SendcorexSendSuccessResponse {
  id: string; // Unique provider message ID e.g. "msg_12345"
  message?: string;
  status?: string;
}

export interface SendcorexErrorResponse {
  error?: {
    code?: string;
    message?: string;
    status?: number;
  };
  message?: string;
}

// Deliverability Audit Result
export interface DeliverabilityHealthCheck {
  domain: string;
  senderEmail: string;
  spf: {
    status: "PASS" | "FAIL" | "WARN" | "CHECKING";
    record: string | null;
    details: string;
  };
  dkim: {
    status: "PASS" | "FAIL" | "WARN" | "CHECKING";
    selector: string;
    record: string | null;
    details: string;
  };
  dmarc: {
    status: "PASS" | "FAIL" | "WARN" | "CHECKING";
    policy: string | null;
    record: string | null;
    details: string;
  };
  mx: {
    status: "CONFIGURED" | "SETUP_REQUIRED";
    records: string[];
    details: string;
  };
  warmupStatus: {
    isActive: boolean;
    dailyLimit: number;
    coldDailyLimit: number;
    recommendedDailyMax: number;
    guidance: string;
  };
  spamRiskAssessment: {
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    reasons: string[];
    suggestions: string[];
  };
}

// Structured Error Classes
export class SendcorexClientError extends Error {
  public statusCode?: number;
  public errorCode?: string;
  public isRetryable: boolean;

  constructor(message: string, statusCode?: number, errorCode?: string, isRetryable = false) {
    super(message);
    this.name = "SendcorexClientError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.isRetryable = isRetryable;
  }
}

export class SendcorexRateLimitError extends SendcorexClientError {
  constructor(message = "Sendcorex sending rate limit reached. Please wait before retrying.") {
    super(message, 429, "RATE_LIMIT_EXCEEDED", true);
    this.name = "SendcorexRateLimitError";
  }
}

export class SendcorexAuthError extends SendcorexClientError {
  constructor(message = "Invalid or missing Sendcorex Developer API key.") {
    super(message, 401, "UNAUTHORIZED", false);
    this.name = "SendcorexAuthError";
  }
}

export class SendcorexSuppressedError extends Error {
  public reason: EmailSuppressionReason;
  constructor(email: string, reason: EmailSuppressionReason) {
    super(`Recipient ${email} is on the suppression list (${reason}). Sending blocked to protect sender reputation.`);
    this.name = "SendcorexSuppressedError";
    this.reason = reason;
  }
}

// Send Email Result Returned to Callers
export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  providerMessageId?: string;
  status: EmailDeliveryStatus;
  toEmail: string;
  subject: string;
  isTest: boolean;
  isDraftOnly: boolean;
  message: string;
  sentAt?: string | null;
}

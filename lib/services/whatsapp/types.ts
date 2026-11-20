import {
  WhatsAppProviderType,
  WhatsAppConsentStatus,
  WhatsAppDeliveryStatus,
  CommunicationStatus,
} from "@prisma/client";

export {
  WhatsAppProviderType,
  WhatsAppConsentStatus,
  WhatsAppDeliveryStatus,
  CommunicationStatus,
};

export interface SendWhatsAppMessageParams {
  recipientPhone: string;
  message: string;
  recipientName?: string;
  clientId?: string;
  leadId?: string;
  projectId?: string;
  opportunityId?: string;
  preparedById: string;
  idempotencyKey?: string;
  communicationLogId?: string;
  templateKey?: string;
}

export interface SendWhatsAppTemplateParams {
  recipientPhone: string;
  templateName: string;
  languageCode?: string;
  variables: Record<string, string | number | undefined | null>;
  recipientName?: string;
  clientId?: string;
  leadId?: string;
  projectId?: string;
  opportunityId?: string;
  preparedById: string;
  idempotencyKey?: string;
  communicationLogId?: string;
  category?: "UTILITY" | "AUTHENTICATION" | "MARKETING" | "SERVICE";
}

export interface SendWhatsAppResult {
  success: boolean;
  messageId?: string;
  providerMessageId?: string;
  provider: WhatsAppProviderType;
  status: WhatsAppDeliveryStatus;
  communicationLogId?: string;
  recipientPhone: string;
  error?: string;
  errorCode?: string | number;
}

export interface WhatsAppConnectionStatus {
  provider: WhatsAppProviderType;
  connected: boolean;
  statusText: string;
  senderNumber: string;
  wabaId?: string;
  phoneId?: string;
  apiVersion?: string;
  isLiveSendingEnabled: boolean;
  lastCheckedAt: string;
  error?: string;
}

export interface ProcessedWebhookEvent {
  eventId: string;
  eventType: string;
  provider: WhatsAppProviderType;
  providerMessageId?: string;
  recipientPhone?: string;
  bizOpaqueCallbackData?: string;
  status?: WhatsAppDeliveryStatus;
  timestamp?: Date;
  inboundText?: string;
  senderName?: string;
  rawPayload: any;
  error?: string;
}

export interface WhatsAppConfigDTO {
  provider: WhatsAppProviderType;
  senderPhoneNumber: string;
  senderPhoneId?: string | null;
  wabaId?: string | null;
  apiVersion: string;
  gatewayBaseUrl?: string | null;
  webhookUrl?: string | null;
  isLiveSendingEnabled: boolean;
  automationRules: Record<string, boolean>;
  hasAccessToken: boolean;
  hasWebhookSecret: boolean;
  hasGatewayApiKey: boolean;
  isWebotAppRestricted?: boolean;
}


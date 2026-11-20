import { z } from "zod";
import { WhatsAppConsentStatus } from "@prisma/client";

const recipientFields = {
  phone: z.string().trim().min(1).max(40),
  clientId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  opportunityId: z.string().uuid().optional(),
};

export const whatsAppMessageSchema = z.object({
  ...recipientFields,
  message: z.string().trim().min(1).max(4096).optional(),
  recipientName: z.string().trim().max(200).optional(),
  templateKey: z.string().trim().min(1).max(100).optional(),
  languageCode: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/).optional(),
  variables: z.record(z.string(), z.union([z.string().max(4096), z.number().finite(), z.null()])).optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
}).refine((data) => Boolean(data.message || data.templateKey), {
  message: "Either message text or a template is required.",
});

export const whatsAppConsentSchema = z.object({
  ...recipientFields,
  status: z.nativeEnum(WhatsAppConsentStatus),
  notes: z.string().trim().min(5).max(2000),
});

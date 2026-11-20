import { z } from "zod";
import { CommunicationChannel } from "@prisma/client";

const optionalId = z.preprocess((value) => value === null ? undefined : value, z.string().uuid().optional());

export const communicationPrepareSchema = z.object({
  templateKey: z.string().trim().min(1).max(100).optional(),
  customBody: z.string().trim().min(1).max(4096).optional(),
  channel: z.nativeEnum(CommunicationChannel).default(CommunicationChannel.WHATSAPP),
  clientId: optionalId,
  leadId: optionalId,
  projectId: optionalId,
  opportunityId: optionalId,
  recipientName: z.string().trim().min(1).max(200),
  recipientPhone: z.string().trim().max(40).optional(),
  recipientEmail: z.string().email().optional(),
  variables: z.record(z.string().regex(/^\w+$/).max(100), z.union([z.string().max(4096), z.number().finite(), z.null(), z.undefined()])).optional(),
}).refine((value) => Boolean(value.templateKey || value.customBody), { message: "A template or message body is required." });

export const communicationSendSchema = z.object({
  communicationId: z.string().uuid().optional(),
  prepareParams: communicationPrepareSchema.optional(),
  instanceName: z.string().trim().min(1).max(100).optional(),
}).refine((value) => Boolean(value.communicationId) !== Boolean(value.prepareParams), {
  message: "Provide either an existing communication or message preparation details.",
});

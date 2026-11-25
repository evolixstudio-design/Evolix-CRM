import { z } from "zod";
import { EntityType } from "@prisma/client";

export const ARCHIVABLE_ENTITY_TYPES = [
  EntityType.LEAD,
  EntityType.CAMPAIGN,
  EntityType.OPPORTUNITY,
  EntityType.CLIENT,
  EntityType.PROJECT,
  EntityType.PHASE,
  EntityType.TASK,
  EntityType.QUOTATION,
  EntityType.INVOICE,
  EntityType.PAYMENT,
  EntityType.EXPENSE,
  EntityType.DOMAIN,
  EntityType.SITE,
  EntityType.CREDENTIAL,
  EntityType.IMPORT_BATCH,
] as const;

export const archiveRecordSchema = z.object({
  entityType: z.enum(ARCHIVABLE_ENTITY_TYPES),
  entityId: z.string().uuid("A valid record ID is required."),
  reason: z.string().trim().min(4, "Please provide an archive reason (minimum 4 characters).").max(500),
});

export const restoreRecordSchema = z.object({
  entityType: z.enum(ARCHIVABLE_ENTITY_TYPES),
  entityId: z.string().uuid("A valid record ID is required."),
  reason: z.string().trim().min(4, "Please provide a restore reason (minimum 4 characters).").max(500),
});

export const reverseFinancialRecordSchema = z.object({
  entityType: z.enum([EntityType.PAYMENT, EntityType.EXPENSE, EntityType.INVOICE, EntityType.QUOTATION]),
  entityId: z.string().uuid("A valid financial record ID is required."),
  reason: z.string().trim().min(4, "Please provide an audit reversal reason (minimum 4 characters).").max(500),
});

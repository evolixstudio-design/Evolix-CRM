import {z} from 'zod';
import {OpportunityClassification,ProjectServiceType,SupportTicketCoverage} from '@prisma/client';

export const opportunityCreateSchema=z.object({
  clientId:z.string().uuid(),relatedProjectId:z.string().uuid().optional(),title:z.string().trim().min(1).max(250),description:z.string().max(10000).optional(),serviceType:z.nativeEnum(ProjectServiceType).optional(),classification:z.nativeEnum(OpportunityClassification).optional(),estimatedValue:z.number().nonnegative().max(9999999999.99).optional(),estimatedDays:z.number().int().nonnegative().max(3650).optional(),assignedToId:z.string().uuid().optional(),nextAction:z.string().max(1000).optional(),nextActionAt:z.date().optional()
}).strict();
export const opportunityClassificationSchema=z.object({
  classification:z.nativeEnum(OpportunityClassification),additionalAmount:z.number().nonnegative().max(9999999999.99).optional(),additionalDays:z.number().int().nonnegative().max(3650).optional(),reason:z.string().trim().max(2000).optional(),coverage:z.nativeEnum(SupportTicketCoverage).optional(),monthlyAmount:z.number().positive().max(999999999).optional(),billingFrequency:z.enum(['MONTHLY','QUARTERLY','ANNUALLY']).optional(),durationMonths:z.number().int().min(1).max(120).optional()
}).strict();

import { z } from 'zod';

export const lookupQuerySchema = z.object({
  kind: z.enum(['leads','clients','contacts', 'projects', 'sites', 'accounts', 'team','invoices']),
  search: z.string().trim().max(160).default(''),
  cursor: z.string().uuid().optional(),
  clientId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type LookupKind = z.infer<typeof lookupQuerySchema>['kind'];
export type LookupItem = { id: string; label: string; clientId?: string | null;projectId?:string|null;email?:string|null };
export type LookupResult = { items: LookupItem[]; nextCursor: string | null };

import { Prisma } from '@prisma/client';
import { AppError } from '@/lib/errors';

type Revision = {id: string; parentQuotationId: string | null; revisionNumber: number};
export async function lockQuotationRevision(tx: Prisma.TransactionClient, quotation: Revision) {
  const family = quotation.parentQuotationId || quotation.id;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'quotation_family_' + family}))`;
}

/** A draft replacement does not supersede a published offer; a published replacement does. */
export async function assertCurrentQuotationRevision(tx: Prisma.TransactionClient, quotation: Revision) {
  const family = quotation.parentQuotationId || quotation.id;
  const newer = await tx.quotation.findFirst({where: {
    OR: [{id: family}, {parentQuotationId: family}], revisionNumber: {gt: quotation.revisionNumber},
    isArchived: false, isReversed: false, status: {in: ['SENT', 'VIEWED', 'ACCEPTED', 'CONVERTED']},
  }, select: {id: true}});
  if (newer) throw AppError.conflict('This quotation revision has been superseded. Request the current published revision.');
}

import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { workflowActor } from './project-workflow.service';
import { recordHref } from '@/lib/navigation/record-links';

export const recordSearchSchema = z.object({ q: z.string().trim().min(2).max(100) }).strict();
export type RecordSearchResult = { kind: 'TASK' | 'PROJECT' | 'CLIENT' | 'LEAD'; id: string; name: string; description: string; href: string };

export async function searchRecords(actorId: string, raw: unknown): Promise<RecordSearchResult[]> {
  const { q } = recordSearchSchema.parse(raw);
  const actor = await prisma.$transaction(tx => workflowActor(tx, actorId));
  const founder = actor.role === 'CO_FOUNDER';
  const text = q.replace(/[\\%_]/g, '\\$&');
  const [tasks, projects, clients, leads] = await Promise.all([
    prisma.task.findMany({ where: { isArchived: false, project: {isArchived:false}, title: { contains: text, mode: 'insensitive' }, ...(!founder ? { OR: [{ assignedToId: actorId }, { assignedInternId: actorId }, { createdById: actorId }] } : {}) }, take: 4, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, title: true, status: true } }),
    prisma.project.findMany({ where: { isArchived: false, name: { contains: text, mode: 'insensitive' }, ...(!founder ? { OR: [{ ownerId: actorId }, { members: { some: { userId: actorId } } }] } : {}) }, take: 4, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, name: true, status: true } }),
    founder ? prisma.client.findMany({ where: { isArchived: false, OR: [{ name: { contains: text, mode: 'insensitive' } }, { companyName: { contains: text, mode: 'insensitive' } }] }, take: 4, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, name: true, status: true } }) : [],
    founder ? prisma.lead.findMany({ where: { isArchived: false, OR: [{ name: { contains: text, mode: 'insensitive' } }, { companyName: { contains: text, mode: 'insensitive' } }] }, take: 4, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, name: true, status: true } }) : [],
  ]);
  return [
    ...tasks.map(t => ({ kind: 'TASK' as const, id: t.id, name: t.title, description: t.status, href: recordHref('TASK', t.id)! })),
    ...projects.map(p => ({ kind: 'PROJECT' as const, id: p.id, name: p.name, description: p.status, href: recordHref('PROJECT', p.id)! })),
    ...clients.map(c => ({ kind: 'CLIENT' as const, id: c.id, name: c.name, description: c.status, href: recordHref('CLIENT', c.id)! })),
    ...leads.map(l => ({ kind: 'LEAD' as const, id: l.id, name: l.name, description: l.status, href: recordHref('LEAD', l.id)! })),
  ];
}

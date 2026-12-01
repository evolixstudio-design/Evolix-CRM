import { Prisma, ProjectServiceType } from '@prisma/client';
import { z } from 'zod';

export const checklistSchema = z.array(z.object({ id: z.string().min(1).max(80), title: z.string().min(1).max(200), required: z.boolean(), done: z.boolean() }).strict()).max(40);
export type WorkflowChecklist = z.infer<typeof checklistSchema>;
export function projectChecklist(type: ProjectServiceType): WorkflowChecklist {
  return [
    { id: 'brief', title: 'Scope and requirements confirmed', required: true, done: false },
    { id: 'assets', title: 'Required client assets received', required: true, done: false },
    { id: 'access', title: 'Required service access verified', required: ['WEBSITE','SOFTWARE','ECOMMERCE','SEO','AI_AUTOMATION'].includes(type), done: false },
  ];
}
export function handoverChecklist(): WorkflowChecklist {
  return ['Client delivery approved', 'Source files and access handed over', 'Backup or archive recorded', 'Training and support dates recorded'].map((title,index)=>({id:'handover-'+index,title,required:true,done:false}));
}
export function evaluateReadiness(input: { requiredAdvance: Prisma.Decimal.Value; paid: Prisma.Decimal.Value; checklist: unknown; ownerActive: boolean; teamAssigned: boolean; overrideReason?: string | null }) {
  const checklist=checklistSchema.parse(input.checklist);
  const remaining=Prisma.Decimal.max(0,new Prisma.Decimal(input.requiredAdvance).minus(input.paid));
  const blockers:string[]=[];
  if(!input.ownerActive) blockers.push('Assign an active project owner.');
  if(!input.teamAssigned) blockers.push('Assign the delivery team.');
  const operational:string[]=[];
  if(remaining.greaterThan(0)) operational.push('Required advance is not confirmed.');
  for(const item of checklist.filter(item=>item.required&&!item.done)) operational.push(item.title);
  if(!input.overrideReason) blockers.push(...operational);
  return {canStart:!blockers.length,blockers,remainingAdvance:remaining.toFixed(2),overridden:Boolean(input.overrideReason&&operational.length)};
}
export const workflowActionSchema=z.discriminatedUnion('action',[
  z.object({action:z.literal('INITIALISE'),contractValue:z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),requiredAdvance:z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),scopeSummary:z.string().trim().min(10).max(4000),reason:z.string().trim().min(10).max(2000)}),
  z.object({action:z.literal('CHECKLIST'),id:z.string(),done:z.boolean()}),
  z.object({action:z.literal('HANDOVER'),id:z.string(),done:z.boolean()}),
  z.object({action:z.literal('OVERRIDE'),reason:z.string().trim().min(10).max(2000)}),
  z.object({action:z.literal('CLEAR_OVERRIDE')}),
  z.object({action:z.literal('START')}),
  z.object({action:z.literal('APPROVE_DELIVERY')}),
  z.object({action:z.literal('FINAL_INVOICE')}),
  z.object({action:z.literal('FINANCIAL_WAIVER'),reason:z.string().trim().min(10).max(2000)}),
  z.object({action:z.literal('COMPLETE')}),
  z.object({action:z.literal('DELAY'),cause:z.enum(['CLIENT','INTERNAL','DEPENDENCY']),reason:z.string().trim().min(5).max(2000)}),
]);

export function deliveryPhases(type: ProjectServiceType): string[] {
  if(['BRANDING','THREE_D_ANIMATION','PRODUCT_PHOTOGRAPHY'].includes(type)) return ['Brief and assets','Concepts and production','Internal review','Client approval and handover'];
  if(['SOCIAL_MEDIA','DIGITAL_MARKETING','SEO'].includes(type)) return ['Discovery and baseline','Strategy and deliverables','Review and publish','Results and handover'];
  if(['WEBSITE','SOFTWARE','ECOMMERCE','AI_AUTOMATION'].includes(type)) return ['Discovery and scope','Design and implementation','Testing and review','Deployment and handover'];
  return ['Scope and planning','Delivery','Review and handover'];
}

import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {workflowActor} from './project-workflow.service';
import {evaluateReadiness} from '@/lib/workflows/project-readiness';
import {z} from 'zod';
export async function clientWorkspace(actorId:string,clientId:string){
 z.string().uuid().parse(clientId);return prisma.$transaction(async tx=>{
  const actor=await workflowActor(tx,actorId);const founder=actor.role==='CO_FOUNDER';
  const client=await tx.client.findFirst({where:{id:clientId,isArchived:false,...(founder?{}:{OR:[{assignedToId:actorId},{assignedInternId:actorId},{projects:{some:{OR:[{ownerId:actorId},{members:{some:{userId:actorId}}}]}}}]})},select:{id:true,name:true,status:true}});if(!client)throw AppError.notFound('Assigned client not found.');
  const projects=await tx.project.findMany({
   where:{clientId,isArchived:false,...(founder?{}:{OR:[{ownerId:actorId},{members:{some:{userId:actorId}}}]})},orderBy:{updatedAt:'desc'},take:50,
   select:{id:true,name:true,status:true,serviceType:true,deadline:true,
    owner:{select:{name:true,isActive:true}},members:{select:{user:{select:{isActive:true}}}},
    onboardingWorkflow:{select:{requiredAdvance:true,checklist:true,overrideReason:true,deliveryApprovedAt:true}},
    _count:{select:{tasks:{where:{isArchived:false,status:{notIn:['COMPLETED','CANCELLED']}}}}}
   }
  });
  const payments=await tx.payment.groupBy({by:['projectId'],where:{clientId,projectId:{in:projects.map(p=>p.id)},status:{in:['PAID','PARTIAL']},isArchived:false,isReversed:false},_sum:{amount:true}});
  const quotations=founder?await tx.quotation.findMany({where:{clientId,isArchived:false},orderBy:{createdAt:'desc'},take:25,select:{id:true,quotationNumber:true,status:true,totalAmount:true,convertedProjectId:true}}):[];
  const invoices=founder?await tx.invoice.findMany({where:{clientId,isArchived:false,isReversed:false},orderBy:{createdAt:'desc'},take:25,select:{id:true,invoiceNumber:true,status:true,totalAmount:true,projectId:true}}):[];
  const requests=founder?await tx.opportunity.findMany({where:{clientId},orderBy:{createdAt:'desc'},take:25,select:{id:true,title:true,classification:true,status:true,relatedProjectId:true,nextAction:true}}):[];
  return {client,canManage:founder,projects:projects.map(p=>{const readiness=p.onboardingWorkflow?evaluateReadiness({requiredAdvance:p.onboardingWorkflow.requiredAdvance,paid:payments.find(x=>x.projectId===p.id)?._sum.amount||0,checklist:p.onboardingWorkflow.checklist,ownerActive:Boolean(p.owner?.isActive),teamAssigned:p.members.some(m=>m.user.isActive),overrideReason:p.onboardingWorkflow.overrideReason}):null;return {id:p.id,name:p.name,status:p.status,serviceType:p.serviceType,deadline:p.deadline,owner:p.owner?.name||null,remainingTasks:p._count.tasks,blockers:readiness?.blockers||['Review legacy project readiness.'],nextAction:p.status==='COMPLETED'?'Support or new request':p.status==='PLANNING'?readiness?.canStart?'Start delivery':'Resolve readiness blockers':p._count.tasks?'Complete assigned work':p.onboardingWorkflow?.deliveryApprovedAt?'Prepare financial clearance and handover':'Obtain client approval'}}),quotations,invoices,requests};
 },{timeout:20000});
}
export async function agencyNextActions(actorId:string){return prisma.$transaction(async tx=>{
 const actor=await workflowActor(tx,actorId);const founder=actor.role==='CO_FOUNDER';const [tasks,projects,corrections]=await Promise.all([
  tx.task.findMany({where:{isArchived:false,status:{notIn:['COMPLETED','CANCELLED']},...(founder?{}:{OR:[{assignedToId:actorId},{assignedInternId:actorId}]})},orderBy:[{dueDate:'asc'},{updatedAt:'desc'}],take:8,select:{id:true,title:true,status:true,dueDate:true,projectId:true}}),
  tx.project.findMany({where:{isArchived:false,status:{notIn:['COMPLETED','CANCELLED']},...(founder?{}:{OR:[{ownerId:actorId},{members:{some:{userId:actorId}}}]})},orderBy:{updatedAt:'desc'},take:8,select:{id:true,name:true,status:true,owner:{select:{name:true}},onboardingWorkflow:{select:{delayCause:true,delayReason:true,deliveryApprovedAt:true}}}}),
  founder?tx.attendanceCorrectionRequest.count({where:{status:'PENDING'}}):Promise.resolve(0)
 ]);return {founder,tasks,projects:projects.map(p=>({id:p.id,name:p.name,status:p.status,owner:p.owner?.name||'Unassigned',nextAction:p.onboardingWorkflow?.delayReason?`${p.onboardingWorkflow.delayCause}: ${p.onboardingWorkflow.delayReason}`:p.status==='PLANNING'?'Review advance and onboarding readiness':p.onboardingWorkflow?.deliveryApprovedAt?'Review final billing and handover':'Continue delivery and review'})),pendingAttendanceCorrections:corrections};
 },{timeout:20000})}

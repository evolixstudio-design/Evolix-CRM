import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {workflowActor} from './project-workflow.service';
import {evaluateReadiness} from '@/lib/workflows/project-readiness';
import {z} from 'zod';
export async function clientWorkspace(actorId:string,clientId:string){
 z.string().uuid().parse(clientId);return prisma.$transaction(async tx=>{
  const actor=await workflowActor(tx,actorId);const founder=actor.role==='CO_FOUNDER';
  const client=await tx.client.findFirst({where:{id:clientId,isArchived:false,...(founder?{}:{OR:[{assignedToId:actorId},{assignedInternId:actorId},{projects:{some:{OR:[{ownerId:actorId},{members:{some:{userId:actorId}}}]}}}]})},select:{id:true,name:true,status:true,contactLinks:{select:{isPrimary:true,contact:{select:{id:true,name:true,email:true,phone:true}}}}}});if(!client)throw AppError.notFound('Assigned client not found.');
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
  const requests=founder?await tx.opportunity.findMany({where:{clientId,isArchived:false},orderBy:{createdAt:'desc'},take:25,select:{id:true,title:true,description:true,classification:true,status:true,relatedProjectId:true,nextAction:true,quotations:{where:{isArchived:false},orderBy:{revisionNumber:'desc'},take:1,select:{id:true,quotationNumber:true,revisionNumber:true,status:true}}}}):[];
  return {client,canManage:founder,projects:projects.map(p=>{const readiness=p.onboardingWorkflow?evaluateReadiness({requiredAdvance:p.onboardingWorkflow.requiredAdvance,paid:payments.find(x=>x.projectId===p.id)?._sum.amount||0,checklist:p.onboardingWorkflow.checklist,ownerActive:Boolean(p.owner?.isActive),teamAssigned:p.members.some(m=>m.user.isActive),overrideReason:p.onboardingWorkflow.overrideReason}):null;return {id:p.id,name:p.name,status:p.status,serviceType:p.serviceType,deadline:p.deadline,owner:p.owner?.name||null,remainingTasks:p._count.tasks,blockers:readiness?.blockers||['Review legacy project readiness.'],nextAction:p.status==='COMPLETED'?'Support or new request':p.status==='PLANNING'?readiness?.canStart?'Start delivery':'Resolve readiness blockers':p._count.tasks?'Complete assigned work':p.onboardingWorkflow?.deliveryApprovedAt?'Prepare financial clearance and handover':'Obtain client approval'}}),quotations,invoices,requests};
 },{timeout:20000});
}
export async function agencyNextActions(actorId:string){
 z.string().uuid().parse(actorId);
 type Snapshot={founder:boolean;pendingAttendanceCorrections:number;taskCount:number;tasks:{id:string;title:string;status:string;dueDate:string|null;projectId:string|null}[];projects:{id:string;name:string;status:string;owner:string;nextAction:string}[]};
 const [row]=await prisma.$queryRaw<{snapshot:Snapshot}[]>`
 WITH actor AS (SELECT id,role FROM users WHERE id=${actorId}::uuid AND "isActive"),
 my_tasks AS (SELECT t.* FROM tasks t JOIN actor a ON t."assignedToId"=a.id OR t."assignedInternId"=a.id WHERE NOT t."isArchived" AND t.status NOT IN ('COMPLETED','CANCELLED','DECLINED'))
 SELECT jsonb_build_object('founder',a.role='CO_FOUNDER',
 'pendingAttendanceCorrections',CASE WHEN a.role='CO_FOUNDER' THEN (SELECT COUNT(*) FROM attendance_correction_requests WHERE status='PENDING') ELSE 0 END,
 'taskCount',(SELECT COUNT(*) FROM my_tasks),
 'tasks',(SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t."dueDate" ASC NULLS LAST,t.id),'[]'::jsonb) FROM (SELECT id,title,status,"dueDate" AT TIME ZONE 'UTC' AS "dueDate","projectId" FROM my_tasks ORDER BY "dueDate" ASC NULLS LAST,id LIMIT 6) t),
 'projects',(SELECT COALESCE(jsonb_agg(row_to_json(p) ORDER BY p.updated DESC),'[]'::jsonb) FROM (
   SELECT p.id,p.name,p.status,p."updatedAt" updated,COALESCE(u.name,'Unassigned') owner,
     CASE WHEN o."delayReason" IS NOT NULL THEN o."delayReason" WHEN p.status='PLANNING' THEN 'Complete advance and onboarding' WHEN o."deliveryApprovedAt" IS NOT NULL THEN 'Review billing and handover' ELSE 'Continue delivery and review' END "nextAction"
   FROM projects p LEFT JOIN users u ON u.id=p."ownerId" LEFT JOIN project_onboardings o ON o."projectId"=p.id
   WHERE NOT p."isArchived" AND p.status NOT IN ('COMPLETED','CANCELLED') AND (p."ownerId"=a.id OR EXISTS(SELECT 1 FROM project_members pm WHERE pm."projectId"=p.id AND pm."userId"=a.id))
   ORDER BY p."updatedAt" DESC LIMIT 4) p)) snapshot FROM actor a`;
 if(!row)throw AppError.unauthorized('Sign in with an active account.');
 return row.snapshot;
}

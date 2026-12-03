import {checklistSchema} from '@/lib/workflows/project-readiness';
import {lockQuotationRevision,assertCurrentQuotationRevision} from './quotation-revision';
import { createHash,randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { AppError } from '@/lib/errors';
import { freezeQuotation, quotationSnapshotMatches, lockProjectWorkflow, workflowActor } from './project-workflow.service';
export const clientLinkSchema=z.object({kind:z.enum(['QUOTATION_ACCEPTANCE','ONBOARDING','DELIVERY_APPROVAL']),quotationId:z.string().uuid().optional(),projectId:z.string().uuid().optional(),expiresDays:z.number().int().min(1).max(30).default(7)}).strict();
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
const hash=(token:string)=>createHash('sha256').update(tokenSchema.parse(token)).digest('hex');
async function deliveryScopeHash(tx:Prisma.TransactionClient,projectId:string){
 const workflow=await tx.projectOnboarding.findUniqueOrThrow({where:{projectId},select:{acceptedScope:true}});
 const tasks=await tx.task.findMany({where:{projectId,isArchived:false},orderBy:{id:'asc'},select:{id:true,title:true,description:true,status:true,updatedAt:true}});
 return createHash('sha256').update(JSON.stringify({scope:workflow.acceptedScope,tasks})).digest('hex');
}
export async function issueClientLink(actorId:string,raw:unknown){
 const input=clientLinkSchema.parse(raw);const token=randomBytes(32).toString('hex');
 const data=await prisma.$transaction(async tx=>{
  await workflowActor(tx,actorId,true);let scopeHash:string|undefined;
  if(input.kind==='QUOTATION_ACCEPTANCE'){
   if(!input.quotationId||input.projectId)throw AppError.unprocessableEntity('Select the quotation to share.');
   await tx.$queryRaw`SELECT id FROM quotations WHERE id=${input.quotationId}::uuid FOR UPDATE`;
   const q=await tx.quotation.findFirst({where:{id:input.quotationId,isArchived:false}});
   if(!q||!['SENT','VIEWED'].includes(q.status))throw AppError.conflict('Publish an unaccepted quotation before sharing it.');
   await lockQuotationRevision(tx,q);await assertCurrentQuotationRevision(tx,q);
   if(q.validUntil&&q.validUntil<new Date())throw AppError.conflict('Quotation validity has ended. Publish a new revision.');
   scopeHash=(await freezeQuotation(tx,q.id)).scopeHash;
  }else{
   if(!input.projectId||input.quotationId)throw AppError.unprocessableEntity('Select the project to share.');
   await lockProjectWorkflow(tx,input.projectId);
   const p=await tx.project.findFirst({where:{id:input.projectId,isArchived:false},include:{onboardingWorkflow:true}});
   if(!p?.onboardingWorkflow||['COMPLETED','CANCELLED'].includes(p.status))throw AppError.conflict('This project is unavailable for client actions.');
   if(input.kind==='DELIVERY_APPROVAL')scopeHash=await deliveryScopeHash(tx,p.id);
  }
  const link=await tx.clientActionLink.create({data:{kind:input.kind,quotationId:input.quotationId,projectId:input.projectId,scopeHash,tokenHash:hash(token),expiresAt:new Date(Date.now()+input.expiresDays*86400000),createdById:actorId}});
  await tx.activityLog.create({data:{userId:actorId,action:'PROJECT_UPDATED',entityType:input.projectId?'PROJECT':'QUOTATION',entityId:input.projectId||input.quotationId!,metadata:{operation:'CLIENT_LINK_CREATED',linkId:link.id,kind:link.kind}}});
  return {id:link.id,expiresAt:link.expiresAt};
 },{timeout:20000});return {...data,token};
}
async function findLink(tx:Prisma.TransactionClient,token:string){
 const link=await tx.clientActionLink.findUnique({where:{tokenHash:hash(token)}});
 if(!link||link.revokedAt||link.expiresAt.getTime()<=Date.now())throw AppError.notFound('This private link has expired or was revoked. Ask your agency contact for a new link.');
 await workflowActor(tx,link.createdById,true);return link;
}
function deliveryReceipt(value:Prisma.JsonValue|null,version:string|null){
 const reviews=value&&typeof value==='object'&&!Array.isArray(value)?value.deliveryReviews:null;
 if(!Array.isArray(reviews))return null;
 const receipt=reviews.findLast(item=>item&&typeof item==='object'&&!Array.isArray(item)&&item.version===version);
 return receipt&&typeof receipt==='object'&&!Array.isArray(receipt)?{decision:String(receipt.decision),submittedAt:String(receipt.submittedAt)}:null;
}
export async function readClientLink(token:string){
 return prisma.$transaction(async tx=>{
  const link=await findLink(tx,token);
  if(link.kind==='QUOTATION_ACCEPTANCE'){
   const q=await tx.quotation.findFirst({where:{id:link.quotationId!,isArchived:false},include:{scopeSnapshot:true,items:{orderBy:{order:'asc'}}}});
   if(!q?.scopeSnapshot||q.scopeSnapshot.scopeHash!==link.scopeHash)throw AppError.conflict('This quotation version is unavailable. Request a new link.');
   if(!quotationSnapshotMatches(q,q.scopeSnapshot))throw AppError.conflict('This quotation differs from its published revision. Ask for a reconciled copy.');
   const completed=Boolean(link.consumedAt||q.scopeSnapshot.acceptedAt||['ACCEPTED','CONVERTED'].includes(q.status));
   if(!completed){await assertCurrentQuotationRevision(tx,q);if(q.validUntil&&q.validUntil<new Date())throw AppError.conflict('Quotation validity has ended. Request a current revision.');}
   const scope=z.object({quotationNumber:z.string(),contactName:z.string(),companyName:z.string().nullable(),currency:z.string(),terms:z.string().nullable(),totalAmount:z.string(),discountAmount:z.string(),items:z.array(z.object({description:z.string(),quantity:z.number(),unitRate:z.string(),amount:z.string()}))}).parse(q.scopeSnapshot.scope);
   return {kind:link.kind,version:link.scopeHash,decision:null,completed,expiresAt:link.expiresAt,title:q.quotationNumber,scope:{...scope,revisionNumber:q.revisionNumber,validUntil:q.validUntil,acceptedAt:q.scopeSnapshot.acceptedAt},checklist:[]};
  }
  const project=await tx.project.findFirst({where:{id:link.projectId!,isArchived:false},include:{onboardingWorkflow:true}});
  if(!project?.onboardingWorkflow||project.status==='CANCELLED')throw AppError.notFound('Project unavailable.');
  if(link.kind==='DELIVERY_APPROVAL'&&link.scopeHash!==await deliveryScopeHash(tx,project.id))throw AppError.conflict('Project deliverables changed. Ask your agency contact for a new approval link.');
  const receipt=link.kind==='DELIVERY_APPROVAL'?deliveryReceipt(project.onboardingWorkflow.clientSubmission,link.scopeHash):null;
  return {kind:link.kind,version:link.scopeHash,decision:receipt?.decision||null,completed:Boolean(link.consumedAt||receipt),expiresAt:link.expiresAt,title:project.name,scope:null,checklist:link.kind==='ONBOARDING'?project.onboardingWorkflow.checklist:[]};
 },{timeout:20000});
}
export const clientSubmissionSchema=z.object({confirmed:z.literal(true),name:z.string().trim().min(2).max(200),notes:z.string().trim().max(10000).default(''),answers:z.array(z.object({id:z.string().min(1).max(80),value:z.string().trim().max(1000)}).strict()).max(40).optional(),decision:z.enum(['APPROVE','CHANGES_REQUESTED']).default('APPROVE')}).strict();
export async function submitClientLink(token:string,raw:unknown){
 const input=clientSubmissionSchema.parse(raw);return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM client_action_links WHERE "tokenHash"=${hash(token)} FOR UPDATE`;
  const link=await findLink(tx,token);if(input.decision==='CHANGES_REQUESTED'&&link.kind!=='DELIVERY_APPROVAL')throw AppError.badRequest('Use changes requested only for delivery review.');if(link.consumedAt)return {completed:true};
  if(link.kind==='QUOTATION_ACCEPTANCE'){
   await tx.$queryRaw`SELECT id FROM quotations WHERE id=${link.quotationId}::uuid FOR UPDATE`;
   const q=await tx.quotation.findFirst({where:{id:link.quotationId!,isArchived:false},include:{scopeSnapshot:true,items:{orderBy:{order:'asc'}}}});
   if(q){await lockQuotationRevision(tx,q);if(q.scopeSnapshot?.acceptedAt&&['ACCEPTED','CONVERTED'].includes(q.status))return {completed:true};await assertCurrentQuotationRevision(tx,q);}
   if(!q?.scopeSnapshot||q.scopeSnapshot.scopeHash!==link.scopeHash||!['SENT','VIEWED'].includes(q.status)||q.validUntil&&q.validUntil<new Date())throw AppError.conflict('This quotation is no longer available for acceptance.');
   await tx.quotation.update({where:{id:q.id},data:{status:'ACCEPTED'}});await freezeQuotation(tx,q.id,true);
  }else{
   await lockProjectWorkflow(tx,link.projectId!);
   const p=await tx.project.findFirst({where:{id:link.projectId!,isArchived:false},include:{onboardingWorkflow:true}});
   if(!p?.onboardingWorkflow||['COMPLETED','CANCELLED'].includes(p.status))throw AppError.conflict('Project no longer accepts submissions.');
   if(link.kind==='DELIVERY_APPROVAL'&&link.scopeHash!==await deliveryScopeHash(tx,p.id))throw AppError.conflict('Project deliverables changed. Ask your agency contact for a new approval link.');
   const existing=p.onboardingWorkflow.clientSubmission&&typeof p.onboardingWorkflow.clientSubmission==='object'&&!Array.isArray(p.onboardingWorkflow.clientSubmission)?p.onboardingWorkflow.clientSubmission:{};
   if(link.kind==='ONBOARDING'){
    if(input.answers){
      const checklist=checklistSchema.parse(p.onboardingWorkflow.checklist);
      if(new Set(input.answers.map(answer=>answer.id)).size!==input.answers.length||input.answers.some(answer=>!checklist.some(item=>item.id===answer.id)))throw AppError.badRequest('The required information changed. Reopen this link and review its fields.');
      const missing=checklist.filter(item=>item.required&&!input.answers?.some(answer=>answer.id===item.id&&answer.value.length>=10));
      if(missing.length)throw AppError.badRequest('Complete the required information: '+missing.map(item=>item.title).join(', '));
    }else if(input.notes.length<10)throw AppError.badRequest('Provide the requested brief and asset locations.');
    await tx.projectOnboarding.update({where:{projectId:p.id},data:{clientSubmission:{...existing,...input,submittedAt:new Date().toISOString()}}});
   }else{
    if(deliveryReceipt(p.onboardingWorkflow.clientSubmission,link.scopeHash))return {completed:true};
    if(input.decision==='CHANGES_REQUESTED'&&input.notes.length<10)throw AppError.badRequest('Explain the requested changes in at least 10 characters.');
    const reviews=Array.isArray(existing.deliveryReviews)?existing.deliveryReviews:[];
    await tx.projectOnboarding.update({where:{projectId:p.id},data:{clientSubmission:{...existing,deliveryReviews:[...reviews.slice(-49),{version:link.scopeHash,linkId:link.id,name:input.name,notes:input.notes,decision:input.decision,submittedAt:new Date().toISOString()}]},deliveryApprovedAt:input.decision==='APPROVE'?new Date():null,deliveryApprovedById:null}});
   }
  }
  await tx.clientActionLink.update({where:{id:link.id},data:{consumedAt:new Date()}});
  await tx.activityLog.create({data:{userId:link.createdById,action:'PROJECT_UPDATED',entityType:link.projectId?'PROJECT':'QUOTATION',entityId:link.projectId||link.quotationId!,metadata:{operation:'CLIENT_'+link.kind,linkId:link.id,submittedBy:input.name,decision:input.decision,version:link.scopeHash}}});
  return {completed:true};
 },{timeout:20000});
}
export async function revokeClientLink(actorId:string,id:string){z.string().uuid().parse(id);return prisma.$transaction(async tx=>{await workflowActor(tx,actorId,true);return tx.clientActionLink.update({where:{id},data:{revokedAt:new Date()},select:{id:true,revokedAt:true}})})}

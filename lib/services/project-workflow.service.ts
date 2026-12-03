import {evidenceHash} from '@/lib/workflows/work-calendar';
import {readReadinessOverride} from '@/lib/workflows/project-readiness';
import {lockQuotationRevision,assertCurrentQuotationRevision} from './quotation-revision';
import { createHash } from 'node:crypto';
import { Prisma, ProjectServiceType, ProjectStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { AppError } from '@/lib/errors';
import { allocateNextSequence, withSequenceRetry } from '@/lib/db/sequence';
import { checklistSchema, deliveryPhases, evaluateReadiness, handoverChecklist, projectChecklist, workflowActionSchema } from '@/lib/workflows/project-readiness';

export async function workflowActor(tx: Prisma.TransactionClient, actorId: string, founder = false) {
  const actor=await tx.user.findUnique({where:{id:actorId},select:{id:true,isActive:true,role:true}});
  if(!actor?.isActive) throw AppError.unauthorized('Sign in with an active account.');
  if(founder&&actor.role!=='CO_FOUNDER') throw AppError.forbidden('Founder approval is required.');
  return actor;
}

export async function lockProjectWorkflow(tx: Prisma.TransactionClient, projectId: string) {
  z.string().uuid().parse(projectId);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'project_workflow_'+projectId}))`;
}

export async function assertProjectWorkMutable(tx:Prisma.TransactionClient,projectId:string){
  await lockProjectWorkflow(tx,projectId);
  const project=await tx.project.findUniqueOrThrow({where:{id:projectId},select:{status:true,isArchived:true}});
  if(project.isArchived||['COMPLETED','CANCELLED'].includes(project.status))throw AppError.conflict('Project work is closed. Open an included revision or a separate client request before changing delivery records.');
}

/** Delivery edits require a fresh approval, including edits after a client submitted its link. */
export async function invalidateDeliveryApproval(tx:Prisma.TransactionClient,projectId:string){
 await tx.projectOnboarding.updateMany({where:{projectId,deliveryApprovedAt:{not:null}},data:{deliveryApprovedAt:null,deliveryApprovedById:null}});
}

export function quotationScope(quotation: {id?:string;revisionNumber?:number;clientId?:string|null;leadId?:string|null;email?:string|null;phone?:string|null;validUntil?:Date|null;subtotal?:Prisma.Decimal;taxRate?:Prisma.Decimal;quotationNumber:string;contactName:string;companyName:string|null;currency:string;terms:string|null;notes?:string|null;totalAmount:Prisma.Decimal;discountAmount:Prisma.Decimal;items:{description:string;quantity:number;unitRate:Prisma.Decimal;amount:Prisma.Decimal}[]}, versioned=false) {
  // Conversion may resolve a client ID; the frozen offer protects the recipient and commercial details.
  const scope={...(versioned?{schemaVersion:2,quotationId:quotation.id,revisionNumber:quotation.revisionNumber,email:quotation.email,phone:quotation.phone,validUntil:quotation.validUntil?.toISOString()||null,subtotal:quotation.subtotal?.toFixed(2),taxRate:quotation.taxRate?.toFixed(2)}:{}),quotationNumber:quotation.quotationNumber,contactName:quotation.contactName,companyName:quotation.companyName,currency:quotation.currency,terms:quotation.terms,commercialMetadata:quotation.notes||null,totalAmount:quotation.totalAmount.toFixed(2),discountAmount:quotation.discountAmount.toFixed(2),items:quotation.items.map(item=>({description:item.description,quantity:item.quantity,unitRate:item.unitRate.toFixed(2),amount:item.amount.toFixed(2)}))};
  return {scope,scopeHash:createHash('sha256').update(JSON.stringify(scope)).digest('hex')};
}

/** Keep the original digest compatible while checking the expanded revision evidence on new snapshots. */
export function quotationSnapshotMatches(quotation:Parameters<typeof quotationScope>[0],snapshot:{scope:Prisma.JsonValue;scopeHash:string}){
  if(!snapshot.scope||typeof snapshot.scope!=='object'||Array.isArray(snapshot.scope))return false;
  const scope=snapshot.scope as {schemaVersion?:number;revisionHash?:string};
  const legacy=quotationScope(quotation),revision=quotationScope(quotation,true);
  const {revisionHash,...stored}=scope;
  if(revisionHash)return snapshot.scopeHash===legacy.scopeHash&&revisionHash===revision.scopeHash&&evidenceHash(stored)===evidenceHash(revision.scope);
  const expected=scope.schemaVersion===2?revision:legacy;
  return snapshot.scopeHash===expected.scopeHash&&evidenceHash(stored)===evidenceHash(expected.scope);
}

export async function freezeQuotation(tx:Prisma.TransactionClient,quotationId:string,accepted=false){
  const quotation=await tx.quotation.findUniqueOrThrow({where:{id:quotationId},include:{items:{orderBy:{order:'asc'}}}});
  const existing=await tx.quotationScopeSnapshot.findUnique({where:{quotationId}});
  if(existing&&!quotationSnapshotMatches(quotation,existing))throw AppError.conflict('Published quotation scope changed. Create a new revision.');
  const legacy=quotationScope(quotation),revision=quotationScope(quotation,true);
  return tx.quotationScopeSnapshot.upsert({where:{quotationId},create:{quotationId,scope:{...revision.scope,revisionHash:revision.scopeHash},scopeHash:legacy.scopeHash,acceptedAt:accepted?new Date():null},update:accepted?{acceptedAt:existing?.acceptedAt||new Date()}:{}});
}

async function createDeliveryPlan(tx:Prisma.TransactionClient,project:{id:string;clientId:string;ownerId:string|null;serviceType:ProjectServiceType},actorId:string){
  const phases=deliveryPhases(project.serviceType);
  for(let order=0;order<phases.length;order++){
    const name=phases[order];
    const phase=await tx.projectPhase.create({data:{projectId:project.id,name,order}});
    await tx.task.create({data:{projectId:project.id,clientId:project.clientId,phaseId:phase.id,title:name,createdById:actorId,assignedToId:project.ownerId,status:'ASSIGNED'}});
  }
  if(project.ownerId) await tx.projectMember.createMany({data:[{projectId:project.id,userId:project.ownerId,role:'OWNER'}],skipDuplicates:true});
}

async function invoiceDraft(tx:Prisma.TransactionClient,project:{id:string;clientId:string;currency:string},actorId:string,amount:Prisma.Decimal,description:string){
  return tx.invoice.create({data:{invoiceNumber:await allocateNextSequence('INVOICE',tx),projectId:project.id,clientId:project.clientId,createdById:actorId,currency:project.currency,status:'DRAFT',subtotal:amount,totalAmount:amount,items:{create:{description,quantity:1,unitRate:amount,amount}}}});
}

export async function activateQuotation(actorId:string,quotationId:string,input:{serviceType?:ProjectServiceType;clientId?:string;advancePercent?:number}={}){
  z.string().uuid().parse(quotationId);
  return withSequenceRetry(()=>prisma.$transaction(async tx=>{
    await workflowActor(tx,actorId,true);
    await tx.$queryRaw`SELECT id FROM quotations WHERE id=${quotationId}::uuid FOR UPDATE`;
    const quote=await tx.quotation.findUnique({where:{id:quotationId},include:{items:{orderBy:{order:'asc'}},convertedProject:{include:{onboardingWorkflow:true}},opportunity:{select:{serviceType:true}}}});
    if(!quote||quote.isArchived) throw AppError.notFound('Quotation not found.');
    if(quote.status!=='ACCEPTED'&&!quote.convertedProjectId) throw AppError.conflict('Accept the quotation before creating its project.');
    if(quote.status==='CONVERTED'&&!quote.convertedProjectId) throw AppError.conflict('Reconcile the legacy conversion before trying again.');
    if(input.clientId&&quote.clientId&&input.clientId!==quote.clientId)throw AppError.conflict('Use the client linked to this quotation.');
    let project=quote.convertedProject;
    if(!project){
      await lockQuotationRevision(tx,quote);await assertCurrentQuotationRevision(tx,quote);
      if(quote.clientId&&input.clientId&&quote.clientId!==input.clientId) throw AppError.conflict('Use the business already linked to this quotation.');
      let clientId=quote.clientId||input.clientId;
      if(clientId){const client=await tx.client.findFirst({where:{id:clientId,isArchived:false}});if(!client)throw AppError.notFound('Selected client is unavailable.');}
      else{
        // A business is created from this accepted document; never merge people by phone/email.
        const client=await tx.client.create({data:{name:quote.companyName||quote.contactName,companyName:quote.companyName,email:quote.email,phone:quote.phone,convertedFromLeadId:quote.leadId,status:'ONBOARDING'}});clientId=client.id;
      }
      await tx.onboarding.upsert({where:{clientId},create:{clientId,status:'NOT_STARTED',contactInfo:quote.contactName},update:{}});
      const snapshot=await freezeQuotation(tx,quote.id,true);
      const serviceType=input.serviceType&&input.serviceType!=='OTHER'?input.serviceType:quote.opportunity?.serviceType||'OTHER';
      const created=await tx.project.create({data:{clientId,name:`${quote.companyName||quote.contactName} · ${quote.quotationNumber}`,serviceType,status:'PLANNING',ownerId:actorId,contractValue:quote.totalAmount,originalContractValue:quote.totalAmount,currency:quote.currency,contractType:'FIXED_PRICE',notes:`Scope: ${quote.quotationNumber}`}});
      const percent=z.number().min(0).max(100).parse(input.advancePercent??50);
      const advance=quote.totalAmount.mul(percent).div(100).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN);
      const invoice=advance.greaterThan(0)?await invoiceDraft(tx,created,actorId,advance,`Advance for ${quote.quotationNumber} (${percent}%)`):null;
      await tx.projectOnboarding.create({data:{projectId:created.id,quotationId:quote.id,advanceInvoiceId:invoice?.id,requiredAdvance:advance,acceptedScope:snapshot.scope as Prisma.InputJsonObject,checklist:projectChecklist(serviceType),handoverChecklist:handoverChecklist()}});
      await createDeliveryPlan(tx,created,actorId);
      await tx.quotation.update({where:{id:quote.id},data:{clientId,status:'CONVERTED',convertedProjectId:created.id}});
      if(quote.leadId)await tx.lead.update({where:{id:quote.leadId},data:{salesStage:'WON'}});
      await tx.activityLog.create({data:{userId:actorId,action:'PROJECT_CREATED',entityType:'PROJECT',entityId:created.id,metadata:{operation:'ACCEPTED_QUOTATION_ACTIVATION',quotationId:quote.id,advanceInvoiceId:invoice?.id||null}}});
      project=await tx.project.findUniqueOrThrow({where:{id:created.id},include:{onboardingWorkflow:true}});
    }
    return {quotationId:quote.id,quotationNumber:quote.quotationNumber,clientId:project.clientId,leadId:quote.leadId,projectId:project.id,projectUrl:`/projects?projectId=${project.id}`,projectName:project.name,contractValue:Number(project.contractValue||0),currency:project.currency,contractType:project.contractType,notes:project.notes,serviceType:project.serviceType,onboardingId:project.onboardingWorkflow?.id||null,advanceInvoiceId:project.onboardingWorkflow?.advanceInvoiceId||null};
  },{maxWait:15000,timeout:30000}));
}

async function readWorkflow(tx:Prisma.TransactionClient,projectId:string){
  const project=await tx.project.findFirst({where:{id:projectId,isArchived:false},include:{onboardingWorkflow:true,owner:{select:{id:true,name:true,isActive:true}},members:{select:{userId:true,user:{select:{isActive:true}}}}}});
  if(!project)throw AppError.notFound('Project not found.');
  const workflow=project.onboardingWorkflow;
  const invoiceIds=[workflow?.advanceInvoiceId,workflow?.finalInvoiceId].filter((id):id is string=>Boolean(id));
  const payments=await tx.payment.aggregate({where:{clientId:project.clientId,isArchived:false,isReversed:false,status:{in:['PAID','PARTIAL']},OR:[{projectId},...(invoiceIds.length?[{invoiceId:{in:invoiceIds}}]:[])]},_sum:{amount:true}});
  const paid=payments._sum.amount||new Prisma.Decimal(0);
  const readiness=workflow?evaluateReadiness({requiredAdvance:workflow.requiredAdvance,paid,checklist:workflow.checklist,ownerActive:Boolean(project.owner?.isActive),teamAssigned:project.members.some(member=>member.user.isActive),overrideReason:workflow.overrideReason}):{canStart:false,blockers:['Review and initialise this legacy project workflow.'],remainingAdvance:'0.00',overridden:false,gates:[]};
  return {project,workflow,paid,readiness};
}

export async function getProjectWorkflow(actorId:string,projectId:string){
  z.string().uuid().parse(projectId);
  return prisma.$transaction(async tx=>{
    const actor=await workflowActor(tx,actorId);const {project,workflow,paid,readiness}=await readWorkflow(tx,projectId);
    if(actor.role!=='CO_FOUNDER'&&project.ownerId!==actorId&&!project.members.some(member=>member.userId===actorId))throw AppError.forbidden('This project is not assigned to you.');
    const openTasks=await tx.task.count({where:{projectId,isArchived:false,status:{notIn:['COMPLETED','CANCELLED']}}});
    const closureGates=[{id:'delivery',title:'Client delivery approval',done:Boolean(workflow?.deliveryApprovedAt)},{id:'tasks',title:'All project tasks complete',done:openTasks===0},{id:'finance',title:'Financial clearance or reviewed waiver',done:Boolean(workflow?.financialWaiverReason)||paid.gte(project.contractValue||0)},{id:'handover',title:'Source/access, backup and support handover',done:Boolean(workflow)&&!checklistSchema.parse(workflow!.handoverChecklist).some(x=>x.required&&!x.done)}];
    const exception=readReadinessOverride(workflow?.overrideReason);
    return {projectId,currency:project.currency,owner:project.owner,closureGates,exceptionOwnerId:actor.role==='CO_FOUNDER'?exception?.ownerId:undefined,initialised:Boolean(workflow),status:project.status,contractValue:actor.role==='CO_FOUNDER'?(project.contractValue?.toFixed(2)??null):undefined,canManage:actor.role==='CO_FOUNDER',checklist:workflow?checklistSchema.parse(workflow.checklist):[],handoverChecklist:workflow?checklistSchema.parse(workflow.handoverChecklist):[],readiness:{...readiness,remainingAdvance:actor.role==='CO_FOUNDER'?readiness.remainingAdvance:undefined},requiredAdvance:actor.role==='CO_FOUNDER'?workflow?.requiredAdvance.toFixed(2):undefined,confirmedPayments:actor.role==='CO_FOUNDER'?paid.toFixed(2):undefined,advanceInvoiceId:actor.role==='CO_FOUNDER'?workflow?.advanceInvoiceId:undefined,finalInvoiceId:actor.role==='CO_FOUNDER'?workflow?.finalInvoiceId:undefined,quotationId:workflow?.quotationId,clientId:project.clientId,deliveryApprovedAt:workflow?.deliveryApprovedAt,delayCause:workflow?.delayCause,delayReason:workflow?.delayReason,clientSubmission:actor.role==='CO_FOUNDER'?workflow?.clientSubmission:undefined,overrideReason:exception?.reason};
  },{timeout:20000});
}

export async function assertWorkflowTransition(tx:Prisma.TransactionClient,actorId:string,projectId:string,status:ProjectStatus){
  await lockProjectWorkflow(tx,projectId);await workflowActor(tx,actorId,true);
  const {project,workflow,paid,readiness}=await readWorkflow(tx,projectId);
  // Existing active projects are reconciled explicitly; no invented historical gates.
  if(!workflow)return;
  if(project.status==='COMPLETED'&&status!=='COMPLETED')throw AppError.conflict('Completed projects require a separate change request or new project.');
  if(status==='IN_PROGRESS'&&!readiness.canStart)throw AppError.conflict(readiness.blockers.join(' '));
  if(status==='COMPLETED'){
    const remaining=await tx.task.count({where:{projectId,isArchived:false,status:{notIn:['COMPLETED','CANCELLED']}}});
    if(remaining||!workflow.deliveryApprovedAt||checklistSchema.parse(workflow.handoverChecklist).some(item=>item.required&&!item.done))throw AppError.conflict('Finish delivery review, project tasks and the handover checklist.');
    if(paid.lessThan(project.contractValue||0)&&!workflow.financialWaiverReason)throw AppError.conflict('Confirm final payment or record a founder financial waiver.');
  }
}

export async function assertTaskDeliveryAllowed(tx:Prisma.TransactionClient,actorId:string,projectId:string){
  await lockProjectWorkflow(tx,projectId);await workflowActor(tx,actorId);
  const {project,workflow,readiness}=await readWorkflow(tx,projectId);
  if(workflow&&(project.status!=='IN_PROGRESS'||!readiness.canStart))throw AppError.conflict('Delivery is blocked. Open the project readiness checklist.');
}

export async function applyWorkflowAction(actorId:string,projectId:string,raw:unknown){
  const input=workflowActionSchema.parse(raw);
  await withSequenceRetry(()=>prisma.$transaction(async tx=>{
    await workflowActor(tx,actorId,true);await lockProjectWorkflow(tx,projectId);
    const {project,workflow,paid}=await readWorkflow(tx,projectId);
    if(input.action==='INITIALISE'){
      if(workflow)return;
      if(['COMPLETED','CANCELLED'].includes(project.status))throw AppError.conflict('Preserve closed project history. Open a new client request for further work.');
      const contractValue=new Prisma.Decimal(input.contractValue),requiredAdvance=new Prisma.Decimal(input.requiredAdvance);
      if(project.contractValue?.gt(0)&&!project.contractValue.eq(contractValue))throw AppError.conflict('Keep the recorded contract value. Commercial changes require an accepted supplementary quotation.');
      if(requiredAdvance.gt(contractValue))throw AppError.badRequest('Required advance cannot exceed the agreed contract value.');
      await tx.projectOnboarding.create({data:{projectId,requiredAdvance,acceptedScope:{source:'FOUNDER_RECONCILIATION',scopeSummary:input.scopeSummary,contractValue:contractValue.toFixed(2),reviewedById:actorId,reviewedAt:new Date().toISOString()},checklist:projectChecklist(project.serviceType),handoverChecklist:handoverChecklist()}});
      if(!project.contractValue?.gt(0))await tx.project.update({where:{id:projectId},data:{contractValue}});
      await tx.activityLog.create({data:{userId:actorId,action:'PROJECT_UPDATED',entityType:'PROJECT',entityId:projectId,metadata:{operation:'LEGACY_WORKFLOW_RECONCILED',reason:input.reason,contractValue:contractValue.toFixed(2),requiredAdvance:requiredAdvance.toFixed(2)}}});
      return;
    }
    if(!workflow)throw AppError.conflict('Initialise this project workflow before making changes.');
    if(['COMPLETED','CANCELLED'].includes(project.status))throw AppError.conflict('Closed project history is preserved. Open a new client request instead.');
    if(input.action==='CHECKLIST'||input.action==='HANDOVER'){
      const field=input.action==='CHECKLIST'?'checklist':'handoverChecklist';const items=checklistSchema.parse(workflow[field]);
      if(!items.some(item=>item.id===input.id))throw AppError.notFound('Checklist item not found.');
      await tx.projectOnboarding.update({where:{id:workflow.id},data:{[field]:items.map(item=>item.id===input.id?{...item,done:input.done}:item)}});
    }else if(input.action==='OVERRIDE'){
      const owner=await tx.user.findFirst({where:{id:input.ownerId,isActive:true},select:{id:true}});if(!owner)throw AppError.badRequest('Choose an active exception owner.');
      const current=evaluateReadiness({requiredAdvance:workflow.requiredAdvance,paid,checklist:workflow.checklist,ownerActive:true,teamAssigned:true});
      if(input.gates.some(id=>!current.gates.some(gate=>gate.id===id&&gate.canOverride&&!gate.done)))throw AppError.badRequest('Choose only the named advance/onboarding gates.');
      await tx.projectOnboarding.update({where:{id:workflow.id},data:{overrideReason:JSON.stringify({version:1,ownerId:owner.id,reason:input.reason,gates:Array.from(new Set(input.gates))}),overrideById:actorId,overrideAt:new Date()}});
    }
    else if(input.action==='CLEAR_OVERRIDE')await tx.projectOnboarding.update({where:{id:workflow.id},data:{overrideReason:null,overrideById:null,overrideAt:null}});
    else if(input.action==='APPROVE_DELIVERY')await tx.projectOnboarding.update({where:{id:workflow.id},data:{deliveryApprovedAt:new Date(),deliveryApprovedById:actorId}});
    else if(input.action==='DELAY')await tx.projectOnboarding.update({where:{id:workflow.id},data:{delayCause:input.cause,delayReason:input.reason}});
    else if(input.action==='FINANCIAL_WAIVER')await tx.projectOnboarding.update({where:{id:workflow.id},data:{financialWaiverReason:input.reason}});
    else if(input.action==='FINAL_INVOICE'&&!workflow.finalInvoiceId){
      if(!workflow.deliveryApprovedAt)throw AppError.conflict('Record delivery approval before preparing the final invoice.');
      const billed=await tx.invoice.aggregate({where:{projectId,isArchived:false,isReversed:false,status:{not:'CANCELLED'}},_sum:{totalAmount:true}});
      const amount=Prisma.Decimal.max(0,new Prisma.Decimal(project.contractValue||0).minus(billed._sum.totalAmount||0));
      if(amount.greaterThan(0)){const invoice=await invoiceDraft(tx,project,actorId,amount,'Final delivery balance');await tx.projectOnboarding.update({where:{id:workflow.id},data:{finalInvoiceId:invoice.id}});}
    }else if(input.action==='START'||input.action==='COMPLETE'){
      const status=input.action==='START'?'IN_PROGRESS':'COMPLETED';await assertWorkflowTransition(tx,actorId,projectId,status);
      await tx.project.update({where:{id:projectId},data:{status,completedAt:status==='COMPLETED'?new Date():null}});
      if(status==='IN_PROGRESS')await tx.client.update({where:{id:project.clientId},data:{status:'ACTIVE'}});
    }
    await tx.activityLog.create({data:{userId:actorId,action:'PROJECT_UPDATED',entityType:'PROJECT',entityId:projectId,metadata:{operation:'PROJECT_WORKFLOW_'+input.action,...('reason'in input?{reason:input.reason}:{})}}});
  },{maxWait:15000,timeout:30000}));
  return getProjectWorkflow(actorId,projectId);
}

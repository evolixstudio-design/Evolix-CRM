import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {allocateNextSequence,withSequenceRetry} from '@/lib/db/sequence';
import {freezeQuotation,lockProjectWorkflow,workflowActor} from './project-workflow.service';
export async function approveChangeRequest(changeRequestId:string,userId:string){
 z.string().uuid().parse(changeRequestId);
 return withSequenceRetry(()=>prisma.$transaction(async tx=>{
  await workflowActor(tx,userId,true);await tx.$queryRaw`SELECT id FROM change_requests WHERE id=${changeRequestId}::uuid FOR UPDATE`;
  const cr=await tx.changeRequest.findUnique({where:{id:changeRequestId},include:{quotation:true,project:true}});if(!cr)throw AppError.notFound('Change request not found.');
  if(cr.status==='APPROVED')return {success:true,alreadyApproved:true,changeRequest:cr};
  if(!cr.quotation||cr.quotation.status!=='ACCEPTED')throw AppError.conflict('Record acceptance of the supplementary quotation first.');
  await lockProjectWorkflow(tx,cr.projectId);const project=await tx.project.findUniqueOrThrow({where:{id:cr.projectId}});
  if(project.isArchived||['CANCELLED','COMPLETED'].includes(project.status))throw AppError.conflict('Closed projects preserve their history. Open a separate project for new paid work.');
  if(cr.quotation.clientId!==project.clientId||!cr.quotation.totalAmount.equals(cr.additionalAmount))throw AppError.conflict('Supplementary scope, business and amount must match the project change request.');
  await freezeQuotation(tx,cr.quotation.id,true);
  const original=project.originalContractValue||project.contractValue||new Prisma.Decimal(0);
  const previous=await tx.changeRequest.aggregate({where:{projectId:project.id,status:'APPROVED'},_sum:{additionalAmount:true}});
  const revised=original.plus(previous._sum.additionalAmount||0).plus(cr.additionalAmount);
  let target=project.revisedTargetDate||project.deadline;if(target&&cr.additionalWorkingDays){target=new Date(target);target.setDate(target.getDate()+cr.additionalWorkingDays)}
  await tx.project.update({where:{id:project.id},data:{originalContractValue:original,contractValue:revised,revisedTargetDate:target}});
  const workflow=await tx.projectOnboarding.findUnique({where:{projectId:project.id}});if(workflow)await tx.projectOnboarding.update({where:{id:workflow.id},data:{deliveryApprovedAt:null,deliveryApprovedById:null}});
  const count=await tx.projectPhase.count({where:{projectId:project.id}});
  const phase=await tx.projectPhase.create({data:{projectId:project.id,name:'Change: '+cr.title,description:cr.description,order:count,amount:cr.additionalAmount,status:'NOT_STARTED'}});
  await tx.task.create({data:{projectId:project.id,clientId:project.clientId,phaseId:phase.id,title:cr.title,description:cr.description,status:'ASSIGNED',createdById:userId,assignedToId:project.ownerId}});
  const invoice=await tx.invoice.create({data:{invoiceNumber:await allocateNextSequence('INVOICE',tx),clientId:project.clientId,projectId:project.id,createdById:userId,currency:project.currency,status:'DRAFT',subtotal:cr.additionalAmount,totalAmount:cr.additionalAmount,notes:'Supplementary scope: '+cr.changeRequestNumber,items:{create:{description:cr.title,quantity:1,unitRate:cr.additionalAmount,amount:cr.additionalAmount}}}});
  const saved=await tx.changeRequest.update({where:{id:cr.id},data:{status:'APPROVED',approvedAt:new Date(),approvedById:userId,invoiceId:invoice.id}});
  await tx.activityLog.create({data:{userId,action:'CHANGE_REQUEST_APPROVED',entityType:'CHANGE_REQUEST',entityId:cr.id,metadata:{quotationId:cr.quotation.id,invoiceId:invoice.id,projectId:project.id,additionalAmount:cr.additionalAmount.toFixed(2)}}});
  return {success:true,changeRequest:saved};
 },{timeout:30000,maxWait:15000}));
}
export async function listProjectChangeRequests(projectId:string){
 z.string().uuid().parse(projectId);return prisma.changeRequest.findMany({where:{projectId},orderBy:{createdAt:'desc'},include:{quotation:{select:{id:true,quotationNumber:true,status:true,totalAmount:true}},invoice:{select:{id:true,invoiceNumber:true,status:true,totalAmount:true}},approvedBy:{select:{id:true,name:true}}}});
}

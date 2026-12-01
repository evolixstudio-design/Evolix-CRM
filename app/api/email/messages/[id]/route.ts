import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {requireAuth} from '@/lib/permissions';
import {assertSameOrigin} from '@/lib/http/same-origin';
import {readBoundedJson} from '@/lib/http/read-bounded-json';
import {handleApiError,AppError} from '@/lib/errors';
import {requireEmailSender} from '@/lib/services/email/access';
import {sendEmailMessage} from '@/lib/services/email/email.service';
const schema=z.discriminatedUnion('action',[z.object({action:z.literal('SEND')}),z.object({action:z.literal('LINK'),leadId:z.string().uuid()})]);
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{const user=await requireAuth(undefined,request);assertSameOrigin(request);const id=z.string().uuid().parse((await params).id);const body=schema.parse(await readBoundedJson(request,2000));const message=await prisma.$transaction(async tx=>{const actor=await requireEmailSender(tx,user.id,body.action==='LINK');const m=await tx.emailMessage.findUnique({where:{id}});if(!m||actor.role!=='CO_FOUNDER'&&m.createdById!==actor.id)throw AppError.notFound('Email not found.');if(body.action==='LINK'){const lead=await tx.lead.findFirst({where:{id:body.leadId,isArchived:false}});if(!lead||lead.email?.trim().toLowerCase()!==m.toEmail)throw AppError.badRequest('Lead email does not match this recipient.');if(m.clientId||m.contactId||m.leadId&&m.leadId!==lead.id)throw AppError.conflict('Review the existing relationship before relinking.');await tx.emailMessage.update({where:{id},data:{leadId:lead.id}})}return m});
if(body.action==='LINK')return NextResponse.json({success:true});if(message.campaignId)throw AppError.forbidden('Use campaign controls for approved bulk messages.');if(message.status!=='DRAFT')throw AppError.conflict('This message has already been submitted. Open its delivery status.');
const data=await sendEmailMessage(user,{to:message.toEmail,subject:message.subject,html:message.htmlBody,text:message.textBody||undefined,leadId:message.leadId||undefined,clientId:message.clientId||undefined,contactId:message.contactId||undefined,idempotencyKey:message.idempotencyKey,isColdOutreach:message.isMarketing,isTest:false,saveDraft:false,...((message.metadata as {replyToInboxId?:string}|null)?.replyToInboxId?{replyToInboxId:(message.metadata as {replyToInboxId:string}).replyToInboxId}:message.inReplyTo?{inReplyTo:message.inReplyTo}:{}),...(message.scheduledAt?{scheduledAt:message.scheduledAt.toISOString()}:{})});return NextResponse.json({success:true,data})}catch(e){return handleApiError(e)}}

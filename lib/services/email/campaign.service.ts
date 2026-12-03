import {createHash} from 'node:crypto';
import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import type {AuthUser} from '@/types';
import {emailHtml,requireEmailSender} from './access';
import {sendEmailMessage,isLiveSendingActive} from './email.service';
import {controlledEmailMode} from './policy';
import {sendingAllowance} from './quota';
import {sendcorexClient} from './sendcorex.client';

export const campaignDraftSchema=z.object({name:z.string().trim().min(1).max(200),subject:z.string().trim().min(1).max(250),textBody:z.string().trim().min(1).max(80000),listIds:z.array(z.string().uuid()).min(1).max(20),exclude:z.array(z.string().email().transform(x=>x.toLowerCase())).max(1000).default([]),dailyCap:z.number().int().min(1).max(30).default(30),scheduledAt:z.string().datetime().nullable().optional()}).strict();
type Frozen={subject:string;textBody:string;dailyCap:number;scheduledAt:string|null;recipients:{email:string;name:string;company:string}[]};
function canonical(value:unknown):unknown {if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])]));return value}
const digest=(snapshot:Frozen)=>createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
export async function createOutreachCampaign(actorId:string,raw:unknown){const input=campaignDraftSchema.parse(raw);return prisma.$transaction(async tx=>{await requireEmailSender(tx,actorId,true);return tx.emailCampaign.create({data:{name:input.name,subject:input.subject,htmlContent:emailHtml(input.textBody),textContent:input.textBody,audienceType:'OUTREACH_LISTS',audienceFilter:{listIds:input.listIds,exclude:input.exclude},dailyCap:input.dailyCap,scheduledAt:input.scheduledAt?new Date(input.scheduledAt):null,createdById:actorId}})})}
async function campaignSnapshot(tx:Prisma.TransactionClient,id:string){
 const c=await tx.emailCampaign.findUnique({where:{id}});if(!c)throw AppError.notFound('Campaign not found.');
 if(c.status!=='DRAFT'||c.approvedAt)throw AppError.conflict('Approved content is frozen. Duplicate it into a new draft to make changes.');
 const audience=z.object({listIds:z.array(z.string().uuid()).min(1).max(20),exclude:z.array(z.string().email()).max(1000)}).parse(c.audienceFilter);
 const members=await tx.outreachListMember.findMany({where:{listId:{in:audience.listIds}},orderBy:{email:'asc'},take:10001});if(members.length>10000)throw AppError.badRequest('Use audiences of at most 10,000 list memberships.');
 const suppressed=new Set((await tx.emailSuppression.findMany({where:{email:{in:members.map(x=>x.email),mode:'insensitive'}},select:{email:true}})).map(x=>x.email.toLowerCase()));const excluded=new Set(audience.exclude.map(email=>email.toLowerCase()));const seen=new Set<string>();
 const recipients:Frozen['recipients']=[];for(const member of members){const email=member.email.toLowerCase();if(suppressed.has(email)||excluded.has(email)||seen.has(email))continue;seen.add(email);recipients.push({email,name:member.name||'',company:member.company||''})}
 const snapshot:Frozen={subject:c.subject,textBody:c.textContent||'',dailyCap:c.dailyCap,scheduledAt:c.scheduledAt?.toISOString()||null,recipients};
 return {campaign:c,snapshot,hash:digest(snapshot),excluded:members.length-recipients.length};
}
export async function previewCampaign(actorId:string,id:string){z.string().uuid().parse(id);return prisma.$transaction(async tx=>{await requireEmailSender(tx,actorId,true);const p=await campaignSnapshot(tx,id);return {hash:p.hash,total:p.snapshot.recipients.length,excluded:p.excluded,subject:p.snapshot.subject,textBody:p.snapshot.textBody,sample:p.snapshot.recipients.slice(0,20),scheduledAt:p.snapshot.scheduledAt}},{timeout:20000})}
export async function approveCampaign(actorId:string,id:string,expectedHash:string){z.string().uuid().parse(id);z.string().regex(/^[a-f0-9]{64}$/).parse(expectedHash);return prisma.$transaction(async tx=>{
 await requireEmailSender(tx,actorId,true);await tx.$queryRaw`SELECT id FROM email_campaigns WHERE id=${id}::uuid FOR UPDATE`;
 const c=await tx.emailCampaign.findUnique({where:{id}});if(c?.approvedHash===expectedHash)return {id,approvedHash:expectedHash};
 const p=await campaignSnapshot(tx,id);if(p.hash!==expectedHash)throw AppError.conflict('Audience or content changed. Preview again.');if(!p.snapshot.recipients.length)throw AppError.conflict('No eligible recipients remain.');
 await tx.emailCampaignRecipient.createMany({data:p.snapshot.recipients.map(r=>({campaignId:id,...r})),skipDuplicates:true});
 await tx.emailCampaign.update({where:{id},data:{approvedSnapshot:p.snapshot,approvedHash:p.hash,approvedById:actorId,approvedAt:new Date(),totalRecipients:p.snapshot.recipients.length}});
 await tx.activityLog.create({data:{userId:actorId,action:'LEAD_UPDATED',entityType:'CAMPAIGN',entityId:id,metadata:{operation:'BULK_EMAIL_APPROVED',hash:p.hash,count:p.snapshot.recipients.length}}});return {id,approvedHash:p.hash};
 },{timeout:30000})}
async function cancelPending(campaignId:string,deadline=Date.now()+45000){
 const pending=await prisma.emailCampaignRecipient.findMany({where:{campaignId,state:{in:['SCHEDULED','CANCEL_PENDING']}},include:{message:true},take:5});
 for(const recipient of pending){if(Date.now()>deadline-6000)break;const message=recipient.message;if(!message?.providerMessageId)continue;
  await prisma.emailCampaignRecipient.update({where:{id:recipient.id},data:{state:'CANCEL_PENDING',lastError:'Provider cancellation is pending. It may still send until cancellation is confirmed.'}});
  let cancelled=false;try{cancelled=await sendcorexClient.cancelScheduled(message.providerMessageId)}catch{}
  if(cancelled){const campaign=await prisma.emailCampaign.findUnique({where:{id:campaignId},select:{status:true}});await prisma.$transaction([prisma.emailCampaignRecipient.update({where:{id:recipient.id},data:{state:campaign?.status==='PAUSED'?'PENDING':'CANCELLED',attempt:{increment:1},lastError:null}}),prisma.emailMessage.update({where:{id:message.id},data:{status:'FAILED',errorCode:'CANCELLED',errorMessage:'Scheduled send cancelled with provider.'}})])}
 }
}
export async function changeCampaign(actorId:string,id:string,action:'LAUNCH'|'PAUSE'|'CANCEL'|'RESUME'){
 z.string().uuid().parse(id);
 await prisma.$transaction(async tx=>{await requireEmailSender(tx,actorId,true);await tx.$queryRaw`SELECT id FROM email_campaigns WHERE id=${id}::uuid FOR UPDATE`;
  const c=await tx.emailCampaign.findUnique({where:{id}});if(!c?.approvedHash||!c.approvedSnapshot)throw AppError.conflict('Preview and approve the audience and content first.');
  if(c.status==='CANCELLED'||c.status==='COMPLETED')throw AppError.conflict('This campaign has ended.');
  if(['LAUNCH','RESUME'].includes(action)&&!sendcorexClient.isConfigured())throw AppError.conflict('Connect the sending provider before launch. Approval is saved; nothing was submitted.');
  if(['LAUNCH','RESUME'].includes(action)&&(!isLiveSendingActive()||controlledEmailMode()))throw AppError.conflict('Production sending is disabled. Approval is saved; no recipients were submitted.');
  if(['LAUNCH','RESUME'].includes(action)){const allowance=await sendingAllowance(tx);if(!allowance.totalRemaining||!allowance.marketingRemaining)throw AppError.conflict('No outreach allowance remains. Wait for the next allowance check before launching.');}
  await tx.emailCampaign.update({where:{id},data:{status:action==='PAUSE'?'PAUSED':action==='CANCEL'?'CANCELLED':c.scheduledAt&&c.scheduledAt>new Date()?'SCHEDULED':'SENDING',...(['LAUNCH','RESUME'].includes(action)?{startedAt:c.startedAt||new Date()}:{})}});
  if(action==='PAUSE'||action==='CANCEL')await tx.emailCampaignRecipient.updateMany({where:{campaignId:id,state:'SCHEDULED'},data:{state:'CANCEL_PENDING',lastError:'Provider cancellation is pending. It may still send until cancellation is confirmed.'}});
  if(action==='CANCEL')await tx.emailCampaignRecipient.updateMany({where:{campaignId:id,state:{in:['PENDING','WAITING_QUOTA']}},data:{state:'CANCELLED'}});
 },{timeout:20000});
 if(action==='PAUSE'||action==='CANCEL')await cancelPending(id);
 else await dispatchCampaign(id,5);
 return getCampaign(actorId,id);
}
export async function getCampaign(actorId:string,id:string,after?:string){
 z.string().uuid().parse(id);if(after)z.string().uuid().parse(after);
 return prisma.$transaction(async tx=>{
  await requireEmailSender(tx,actorId,true);
  if(after&&!await tx.emailCampaignRecipient.findFirst({where:{id:after,campaignId:id},select:{id:true}}))throw AppError.badRequest('Recipient cursor does not belong to this campaign.');
  const c=await tx.emailCampaign.findUnique({where:{id},include:{recipients:{orderBy:{id:'asc'},take:101,...(after?{cursor:{id:after},skip:1}:{}),include:{message:{select:{id:true,status:true,providerMessageId:true,deliveredAt:true}}}}}});
  if(!c)throw AppError.notFound('Campaign not found.');
  const recipients=c.recipients.slice(0,100);
  const quota=await sendingAllowance(tx);
  const launchBlockers=[...(!c.approvedAt?['Founder approval is required.']:[]),...(!sendcorexClient.isConfigured()?['The sending provider is not configured.']:[]),...(!isLiveSendingActive()||controlledEmailMode()?['Live bulk dispatch is disabled in this environment.']:[]),...(!quota.totalRemaining||!quota.marketingRemaining?['Waiting for the next outreach allowance.']:[])];
  return {...c,launchBlockers,recipients,nextRecipientCursor:c.recipients.length>100?recipients[99].id:null,quota,nextRecoveryCheck:'Daily at 09:00 IST, or use Check pending. Inbox sync runs on opening or manual refresh.'};
 },{timeout:20000})
}
export async function dispatchCampaign(id:string,limit=5,deadline=Date.now()+45000){
 if(!isLiveSendingActive()||controlledEmailMode())return {processed:0,reason:'Production dispatch disabled'};
 const campaign=await prisma.emailCampaign.findUnique({where:{id}});if(!campaign||!['SENDING','SCHEDULED'].includes(campaign.status)||!campaign.approvedHash||!campaign.approvedSnapshot)return {processed:0};
 const frozen=campaign.approvedSnapshot as unknown as Frozen;if(digest(frozen)!==campaign.approvedHash)throw AppError.conflict('Approved snapshot integrity check failed.');
 const owner=await prisma.user.findUnique({where:{id:campaign.approvedById!}});if(!owner?.isActive||owner.role!=='CO_FOUNDER')return {processed:0,reason:'Approving founder access changed'};
 const today=new Date(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})+'T00:00:00+05:30');const used=await prisma.emailMessage.count({where:{campaignId:id,reservedAt:{gte:today},status:{notIn:['DRAFT','FAILED']}}});
 const take=Math.min(5,Math.max(0,frozen.dailyCap-used),limit);if(!take)return {processed:0,reason:'Waiting for campaign daily allowance'};
 const recipients=await prisma.emailCampaignRecipient.findMany({where:{campaignId:id,state:{in:['PENDING','WAITING_QUOTA']},OR:[{scheduledFor:null},{scheduledFor:{lte:new Date()}}]},orderBy:{email:'asc'},take});let processed=0;
 for(const r of recipients){
  if(Date.now()>deadline-6000)break;
  if(await prisma.emailSuppression.findFirst({where:{email:{equals:r.email,mode:'insensitive'}}})){await prisma.emailCampaignRecipient.update({where:{id:r.id},data:{state:'SUPPRESSED'}});continue}
  const interpolate=(text:string)=>text.replace(/{{\s*(name|company|email)\s*}}/g,(_,key:'name'|'company'|'email')=>r[key]||'');
  try{await sendEmailMessage(owner as AuthUser,{to:r.email,toName:r.name||undefined,subject:interpolate(frozen.subject),text:interpolate(frozen.textBody),isColdOutreach:true,isTest:false,saveDraft:false,campaignId:id,idempotencyKey:`campaign:${campaign.approvedHash}:${r.id}:${r.attempt}`,...(frozen.scheduledAt&&new Date(frozen.scheduledAt)>new Date()?{scheduledAt:frozen.scheduledAt}:{})},r.id);processed++}
  catch(error){const message=error instanceof Error?error.message:'Submission failed.';if(message.startsWith('Waiting for provider quota'))break;if(message.startsWith('Waiting for quota')){const quota=await prisma.$transaction(tx=>sendingAllowance(tx));await prisma.emailCampaignRecipient.updateMany({where:{id:r.id,state:{in:['PENDING','WAITING_QUOTA']}},data:{state:'WAITING_QUOTA',scheduledFor:quota.nextAllowanceAt,lastError:message}});break}await prisma.emailCampaignRecipient.updateMany({where:{id:r.id,state:{in:['PENDING','WAITING_QUOTA']}},data:{lastError:message.slice(0,500)}})}
 }
 const current=await prisma.emailCampaign.findUnique({where:{id}});if(current&&['PAUSED','CANCELLED'].includes(current.status))await cancelPending(id);
 await prisma.emailCampaign.update({where:{id},data:{lastRecoveryAt:new Date()}});
 const outstanding=await prisma.emailCampaignRecipient.count({where:{campaignId:id,state:{in:['PENDING','WAITING_QUOTA','SUBMITTING','UNKNOWN_OUTCOME','RECONCILING','SCHEDULED','CANCEL_PENDING']}}});if(!outstanding&&current&&['SENDING','SCHEDULED'].includes(current.status))await prisma.emailCampaign.update({where:{id},data:{status:'COMPLETED',completedAt:new Date()}});
 return {processed};
}
async function reconcileUncertain(campaignId:string,deadline=Date.now()+45000){
 const candidates=await prisma.emailCampaignRecipient.findMany({where:{campaignId,OR:[{state:'UNKNOWN_OUTCOME'},{state:{in:['SUBMITTING','RECONCILING']},updatedAt:{lt:new Date(Date.now()-15*60000)}}]},include:{message:true},take:2});
 for(const candidate of candidates){
  if(Date.now()>deadline-6000)break;
  const message=candidate.message;if(!message?.reservedAt)continue;
  // Native idempotency keys expire after 24h. Beyond 23h, require provider-side review, never a new send.
  if(Date.now()-message.reservedAt.getTime()>23*3600000){await prisma.emailCampaignRecipient.update({where:{id:candidate.id},data:{state:'UNKNOWN_OUTCOME',lastError:'Provider outcome needs manual review. The idempotency recovery window has expired; do not resend.'}});continue}
  const claimed=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM email_campaign_recipients WHERE id=${candidate.id}::uuid FOR UPDATE`;const current=await tx.emailCampaignRecipient.findUnique({where:{id:candidate.id},include:{campaign:true}});if(!current||!['UNKNOWN_OUTCOME','SUBMITTING','RECONCILING'].includes(current.state)||!['SENDING','SCHEDULED'].includes(current.campaign.status)||current.state==='RECONCILING'&&current.updatedAt>new Date(Date.now()-15*60000))return false;await requireEmailSender(tx,current.campaign.approvedById!,true);await tx.emailCampaignRecipient.update({where:{id:current.id},data:{state:'RECONCILING'}});return true});if(!claimed)continue;
  try{
   const response=await sendcorexClient.sendEmail({to:message.toEmail,subject:message.subject,html:message.htmlBody,fromEmail:message.fromEmail,fromName:message.fromName,replyTo:message.replyTo||undefined,isMarketing:message.isMarketing,idempotencyKey:message.idempotencyKey,scheduledAt:message.scheduledAt?.toISOString(),inReplyTo:message.inReplyTo||undefined});
   await prisma.$transaction([prisma.emailMessage.update({where:{id:message.id},data:{providerMessageId:response.id,status:'QUEUED',sentAt:message.sentAt||new Date(),errorCode:null,errorMessage:null}}),prisma.emailCampaignRecipient.update({where:{id:candidate.id},data:{state:message.scheduledAt?'SCHEDULED':'QUEUED',lastError:null}})]);
   const pending=await prisma.emailWebhookEvent.findMany({where:{providerMessageId:response.id,status:'PENDING'}});const {processSendcorexWebhook}=await import('./webhook.service');for(const event of pending)await processSendcorexWebhook(JSON.stringify(event.payload),event.signature,true);
  }catch{await prisma.emailCampaignRecipient.update({where:{id:candidate.id},data:{state:'UNKNOWN_OUTCOME',lastError:'Provider result remains uncertain. Recovery keeps the original idempotency key.'}})}
 }
}
export async function checkCampaign(actorId:string,id:string) {
 const campaign=await getCampaign(actorId,id);
 if(['PAUSED','CANCELLED'].includes(campaign.status))await cancelPending(id);
 else {const deadline=Date.now()+45000;await reconcileUncertain(id,deadline);await dispatchCampaign(id,5,deadline);}
 return getCampaign(actorId,id);
}
export async function recoverEmailCampaigns(){
 if(!isLiveSendingActive()||controlledEmailMode())return {processed:0,campaignsChecked:0};
 const deadline=Date.now()+20000;
 const campaigns=await prisma.emailCampaign.findMany({where:{approvedAt:{not:null},OR:[{status:{in:['SENDING','SCHEDULED']}},{status:{in:['PAUSED','CANCELLED']},recipients:{some:{state:{in:['SCHEDULED','CANCEL_PENDING']}}}}]},orderBy:{lastRecoveryAt:'asc'},take:3});
 let processed=0,campaignsChecked=0;
 for(const c of campaigns){
  if(Date.now()>deadline-6000)break;campaignsChecked++;await prisma.emailCampaign.update({where:{id:c.id},data:{lastRecoveryAt:new Date()}});
  if(['PAUSED','CANCELLED'].includes(c.status))await cancelPending(c.id,deadline);
  else {await reconcileUncertain(c.id,deadline);processed+=(await dispatchCampaign(c.id,Math.max(0,5-processed),deadline)).processed;}
  if(processed>=5)break;
 }
 return {processed,campaignsChecked};
}

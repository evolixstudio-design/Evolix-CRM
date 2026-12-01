import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {hash} from 'bcryptjs';
import {prisma} from '../lib/db/prisma';
import {getProjects} from '../lib/services/project.service';
import {addAttachment,getAttachmentsByEntity,getAttachmentContent,deleteAttachment} from '../lib/services/attachment.service';
import {createSite,updateSite,createSiteComponent,updateSiteComponent,getSiteById} from '../lib/services/site.service';
import {createCredential,updateCredential,grantCredentialAccess,revokeCredentialAccess} from '../lib/services/credential.service';
import {storeCredentialSecret,revealCredentialSecret,getCredentialSecretStatus} from '../lib/services/credential-secret.service';
import {siteCreateSchema,siteComponentCreateSchema} from '../lib/validation/site';
import {credentialCreateSchema,credentialUpdateSchema} from '../lib/validation/credential';
import type {AuthUser} from '../types';
async function main(){
 assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
 const founder=randomUUID(),staff=randomUUID(),password=randomBytes(24).toString('hex'),secret=randomBytes(32).toString('hex');let clientId='',projectId='',otherClient='',siteId='',credentialId='';
 const actor:AuthUser={id:founder,email:`hosting-${founder}@example.invalid`,name:'Synthetic hosting founder',role:'CO_FOUNDER',isActive:true,avatarUrl:null};const employee:AuthUser={...actor,id:staff,role:'EMPLOYEE'};
 try{
  await prisma.user.createMany({data:[{id:founder,email:actor.email,name:actor.name,role:'CO_FOUNDER',passwordHash:await hash(password,10)},{id:staff,email:`hosting-${staff}@example.invalid`,name:'Synthetic hosting employee',role:'EMPLOYEE',passwordHash:await hash(password,10)}]});
  clientId=(await prisma.client.create({data:{name:'Synthetic hosting client'}})).id;otherClient=(await prisma.client.create({data:{name:'Synthetic distinct business'}})).id;projectId=(await prisma.project.create({data:{name:'Synthetic hosting project',clientId,ownerId:founder,serviceType:'WEBSITE',members:{create:{userId:staff,role:'MEMBER'}}}})).id;
  const assigned=await prisma.task.create({data:{title:'Synthetic employee file task',projectId,clientId,createdById:founder,assignedToId:staff}});
  const privateTask=await prisma.task.create({data:{title:'Synthetic other file task',projectId,clientId,createdById:founder,assignedToId:founder}});
  const file=await addAttachment(employee,{entityType:'TASK',entityId:assigned.id,fileName:'Synthetic.pdf',fileUrl:'data:application/pdf;base64,JVBERi0xLjQK'});
  assert.equal(file.fileUrl,'/api/attachments/'+file.id);assert.equal((await getAttachmentsByEntity(employee,'TASK',assigned.id)).length,1);assert.ok((await getAttachmentContent(employee,file.id)).fileUrl.startsWith('data:'));
  await assert.rejects(()=>addAttachment(employee,{entityType:'TASK',entityId:privateTask.id,fileName:'Synthetic.pdf',fileUrl:'https://example.invalid/file.pdf'}));
  await assert.rejects(()=>getAttachmentsByEntity(employee,'CLIENT',clientId));
  await assert.rejects(()=>addAttachment(actor,{entityType:'PROJECT',entityId:projectId,fileName:'Synthetic.pdf',fileUrl:'javascript:alert(1)'}));
  const founderFile=await addAttachment(actor,{entityType:'PROJECT',entityId:projectId,fileName:'Founder.pdf',fileUrl:'https://example.invalid/file.pdf'});await assert.rejects(()=>deleteAttachment(employee,founderFile.id));
  await deleteAttachment(employee,file.id);await assert.rejects(()=>getAttachmentContent(employee,file.id));
  const literal='Synthetic literal 100%_A '+founder;
  await prisma.project.update({where:{id:projectId},data:{name:literal}});
  await prisma.project.create({data:{name:'Synthetic literal 100xyA '+founder,clientId:otherClient,ownerId:founder,serviceType:'BRANDING'}});
  const literalResult=await getProjects(actor,{view:'summary',search:'100%_A '+founder});assert.equal(literalResult.total,literalResult.projects.length,'Search count and row filters must agree.');assert.equal(literalResult.projects.length,1);
  const staffProjects=await getProjects(employee,{view:'summary'});assert.ok(staffProjects.projects.some(p=>p.id===projectId));assert.ok(staffProjects.projects.every(p=>p.contractValue===undefined));
  const noAccess=await getProjects({...employee,id:randomUUID()},{view:'summary'});assert.equal(noAccess.projects.length,0);
  assert.equal(siteCreateSchema.safeParse({name:'Unsafe',primaryUrl:'javascript:alert(1)'}).success,false);assert.equal(credentialCreateSchema.safeParse({accountTitle:'Unsafe',providerName:'Unsafe',category:'HOSTING_CLOUD',loginUrl:'https://user:password@example.invalid'}).success,false);
  await assert.rejects(()=>createSite(actor,siteCreateSchema.parse({name:'Mismatch',primaryUrl:'https://synthetic.example.invalid',projectId,clientId:otherClient})));
  const site=await createSite(actor,siteCreateSchema.parse({name:'Synthetic site',primaryUrl:'https://synthetic.example.invalid',projectId}));siteId=site.id;assert.equal(site.clientId,clientId);assert.equal((await getSiteById(employee,site.id)).projectId,projectId);
  await assert.rejects(()=>updateSite(actor,site.id,{clientId:otherClient}));
  const account=await createCredential(actor,credentialCreateSchema.parse({accountTitle:'Synthetic hosting account',providerName:'Synthetic provider',category:'HOSTING_CLOUD',loginUsernameOrEmail:'synthetic@example.invalid',accountOwner:'Agency',projectIds:[projectId]}));credentialId=account.id;
  const component=await createSiteComponent(actor,siteComponentCreateSchema.parse({siteId,type:'DATABASE',name:'Synthetic database',provider:'Synthetic provider',linkedCredentialId:credentialId,workspaceName:'Agency workspace',accountOwner:'Agency',billingOwner:'Client',serviceIdentifier:'synthetic-db',backupLocation:'Synthetic archive reference',handoverResponsibility:'Assigned project owner'}));
  await updateSiteComponent(actor,component.id,{workspaceName:'Updated workspace'});assert.equal((await prisma.siteComponent.findUniqueOrThrow({where:{id:component.id}})).linkedCredentialId,credentialId);
  await updateCredential(actor,credentialId,credentialUpdateSchema.parse({providerName:'Updated provider'}));assert.equal(await prisma.credentialProject.count({where:{credentialId,projectId}}),1);
  await storeCredentialSecret(founder,credentialId,{currentPassword:password,secret});const encrypted=await prisma.credentialSecret.findUniqueOrThrow({where:{credentialId}});assert.ok(!JSON.stringify(encrypted).includes(secret));
  await assert.rejects(()=>revealCredentialSecret(staff,credentialId,{currentPassword:password}));
  await grantCredentialAccess(actor,credentialId,{userId:staff,expiresAt:new Date(Date.now()+3600000).toISOString()});assert.equal((await revealCredentialSecret(staff,credentialId,{currentPassword:password})).secret,secret);
  await prisma.credentialAccessMember.updateMany({where:{credentialId,userId:staff},data:{expiresAt:new Date(0)}});await assert.rejects(()=>getCredentialSecretStatus(staff,credentialId));
  await grantCredentialAccess(actor,credentialId,{userId:staff});await revokeCredentialAccess(actor,credentialId,staff);await assert.rejects(()=>getCredentialSecretStatus(staff,credentialId));
  console.log('PASS project/site/client consistency, infrastructure ownership and account links after edits, encrypted storage, project membership does not grant secrets, explicit grant/expiry/revocation staff step-up, scoped task/project file access, founder-only business attachments, safe file links and uploader-only removal.');
 }finally{
  await prisma.noteAttachment.deleteMany({where:{uploadedById:{in:[founder,staff]}}});await prisma.task.deleteMany({where:{createdById:founder}});
  if(siteId)await prisma.site.deleteMany({where:{id:siteId}});if(credentialId)await prisma.credentialRegistry.deleteMany({where:{id:credentialId}});if(projectId){await prisma.projectMember.deleteMany({where:{projectId}});await prisma.project.deleteMany({where:{ownerId:founder}})}await prisma.client.deleteMany({where:{id:{in:[clientId,otherClient].filter(Boolean)}}});await prisma.activityLog.deleteMany({where:{userId:{in:[founder,staff]}}});await prisma.user.deleteMany({where:{id:{in:[founder,staff]}}});await prisma.$disconnect();
 }
}
main().catch(e=>{console.error('Hosting regression failed: '+String(e?.message||e).slice(0,1000));process.exitCode=1});

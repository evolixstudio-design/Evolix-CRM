import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/db/prisma';
import {OllamaClient} from '../tools/evolix-ai-worker/src/ollama';
import {processLeadSummaryTask} from '../tools/evolix-ai-worker/src/tasks/lead-summary';
import {AiService} from '../lib/services/ai.service';
import {leadSummaryResultSchema} from '../lib/validation/ai';
import {formatLeadSummaryNote} from '../lib/utils/ai-summary';
import type {AuthUser} from '../types';

async function main(){
 assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
 const nativeFetch=globalThis.fetch;const ollama=new OllamaClient('http://127.0.0.1:11434','qwen3.5:4b');let body:any;
 try{
  globalThis.fetch=async(_url,init)=>{body=JSON.parse(String(init?.body));return new Response(JSON.stringify({response:'',thinking:'{"summary":"Unreviewed thinking must never become a note"}'}),{headers:{'Content-Type':'application/json'}})};
  assert.equal((await ollama.generateStructuredChat('Synthetic test','Return JSON')).success,false);assert.equal(body.think,false);
  globalThis.fetch=async()=>new Response(JSON.stringify({response:'not JSON'}));assert.equal((await ollama.generateStructuredChat('Synthetic test','Return JSON')).success,false);
  globalThis.fetch=async()=>new Response(JSON.stringify({response:'{}'}));assert.equal((await processLeadSummaryTask({name:'Synthetic'},ollama)).success,false);
 }finally{globalThis.fetch=nativeFetch}
 const check=await ollama.verifyModel();assert.ok(check.ok,'The installed local qwen3.5:4b model must be available. No model download is performed.');
 const started=Date.now();const result=await processLeadSummaryTask({name:'Synthetic agency prospect',companyName:'Synthetic business',service:'Brand identity',notes:'Requested a logo and colour palette. No budget or deadline has been provided.',recentActivities:[]},ollama);
 assert.ok(result.success,result.error);const summary=leadSummaryResultSchema.parse(result.result);assert.equal(summary.budget,null,'An unknown budget must stay unknown.');
 const founder=randomUUID(),staff=randomUUID();const actor:AuthUser={id:founder,name:'Synthetic AI review',email:`integration-${founder}@example.invalid`,role:'CO_FOUNDER',isActive:true,avatarUrl:null};let leadId:string|undefined;
 try{
  await prisma.user.createMany({data:[{id:founder,name:actor.name,email:actor.email,role:'CO_FOUNDER',passwordHash:'unusable-synthetic-hash'},{id:staff,name:'Synthetic AI employee',email:`integration-${staff}@example.invalid`,role:'EMPLOYEE',passwordHash:'unusable-synthetic-hash'}]});
  const lead=await prisma.lead.create({data:{name:'Synthetic AI review lead',source:'OTHER',assignedToId:founder}});leadId=lead.id;
  const token=randomUUID();const job=await prisma.aiJob.create({data:{taskType:'LEAD_SUMMARY',createdById:founder,payload:{leadId:lead.id},status:'PROCESSING',leaseToken:token,leaseOwner:'synthetic-local-acceptance',leaseExpiresAt:new Date(Date.now()+60000),lastHeartbeatAt:new Date(),attempts:1}});
  await assert.rejects(()=>AiService.completeJob({jobId:job.id,leaseToken:randomUUID(),result:summary}));
  await AiService.completeJob({jobId:job.id,leaseToken:token,result:summary});assert.equal(await prisma.leadActivity.count({where:{leadId:lead.id}}),0);
  const content=formatLeadSummaryNote(summary);await assert.rejects(()=>AiService.approveLeadSummary({...actor,id:staff,role:'EMPLOYEE'},job.id,{content}));
  const saved=await Promise.all([AiService.approveLeadSummary(actor,job.id,{content}),AiService.approveLeadSummary(actor,job.id,{content})]);assert.equal(saved[0].activity.id,saved[1].activity.id);assert.equal(await prisma.leadActivity.count({where:{leadId:lead.id}}),1);
  await assert.rejects(()=>AiService.approveLeadSummary(actor,job.id,{content:content+' Changed after approval.'}));
  console.log(`PASS real loopback Ollama model and structured lead inference (${Date.now()-started} ms), unknown budget preservation, fenced completion, no automatic note, employee denial and concurrent founder approval without duplicate notes. No production CRM or customer data used.`);
 }finally{
  await prisma.activityLog.deleteMany({where:{userId:{in:[founder,staff]}}});await prisma.aiJob.deleteMany({where:{createdById:{in:[founder,staff]}}});if(leadId)await prisma.leadActivity.deleteMany({where:{leadId}});await prisma.lead.deleteMany({where:{assignedToId:{in:[founder,staff]}}});await prisma.user.deleteMany({where:{id:{in:[founder,staff]}}});
 }
}
main().catch(error=>{console.error('Integration regression failed: '+String(error instanceof Error?error.message:error).replace(/cookie:[^\r\n]+/gi,'cookie: [REDACTED]').slice(0,700));process.exitCode=1}).finally(()=>prisma.$disconnect());

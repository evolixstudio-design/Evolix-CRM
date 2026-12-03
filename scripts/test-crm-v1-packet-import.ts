import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/db/prisma';
import {previewSpreadsheetImport,executeImportBatch} from '../lib/services/crm-importer.service';
async function main(){
 assert.equal(process.env.APP_ENV,'staging');assert.notEqual(process.env.NODE_ENV,'production');

 const target=new URL(process.env.DATABASE_URL!);assert.equal(target.hostname,'127.0.0.1');assert.equal(target.port,'65439');assert.equal(target.pathname,'/evolix_packet_test');
 if(await prisma.user.findFirst({where:{NOT:{email:{endsWith:'@example.invalid',mode:'insensitive'}}},select:{id:true}}))throw Error('Packet tests refuse a database containing non-synthetic users.');
 const actor=await prisma.user.create({data:{name:'Packet test founder',email:`packet-${randomUUID()}@example.invalid`,passwordHash:'unusable-test-hash',role:'CO_FOUNDER'}});
 const before=await prisma.lead.count(),beforeTasks=await prisma.leadFollowUp.count();
 const run=randomUUID().slice(0,8),email=`nora-${run}@example.invalid`;
 const phone='+919'+String(parseInt(run,16)%1000000000).padStart(9,'0');
 const csv='Name,Company,Email,Phone,Next Action,Next follow-up\nNora,Morrow,nora@example.invalid,,Call about requirements,2026-12-06\nPhone prospect,Cedar,,+919876540001,Review scope,2026-12-05\nNora,Morrow,nora@example.invalid,,Call about requirements,2026-12-06\nBroken,Northline,invalid,,Discuss,2026-12-06\nBad date,Northline,,+919876540002,Discuss,2026-02-30';
 const sourceCsv=csv.replaceAll('nora@example.invalid',email).replaceAll('+919876540001',phone).replaceAll('+919876540002',phone.slice(0,-1)+(phone.endsWith('0')?'1':'0'));
 const preview=await previewSpreadsheetImport({fileName:'fictional-leads.csv',textContent:sourceCsv});
 assert.equal((preview.records[0] as any).email,email,'LD-05 must map email before execution');
 const input={fileName:'fictional-leads.csv',ownerId:actor.id,actorUserId:actor.id,records:preview.records,detectedCampaigns:preview.detectedCampaigns};
 const [a,b]=await Promise.all([executeImportBatch(input),executeImportBatch(input)]) as any[];
 assert.equal(a.savedCount,2);assert.equal(a.skippedCount,1);assert.equal(a.failedCount,2);assert.equal(a.totalRecordsProcessed,5);assert.equal(a.batchId,b.batchId);
 assert.equal(await prisma.lead.count(),before+2);const saved=await prisma.lead.findFirstOrThrow({where:{email}});assert.equal(saved.phone,null);
 assert.equal(await prisma.leadFollowUp.count(),beforeTasks+2);const retry:any=await executeImportBatch(input);assert.equal(retry.replayed,true);assert.equal(await prisma.lead.count(),before+2);
 const dry:any=await executeImportBatch({...input,dryRun:true});assert.equal(dry.savedCount,0);assert.equal(dry.batchId,null);assert.equal(await prisma.lead.count(),before+2);
 const links:any=await executeImportBatch({...input,duplicateStrategy:'LINK_CAMPAIGN'});assert.equal(links.linkedExistingCount,0);assert.equal(links.skippedDuplicatesCount,3);
 const campaign=await prisma.campaign.create({data:{code:'TEST-'+run,name:'Explicit campaign '+run,createdById:actor.id}});
 const linked:any=await executeImportBatch({...input,campaignId:campaign.id,duplicateStrategy:'LINK_CAMPAIGN'});assert.equal(linked.linkedExistingCount,2);assert.equal(linked.skippedDuplicatesCount,1);assert.equal(await prisma.campaignLead.count({where:{campaignId:campaign.id}}),2);
 const selected=await executeImportBatch({...input,campaignName:'New explicit campaign '+run,campaignCode:'NEW-'+run,records:[{...preview.records[0],email:'new-'+email,name:'New explicit target'}]});assert.equal(selected.savedCount,1);const newLead=await prisma.lead.findFirstOrThrow({where:{email:'new-'+email},include:{campaign:true}});assert.equal(newLead.campaign?.code,'NEW-'+run.toUpperCase());
 const after=await previewSpreadsheetImport({fileName:'fictional-leads.csv',textContent:sourceCsv});assert.equal(after.validCount,0);assert.equal(after.duplicateCount,3);
 const columns=await prisma.$queryRaw<{column_name:string}[]>`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='leads'`;
 for(const field of ['email','phone','phoneNormalized','companyName','externalId','nextAction','nextFollowUpAt','assignedToId','requirement','blocker','importBatchId'])assert.ok(columns.some(c=>c.column_name===field),`Missing database column ${field}`);
 console.log('PASS LD-05: actual schema columns, mixed import, email-only contacts, truthful counts, concurrent/repeated retries persisted refresh, dry-run rollback and real selected/new campaign links.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>prisma.$disconnect());
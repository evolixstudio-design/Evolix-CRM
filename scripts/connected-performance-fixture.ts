import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {prisma} from '../lib/db/prisma';
async function main(){
  assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
  const path=process.env.CONNECTED_FIXTURE_FILE!;assert.ok(path.startsWith('D:/Codex Output/'));
  const fixture=JSON.parse(readFileSync(path,'utf8'));const founder=await prisma.user.findUniqueOrThrow({where:{id:fixture.users[0]}});assert.equal(founder.email,fixture.email);assert.ok(founder.email.startsWith('connected-browser-'));
  if(fixture.performance){assert.equal(await prisma.project.count({where:{id:{in:fixture.performance.projects}}}),100);console.log('Reusing 100 synthetic projects / 2,000 tasks.');return}
  const prefix='Synthetic performance '+randomUUID().slice(0,8);
  const projects=Array.from({length:100},(_,i)=>({id:randomUUID(),clientId:fixture.clientId,ownerId:founder.id,name:prefix+' '+String(i+1).padStart(3,'0'),serviceType:'BRANDING' as const,status:'IN_PROGRESS' as const,contractValue:'10000'}));
  const phases=projects.flatMap(p=>Array.from({length:4},(_,order)=>({id:randomUUID(),projectId:p.id,name:['Requirements','Production','Review','Handover'][order],order,progress:50,status:'IN_PROGRESS' as const})));
  const tasks=projects.flatMap(p=>Array.from({length:20},(_,i)=>({id:randomUUID(),projectId:p.id,clientId:p.clientId,phaseId:phases.find(phase=>phase.projectId===p.id&&phase.order===i%4)!.id,title:`Synthetic task ${i+1}`,assignedToId:founder.id,createdById:founder.id,status:i<10?'COMPLETED' as const:'ASSIGNED' as const})));
  await prisma.$transaction(async tx=>{
    await tx.project.createMany({data:projects});await tx.projectMember.createMany({data:projects.map(p=>({projectId:p.id,userId:founder.id,role:'OWNER' as const}))});await tx.projectPhase.createMany({data:phases});await tx.task.createMany({data:tasks});
  },{timeout:30000});
  fixture.performance={prefix,projects:projects.map(p=>p.id),projectCount:100,taskCount:2000};writeFileSync(path,JSON.stringify(fixture));console.log('Prepared 100 synthetic projects, 400 phases and 2,000 tasks for list measurements.');
}
main().catch(e=>{console.error('Performance fixture failed: '+String(e?.message||e).slice(0,700));process.exitCode=1}).finally(()=>prisma.$disconnect());

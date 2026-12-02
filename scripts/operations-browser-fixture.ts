import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {prisma} from '@/lib/db/prisma';
async function main(){
 assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(process.env.APP_ENV,'staging');
 const f=JSON.parse(readFileSync(process.env.CONNECTED_FIXTURE_FILE!,'utf8'));
 for(const [i,title] of ['Design homepage layout','Prepare client onboarding assets'].entries())await prisma.task.create({data:{title,projectId:f.projectId,clientId:f.clientId,createdById:f.users[0],assignedToId:f.users[i],status:'ASSIGNED',dueDate:new Date(Date.now()+86400000)}});
 console.log('Synthetic dashboard task examples prepared.');
}
main().catch(()=>{process.exitCode=1}).finally(()=>prisma.$disconnect());

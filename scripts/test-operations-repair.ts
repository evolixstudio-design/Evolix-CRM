import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '@/lib/db/prisma';
import {agencyNextActions} from '@/lib/services/agency-workspace.service';
import {processScheduled10pmCutoff,evaluatePendingCutoffsAndSafeguards} from '@/lib/services/attendance.service';
import {processNfcTap} from '@/lib/services/nfc-attendance.service';
import {getPayrollRuns} from '@/lib/services/payroll.service';
import type {AuthUser} from '@/types';
async function main(){
 if(process.env.APP_ENV!=='staging'||process.env.EVOLIX_TEST_BRANCH_ID!=='br-noisy-wildflower-azosc1ga')throw Error('Synthetic branch required');
 const ids=[randomUUID(),randomUUID(),randomUUID()],clientId=randomUUID(),projectId=randomUUID(),token=randomUUID();
 const actor=(i:number):AuthUser=>({id:ids[i],name:'Synthetic operations',email:`ops-${ids[i]}@example.invalid`,role:i<2?'CO_FOUNDER':'EMPLOYEE',isActive:true});
 try{
  await prisma.user.createMany({data:ids.map((id,i)=>({...actor(i),id,passwordHash:'unusable-synthetic-hash'}))});
  await prisma.client.create({data:{id:clientId,name:'Synthetic operations client'}});
  await prisma.project.create({data:{id:projectId,name:'Synthetic personal project',clientId,ownerId:ids[0],serviceType:'BRANDING'}});
  const taskIds:string[]=[];
  for(let i=0;i<3;i++){const task=await prisma.task.create({data:{title:`Synthetic own task ${i}`,projectId,clientId,createdById:ids[0],...(i===2?{assignedInternId:ids[i]}:{assignedToId:ids[i]}),status:'ASSIGNED'}});taskIds.push(task.id)}
  for(let i=0;i<3;i++){const actions=await agencyNextActions(ids[i]);assert.equal(actions.taskCount,1);assert.deepEqual(actions.tasks.map(t=>t.id),[taskIds[i]]);assert.equal(actions.founder,i<2)}
  await prisma.user.update({where:{id:ids[1]},data:{isActive:false}});await assert.rejects(()=>agencyNextActions(ids[1]));
  const date=new Date('2020-03-12T00:00:00+05:30'),start=new Date('2020-03-12T10:00:00+05:30'),cutoff=new Date('2020-03-12T22:00:00+05:30');
  const attendance=await prisma.attendance.create({data:{userId:ids[2],date,checkIn:start,status:'PRESENT',currentState:'WORKING'}});
  await prisma.attendanceInterval.create({data:{attendanceId:attendance.id,userId:ids[2],type:'REGULAR_WORK',startTime:start,isPaid:true}});
  assert.equal((await processScheduled10pmCutoff(new Date('2020-03-12T21:59:00+05:30'),prisma,ids[2])).processedCount,0);
  await Promise.all([evaluatePendingCutoffsAndSafeguards(cutoff,ids[2]),evaluatePendingCutoffsAndSafeguards(cutoff,ids[2])]);
  const closed=await prisma.attendance.findUniqueOrThrow({where:{id:attendance.id}});assert.equal(closed.checkOut?.toISOString(),cutoff.toISOString());assert.equal(closed.currentState,'CHECKED_OUT');assert.equal(closed.regularMinutes,720);assert.match(closed.notes||'',/AUTO_CHECKOUT_22_IST/);
  assert.equal((await processScheduled10pmCutoff(cutoff,prisma,ids[2])).processedCount,0);
  await prisma.nfcTag.create({data:{name:'Synthetic operations desk',action:'CHECK_IN_ONLY',assignedUserId:ids[2],token}});
  const scan=await processNfcTap({user:actor(2),token,timestamp:new Date('2020-03-12T22:10:00+05:30')});assert.equal(scan.action,'OVERTIME_START');assert.equal(scan.record?.overtimeActiveSince,new Date('2020-03-12T22:10:00+05:30').toISOString());
  const overtime=await prisma.attendance.findUniqueOrThrow({where:{id:attendance.id}});assert.equal(overtime.currentState,'OVERTIME_WORKING');assert.equal(overtime.checkOut,null);
  await evaluatePendingCutoffsAndSafeguards(new Date('2020-03-12T23:00:00+05:30'),ids[2]);assert.equal((await prisma.attendance.findUniqueOrThrow({where:{id:attendance.id}})).currentState,'OVERTIME_WORKING');
  await assert.rejects(()=>getPayrollRuns(actor(2),{month:3,year:2020}));
  const runs=await getPayrollRuns(actor(0),{month:3,year:2020});assert.ok(runs.every(r=>r.month===3&&r.year===2020));
  console.log('PASS founder/employee personal assignments, inactive denial, no early checkout, concurrent 22:00 automatic checkout, idempotency, overtime reopening and period-scoped payroll permissions.');
 }finally{
  await prisma.nfcScanLog.deleteMany({where:{userId:{in:ids}}});await prisma.nfcTag.deleteMany({where:{token}});await prisma.overtimeEntry.deleteMany({where:{userId:{in:ids}}});await prisma.attendanceInterval.deleteMany({where:{userId:{in:ids}}});await prisma.attendance.deleteMany({where:{userId:{in:ids}}});await prisma.task.deleteMany({where:{projectId}});await prisma.project.deleteMany({where:{id:projectId}});await prisma.client.deleteMany({where:{id:clientId}});await prisma.activityLog.deleteMany({where:{userId:{in:ids}}});await prisma.user.deleteMany({where:{id:{in:ids}}});
 }
}
main().catch(e=>{console.error(e.message?.slice(0,700));process.exitCode=1}).finally(()=>prisma.$disconnect());

import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {assertLocalPacketDatabase} from './crm-v1-local-test-guard';
import {prisma} from '../lib/db/prisma';
import {importOutreach,parseOutreachCsv,promoteProspect} from '../lib/services/email/outreach.service';
import {createOutreachCampaign,previewCampaign} from '../lib/services/email/campaign.service';
import {checkEmailSuppression} from '../lib/services/email/deliverability.service';
import {sendEmailMessage} from '../lib/services/email/email.service';
import {previewLeaveRequest,createLeaveRequest} from '../lib/services/leave.service';
import {upsertEmployeeSalarySetting} from '../lib/services/payroll.service';
import type {AuthUser} from '../types';

async function main(){
 await assertLocalPacketDatabase();
 const id=randomUUID(),staffId=randomUUID(),otherId=randomUUID();
 const actor:AuthUser={id,name:'Fictional register founder',email:`register-${id}@example.invalid`,role:'CO_FOUNDER',isActive:true,avatarUrl:null};
 const staff:AuthUser={...actor,id:staffId,email:`register-${staffId}@example.invalid`,role:'EMPLOYEE'};
 const blocked=`blocked-${id}@example.invalid`,good=`valid-${id}@example.invalid`,raced=`retry-${id}@example.invalid`;
 let listId='',campaignId='',runId='',leadId='';
 try{
  await prisma.user.createMany({data:[{id,email:actor.email,name:actor.name,role:'CO_FOUNDER',passwordHash:'unusable-test-hash'},{id:staffId,email:staff.email,name:'Fictional register employee',role:'EMPLOYEE',passwordHash:'unusable-test-hash'},{id:otherId,email:`other-${id}@example.invalid`,name:'Fictional other employee',role:'EMPLOYEE',passwordHash:'unusable-test-hash'}]});
  const list=await prisma.outreachList.create({data:{name:'Fictional CSV mapping and exclusions',createdById:id}});listId=list.id;
  await prisma.emailSuppression.create({data:{email:blocked.toUpperCase(),reason:'UNSUBSCRIBED'}});
  const csv=`Address,Person,Organisation\n${good},Fictional good,Fictional agency\n${blocked},Fictional blocked,Fictional business\n${good.toUpperCase()},Duplicate,Fictional business\ninvalid,Invalid,Fictional business\n${raced},Wrong columns`;
  const input={listId,csv,mapping:{email:'Address',name:'Person',company:'Organisation'}};
  const preview=await importOutreach(id,input);
  assert.deepEqual([preview.totalRows,preview.validRows,preview.duplicates,preview.invalidRows,preview.created,preview.suppressedRows],[5,2,1,2,0,1]);
  assert.deepEqual(preview.errors.map(error=>error.row),[5,6]);assert.equal(preview.preview.find(item=>item.email===blocked)?.suppressionReason,'UNSUBSCRIBED');
  assert.equal(await prisma.outreachListMember.count({where:{listId}}),0);
  await assert.rejects(()=>importOutreach(id,{...input,csv:csv+'\n',confirmHash:preview.previewHash}));
  const saved=await importOutreach(id,{...input,confirmHash:preview.previewHash});assert.deepEqual([saved.created,saved.duplicates,saved.invalidRows],[2,1,2]);
  const refreshed=await prisma.outreachListMember.findMany({where:{listId}});assert.equal(refreshed.length,2);assert.ok(refreshed.every(item=>!item.promotedLeadId));
  const retry=await importOutreach(id,{...input,confirmHash:preview.previewHash});assert.deepEqual([retry.created,retry.duplicates,retry.invalidRows],[0,3,2]);
  const racing={listId,csv:`Address\n${raced}`,mapping:{email:'Address'}};const hash=(await importOutreach(id,racing)).previewHash;
  const results=await Promise.all([importOutreach(id,{...racing,confirmHash:hash}),importOutreach(id,{...racing,confirmHash:hash})]);
  assert.equal(results.reduce((sum,item)=>sum+item.created,0),1);assert.equal(results.reduce((sum,item)=>sum+item.duplicates,0),1);assert.equal(await prisma.outreachListMember.count({where:{listId}}),3);
  assert.equal((await checkEmailSuppression(blocked)).isSuppressed,true);
  for(const isColdOutreach of [false,true])await assert.rejects(()=>sendEmailMessage(actor,{to:blocked,subject:'Fictional suppressed draft',text:'Never submitted to a provider.',idempotencyKey:randomUUID(),isColdOutreach,saveDraft:true,isTest:false}),/Recipient is suppressed/);
  const campaign=await createOutreachCampaign(id,{name:'Fictional draft only',subject:'Fictional review',textBody:'No message is sent by this test.',listIds:[listId]});campaignId=campaign.id;
  const audience=await previewCampaign(id,campaignId);assert.equal(audience.total,2);assert.equal(audience.excluded,1);assert.ok(!audience.sample.some(item=>item.email===blocked));
  const member=refreshed.find(item=>item.email===good)!;const promoted=await Promise.all([promoteProspect(id,member.id),promoteProspect(id,member.id)]);leadId=promoted[0].leadId;assert.equal(promoted[1].leadId,leadId);assert.equal(await prisma.lead.count({where:{email:good}}),1);
  await assert.rejects(()=>importOutreach(staffId,input));assert.equal(await prisma.emailSuppression.count({where:{email:blocked.toUpperCase()}}),1);
  assert.throws(()=>parseOutreachCsv('email\n'+Array(1001).fill(good).join('\n')));await assert.rejects(()=>importOutreach(id,{...input,csv:'Address,,Person\nvalid@example.invalid,x,y'}));

  const dates={startDate:'2039-02-02',endDate:'2039-02-03',duration:'FULL_DAY'};
  assert.equal((await previewLeaveRequest(staff,dates)).allowance,null);
  await assert.rejects(()=>previewLeaveRequest(staff,{...dates,userId:otherId}));
  await upsertEmployeeSalarySetting(actor,{userId:staffId,baseSalary:'3100',effectiveDate:'2039-01-01T00:00:00+05:30',employmentStartDate:'2039-01-01',salaryProration:'CALENDAR_DAYS',deductionProration:'PRORATED',calculationBasis:'WORKING_DAYS',paidLeaveMonthlyQuota:2,pfDeduction:false,ptDeduction:false,tdsMonthlyAmount:'0',reason:'Fictional recorded allowance policy.'});
  await upsertEmployeeSalarySetting(actor,{userId:staffId,baseSalary:'6200',paidLeaveMonthlyQuota:3,effectiveDate:'2039-02-15T00:00:00+05:30',reason:'Fictional effective policy change.'});
  const before=await previewLeaveRequest(staff,dates);assert.equal(before.requestedDays,2);assert.equal(Number(before.allowance?.monthlyQuota),2);assert.equal(Number((await previewLeaveRequest(staff,{startDate:'2039-02-20',endDate:'2039-02-20',duration:'HALF_DAY'})).allowance?.monthlyQuota),3);
  assert.equal((await previewLeaveRequest(staff,{startDate:'2038-12-01',endDate:'2038-12-01'})).allowance,null);
  const pending=await createLeaveRequest(staff,{...dates,type:'PAID',reason:'Fictional overlap preview request.'});
  const day=new Date('2039-02-02T00:00:00+05:30');await prisma.attendance.create({data:{userId:staffId,date:day,checkIn:new Date('2039-02-02T10:00:00+05:30')}});
  const run=await prisma.payrollRun.create({data:{month:2,year:2039,periodStart:new Date('2039-02-01T00:00:00+05:30'),periodEnd:new Date('2039-02-28T23:59:59+05:30'),status:'LOCKED',createdById:id}});runId=run.id;
  const evidence=await previewLeaveRequest(actor,{...dates,userId:staffId});assert.equal(evidence.conflicts[0].id,pending.id);assert.equal(evidence.attendance.length,1);assert.equal(evidence.lockedPeriods[0].status,'LOCKED');
  const review=await previewLeaveRequest(actor,{...dates,userId:staffId,excludeRequestId:pending.id});assert.equal(review.conflicts.length,0);assert.equal(review.attendance.length,1);
  assert.equal((await previewLeaveRequest(staff,{startDate:dates.startDate,endDate:dates.startDate,duration:'HALF_DAY'})).attendance.length,0);
  await assert.rejects(()=>previewLeaveRequest(actor,{...dates,userId:otherId,excludeRequestId:pending.id}));await assert.rejects(()=>previewLeaveRequest(staff,{...dates,endDate:'2039-02-01'}));
  const serialized=JSON.stringify(evidence);assert.ok(!/"(?:baseSalary|gross|netSalary|reviewNotes)"/.test(serialized));assert.equal((await prisma.leaveRequest.findUniqueOrThrow({where:{id:pending.id}})).status,'PENDING');
  await prisma.user.update({where:{id:staffId},data:{isActive:false}});await assert.rejects(()=>previewLeaveRequest(staff,dates));assert.equal((await previewLeaveRequest(actor,{...dates,userId:staffId})).active,false);
  console.log('PASS register details: mapped CSV preview/save/refresh/retry/concurrency counts, row errors and limits, retained suppression and case-insensitive exclusions, explicit idempotent promotion; read-only effective allowance, half-day duration, overlap/attendance/locked-payroll evidence, private-data boundaries and fresh role checks. No provider submissions.');
 }finally{
  if(campaignId)await prisma.emailCampaign.deleteMany({where:{id:campaignId}});if(listId)await prisma.outreachList.deleteMany({where:{id:listId}});await prisma.emailSuppression.deleteMany({where:{email:blocked.toUpperCase()}});if(leadId){await prisma.leadActivity.deleteMany({where:{leadId}});await prisma.lead.deleteMany({where:{id:leadId}})}
  if(runId)await prisma.payrollRun.deleteMany({where:{id:runId}});await prisma.leaveRequest.deleteMany({where:{userId:staffId}});await prisma.attendance.deleteMany({where:{userId:staffId}});await prisma.salaryRevisionHistory.deleteMany({where:{userId:staffId}});await prisma.employeeSalarySetting.deleteMany({where:{userId:staffId}});await prisma.activityLog.deleteMany({where:{userId:{in:[id,staffId,otherId]}}});await prisma.user.deleteMany({where:{id:{in:[id,staffId,otherId]}}});
 }
}
main().catch(error=>{console.error(String(error?.message||error).slice(0,1800));process.exitCode=1}).finally(()=>prisma.$disconnect());

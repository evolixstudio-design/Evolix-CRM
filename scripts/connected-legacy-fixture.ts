import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/db/prisma';

async function main(){
 assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
 const path=process.env.CONNECTED_FIXTURE_FILE!;assert.ok(path.startsWith('D:/Codex Output/'));const f=JSON.parse(readFileSync(path,'utf8'));const [founder,staff]=f.users;
 const users=await prisma.user.findMany({where:{id:{in:f.users}},select:{id:true,email:true}});assert.equal(users.length,2);assert.ok(users.every(u=>u.email===`connected-browser-${u.id}@example.invalid`));
 async function addPublished(){
  let year=2022,month=1;while(await prisma.payrollRun.findUnique({where:{month_year:{month,year}}})){if(++month>12){year++;month=1}assert.ok(year<2026)}
  const run=await prisma.payrollRun.create({data:{year,month,periodStart:new Date(Date.UTC(year,month-1,1)),periodEnd:new Date(Date.UTC(year,month,0)),status:'APPROVED',isShadowMode:false,createdById:founder,approvedById:founder,approvedAt:new Date(),totalEmployees:1,totalGross:1085,totalDeductions:21,totalNet:1064,notes:'Synthetic published payslip fixture for permission/render tests only.'}});
  const previous=await prisma.payslip.findUniqueOrThrow({where:{id:f.legacy.payslipId}});
  const {id,createdAt,updatedAt,sourceDetails,...copy}=previous;
  const published=await prisma.payslip.create({data:{...copy,payrollRunId:run.id}});
  f.legacy.publishedPayslipId=published.id;writeFileSync(path,JSON.stringify(f));
 }
 if(f.legacy){await prisma.invoice.update({where:{id:f.legacy.invoiceId},data:{status:'PARTIALLY_PAID'}});if(!f.legacy.publishedPayslipId)await addPublished();console.log('Synthetic legacy fixture includes a separately labelled published personal-view record.');return}
 await prisma.user.update({where:{id:staff},data:{name:'=Synthetic "Ops", #1'}});
 const lead=await prisma.lead.create({data:{name:'Synthetic pending enquiry',email:'pending-enquiry@example.invalid',source:'OTHER',assignedToId:founder}});
 const project=await prisma.project.create({data:{name:'Synthetic pending second project',clientId:f.clientId,ownerId:founder,serviceType:'SEO'}});
 await prisma.projectMember.create({data:{projectId:project.id,userId:staff}});
 const tasks=await prisma.task.createMany({data:[{id:randomUUID(),title:'Synthetic pending task A',projectId:f.projectId,clientId:f.clientId,createdById:founder,assignedToId:staff},{id:randomUUID(),title:'Synthetic pending task B',projectId:project.id,clientId:f.clientId,createdById:founder,assignedToId:staff}]});assert.equal(tasks.count,2);
 const taskRows=await prisma.task.findMany({where:{createdById:founder,title:{startsWith:'Synthetic pending task'}},orderBy:{title:'asc'},select:{id:true,title:true}});
 const invoice=await prisma.invoice.create({data:{invoiceNumber:'SYN-PENDING-'+randomUUID().slice(0,8),clientId:f.clientId,projectId:f.projectId,createdById:founder,subtotal:100,totalAmount:100,status:'PARTIALLY_PAID'}});
 const payment=await prisma.payment.create({data:{clientId:f.clientId,projectId:f.projectId,invoiceId:invoice.id,recordedById:founder,amount:20,status:'PARTIAL',method:'BANK_TRANSFER',paymentDate:new Date(),reference:'Synthetic pending payment'}});
 const site=await prisma.site.create({data:{name:'Synthetic pending site',primaryUrl:'https://pending.example.invalid',projectId:f.projectId,clientId:f.clientId,createdById:founder}});
 const account=await prisma.credentialRegistry.create({data:{accountTitle:'Synthetic pending account',providerName:'Synthetic provider',category:'OTHER',loginUsernameOrEmail:'pending@example.invalid',createdById:founder}});
 await prisma.notification.createMany({data:[{userId:founder,type:'PROJECT_COMPLETED',title:'Synthetic project notification',message:'Open the linked project.',entityType:'PROJECT',entityId:f.projectId},{userId:staff,type:'TASK_ASSIGNED',title:'Synthetic task notification',message:'Open your assigned task.',entityType:'TASK',entityId:taskRows[0].id}]});
 let year=2022,month=1;while(await prisma.payrollRun.findUnique({where:{month_year:{month,year}}})){month++;if(month>12){year++;month=1}assert.ok(year<2026)}
 const run=await prisma.payrollRun.create({data:{year,month,periodStart:new Date(Date.UTC(year,month-1,1)),periodEnd:new Date(Date.UTC(year,month,0)),status:'DRAFT',isShadowMode:true,createdById:founder,totalEmployees:1,totalGross:1085,totalDeductions:21,totalNet:1064,notes:'Synthetic export/render acceptance only; no live payroll.'}});
 const payslip=await prisma.payslip.create({data:{payrollRunId:run.id,userId:staff,baseSalary:1000,hra:50,specialAllowance:10,otherAllowances:5,overtimePay:20,grossEarnings:1085,scheduledDays:26,presentDays:24,paidLeaveDays:2,payableDays:26,unpaidAbsenceDeduction:10,pfDeduction:5,ptDeduction:2,tdsDeduction:1,otherDeductions:3,totalDeductions:21,backlogAdjustmentAmount:5,netSalary:1064,paymentStatus:'UNPAID'}});
 f.legacy={leadId:lead.id,projectId:project.id,tasks:taskRows,invoiceId:invoice.id,invoiceNumber:invoice.invoiceNumber,paymentId:payment.id,siteId:site.id,accountId:account.id,runId:run.id,payslipId:payslip.id,month,year};await addPublished();writeFileSync(path,JSON.stringify(f));console.log('Synthetic legacy records and a clearly marked draft/shadow payslip prepared; no payment recorded.');
}
main().catch(e=>{console.error('Legacy fixture failed: '+String(e instanceof Error?e.message:e).slice(0,500));process.exitCode=1}).finally(()=>prisma.$disconnect());

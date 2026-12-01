import assert from 'node:assert/strict';
import {prisma} from '@/lib/db/prisma';
import {getDashboardData} from '@/lib/services/dashboard.service';
import {getClients,getClientById} from '@/lib/services/client.service';
import type {AuthUser} from '@/types';

async function main(){
 if(process.env.EVOLIX_TEST_BRANCH_ID!=='br-noisy-wildflower-azosc1ga'||process.env.APP_ENV!=='staging')throw new Error('Synthetic branch required');
 const founder=await prisma.user.findFirstOrThrow({where:{email:{startsWith:'connected-browser-'},role:'CO_FOUNDER',isActive:true},select:{id:true,name:true,email:true,role:true,avatarUrl:true,isActive:true}});
 const employee=await prisma.user.findFirstOrThrow({where:{email:{contains:'connected-browser-'},role:'EMPLOYEE',isActive:true},select:{id:true,name:true,email:true,role:true,avatarUrl:true,isActive:true}});
 let operations:string[]=[];let statement='';
 prisma.$use(async(params,next)=>{operations.push(params.action);if(params.action==='queryRaw')statement=JSON.stringify(params.args);return next(params)});
 const founderResult=await getDashboardData(founder as AuthUser);
 assert.equal(operations.length,1,'Founder dashboard must use one bounded aggregate statement, without loading task/receipt lists');
 assert.equal(founderResult.role,'CO_FOUNDER');
 if(founderResult.role!=='CO_FOUNDER')throw new Error('Founder result missing');
 const [receipts,expenses,leads,clients,projects,pending,team]=await Promise.all([
  prisma.payment.aggregate({where:{isArchived:false,isReversed:false,status:{in:['PAID','PARTIAL']}},_sum:{amount:true}}),
  prisma.expense.aggregate({where:{isArchived:false,isReversed:false},_sum:{amount:true}}),
  prisma.lead.count({where:{isArchived:false}}),prisma.client.count({where:{isArchived:false,status:'ACTIVE'}}),
  prisma.project.count({where:{isArchived:false,status:'IN_PROGRESS'}}),
  prisma.task.count({where:{isArchived:false,status:{in:['ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED']}}}),
  prisma.user.findMany({where:{isActive:true},select:{id:true,name:true,role:true,avatarUrl:true}})
 ]);
 assert.equal(founderResult.finance.revenue,receipts._sum.amount?.toNumber()??0);
 assert.equal(founderResult.finance.expenses,expenses._sum.amount?.toNumber()??0);
 assert.equal(founderResult.business.totalLeads,leads);assert.equal(founderResult.business.activeClients,clients);assert.equal(founderResult.business.activeProjects,projects);assert.equal(founderResult.business.pendingTasks,pending);
 assert.equal(founderResult.teamWorkload.length,team.length);
 for(const member of founderResult.teamWorkload){
  const actual=await prisma.task.count({where:{isArchived:false,status:{in:['ASSIGNED','ACCEPTED','IN_PROGRESS','SUBMITTED']},OR:[{assignedToId:member.userId},{assignedInternId:member.userId}]}});
  assert.equal(member.activeTasks,actual);
  assert.ok(member.overdueTasks<=member.activeTasks);
  const activeProjects=await prisma.project.count({where:{isArchived:false,status:'IN_PROGRESS',OR:[{ownerId:member.userId},{members:{some:{userId:member.userId}}}]}});
  assert.equal(member.activeProjects,activeProjects,'An owned project with a matching membership is counted once');
 }
 operations=[];
 const staff=await getDashboardData(employee as AuthUser);
 assert.equal(operations.length,1,'Employee dashboard must use a scoped operational statement');
 assert.doesNotMatch(statement,/\b(payments|expenses|invoices|salary_settings|payroll_runs)\b/,'Staff SQL must never touch financial tables');
 assert.equal(staff.role,'EMPLOYEE');assert.equal('finance' in staff,false);assert.equal('teamWorkload' in staff,false);
 if(staff.role==='CO_FOUNDER')throw new Error('Employee received founder result');
 const assigned={isArchived:false,OR:[{assignedToId:employee.id},{assignedInternId:employee.id}]};
 const expected=await prisma.task.count({where:assigned});assert.equal(staff.operational.myTasksCount,expected);
 const notifications=await prisma.notification.findMany({where:{userId:employee.id},orderBy:{createdAt:'desc'},take:5,select:{id:true}});
 assert.deepEqual(staff.notifications.map(n=>n.id),notifications.map(n=>n.id));
 operations=[];
 const clientList=await getClients(founder as AuthUser,{limit:10,page:1});
 assert.equal(operations.length,1,'Client list must summarize the visible page in one query');
 assert.equal(clientList.total,await prisma.client.count({where:{isArchived:false}}));
 for(const client of clientList.clients.slice(0,3)){
  const detail=await getClientById(founder as AuthUser,client.id);
  for(const key of ['name','email','phone','status','assignedToId','assignedInternId','createdAt','updatedAt'] as const)assert.equal(client[key],detail[key]);
  assert.deepEqual(client.financials,detail.financials);assert.equal(client.progressPercentage,detail.progressPercentage);
 }
 operations=[];
 const staffClients=await getClients(employee as AuthUser,{limit:10,page:1});
 assert.equal(operations.length,1);assert.doesNotMatch(statement,/\b(payments|expenses|invoices)\b/);
 for(const client of staffClients.clients){assert.equal('financials' in client,false);await getClientById(employee as AuthUser,client.id);}
 const missing=await getClients(founder as AuthUser,{search:'impossible-synthetic-'+crypto.randomUUID(),page:2});
 assert.equal(missing.total,0);assert.deepEqual(missing.clients,[]);assert.equal(missing.totalPages,1);
 await assert.rejects(()=>getDashboardData({...founder,isActive:false} as AuthUser));
 console.log('PASS: one-query founder/staff dashboards and client pages; financial/detail parity, team deduplication, scoped assignments/notifications, no staff financial SQL, empty pagination and inactive denial.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>prisma.$disconnect());

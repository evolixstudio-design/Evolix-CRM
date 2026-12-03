import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import ts from 'typescript';
import {prisma} from '../lib/db/prisma';
import {payrollReviewBlockers} from '../lib/workflows/payroll-review';
import {recordPayslipPayment,getPayslipById,updatePayrollRunStatus} from '../lib/services/payroll.service';
import {createOutreachCampaign,previewCampaign,approveCampaign,changeCampaign,getCampaign} from '../lib/services/email/campaign.service';
import type {AuthUser} from '../types';
async function main(){
 assert.equal(process.env.APP_ENV,'staging');assert.notEqual(process.env.NODE_ENV,'production');

 const url=new URL(process.env.DATABASE_URL!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'65439');assert.equal(url.pathname,'/evolix_packet_test');
 const fixture=JSON.parse(readFileSync('../Temp/browser-fixtures.json','utf8'));
 if(await prisma.user.findFirst({where:{NOT:{email:{endsWith:'@example.invalid',mode:'insensitive'}}},select:{id:true}}))throw Error('Packet tests refuse a database containing non-synthetic users.');
 const actor=await prisma.user.findUniqueOrThrow({where:{id:fixture.actorId}}) as AuthUser;
 const employee=await prisma.user.findUniqueOrThrow({where:{id:fixture.employeeId}}) as AuthUser;
 const other=await prisma.user.create({data:{name:'Other fictional employee',email:`other-${randomUUID()}@example.invalid`,passwordHash:'unusable-test-hash',role:'EMPLOYEE'}}) as AuthUser;
 const schema=await prisma.$queryRaw<{table_name:string;column_name:string;data_type:string;is_nullable:string}[]>`SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('leads','lead_follow_ups','lead_activities','import_batches','campaign_leads','campaigns','commercial_options','opportunities','quotations','quotation_scope_snapshots','invoices','payments') ORDER BY table_name,ordinal_position`;
 const fields=['externalId','name','companyName','phone','email','alternatePhone','campaignId','contactType','salesStage','priority','requirement','meetingStatus','prototypeStatus','prototypeUrl','quotationStatus','commercialNotes','lastContactDetail','lastContactDate','nextFollowUpAt','nextAction','blocker','assignedToId','importBatchId'];for(const field of fields)assert.ok(schema.some(c=>c.table_name==='leads'&&c.column_name===field),`Missing mapped lead column ${field}`);
 const writeTables:Record<string,string>={leadsToInsert:'leads',campaignLeadsToInsert:'campaign_leads',commercialOptionsToInsert:'commercial_options',opportunitiesToInsert:'opportunities',followUpsToInsert:'lead_follow_ups',activitiesToInsert:'lead_activities'};
 const writeFields:Record<string,string[]>={};
 const source=ts.createSourceFile('crm-importer.service.ts',readFileSync('lib/services/crm-importer.service.ts','utf8'),ts.ScriptTarget.Latest,true);
 const inspect=(node:ts.Node)=>{
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='push'&&ts.isIdentifier(node.expression.expression)){
   const table=writeTables[node.expression.expression.text],value=node.arguments[0];
   if(table&&value&&ts.isObjectLiteralExpression(value))for(const property of value.properties){
    assert.ok(ts.isPropertyAssignment(property)||ts.isShorthandPropertyAssignment(property),'Unexpected import write spread: review schema proof');
    const field=property.name.getText(source).replace(/^['"]|['"]$/g,'');
    assert.ok(schema.some(column=>column.table_name===table&&column.column_name===field),`Missing actual import column ${table}.${field}`);
    writeFields[table]=Array.from(new Set([...(writeFields[table]||[]),field]));
   }
  }
  ts.forEachChild(node,inspect);
 };inspect(source);assert.equal(Object.keys(writeFields).length,Object.keys(writeTables).length);
 writeFileSync('../Checks/schema-evidence.json',JSON.stringify({target:'Disposable local PostgreSQL, 127.0.0.1:65439/evolix_packet_test',verifiedMappedLeadFields:fields,verifiedImportWriteFields:writeFields,columns:schema},null,2));
 assert.ok(payrollReviewBlockers({periodEnd:'2026-11-30T18:29:59Z',payslips:[{notes:JSON.stringify({exceptions:['Missing punch review']})}]}).includes('Missing punch review'));
 assert.equal(payrollReviewBlockers({periodEnd:'2026-11-30T18:29:59Z',payslips:[{notes:JSON.stringify({exceptions:[]})}]}).length,0);
 assert.ok(payrollReviewBlockers({periodEnd:'2099-11-30T18:29:59Z',payslips:[]}).length>=2);
 const periods=await prisma.payrollRun.findMany({select:{month:true,year:true}});let month=11,year=2026;while(periods.some(p=>p.month===month&&p.year===year)){month--;if(month<1){month=12;year--;}}
 const blocked=await prisma.payrollRun.create({data:{month,year,periodStart:new Date(Date.UTC(year,month-1,1)),periodEnd:new Date(Date.UTC(year,month,0,18,29,59)),status:'UNDER_REVIEW',createdById:actor.id,totalGross:1000,totalNet:1000,totalEmployees:1}});
 await prisma.payslip.create({data:{payrollRunId:blocked.id,userId:employee.id,baseSalary:1000,hra:0,specialAllowance:0,otherAllowances:0,grossEarnings:1000,payableDays:26,netSalary:1000,notes:JSON.stringify({exceptions:['Missing punch review']})}});
 await assert.rejects(()=>updatePayrollRunStatus(actor,blocked.id,'APPROVED'));
 month--;if(month<1){month=12;year--;}
 const run=await prisma.payrollRun.create({data:{month,year,periodStart:new Date(Date.UTC(year,month-1,1)),periodEnd:new Date(Date.UTC(year,month,0,18,29,59)),status:'LOCKED',isShadowMode:false,createdById:actor.id,totalGross:1000,totalNet:1000,totalEmployees:1}});
 const slip=await prisma.payslip.create({data:{payrollRunId:run.id,userId:employee.id,baseSalary:1000,hra:0,specialAllowance:0,otherAllowances:0,grossEarnings:1000,payableDays:26,netSalary:1000,notes:JSON.stringify({exceptions:[]})}});
 const payment={status:'PAID' as const,paymentMethod:'BANK_TRANSFER',paymentReference:'FICTIONAL-PAYROLL-'+randomUUID(),paidAt:new Date(Date.now()-1000)};
 const [one,two]=await Promise.all([recordPayslipPayment(actor,slip.id,payment),recordPayslipPayment(actor,slip.id,payment)]);assert.equal(one.expenseId,two.expenseId);assert.equal(await prisma.expense.count({where:{payrollPayslipId:slip.id}}),1);await assert.rejects(()=>getPayslipById(other,slip.id));assert.equal((await getPayslipById(employee,slip.id)).id,slip.id);
 const list=await prisma.outreachList.create({data:{name:'Fictional acceptance list',createdById:actor.id}});await prisma.outreachListMember.create({data:{listId:list.id,email:`recipient-${randomUUID()}@example.invalid`,name:'Synthetic recipient'}});
 const campaign=await createOutreachCampaign(actor.id,{name:'Fictional blocked campaign',subject:'No message will be dispatched',textBody:'Synthetic provider-readiness test.',listIds:[list.id]});
 globalThis.fetch=async()=>{throw Error('Unexpected external network request during isolated test');};
 await assert.rejects(()=>changeCampaign(actor.id,campaign.id,'LAUNCH'));const preview=await previewCampaign(actor.id,campaign.id);await approveCampaign(actor.id,campaign.id,preview.hash);await assert.rejects(()=>changeCampaign(actor.id,campaign.id,'LAUNCH'));const state=await getCampaign(actor.id,campaign.id);assert.ok(state.launchBlockers.length);assert.equal(await prisma.emailMessage.count({where:{campaignId:campaign.id}}),0);
 writeFileSync('../Temp/browser-fixtures.json',JSON.stringify({...fixture,blockedRunId:blocked.id,payrollMonth:blocked.month,payrollYear:blocked.year,campaignId:campaign.id}));
 console.log('PASS PR-07/08, EM-08 and LD-05 schema: required review blockers, closed/empty periods, one expense for repeated payroll payment, employee scope, unapproved/disconnected campaign rejection with zero messages, all import write fields across six actual tables. Full monthly salary calculation is not covered by this fixture.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>prisma.$disconnect());

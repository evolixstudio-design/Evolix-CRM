import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import * as bcrypt from 'bcryptjs';
import {prisma} from '../lib/db/prisma';
import {getDashboardData} from '../lib/services/dashboard.service';
import {agencyNextActions} from '../lib/services/agency-workspace.service';
import {signSessionToken} from '../lib/auth/jwt';
import {safeLoginRedirect} from '../lib/auth/safe-login-redirect';
import type {AuthUser} from '../types';

async function main(){
 const uri=new URL(process.env.DATABASE_URL!);assert.equal(process.env.APP_ENV,'staging');assert.equal(uri.hostname,'127.0.0.1');assert.equal(uri.port,'65439');assert.equal(uri.pathname,'/evolix_motion_ui_test');
 assert.equal(await prisma.user.count({where:{NOT:{email:{endsWith:'@example.invalid',mode:'insensitive'}}}}),0,'Only fictional data is allowed.');
 const password=randomBytes(24).toString('base64url'),passwordHash=await bcrypt.hash(password,10),suffix=randomUUID();
 const founder=await prisma.user.create({data:{name:'Motion founder',email:`motion-founder-${suffix}@example.invalid`,passwordHash,role:'CO_FOUNDER'}});
 const employee=await prisma.user.create({data:{name:'Motion employee',email:`motion-employee-${suffix}@example.invalid`,passwordHash,role:'EMPLOYEE'}});
 const other=await prisma.user.create({data:{name:'Other fictional colleague',email:`motion-other-${suffix}@example.invalid`,passwordHash:'unusable-test-hash',role:'EMPLOYEE'}});
 const client=await prisma.client.create({data:{name:'Fictional Motion Co',status:'ACTIVE',assignedToId:employee.id}});
 const project=await prisma.project.create({data:{name:'Fictional design project',clientId:client.id,serviceType:'OTHER',status:'IN_PROGRESS',ownerId:employee.id}});
 for(const status of ['ASSIGNED','IN_PROGRESS','COMPLETED','CANCELLED'] as const)await prisma.task.create({data:{title:`Fictional ${status} task`,projectId:project.id,clientId:client.id,createdById:founder.id,assignedToId:employee.id,assignedInternId:employee.id,status}});
 await prisma.task.create({data:{title:'Private colleague assignment',projectId:project.id,clientId:client.id,createdById:founder.id,assignedToId:other.id,status:'ASSIGNED'}});
 for(const status of ['NEW','CONTACTED','WON'] as const)await prisma.lead.create({data:{name:`Fictional motion lead ${suffix} ${status}`,source:'WEBSITE',status,isSyntheticTest:true}});
 const staff=await getDashboardData(employee as AuthUser);assert.notEqual(staff.role,'CO_FOUNDER');assert.equal('finance' in staff,false);assert.equal('leadPipeline' in staff,false);
 assert.equal(staff.taskDistribution.reduce((sum,item)=>sum+item.value,0),4);assert.equal(staff.taskDistribution.find(item=>item.label==='ASSIGNED')?.value,1);
 const boss=await getDashboardData(founder as AuthUser);assert.equal(boss.role,'CO_FOUNDER');if(boss.role!=='CO_FOUNDER')throw Error('Founder result missing');
 assert.equal(boss.leadPipeline.reduce((sum,item)=>sum+item.value,0),boss.business.totalLeads);assert.equal(boss.taskDistribution.reduce((sum,item)=>sum+item.value,0),await prisma.task.count({where:{isArchived:false}}));
 const work=await agencyNextActions(employee.id);assert.ok(work.tasks.length);assert.ok(work.tasks.every(item=>item.title!=='Private colleague assignment'));
 await assert.rejects(()=>getDashboardData({...employee,isActive:false} as AuthUser));
 assert.equal(safeLoginRedirect('//outside.invalid','http://127.0.0.1:64559'),'/dashboard');assert.equal(safeLoginRedirect('/clients?clientId=test','http://127.0.0.1:64559'),'/clients?clientId=test');
 const fixture={founder:{email:founder.email,password},employee:{email:employee.email,password}};
 writeFileSync('../Temp/login-fixtures.json',JSON.stringify(fixture));
 for(const [name,user] of [['founder',founder],['employee',employee]] as const){const token=await signSessionToken({userId:user.id,name:user.name,email:user.email,role:user.role});writeFileSync(`../Temp/${name}-storage.json`,JSON.stringify({cookies:[{name:'evolix_session',value:token,domain:'127.0.0.1',path:'/',expires:-1,httpOnly:true,secure:false,sameSite:'Lax'}],origins:[]}));}
 console.log('PASS: real database chart totals, staff scoping, duplicate assignment columns, inactive-user denial, safe callbacks and private synthetic sign-in fixtures.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>prisma.$disconnect());

import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {prisma} from '../lib/db/prisma';
import {signSessionToken} from '../lib/auth/jwt';
import {getAttendanceList,getCurrentShiftDate,getISTDateString,getISTStartOfDay,processScheduled10pmCutoff} from '../lib/services/attendance.service';
import {attendanceTimeline,attendanceWorkdayKey} from '../lib/workflows/attendance-display';
import {attendanceQuerySchema} from '../lib/validation/attendance';
import type {AuthUser} from '../types';

async function main(){
 assert.equal(process.env.APP_ENV,'staging');const uri=new URL(process.env.DATABASE_URL!);assert.equal(uri.hostname,'127.0.0.1');assert.equal(uri.port,'65439');assert.equal(uri.pathname,'/evolix_attendance_ui_test');
 const unexpected=await prisma.user.count({where:{NOT:{email:{endsWith:'@example.invalid',mode:'insensitive'}}}});assert.equal(unexpected,0,'Use a new clone of the fictional dataset.');
 assert.ok(process.env.AUTH_SECRET && process.env.AUTH_SECRET.length>=32,'Set the private local test signing key.');
 const suffix=randomUUID(),founder=await prisma.user.create({data:{name:'Aarav (test founder)',email:`aarav-${suffix}@example.invalid`,role:'CO_FOUNDER',passwordHash:'unusable-test-hash'}}),employee=await prisma.user.create({data:{name:'Maya (test employee)',email:`maya-${suffix}@example.invalid`,role:'EMPLOYEE',passwordHash:'unusable-test-hash'}});
 // Synthetic local-only principal reproduces the existing named-owner policy; it is not the production owner's account.
 const owner=await prisma.user.create({data:{name:'Fictional correction owner',email:'taikhum@evolix.io',role:'CO_FOUNDER',passwordHash:'unusable-test-hash'}});
 const day=getISTDateString(getCurrentShiftDate()),at=(time:string)=>new Date(`${day}T${time}:00+05:30`),yesterday=new Date(getISTStartOfDay(day).getTime()-86400000);
 assert.ok(new Date()>at('15:20'),'Preview fixture expects an afternoon regular-work window; adapt its relative intervals when running at another time.');
 const record=await prisma.attendance.create({data:{userId:employee.id,date:getISTStartOfDay(day),checkIn:at('10:02'),regularMinutes:258,lunchMinutes:45,breakMinutes:12,currentState:'WORKING',status:'PRESENT',intervals:{create:[{userId:employee.id,type:'REGULAR_WORK',startTime:at('10:02'),endTime:at('13:00'),durationMins:178},{userId:employee.id,type:'LUNCH',startTime:at('13:00'),endTime:at('13:45'),durationMins:45},{userId:employee.id,type:'REGULAR_WORK',startTime:at('13:45'),endTime:at('15:05'),durationMins:80},{userId:employee.id,type:'BREAK',startTime:at('15:05'),endTime:at('15:17'),durationMins:12},{userId:employee.id,type:'REGULAR_WORK',startTime:at('15:17')}]}}});
 const founderRecord=await prisma.attendance.create({data:{userId:founder.id,date:getISTStartOfDay(day),checkIn:at('10:10'),checkOut:at('15:20'),regularMinutes:310,currentState:'CHECKED_OUT',status:'PRESENT'}});
 const ownerRecord=await prisma.attendance.create({data:{userId:owner.id,date:getISTStartOfDay(day),checkIn:at('10:00'),checkOut:at('15:00'),regularMinutes:300,currentState:'CHECKED_OUT',status:'PRESENT',intervals:{create:{userId:owner.id,type:'REGULAR_WORK',startTime:at('10:00'),endTime:at('15:00'),durationMins:300}}}});
 const previous=getISTDateString(yesterday),auto=await prisma.attendance.create({data:{userId:employee.id,date:yesterday,checkIn:new Date(previous+'T10:00:00+05:30'),currentState:'WORKING',intervals:{create:{userId:employee.id,type:'REGULAR_WORK',startTime:new Date(previous+'T10:00:00+05:30')}}}});
 const cutoff=await processScheduled10pmCutoff(new Date(previous+'T22:00:00+05:30'),undefined,employee.id);assert.equal(cutoff.processedCount,1);assert.equal((await processScheduled10pmCutoff(new Date(previous+'T22:00:00+05:30'),undefined,employee.id)).processedCount,0);
 const flagged=await prisma.attendance.create({data:{userId:employee.id,date:new Date(yesterday.getTime()-86400000),checkIn:new Date(yesterday.getTime()-86400000+36000000),checkOut:new Date(yesterday.getTime()-86400000+64800000),currentState:'CHECKED_OUT',breakOverageMinutes:5,breakMinutes:35,status:'PRESENT'}});
 const actor=founder as AuthUser,staff=employee as AuthUser;
 assert.ok((await getAttendanceList(actor,{userId:employee.id,exception:'REVIEW_REQUIRED'})).records.some(item=>item.id===flagged.id));
 assert.deepEqual((await getAttendanceList(actor,{userId:employee.id,exception:'AUTO_CLOSED'})).records.map(item=>item.id),[auto.id]);
 assert.deepEqual((await getAttendanceList(actor,{userId:employee.id,exception:'OPEN'})).records.map(item=>item.id),[record.id]);
 await assert.rejects(()=>getAttendanceList(staff,{userId:founder.id}));assert.ok((await getAttendanceList(staff,{exception:'AUTO_CLOSED'})).records.every(item=>item.userId===employee.id));
 const autoDto=(await getAttendanceList(actor,{userId:employee.id,exception:'AUTO_CLOSED'})).records[0];assert.ok(attendanceTimeline(autoDto).some(event=>event.system&&event.detail.includes('not a physical exit scan')));
 assert.equal(attendanceWorkdayKey(new Date('2026-12-04T05:59:00+05:30')),'2026-12-03');assert.equal(attendanceWorkdayKey(new Date('2026-12-04T06:00:00+05:30')),'2026-12-04');assert.equal(attendanceQuerySchema.safeParse({exception:'invented'}).success,false);
 const sessions:Record<string,unknown>={day,founderId:founder.id,employeeId:employee.id,ownerId:owner.id,attendanceId:record.id,ownerAttendanceId:ownerRecord.id,founderAttendanceId:founderRecord.id,autoAttendanceId:auto.id};
 for(const [name,user] of [['founder',founder],['employee',employee],['owner',owner]] as const){const token=await signSessionToken({userId:user.id,name:user.name,email:user.email,role:user.role});writeFileSync(`../Temp/${name}-storage.json`,JSON.stringify({cookies:[{name:'evolix_session',value:token,domain:'127.0.0.1',path:'/',expires:-1,httpOnly:true,secure:false,sameSite:'Lax'}],origins:[]}));}
 writeFileSync('../Temp/attendance-fixtures.json',JSON.stringify(sessions));
 console.log('PASS local v1 attendance: persisted exception filters, own-record isolation, idempotent 10 PM cutoff, explicit system timeline and 6 AM boundary. Fictional founder/employee/owner sessions stored privately.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1}).finally(()=>prisma.$disconnect());

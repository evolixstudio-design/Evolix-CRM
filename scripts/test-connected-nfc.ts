import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {prisma} from '../lib/db/prisma';
import {processNfcTap} from '../lib/services/nfc-attendance.service';
import {evaluatePendingCutoffsAndSafeguards,getCurrentShiftDate,getISTDateString} from '../lib/services/attendance.service';
import type {AuthUser} from '../types';

async function main(){
  assert.equal(process.env.APP_ENV,'staging');assert.equal(process.env.EVOLIX_TEST_BRANCH_ID,'br-noisy-wildflower-azosc1ga');assert.equal(new URL(process.env.DATABASE_URL!).searchParams.get('options'),'endpoint=ep-crimson-smoke-azv4sypr');
  const id=randomUUID(),other=randomUUID();const actor:AuthUser={id,email:`nfc-${id}@example.invalid`,name:'Synthetic NFC regression',role:'EMPLOYEE',isActive:true,avatarUrl:null};
  const tokens={desk:randomBytes(32).toString('hex'),exit:randomBytes(32).toString('hex'),lunch:randomBytes(32).toString('hex'),break:randomBytes(32).toString('hex')};
  const tap=(kind:keyof typeof tokens,time:string)=>processNfcTap({user:actor,token:tokens[kind],timestamp:new Date(time)});
  try{
    await prisma.user.createMany({data:[{id,email:actor.email,name:actor.name,role:'EMPLOYEE',passwordHash:'unusable-test-hash'},{id:other,email:`nfc-${other}@example.invalid`,name:'Synthetic other NFC employee',role:'EMPLOYEE',passwordHash:'unusable-test-hash'}]});
    await prisma.nfcTag.createMany({data:[{name:'Synthetic desk',action:'CHECK_IN_ONLY',token:tokens.desk,assignedUserId:id},{name:'Synthetic exit',action:'CHECK_OUT_ONLY',token:tokens.exit},{name:'Synthetic lunch',action:'LUNCH_TOGGLE',token:tokens.lunch},{name:'Synthetic break',action:'BREAK_TOGGLE',token:tokens.break}]});
    assert.equal((await processNfcTap({user:actor,token:randomUUID()})).error,'TAG_NOT_FOUND');
    assert.equal((await processNfcTap({user:{...actor,id:other},token:tokens.desk,timestamp:new Date('2020-02-12T09:00:00+05:30')})).success,false);
    assert.equal((await tap('desk','2020-02-12T09:00:00+05:30')).success,true);
    assert.equal((await tap('desk','2020-02-12T09:01:00+05:30')).success,false);
    assert.equal((await tap('lunch','2020-02-12T13:00:00+05:30')).action,'LUNCH_START');
    assert.equal((await tap('lunch','2020-02-12T14:05:00+05:30')).lunchMinutesUsed,65);
    assert.equal((await tap('lunch','2020-02-12T14:06:00+05:30')).success,false);
    await tap('break','2020-02-12T15:00:00+05:30');await tap('break','2020-02-12T15:10:00+05:30');await tap('break','2020-02-12T16:00:00+05:30');
    assert.equal((await tap('break','2020-02-12T16:25:00+05:30')).breakMinutesUsed,35);
    assert.equal((await tap('exit','2020-02-12T18:00:00+05:30')).success,true);
    assert.equal((await tap('exit','2020-02-12T18:01:00+05:30')).status,'DUPLICATE');
    const day=await prisma.attendance.findFirstOrThrow({where:{userId:id}});assert.equal(day.lunchOverageMinutes,5);assert.equal(day.breakOverageMinutes,5);
    assert.equal((await tap('desk','2020-02-12T22:05:00+05:30')).action,'OVERTIME_START');
    const afterMidnight=await tap('exit','2020-02-13T01:05:00+05:30');assert.equal(afterMidnight.success,true);assert.equal(await prisma.attendance.count({where:{userId:id}}),1);
    assert.equal((await prisma.overtimeEntry.findFirstOrThrow({where:{userId:id}})).durationMins,180);
    assert.equal(getISTDateString(getCurrentShiftDate(new Date('2020-02-13T05:59:00+05:30'))),'2020-02-12');
    assert.equal(getISTDateString(getCurrentShiftDate(new Date('2020-02-13T06:00:00+05:30'))),'2020-02-13');
    await tap('desk','2020-02-13T09:00:00+05:30');await tap('desk','2020-02-13T22:10:00+05:30');
    await evaluatePendingCutoffsAndSafeguards(new Date('2020-02-14T06:01:00+05:30'),id);
    const capped=await prisma.overtimeEntry.findFirstOrThrow({where:{userId:id,date:new Date('2020-02-13T00:00:00+05:30')}});assert.equal(capped.endTime?.toISOString(),new Date('2020-02-14T06:00:00+05:30').toISOString());assert.equal(capped.approvalStatus,'PENDING_APPROVAL');
    console.log('PASS unknown/wrong-user tags, duplicate check-in/out, one lunch, cumulative breaks and overages, post-22:00 overtime, checkout across midnight, 06:00 workday boundary and unclosed overtime safeguard. Synthetic tags only.');
  }finally{
    await prisma.nfcScanLog.deleteMany({where:{userId:{in:[id,other]}}});await prisma.overtimeEntry.deleteMany({where:{userId:id}});await prisma.attendanceInterval.deleteMany({where:{userId:id}});await prisma.attendance.deleteMany({where:{userId:id}});await prisma.nfcTag.deleteMany({where:{token:{in:Object.values(tokens)}}});await prisma.activityLog.deleteMany({where:{userId:{in:[id,other]}}});await prisma.user.deleteMany({where:{id:{in:[id,other]}}});await prisma.$disconnect();
  }
}
main().catch(e=>{console.error('NFC regression failed: '+String(e?.message||e).slice(0,800));process.exitCode=1});

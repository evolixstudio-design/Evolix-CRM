import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {prisma} from '@/lib/db/prisma';
import {AppError} from '@/lib/errors';
import {workflowActor} from './project-workflow.service';
import {calendarRules,calendarDate,dateValue,istKey,storedDayKey,calendarDay,evidenceHash} from '@/lib/workflows/work-calendar';
import {payrollPeriodSchema} from '@/lib/validation/payroll';

export async function isPayrollDateMutable(tx:Prisma.TransactionClient,date:Date){
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agency_work_calendar'))`;
 const key=istKey(date);const year=Number(key.slice(0,4)),month=Number(key.slice(5,7));
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'payroll_period_'+year+'_'+month}))`;
 return !await tx.payrollRun.findFirst({where:{year,month,status:{in:['LOCKED','PAID']}},select:{id:true}});
}
export async function assertPayrollDateMutable(tx:Prisma.TransactionClient,date:Date){
 if(!await isPayrollDateMutable(tx,date))throw AppError.conflict('This payroll period is locked. Record an audited adjustment in a later period.');
}
export const calendarVersionSchema=z.object({effectiveFrom:calendarDate,rules:calendarRules,reason:z.string().trim().min(10).max(2000)}).strict();
export const calendarExceptionSchema=z.object({date:calendarDate,userId:z.string().uuid().nullable().optional(),kind:z.enum(['HOLIDAY','OFF','WORKDAY','SHIFT']),shiftStart:z.string().optional(),shiftEnd:z.string().optional(),reason:z.string().trim().min(10).max(2000)}).strict().superRefine((r,c)=>{if(r.kind==='SHIFT'&&!calendarRules.safeParse({weekdays:[1],shiftStart:r.shiftStart,shiftEnd:r.shiftEnd,deductionMode:'REVIEWED_DAYS'}).success)c.addIssue({code:'custom',message:'Provide regular shift start/end within 06:00–22:00.'})});
export async function saveCalendarVersion(actorId:string,raw:unknown){const input=calendarVersionSchema.parse(raw);return prisma.$transaction(async tx=>{
 await workflowActor(tx,actorId,true);await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agency_work_calendar'))`;
 const locked=await tx.payrollRun.findFirst({where:{status:{in:['LOCKED','PAID']}},orderBy:{periodEnd:'desc'},select:{periodEnd:true}});if(locked&&input.effectiveFrom<=istKey(locked.periodEnd))throw AppError.conflict('New calendar versions must start after locked payroll history.');
 if(await tx.workCalendarVersion.findUnique({where:{effectiveFrom:dateValue(input.effectiveFrom)}}))throw AppError.conflict('This effective date already has an approved calendar. Add a new effective date or an explicit day exception.');
 const version=await tx.workCalendarVersion.create({data:{effectiveFrom:dateValue(input.effectiveFrom),rules:input.rules,reason:input.reason,approvedById:actorId}});
 await tx.activityLog.create({data:{userId:actorId,action:'ATTENDANCE_STATUS_CHANGED',entityType:'SETTINGS',entityId:version.id,metadata:{operation:'WORK_CALENDAR_APPROVED',effectiveFrom:input.effectiveFrom}}});return version;
 },{timeout:20000})}
export async function saveCalendarException(actorId:string,raw:unknown){const input=calendarExceptionSchema.parse(raw);return prisma.$transaction(async tx=>{
 await workflowActor(tx,actorId,true);await assertPayrollDateMutable(tx,new Date(input.date+'T12:00:00+05:30'));await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'calendar_exception_'+input.date+'_'+(input.userId||'agency')}))`;
 if(input.userId&&!await tx.user.findUnique({where:{id:input.userId}}))throw AppError.notFound('Employee not found.');
 const current=await tx.workCalendarException.findFirst({where:{date:dateValue(input.date),userId:input.userId||null}});const data={date:dateValue(input.date),userId:input.userId||null,kind:input.kind,shiftStart:input.kind==='SHIFT'?input.shiftStart:null,shiftEnd:input.kind==='SHIFT'?input.shiftEnd:null,reason:input.reason,approvedById:actorId,approvedAt:new Date()};
 const saved=current?await tx.workCalendarException.update({where:{id:current.id},data}):await tx.workCalendarException.create({data});await tx.activityLog.create({data:{userId:actorId,action:'ATTENDANCE_STATUS_CHANGED',entityType:'SETTINGS',entityId:saved.id,metadata:{operation:'WORK_CALENDAR_EXCEPTION',previous:current?{kind:current.kind,reason:current.reason}:null,current:{kind:saved.kind,reason:saved.reason}}}});return saved;
 },{timeout:20000})}

export async function monthAttendanceEvidence(month:number,year:number,db:Prisma.TransactionClient=prisma,userId?:string){
 payrollPeriodSchema.parse({month,year});const first=`${year}-${String(month).padStart(2,'0')}-01`;const days=new Date(Date.UTC(year,month,0)).getUTCDate();const last=`${year}-${String(month).padStart(2,'0')}-${days}`;const start=new Date(first+'T00:00:00+05:30'),end=new Date(new Date(last+'T00:00:00+05:30').getTime()+86400000);
 const [users,versions,exceptions,attendance,leaves,reviews,corrections,overtime]=await Promise.all([
  db.user.findMany({where:{...(userId?{id:userId}:{OR:[{isActive:true},{salarySetting:{isNot:null}}]})},select:{id:true,name:true,email:true,salarySetting:true}}),
  db.workCalendarVersion.findMany({where:{effectiveFrom:{lte:dateValue(last)}},orderBy:{effectiveFrom:'desc'}}),
  db.workCalendarException.findMany({where:{date:{gte:dateValue(first),lte:dateValue(last)},...(userId?{OR:[{userId:null},{userId}]}:{})}}),
  db.attendance.findMany({where:{date:{gte:start,lt:end},...(userId?{userId}:{})},include:{intervals:true}}),
  db.leaveRequest.findMany({where:{status:'APPROVED',startDate:{lt:end},endDate:{gte:start},...(userId?{userId}:{})}}),
  db.attendanceDayReview.findMany({where:{date:{gte:dateValue(first),lte:dateValue(last)},...(userId?{userId}:{})}}),
  db.attendanceCorrectionRequest.findMany({where:{date:{gte:dateValue(first),lte:dateValue(last)},...(userId?{userId}:{})},orderBy:{createdAt:'desc'}}),
  db.overtimeEntry.findMany({where:{date:{gte:start,lt:end},...(userId?{userId}:{})},select:{userId:true,date:true,approvalStatus:true,id:true}})
 ]);
 const reconciliations=users.map(user=>{
  const setting=user.salarySetting;let presentDays=0,halfDays=0,paidLeaveDays=0,unpaidLeaveDays=0,missingPunches=0,weeklyOffDays=0,publicHolidayDays=0,workdays=0,lateDays=0;const unresolvedExceptions:string[]=[];
  const employeeDays=Array.from({length:days},(_,index)=>{
   const key=`${year}-${String(month).padStart(2,'0')}-${String(index+1).padStart(2,'0')}`;const version=versions.find(v=>storedDayKey(v.effectiveFrom)<=key);const rule=version?calendarRules.parse(version.rules):null;const exception=exceptions.find(e=>e.userId===user.id&&storedDayKey(e.date)===key)||exceptions.find(e=>!e.userId&&storedDayKey(e.date)===key);const schedule=rule?calendarDay(key,rule,exception):{working:false,holiday:false,shiftStart:'',shiftEnd:'',requiredMinutes:0};if(schedule.working)workdays++;
   const employed=(!setting?.employmentStartDate||key>=storedDayKey(setting.employmentStartDate))&&(!setting?.employmentEndDate||key<=storedDayKey(setting.employmentEndDate));
   const records=attendance.filter(a=>a.userId===user.id&&istKey(a.date)===key),record=records[0];const leave=leaves.filter(l=>l.userId===user.id&&istKey(l.startDate)<=key&&istKey(l.endDate)>=key);const review=reviews.find(r=>r.userId===user.id&&storedDayKey(r.date)===key);
   const intervals=record?.intervals||[];const intervalRegular=intervals.filter(i=>i.type==='REGULAR_WORK'&&i.endTime).reduce((sum,i)=>sum+(i.durationMins??Math.max(0,Math.floor((i.endTime!.getTime()-i.startTime.getTime())/60000))),0);
   const regular=intervals.length?intervalRegular:record?.regularMinutes||0;const lunch=record?.lunchMinutes||0,breaks=record?.breakMinutes||0;const rawCredited=regular+Math.min(60,lunch)+Math.min(30,breaks);
   const sourceHash=evidenceHash({key,version:version?.id||null,exception:exception?{id:exception.id,kind:exception.kind,start:exception.shiftStart,end:exception.shiftEnd,approvedAt:exception.approvedAt.toISOString()}:null,attendance:records.map(a=>({id:a.id,status:a.status,in:a.checkIn?.toISOString(),out:a.checkOut?.toISOString(),updatedAt:a.updatedAt.toISOString(),regular:a.regularMinutes,lunch:a.lunchMinutes,breaks:a.breakMinutes,intervals:a.intervals.map(i=>[i.id,i.type,i.startTime.toISOString(),i.endTime?.toISOString(),i.durationMins,i.isFlagged])})),leaves:leave.map(l=>[l.id,l.type,l.days.toString(),l.reviewedAt?.toISOString()])});
   const reviewed=Boolean(review&&review.sourceHash===sourceHash);const credited=reviewed?review!.creditedMinutes:rawCredited;const reasons:string[]=[];let deduction=0;let paidLeave=0;
   if(employed){
    if(!rule){reasons.push('Agency work calendar not configured.');unresolvedExceptions.push(key+': Agency work calendar not configured.');}
    if(!schedule.working){if(schedule.holiday)publicHolidayDays++;else weeklyOffDays++}
    else{
     if(records.length>1)reasons.push('Multiple attendance records.');
     if(corrections.some(c=>c.userId===user.id&&storedDayKey(c.date)===key&&c.status==='PENDING'))reasons.push('Employee correction request is pending.');
     if(leave.length>1)reasons.push('Overlapping leave.');
     const approvedLeave=leave[0];if(approvedLeave){const calendarSpan=Math.round((Date.parse(istKey(approvedLeave.endDate))-Date.parse(istKey(approvedLeave.startDate)))/86400000)+1;const units=Number(approvedLeave.days);const expected=Array.from({length:calendarSpan},(_,i)=>new Date(Date.parse(istKey(approvedLeave.startDate))+i*86400000).toISOString().slice(0,10)).filter(k=>{const v=versions.find(v=>storedDayKey(v.effectiveFrom)<=k);if(!v)return false;const e=exceptions.find(e=>e.userId===user.id&&storedDayKey(e.date)===k)||exceptions.find(e=>!e.userId&&storedDayKey(e.date)===k);return calendarDay(k,calendarRules.parse(v.rules),e).working}).length;
      if(calendarSpan===1&&(units===0.5||units===1)){if(approvedLeave.type==='UNPAID')deduction=units;else paidLeave=units}
      else if(units===expected){if(approvedLeave.type==='UNPAID')deduction=1;else paidLeave=1}
      else reasons.push('Leave needs an approved daily allocation.');
      if(record?.checkIn&&paidLeave+deduction>=1)reasons.push('Punches conflict with full-day leave.');
     }
     if(record&&Boolean(record.checkIn)!==Boolean(record.checkOut)){missingPunches++;reasons.push('Missing punch.');}
     if(intervals.some(i=>!i.endTime))reasons.push('An attendance interval is still open.');
     if(lunch>60||breaks>30||intervals.some(i=>i.isFlagged))reasons.push('Lunch, break or interval overage requires review.');
     if(!record&&!approvedLeave)reasons.push('No attendance or approved leave.');
     if(credited<schedule.requiredMinutes*(1-paidLeave-deduction)&&!reviewed)reasons.push('Regular paid minutes are below the configured shift.');
     if(overtime.some(o=>o.userId===user.id&&istKey(o.date)===key&&o.approvalStatus==='PENDING_APPROVAL'))reasons.push('Overtime approval is pending.');
     if(review&&!reviewed)reasons.push('Inputs changed after day review.');
     if(reviewed)deduction=Number(review!.deductionUnits);
     if(!reviewed)unresolvedExceptions.push(...reasons.map(r=>key+': '+r));
     else if(corrections.some(c=>c.userId===user.id&&storedDayKey(c.date)===key&&c.status==='PENDING'))unresolvedExceptions.push(key+': Employee correction request is pending.');
     if(record?.checkIn&&new Date(record.checkIn).getTime()>new Date(key+'T'+schedule.shiftStart+':00+05:30').getTime())lateDays++;
     if(deduction===0.5)halfDays++;else if(record?.checkIn&&deduction===0)presentDays++;
     paidLeaveDays+=paidLeave;unpaidLeaveDays+=deduction;
    }
   }
   return {date:key,employed,...schedule,attendanceId:record?.id||null,checkIn:record?.checkIn||null,checkOut:record?.checkOut||null,regularMinutes:regular,lunchMinutes:lunch,breakMinutes:breaks,creditedMinutes:credited,shortfallMinutes:Math.max(0,schedule.requiredMinutes-credited),deductionUnits:deduction,paidLeave,sourceHash,reviewed,reviewId:review?.id||null,corrections:corrections.filter(c=>c.userId===user.id&&storedDayKey(c.date)===key),reasons};
  });
  if(setting&&!setting.employmentStartDate)unresolvedExceptions.push('Employment start date must be explicitly configured.');if(setting&&setting.deductionProration==='UNCONFIGURED')unresolvedExceptions.push('Approve the statutory deduction proration rule.');if(setting&&paidLeaveDays>Number(setting.paidLeaveMonthlyQuota))unresolvedExceptions.push('Paid leave exceeds the approved monthly entitlement; review leave policy/allocation.');
  const divisor=setting?.calculationBasis==='CALENDAR_DAYS'?days:setting?.calculationBasis==='WORKING_DAYS'?workdays:setting?.scheduledDaysBasis||26;if(!divisor)unresolvedExceptions.push('No working days are configured for this month.');
  return {userId:user.id,userName:user.name,email:user.email,scheduledDays:divisor,presentDays,halfDays,paidLeaveDays,unpaidLeaveDays,weeklyOffDays,publicHolidayDays,lateDays,missingPunches,effectivePayableDays:Math.max(0,divisor-unpaidLeaveDays),unresolvedExceptions,days:employeeDays,workingDaysInMonth:workdays};
 });return {periodStart:start,periodEnd:new Date(end.getTime()-1),totalDaysInMonth:days,reconciliations};
}

export const correctionRequestSchema=z.object({date:calendarDate,requestedCheckIn:z.string().datetime({offset:true}).nullable().optional(),requestedCheckOut:z.string().datetime({offset:true}).nullable().optional(),reason:z.string().trim().min(10).max(2000)}).strict();
export async function requestAttendanceCorrection(userId:string,raw:unknown){const input=correctionRequestSchema.parse(raw);if(input.date>istKey(new Date()))throw AppError.badRequest('Future attendance cannot be corrected.');const start=new Date(input.date+'T06:00:00+05:30'),end=new Date(start.getTime()+86400000);for(const value of [input.requestedCheckIn,input.requestedCheckOut])if(value&&(new Date(value)<start||new Date(value)>=end||new Date(value)>new Date()))throw AppError.badRequest('Correction punches must be inside the 06:00 workday and cannot be in the future.');if(input.requestedCheckOut&&(!input.requestedCheckIn||new Date(input.requestedCheckOut)<=new Date(input.requestedCheckIn)))throw AppError.badRequest('Provide check-in before checkout.');return prisma.$transaction(async tx=>{await workflowActor(tx,userId);await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'attendance_correction_'+userId+'_'+input.date}))`;const existing=await tx.attendanceCorrectionRequest.findFirst({where:{userId,date:dateValue(input.date),status:'PENDING'}});if(existing)throw AppError.conflict('A correction request for this date is already awaiting review.');return tx.attendanceCorrectionRequest.create({data:{userId,date:dateValue(input.date),requestedCheckIn:input.requestedCheckIn?new Date(input.requestedCheckIn):null,requestedCheckOut:input.requestedCheckOut?new Date(input.requestedCheckOut):null,reason:input.reason}})})}
export const attendanceReviewSchema=z.object({userId:z.string().uuid(),date:calendarDate,sourceHash:z.string().regex(/^[a-f0-9]{64}$/),creditedMinutes:z.number().int().min(0).max(960),deductionUnits:z.union([z.literal(0),z.literal(0.5),z.literal(1)]),notes:z.string().trim().min(10).max(2000),correctionId:z.string().uuid().optional(),rejectCorrection:z.boolean().default(false)}).strict();
export async function reviewAttendanceDay(actorId:string,raw:unknown){const input=attendanceReviewSchema.parse(raw);return prisma.$transaction(async tx=>{
 await workflowActor(tx,actorId,true);await assertPayrollDateMutable(tx,new Date(input.date+'T12:00:00+05:30'));await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'evolix_attendance_'+input.userId}))`;
 const month=await monthAttendanceEvidence(Number(input.date.slice(5,7)),Number(input.date.slice(0,4)),tx,input.userId);const day=month.reconciliations[0]?.days.find(d=>d.date===input.date);if(!day)throw AppError.notFound('Employee/date unavailable.');if(day.sourceHash!==input.sourceHash)throw AppError.conflict('Attendance or calendar changed. Refresh the day before reviewing.');if(!day.requiredMinutes)throw AppError.conflict('Configure a working shift before reviewing salary-related attendance.');
 if(input.correctionId){const correction=await tx.attendanceCorrectionRequest.findFirst({where:{id:input.correctionId,userId:input.userId,date:dateValue(input.date),status:'PENDING'}});if(!correction)throw AppError.conflict('Correction is no longer pending.');await tx.attendanceCorrectionRequest.update({where:{id:correction.id},data:{status:input.rejectCorrection?'REJECTED':'APPROVED',reviewReason:input.notes,reviewedById:actorId,reviewedAt:new Date()}});if(input.rejectCorrection)return {rejected:true};}
 const previous=await tx.attendanceDayReview.findUnique({where:{userId_date:{userId:input.userId,date:dateValue(input.date)}}});const data={sourceHash:input.sourceHash,requiredMinutes:day.requiredMinutes,creditedMinutes:input.creditedMinutes,shortfallMinutes:Math.max(0,day.requiredMinutes-input.creditedMinutes),deductionUnits:new Prisma.Decimal(input.deductionUnits),correctionId:input.correctionId||null,notes:input.notes,reviewedById:actorId,reviewedAt:new Date()};const review=await tx.attendanceDayReview.upsert({where:{userId_date:{userId:input.userId,date:dateValue(input.date)}},create:{...data,userId:input.userId,date:dateValue(input.date)},update:data});
 await tx.activityLog.create({data:{userId:actorId,action:'ATTENDANCE_STATUS_CHANGED',entityType:'ATTENDANCE',entityId:day.attendanceId||review.id,metadata:{operation:'ATTENDANCE_DAY_REVIEW',date:input.date,userId:input.userId,sourceHash:input.sourceHash,previousDeduction:previous?.deductionUnits.toString()||null,deductionUnits:String(input.deductionUnits),reason:input.notes}}});return {id:review.id};
 },{timeout:30000})}

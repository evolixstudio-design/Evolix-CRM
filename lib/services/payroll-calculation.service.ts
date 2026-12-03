import {EmployeeSalarySetting,SalaryRevisionHistory,Prisma} from '@prisma/client';
import {z} from 'zod';
import {AppError} from '@/lib/errors';
import {istKey,storedDayKey} from '@/lib/workflows/work-calendar';
import {monthAttendanceEvidence} from './work-calendar.service';

export const money=(value:Prisma.Decimal.Value)=>new Prisma.Decimal(value).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN);
const amount=z.string().regex(/^\d+(?:\.\d+)?$/);
const policySchema=z.object({version:z.literal(1),effectiveDate:z.string(),baseSalary:amount,hra:amount,specialAllowance:amount,otherAllowances:amount,calculationBasis:z.enum(['CALENDAR_DAYS','FIXED_26_DAYS','WORKING_DAYS']),scheduledDaysBasis:z.number(),paidLeaveMonthlyQuota:amount,pfDeduction:z.boolean(),pfEmployeeRate:amount,ptDeduction:z.boolean(),ptMonthlyAmount:amount,tdsMonthlyAmount:amount,employmentStartDate:z.string().nullable(),employmentEndDate:z.string().nullable(),salaryProration:z.string(),deductionProration:z.string()});
export function salaryPolicySnapshot(s:EmployeeSalarySetting){return {version:1 as const,effectiveDate:istKey(s.effectiveDate),baseSalary:s.baseSalary.toFixed(2),hra:s.hra.toFixed(2),specialAllowance:s.specialAllowance.toFixed(2),otherAllowances:s.otherAllowances.toFixed(2),calculationBasis:s.calculationBasis,scheduledDaysBasis:s.scheduledDaysBasis,paidLeaveMonthlyQuota:s.paidLeaveMonthlyQuota.toString(),pfDeduction:s.pfDeduction,pfEmployeeRate:s.pfEmployeeRate.toString(),ptDeduction:s.ptDeduction,ptMonthlyAmount:s.ptMonthlyAmount.toFixed(2),tdsMonthlyAmount:s.tdsMonthlyAmount.toFixed(2),employmentStartDate:s.employmentStartDate?storedDayKey(s.employmentStartDate):null,employmentEndDate:s.employmentEndDate?storedDayKey(s.employmentEndDate):null,salaryProration:s.salaryProration,deductionProration:s.deductionProration}}
export function salaryPolicyTimeline(setting:EmployeeSalarySetting,histories:Pick<SalaryRevisionHistory,'id'|'previousPolicy'|'newPolicy'>[]){
 const policies:{id:string;policy:z.infer<typeof policySchema>}[]=[];
 for(const h of histories)for(const [kind,raw] of [['previous',h.previousPolicy],['new',h.newPolicy]] as const){const parsed=policySchema.safeParse(raw);if(parsed.success)policies.push({id:h.id+':'+kind,policy:parsed.data})}
 policies.push({id:'current:'+setting.id,policy:salaryPolicySnapshot(setting)});
 return policies;
}
export async function calculateConnectedPayroll(db:Prisma.TransactionClient,month:number,year:number){
 const reconciliation=await monthAttendanceEvidence(month,year,db);
 const users=await db.user.findMany({where:{salarySetting:{isNot:null}},include:{salarySetting:true}});
 const userIds=users.map(u=>u.id);
 const [histories,overtime,backlogs,attendances,adjustments]=await Promise.all([
  db.salaryRevisionHistory.findMany({where:{userId:{in:userIds}},orderBy:[{effectiveDate:'asc'},{createdAt:'asc'},{id:'asc'}]}),
  db.overtimeEntry.findMany({where:{userId:{in:userIds},date:{gte:reconciliation.periodStart,lte:reconciliation.periodEnd},approvalStatus:'APPROVED'}}),
  db.attendanceBacklogAdjustment.findMany({where:{userId:{in:userIds},month,year,approvedById:{not:null},isCancelled:false}}),
  db.attendance.findMany({where:{userId:{in:userIds},date:{gte:reconciliation.periodStart,lte:reconciliation.periodEnd}},select:{userId:true,lunchMinutes:true,breakMinutes:true}}),
  db.payrollAdjustment.findMany({where:{userId:{in:userIds},targetMonth:month,targetYear:year,status:'APPROVED'}})
 ]);
 const drafts:Prisma.PayslipCreateManyPayrollRunInput[]=[];let totalGross=new Prisma.Decimal(0),totalDeductions=new Prisma.Decimal(0),totalNet=new Prisma.Decimal(0);
 const includedUsers:typeof users=[];
 for(const user of users){
  const setting=user.salarySetting!;const recon=reconciliation.reconciliations.find(r=>r.userId===user.id)!;
  if(setting.employmentStartDate&&storedDayKey(setting.employmentStartDate)>istKey(reconciliation.periodEnd)||setting.employmentEndDate&&storedDayKey(setting.employmentEndDate)<istKey(reconciliation.periodStart))continue;
  if(!setting.employmentStartDate)throw AppError.conflict(`Configure the employment start date for ${user.name}.`);
  if(!recon.workingDaysInMonth)throw AppError.conflict('Configure the agency work calendar before generating payroll.');
  const policies=salaryPolicyTimeline(setting,histories.filter(h=>h.userId===user.id));
  const policyAt=(date:string)=>{const eligible=policies.filter(p=>p.policy.effectiveDate<=date).sort((a,b)=>a.policy.effectiveDate.localeCompare(b.policy.effectiveDate));const found=eligible[eligible.length-1];if(!found)throw AppError.conflict(`Salary history on ${date} for ${user.name} has no complete component snapshot. Review the historical policy before generating this period.`);return found};
  const components={baseSalary:new Prisma.Decimal(0),hra:new Prisma.Decimal(0),specialAllowance:new Prisma.Decimal(0),otherAllowances:new Prisma.Decimal(0)};
  let unpaid=new Prisma.Decimal(0),pf=new Prisma.Decimal(0),pt=new Prisma.Decimal(0),tds=new Prisma.Decimal(0);const daily:{date:string;policyId:string;policy:z.infer<typeof policySchema>;gross:string;absenceDeduction:string;reviewId:string|null;attendanceId:string|null;sourceHash:string}[]=[];
  const eligibleDays=recon.days.filter(d=>d.employed);let lastPolicy:z.infer<typeof policySchema>|undefined;
  for(const day of eligibleDays){
   const version=policyAt(day.date),p=version.policy;lastPolicy=p;const include=p.salaryProration==='WORKING_DAYS'?day.working:true;const divisor=p.salaryProration==='WORKING_DAYS'?recon.workingDaysInMonth:reconciliation.totalDaysInMonth;let dayGross=new Prisma.Decimal(0);
   if(include){for(const key of Object.keys(components) as (keyof typeof components)[]){const value=new Prisma.Decimal(p[key]).div(divisor);components[key]=components[key].plus(value);dayGross=dayGross.plus(value)}if(p.pfDeduction)pf=pf.plus(new Prisma.Decimal(p.baseSalary).div(divisor).mul(p.pfEmployeeRate).div(100));if(p.deductionProration==='PRORATED'){if(p.ptDeduction)pt=pt.plus(new Prisma.Decimal(p.ptMonthlyAmount).div(divisor));tds=tds.plus(new Prisma.Decimal(p.tdsMonthlyAmount).div(divisor))}}
   const absenceDivisor=p.calculationBasis==='CALENDAR_DAYS'?reconciliation.totalDaysInMonth:p.calculationBasis==='WORKING_DAYS'?recon.workingDaysInMonth:p.scheduledDaysBasis;
   const monthlyGross=new Prisma.Decimal(p.baseSalary).plus(p.hra).plus(p.specialAllowance).plus(p.otherAllowances);const absence=day.working?monthlyGross.mul(day.deductionUnits).div(absenceDivisor):new Prisma.Decimal(0);unpaid=unpaid.plus(absence);
   daily.push({date:day.date,policyId:version.id,policy:p,gross:dayGross.toFixed(8),absenceDeduction:absence.toFixed(8),reviewId:day.reviewId,attendanceId:day.attendanceId,sourceHash:day.sourceHash});
  }
  if(lastPolicy?.deductionProration==='FULL_MONTH'){pt=lastPolicy.ptDeduction?new Prisma.Decimal(lastPolicy.ptMonthlyAmount):new Prisma.Decimal(0);tds=new Prisma.Decimal(lastPolicy.tdsMonthlyAmount)}
  if(setting.salaryProration==='UNCONFIGURED')recon.unresolvedExceptions.push('Approve the salary proration rule.');
  const credits=backlogs.filter(a=>a.userId===user.id);const creditAmount=credits.reduce((sum,a)=>sum.plus(a.adjustedDeduction),new Prisma.Decimal(0));if(creditAmount.greaterThan(money(unpaid)))throw AppError.conflict(`Backlog credits exceed reviewed deductions for ${user.name}. Review or cancel the credit before finalising.`);
  const ot=overtime.filter(o=>o.userId===user.id);let otMinutes=0,otPay=new Prisma.Decimal(0);for(const o of ot){if(!o.endTime||o.hourlyRate===null)throw AppError.conflict(`Approved overtime for ${user.name} needs a closed interval and an approved hourly rate.`);const remaining=Math.max(0,o.durationMins-o.creditedToBacklogMins);otMinutes+=remaining;otPay=otPay.plus(new Prisma.Decimal(remaining).mul(o.hourlyRate).div(60))}
  const manual=adjustments.filter(a=>a.userId===user.id);const extraEarnings=manual.filter(a=>a.amount.greaterThan(0)).reduce((s,a)=>s.plus(a.amount),new Prisma.Decimal(0));const extraDeductions=manual.filter(a=>a.amount.lessThan(0)).reduce((s,a)=>s.minus(a.amount),new Prisma.Decimal(0));
  const baseSalary=money(components.baseSalary),hra=money(components.hra),specialAllowance=money(components.specialAllowance),otherAllowances=money(components.otherAllowances.plus(extraEarnings));const overtimePay=money(otPay);const grossEarnings=baseSalary.plus(hra).plus(specialAllowance).plus(otherAllowances).plus(overtimePay);
  const unpaidAbsenceDeduction=money(Prisma.Decimal.max(0,money(unpaid).minus(creditAmount)));const pfDeduction=money(pf),ptDeduction=money(pt),tdsDeduction=money(tds),otherDeductions=money(extraDeductions);const totalDeduction=unpaidAbsenceDeduction.plus(pfDeduction).plus(ptDeduction).plus(tdsDeduction).plus(otherDeductions);if(totalDeduction.greaterThan(grossEarnings))throw AppError.conflict(`Deductions exceed earnings for ${user.name}.`);
  const netSalary=money(grossEarnings.minus(totalDeduction));const rows=attendances.filter(a=>a.userId===user.id);
  drafts.push({userId:user.id,baseSalary,hra,specialAllowance,otherAllowances,grossEarnings,calculationBasis:setting.calculationBasis,scheduledDays:recon.scheduledDays,presentDays:new Prisma.Decimal(recon.presentDays),halfDays:new Prisma.Decimal(recon.halfDays),paidLeaveDays:new Prisma.Decimal(recon.paidLeaveDays),unpaidLeaveDays:new Prisma.Decimal(recon.unpaidLeaveDays),weeklyOffDays:new Prisma.Decimal(recon.weeklyOffDays),publicHolidayDays:new Prisma.Decimal(recon.publicHolidayDays),lateDays:recon.lateDays,payableDays:new Prisma.Decimal(recon.effectivePayableDays),unpaidAbsenceDeduction,pfDeduction,ptDeduction,tdsDeduction,otherDeductions,totalDeductions:totalDeduction,netSalary,paymentStatus:'UNPAID',overtimeHours:new Prisma.Decimal(otMinutes).div(60).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN),overtimePay,paidBreakMinutes:rows.reduce((sum,a)=>sum+Math.min(30,a.breakMinutes),0),paidLunchMinutes:rows.reduce((sum,a)=>sum+Math.min(60,a.lunchMinutes),0),backlogAdjustmentAmount:money(creditAmount),notes:JSON.stringify({version:2,exceptions:recon.unresolvedExceptions,salaryShadowMode:setting.isShadowMode}),sourceDetails:{daily,approvedOvertimeIds:ot.map(o=>o.id),backlogAdjustmentIds:credits.map(c=>c.id),manualAdjustmentIds:manual.map(a=>a.id),rounding:'HALF_EVEN',salaryProration:setting.salaryProration,deductionProration:setting.deductionProration}});
  includedUsers.push(user);totalGross=totalGross.plus(grossEarnings);totalDeductions=totalDeductions.plus(totalDeduction);totalNet=totalNet.plus(netSalary);
 }
 return {...reconciliation,drafts,users:includedUsers,totalGross,totalDeductions,totalNet};
}

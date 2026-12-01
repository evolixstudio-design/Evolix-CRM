import {monthAttendanceEvidence,assertPayrollDateMutable} from "./work-calendar.service";
import {workflowActor} from "./project-workflow.service";
import {z} from "zod";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { requireCoFounder } from "@/lib/permissions";
import { AuthUser } from "@/types";
import { OvertimeApprovalStatus, Prisma } from "@prisma/client";
import { formatISTTime, getISTDateString } from "./attendance.service";

export interface OvertimeItem {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  attendanceId?: string | null;
  date: string;
  startTime: string;
  endTime: string | null;
  durationMinutes: number | null;
  verifiedMinutes: number | null;
  hourlyRate: number | null;
  totalPay: number | null;
  approvalStatus: OvertimeApprovalStatus;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface BacklogAdjustmentItem {
  id: string;
  userId: string;
  userName?: string;
  payrollRunId?: string | null;
  month: number;
  year: number;
  shortfallHours: number;
  offsetHours: number;
  adjustmentAmount: number;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  notes?: string | null;
  createdAt: string;
}

/**
 * Format raw Prisma OvertimeEntry into OvertimeItem
 */
export function formatOvertimeEntry(entry: any): OvertimeItem {
  const now = new Date();
  const isOngoing = !entry.endTime && entry.startTime;
  const computedMins = isOngoing
    ? Math.max(0, Math.floor((now.getTime() - new Date(entry.startTime).getTime()) / 60000))
    : (entry.durationMins || 0);
  const rate = entry.hourlyRate != null ? Number(entry.hourlyRate) : null;
  return {
    id: entry.id,
    userId: entry.userId,
    userName: entry.user ? entry.user.name : undefined,
    userEmail: entry.user ? entry.user.email : undefined,
    attendanceId: entry.attendanceId,
    date: getISTDateString(entry.date),
    startTime: entry.startTime.toISOString(),
    endTime: entry.endTime ? entry.endTime.toISOString() : null,
    durationMinutes: computedMins,
    verifiedMinutes: entry.durationMins,
    hourlyRate: rate,
    totalPay: entry.overtimePay != null ? Number(entry.overtimePay) : null,
    approvalStatus: entry.approvalStatus,
    approvedById: entry.approvedById,
    approvedByName: entry.approvedBy ? entry.approvedBy.name : null,
    approvedAt: entry.approvedAt ? entry.approvedAt.toISOString() : null,
    notes: entry.notes,
    createdAt: entry.createdAt.toISOString(),
  };
}

/**
 * Get Overtime Entries (Employees view their own, Co-Founders view all)
 */
export async function getOvertimeEntries(
  user: AuthUser,
  filters?: {
    userId?: string;
    approvalStatus?: OvertimeApprovalStatus;
    startDate?: string;
    endDate?: string;
  }
): Promise<OvertimeItem[]> {
  const where: Prisma.OvertimeEntryWhereInput = {};

  if (user.role !== "CO_FOUNDER") {
    where.userId = user.id;
  } else if (filters?.userId) {
    where.userId = filters.userId;
  }

  if (filters?.approvalStatus) {
    where.approvalStatus = filters.approvalStatus;
  }

  if (filters?.startDate || filters?.endDate) {
    where.date = {};
    if (filters.startDate) where.date.gte = new Date(filters.startDate);
    if (filters.endDate) where.date.lte = new Date(filters.endDate);
  }

  const entries = await prisma.overtimeEntry.findMany({
    where,
    orderBy: { startTime: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true } },
      approvedBy: { select: { id: true, name: true } },
    },
  });

  return entries.map(formatOvertimeEntry);
}

/**
 * Approve or Reject Overtime Entry (Co-Founders only)
 */
export async function reviewOvertimeEntry(
  actor: AuthUser,
  id: string,
  input: {
    status: OvertimeApprovalStatus;
    verifiedMinutes?: number;
    hourlyRate?: string;
    notes?: string;
  }
): Promise<OvertimeItem> {
  await requireCoFounder(actor);

  const existing = await prisma.overtimeEntry.findUnique({
    where: { id },
  });

  if (!existing) {
    throw AppError.notFound("Overtime entry not found.");
  }

  z.object({status:z.enum(['APPROVED','REJECTED']),verifiedMinutes:z.number().int().min(0).max(960).optional(),hourlyRate:z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).optional(),notes:z.string().trim().min(10).max(2000)}).strict().parse(input);
  const updated=await prisma.$transaction(async tx=>{
    await workflowActor(tx,actor.id,true);await assertPayrollDateMutable(tx,existing.date);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'evolix_attendance_'+existing.userId}))`;
    const current=await tx.overtimeEntry.findUniqueOrThrow({where:{id}});
    if(!current.endTime)throw AppError.conflict('Overtime requires a closed interval.');
    const rate=input.hourlyRate!==undefined?new Prisma.Decimal(input.hourlyRate):current.hourlyRate;
    if(input.status==='APPROVED'&&rate===null)throw AppError.conflict('Enter an hourly rate before approving overtime.');
    if(current.creditedToBacklogMins>0)throw AppError.conflict('This overtime is allocated to backlog. Cancel the unlocked allocation before changing it.');
    const durationMins=input.verifiedMinutes??current.durationMins;
    if(durationMins>Math.floor((current.endTime.getTime()-current.startTime.getTime())/60000))throw AppError.badRequest('Verified overtime cannot exceed the recorded interval.');
    const overtimePay=new Prisma.Decimal(durationMins).mul(rate||0).div(60).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN);
    const saved=await tx.overtimeEntry.update({where:{id},data:{approvalStatus:input.status,durationMins,hourlyRate:rate,overtimePay:input.status==='APPROVED'?overtimePay:0,approvedById:actor.id,approvedAt:new Date(),notes:input.notes},include:{user:{select:{id:true,name:true,email:true}},approvedBy:{select:{id:true,name:true}}}});
    await tx.activityLog.create({data:{userId:actor.id,action:'ATTENDANCE_STATUS_CHANGED',entityType:'ATTENDANCE',entityId:current.attendanceId,metadata:{operation:'OVERTIME_REVIEW',overtimeId:id,status:input.status,verifiedMinutes:durationMins,hourlyRate:rate?.toString()||null,reason:input.notes}}});
    return saved;
  },{timeout:20000});
  return formatOvertimeEntry(updated);
}

/**
 * Calculate Monthly Attendance Backlog & Overtime Offset Capacity
 */
export async function getAttendanceBacklog(
  user: AuthUser,
  userId: string,
  month: number,
  year: number
): Promise<{
  userId: string;
  userName: string;
  month: number;
  year: number;
  requiredDays: number;
  presentDays: number;
  halfDays: number;
  unpaidAbsenceDays: number;
  shortfallHours: number;
  approvedOvertimeHours: number;
  adjustedOffsetHours: number;
  netShortfallHours: number;
  adjustments: {id:string;offsetMinutes:number;amount:string;reason:string;cancelled:boolean}[];
}> {
  if (user.role !== "CO_FOUNDER" && user.id !== userId) {
    throw AppError.forbidden("Access denied.");
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true },
  });

  if (!targetUser) {
    throw AppError.notFound("User not found.");
  }

  const evidence=await monthAttendanceEvidence(month,year,prisma,userId);const recon=evidence.reconciliations[0];
  if(!recon)throw AppError.notFound('Employee not found.');
  const requiredDays=recon.workingDaysInMonth,presentDays=recon.presentDays,halfDays=recon.halfDays,unpaidAbsenceDays=recon.unpaidLeaveDays;
  const shortfallMinutes=recon.days.filter(d=>d.employed&&d.working&&d.reviewed&&d.deductionUnits>0).reduce((sum,d)=>sum+d.shortfallMinutes,0);
  const shortfallHours=shortfallMinutes/60;
  const approvedOtEntries=await prisma.overtimeEntry.findMany({where:{userId,date:{gte:evidence.periodStart,lte:evidence.periodEnd},approvalStatus:'APPROVED'}});
  const approvedOvertimeHours=approvedOtEntries.reduce((sum,o)=>sum+Math.max(0,o.durationMins-o.creditedToBacklogMins),0)/60;
  const adjustments=await prisma.attendanceBacklogAdjustment.findMany({where:{userId,month,year,isCancelled:false,approvedById:{not:null}}});
  const adjustedOffsetHours=adjustments.reduce((sum,a)=>sum+a.creditedMinutes,0)/60;
  const netShortfallHours=Math.max(0,shortfallHours-adjustedOffsetHours);
  return {
    userId,
    userName: targetUser.name,
    month,
    year,
    requiredDays,
    presentDays,
    halfDays,
    unpaidAbsenceDays,
    shortfallHours,
    approvedOvertimeHours,
    adjustedOffsetHours,
    netShortfallHours,
    adjustments: adjustments.map(a=>({id:a.id,offsetMinutes:a.creditedMinutes,amount:a.adjustedDeduction.toFixed(2),reason:a.reason,cancelled:a.isCancelled})),
  };
}

export async function cancelBacklogAdjustment(actor:AuthUser,id:string,reason:string) {
  z.object({id:z.string().uuid(),reason:z.string().trim().min(10).max(2000)}).parse({id,reason});
  const reference=await prisma.attendanceBacklogAdjustment.findUnique({where:{id}});
  if(!reference)throw AppError.notFound('Backlog adjustment not found.');
  return prisma.$transaction(async tx=>{
    await workflowActor(tx,actor.id,true);
    await assertPayrollDateMutable(tx,new Date(`${reference.year}-${String(reference.month).padStart(2,'0')}-01T12:00:00+05:30`));
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'evolix_attendance_'+reference.userId}))`;
    const current=await tx.attendanceBacklogAdjustment.findUniqueOrThrow({where:{id}});
    if(current.isCancelled)return {id,cancelled:true};
    const allocations=z.array(z.object({overtimeId:z.string().uuid(),minutes:z.number().int().positive()})).parse(current.allocations);
    if(allocations.reduce((sum,a)=>sum+a.minutes,0)!==current.creditedMinutes)throw AppError.conflict('Allocation history requires reconciliation before cancellation.');
    for(const allocation of allocations){
      const overtime=await tx.overtimeEntry.findUnique({where:{id:allocation.overtimeId}});
      if(!overtime||overtime.userId!==current.userId||overtime.creditedToBacklogMins<allocation.minutes)throw AppError.conflict('Overtime allocation changed. Refresh before cancelling.');
      await tx.overtimeEntry.update({where:{id:overtime.id},data:{creditedToBacklogMins:{decrement:allocation.minutes}}});
    }
    await tx.attendanceBacklogAdjustment.update({where:{id},data:{isCancelled:true}});
    await tx.activityLog.create({data:{userId:actor.id,action:'ATTENDANCE_STATUS_CHANGED',entityType:'ATTENDANCE',entityId:id,metadata:{operation:'BACKLOG_OFFSET_CANCELLED',userId:current.userId,reason,creditedMinutes:current.creditedMinutes}}});
    return {id,cancelled:true};
  },{timeout:20000});
}

/**
 * Create Approved Backlog Adjustment (Co-Founders only)
 * Credits verified extra work against attendance shortfall to protect against unjustified deductions.
 */
export async function createBacklogAdjustment(
  actor: AuthUser,
  input: {
    userId: string;
    month: number;
    year: number;
    offsetHours?: number;
    offsetMinutes?: number;
    hourlyRate?: number;
    notes: string;
  }
): Promise<BacklogAdjustmentItem> {
  await requireCoFounder(actor);

  z.object({userId:z.string().uuid(),month:z.number().int().min(1).max(12),year:z.number().int().min(2020).max(2050),offsetHours:z.number().positive().max(744).optional(),offsetMinutes:z.number().int().positive().max(44640).optional(),hourlyRate:z.number().nonnegative().max(999999),notes:z.string().trim().min(10).max(2000)}).strict().refine(v=>(v.offsetHours===undefined)!==(v.offsetMinutes===undefined),'Provide offset minutes or hours.').parse(input);
  const adjustment=await prisma.$transaction(async tx=>{
    await workflowActor(tx,actor.id,true);await assertPayrollDateMutable(tx,new Date(`${input.year}-${String(input.month).padStart(2,'0')}-01T12:00:00+05:30`));
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'evolix_attendance_'+input.userId}))`;
    const evidence=await monthAttendanceEvidence(input.month,input.year,tx,input.userId);const recon=evidence.reconciliations[0];if(!recon)throw AppError.notFound('Employee not found.');
    if(recon.unresolvedExceptions.length)throw AppError.conflict('Resolve attendance and calendar exceptions before approving backlog offsets.');
    const backlogMinutes=recon.days.filter(d=>d.employed&&d.working&&d.reviewed&&d.deductionUnits>0).reduce((sum,d)=>sum+d.shortfallMinutes,0);
    const prior=await tx.attendanceBacklogAdjustment.aggregate({where:{userId:input.userId,month:input.month,year:input.year,isCancelled:false,approvedById:{not:null}},_sum:{creditedMinutes:true}});
    const creditedMinutes=input.offsetMinutes??new Prisma.Decimal(input.offsetHours!).mul(60).toNumber();if(!Number.isInteger(creditedMinutes)||creditedMinutes>backlogMinutes-(prior._sum.creditedMinutes||0))throw AppError.badRequest('Offset must be whole minutes within the remaining reviewed shortfall.');
    const overtime=await tx.overtimeEntry.findMany({where:{userId:input.userId,date:{gte:evidence.periodStart,lte:evidence.periodEnd},approvalStatus:'APPROVED',endTime:{not:null}},orderBy:{id:'asc'}});let remaining=creditedMinutes;const allocations:{overtimeId:string;minutes:number}[]=[];
    for(const o of overtime){const used=Math.min(remaining,Math.max(0,o.durationMins-o.creditedToBacklogMins));if(!used)continue;await tx.overtimeEntry.update({where:{id:o.id},data:{creditedToBacklogMins:{increment:used}}});allocations.push({overtimeId:o.id,minutes:used});remaining-=used;if(!remaining)break}
    if(remaining)throw AppError.conflict('Not enough unallocated approved overtime remains.');
    const rate=new Prisma.Decimal(input.hourlyRate!);const adjustedDeduction=new Prisma.Decimal(creditedMinutes).mul(rate).div(60).toDecimalPlaces(2,Prisma.Decimal.ROUND_HALF_EVEN);
    return tx.attendanceBacklogAdjustment.create({data:{userId:input.userId,month:input.month,year:input.year,backlogMinutes,creditedMinutes,remainingBacklogMins:Math.max(0,backlogMinutes-(prior._sum.creditedMinutes||0)-creditedMinutes),hourlyRate:rate,adjustedDeduction,allocations,reason:input.notes.trim(),approvedById:actor.id,approvedAt:new Date()},include:{user:{select:{id:true,name:true}},approvedBy:{select:{id:true,name:true}}}});
  },{timeout:30000});
  return {
    id: adjustment.id,
    userId: adjustment.userId,
    userName: adjustment.user ? adjustment.user.name : undefined,
    payrollRunId: adjustment.payrollRunId,
    month: adjustment.month,
    year: adjustment.year,
    shortfallHours: Number(adjustment.backlogMinutes) / 60,
    offsetHours: Number(adjustment.creditedMinutes) / 60,
    adjustmentAmount: Number(adjustment.adjustedDeduction),
    approvedById: adjustment.approvedById,
    approvedByName: adjustment.approvedBy ? adjustment.approvedBy.name : null,
    approvedAt: adjustment.approvedAt ? adjustment.approvedAt.toISOString() : null,
    notes: adjustment.reason,
    createdAt: adjustment.createdAt.toISOString(),
  };
}

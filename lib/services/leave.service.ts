import { Prisma } from "@prisma/client";
import {assertPayrollDateMutable} from './work-calendar.service';
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { withSequenceRetry } from "@/lib/db/sequence";
import { AppError } from "@/lib/errors";
import { getISTDateString, getISTStartOfDay } from "@/lib/services/attendance.service";
import { leaveCreateSchema, leaveDecisionSchema, leaveListSchema,leavePreviewSchema } from "@/lib/validation/leave";
import {salaryPolicyTimeline} from './payroll-calculation.service';
import type { AuthUser } from "@/types";
import type { LeaveRequestItem } from "@/types/leave";

const include = { user: { select: { id: true, name: true } }, reviewedBy: { select: { id: true, name: true } } } satisfies Prisma.LeaveRequestInclude;
type RecordWithNames = Prisma.LeaveRequestGetPayload<{ include: typeof include }>;
const dto = (row: RecordWithNames): LeaveRequestItem => ({
  id: row.id, userId: row.userId, user: row.user, startDate: getISTDateString(row.startDate), endDate: getISTDateString(row.endDate),
  days: row.days.toNumber(), type: row.type, status: row.status, reason: row.reason, reviewNotes: row.reviewNotes,
  reviewedBy: row.reviewedBy, reviewedAt: row.reviewedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
});
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw AppError.unprocessableEntity("Review the leave request fields.", result.error.flatten().fieldErrors as Record<string, string[]>);
  return result.data;
}
async function currentActor(db: Prisma.TransactionClient, actor: AuthUser) {
  if (!actor?.id) throw AppError.unauthorized("An active account is required.");
  const current = await db.user.findUnique({ where: { id: actor.id }, select: { id: true, name: true, role: true, isActive: true } });
  if (!current?.isActive) throw AppError.unauthorized("An active account is required.");
  return current;
}
function range(start: Date, end: Date) {
  return { startDate: { lt: new Date(getISTStartOfDay(getISTDateString(end)).getTime() + 86_400_000) }, endDate: { gte: getISTStartOfDay(getISTDateString(start)) } };
}
async function audit(db: Prisma.TransactionClient, actorId: string, request: { id: string; userId: string; status: string }, operation: string, beforeStatus?: string) {
  // General activity feeds must not receive private leave reasons or medical categories.
  await db.activityLog.create({ data: { userId: actorId, action: "USER_UPDATED", entityType: "USER", entityId: request.userId,
    metadata: { operation, leaveRequestId: request.id, beforeStatus: beforeStatus ?? null, afterStatus: request.status } } });
}
async function assertPayrollEditable(db: Prisma.TransactionClient, start: Date, end: Date) {
  await assertPayrollDateMutable(db,start);await assertPayrollDateMutable(db,end);
  const first = getISTStartOfDay(getISTDateString(start));
  const last = new Date(getISTStartOfDay(getISTDateString(end)).getTime() + 86_400_000 - 1);
  // The same run rows are locked by payroll finalization; a review cannot race a lock/payment.
  await db.$queryRaw`SELECT "id" FROM "payroll_runs" WHERE "periodStart" <= ${last} AND "periodEnd" >= ${first} ORDER BY "id" FOR UPDATE`;
  if (await db.payrollRun.findFirst({ where: { periodStart: { lte: last }, periodEnd: { gte: first }, status: { in: ["LOCKED", "PAID"] } }, select: { id: true } })) {
    throw AppError.conflict("This leave period overlaps locked or paid payroll. Use an approved adjustment workflow.");
  }
}

export async function getLeaveRequests(actor: AuthUser, input: unknown = {}) {
  const current = await currentActor(prisma, actor);
  const filter = parse(leaveListSchema, input);
  if (current.role !== "CO_FOUNDER" && filter.userId && filter.userId !== current.id) throw AppError.forbidden("You can view only your own leave requests.");
  const where: Prisma.LeaveRequestWhereInput = { userId: current.role === "CO_FOUNDER" ? filter.userId : current.id, status: filter.status };
  const [records, total] = await prisma.$transaction([
    prisma.leaveRequest.findMany({ where, include, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (filter.page - 1) * filter.limit, take: filter.limit }),
    prisma.leaveRequest.count({ where }),
  ]);
  return { records: records.map(dto), total, page: filter.page, totalPages: Math.max(1, Math.ceil(total / filter.limit)) };
}

/** Read-only evidence; approval still validates current conflicts and locked periods under its existing locks. */
export async function previewLeaveRequest(actor:AuthUser,raw:unknown){
 const current=await currentActor(prisma,actor),input=parse(leavePreviewSchema,raw);
 parse(leaveCreateSchema,{startDate:input.startDate,endDate:input.endDate,duration:input.duration,type:'PAID',reason:'Read-only leave preview'});
 const userId=input.userId||current.id;
 if(current.role!=='CO_FOUNDER'&&userId!==current.id)throw AppError.forbidden('You can preview only your own leave.');
 if(input.excludeRequestId&&(await prisma.leaveRequest.findUnique({where:{id:input.excludeRequestId},select:{userId:true}}))?.userId!==userId)throw AppError.notFound('Leave request not found.');
 const start=getISTStartOfDay(input.startDate),end=getISTStartOfDay(input.endDate),last=new Date(end.getTime()+86400000-1);
 const [person,setting,conflicts,attendance,lockedPeriods]=await Promise.all([
  prisma.user.findUnique({where:{id:userId},select:{id:true,isActive:true}}),
  prisma.employeeSalarySetting.findUnique({where:{userId},include:{revisions:{orderBy:[{effectiveDate:'asc'},{createdAt:'asc'},{id:'asc'}]}}}),
  prisma.leaveRequest.findMany({where:{userId,...(input.excludeRequestId?{id:{not:input.excludeRequestId}}:{}),status:{in:['PENDING','APPROVED']},...range(start,end)},take:30,orderBy:{startDate:'asc'},select:{id:true,status:true,startDate:true,endDate:true}}),
  input.duration==='FULL_DAY'?prisma.attendance.findMany({where:{userId,date:{gte:start,lte:last},checkIn:{not:null}},take:30,orderBy:{date:'asc'},select:{id:true,date:true}}):Promise.resolve([]),
  prisma.payrollRun.findMany({where:{periodStart:{lte:last},periodEnd:{gte:start},status:{in:['LOCKED','PAID']}},take:36,orderBy:[{year:'asc'},{month:'asc'}],select:{month:true,year:true,status:true}}),
 ]);
 if(!person)throw AppError.notFound('Staff account not found.');
 const policies=setting?salaryPolicyTimeline(setting,setting.revisions).filter(item=>item.policy.effectiveDate<=input.startDate).sort((a,b)=>a.policy.effectiveDate.localeCompare(b.policy.effectiveDate)):[];
 const effective=policies[policies.length-1];
 return {userId,active:person.isActive,requestedDays:input.duration==='HALF_DAY'?0.5:(Date.parse(input.endDate)-Date.parse(input.startDate))/86400000+1,
  allowance:effective?{monthlyQuota:effective.policy.paidLeaveMonthlyQuota,effectiveDate:effective.policy.effectiveDate,sourceId:effective.id}:null,
  conflicts:conflicts.map(item=>({...item,startDate:getISTDateString(item.startDate),endDate:getISTDateString(item.endDate)})),attendance:attendance.map(item=>({...item,date:getISTDateString(item.date)})),lockedPeriods,canManage:current.role==='CO_FOUNDER'};
}

export async function createLeaveRequest(actor: AuthUser, input: unknown) {
  const data = parse(leaveCreateSchema, input);
  return withSequenceRetry(() => prisma.$transaction(async db => {
    const current = await currentActor(db, actor);
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_leave_${current.id}`}))`;
    const startDate = getISTStartOfDay(data.startDate), endDate = getISTStartOfDay(data.endDate);
    if (await db.leaveRequest.findFirst({ where: { userId: current.id, status: { in: ["PENDING", "APPROVED"] }, ...range(startDate, endDate) }, select: { id: true } })) {
      throw AppError.conflict("These dates overlap an existing pending or approved request.");
    }
    const days = data.duration === "HALF_DAY" ? 0.5 : (Date.parse(data.endDate) - Date.parse(data.startDate)) / 86_400_000 + 1;
    const created = await db.leaveRequest.create({ data: { userId: current.id, startDate, endDate, days: new Prisma.Decimal(days), type: data.type, reason: data.reason, status: "PENDING" }, include });
    await audit(db, current.id, created, "LEAVE_REQUEST_CREATED");
    return dto(created);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 20_000 }));
}

export async function decideLeaveRequest(actor: AuthUser, id: string, input: unknown) {
  parse(z.string().uuid(), id);
  const data = parse(leaveDecisionSchema, input);
  return withSequenceRetry(() => prisma.$transaction(async db => {
    const current = await currentActor(db, actor);
    if (data.action !== "CANCEL" && current.role !== "CO_FOUNDER") throw AppError.forbidden("Only founders can review leave requests.");
    const reference = await db.leaveRequest.findUnique({ where: { id }, select: { userId: true } });
    if (!reference || (current.role !== "CO_FOUNDER" && reference.userId !== current.id)) throw AppError.notFound("Leave request not found.");
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`evolix_leave_${reference.userId}`}))`;
    await db.$queryRaw`SELECT "id" FROM "leave_requests" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const existing = await db.leaveRequest.findUniqueOrThrow({ where: { id }, include });
    if (data.action === "CANCEL" && existing.userId !== current.id) throw AppError.forbidden("Only the requester can cancel a pending request.");
    if (data.action !== "CANCEL" && existing.userId === current.id) throw AppError.forbidden("Another founder must review your own leave.");
    if (existing.status !== (data.action === "CANCEL_APPROVAL" ? "APPROVED" : "PENDING")) throw AppError.conflict("This request has already changed. Refresh before making another decision.");
    const changes: Prisma.LeaveRequestUpdateInput = {};
    if (data.action === "APPROVE" || data.action === "CANCEL_APPROVAL") await assertPayrollEditable(db, existing.startDate, existing.endDate);
    if (data.action === "APPROVE") {
      if (!(await db.user.findUnique({ where: { id: existing.userId }, select: { isActive: true } }))?.isActive) throw AppError.conflict("Inactive accounts cannot receive a new leave approval.");
      const span = (Date.parse(getISTDateString(existing.endDate)) - Date.parse(getISTDateString(existing.startDate))) / 86_400_000 + 1;
      if (span < 1 || span > 999 || (!existing.days.equals(span) && !(span === 1 && existing.days.equals(0.5)))) throw AppError.conflict("Review the daily allocation of this legacy request before approval.");
      if (await db.leaveRequest.findFirst({ where: { id: { not: id }, userId: existing.userId, status: "APPROVED", ...range(existing.startDate, existing.endDate) }, select: { id: true } })) throw AppError.conflict("These dates overlap another approved request.");
      if (existing.days.equals(1) || existing.days.greaterThan(1)) {
        const dates = range(existing.startDate, existing.endDate);
        if (await db.attendance.findFirst({ where: { userId: existing.userId, checkIn: { not: null }, date: { gte: dates.endDate.gte, lt: dates.startDate.lt } }, select: { id: true } })) throw AppError.conflict("Full-day leave conflicts with recorded attendance. Reconcile attendance before approval.");
      }
      changes.type = data.type;
      changes.status = "APPROVED";
    } else changes.status = data.action === "REJECT" ? "REJECTED" : "CANCELLED";
    if (data.action !== "CANCEL") {
      const reviewedAt = new Date();
      const actionLabel = { APPROVE: "Approved", REJECT: "Rejected", CANCEL_APPROVAL: "Approval cancelled" }[data.action];
      const categories = { PAID: "paid leave", UNPAID: "unpaid leave", CASUAL: "casual leave", SICK: "sick leave" };
      const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(reviewedAt);
      const allocation = data.action === "APPROVE" ? `\nRequested ${categories[existing.type]}; approved ${categories[data.type]}.` : "";
      changes.reviewedBy = { connect: { id: current.id } };
      changes.reviewedAt = reviewedAt;
      changes.reviewNotes = [existing.reviewNotes, `${actionLabel} by ${current.name} · ${time} IST${allocation}\n${data.reviewNotes}`].filter(Boolean).join("\n\n");
    }
    const updated = await db.leaveRequest.update({ where: { id }, data: changes, include });
    await audit(db, current.id, updated, `LEAVE_REQUEST_${data.action}`, existing.status);
    return dto(updated);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 20_000 }));
}

import type { Prisma } from '@prisma/client';
import {attendancePaidPreview} from '@/lib/workflows/attendance-preview';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { AppError } from '@/lib/errors';
import { countReasonWords } from '@/lib/validation/attendance';
import { assertPayrollDateMutable } from './work-calendar.service';
import { formatAttendance, getCurrentShiftDate, getIST10pmCutoff, getISTDateString, ATTENDANCE_POLICY } from './attendance.service';
import { CORE_FOUNDER_EMAILS, isAttendanceEditorEmail } from '@/lib/permissions';
const reason = z.string().trim().max(2000).refine(v => countReasonWords(v) >= 10, 'Write a valid reason of at least 10 words.');
export const timelineCorrectionSchema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('REOPEN_CHECKOUT'), expectedUpdatedAt: z.string().datetime(), reason }).strict(),
    z.object({ action: z.literal('SAVE_PAUSE'), expectedUpdatedAt: z.string().datetime(), reason, intervalId: z.string().uuid().optional(), kind: z.enum(['LUNCH', 'BREAK']), start: z.string().datetime({ offset: true }), end: z.string().datetime({ offset: true }).nullable() }).strict(),
    z.object({ action: z.literal('REMOVE_PAUSE'), expectedUpdatedAt: z.string().datetime(), reason, intervalId: z.string().uuid() }).strict()
]);
/** Rebuild regular work around corrected pauses; preserve each original interval in the audit snapshot. */
export async function correctAttendanceTimeline(actorId: string, attendanceId: string, raw: unknown,previewOnly=false) {
    z.string().uuid().parse(attendanceId);
    const input = timelineCorrectionSchema.parse(raw);
    return prisma.$transaction(async (tx) => {
        const actor = await tx.user.findUnique({ where: { id: actorId }, select: { id: true, email: true, name: true, role: true, isActive: true } });
        if (!actor?.isActive || actor.role !== 'CO_FOUNDER' || !isAttendanceEditorEmail(actor.email))
            throw AppError.forbidden('Attendance corrections are restricted to taikhum@evolix.io.');
        const reference = await tx.attendance.findUnique({ where: { id: attendanceId }, select: { userId: true, date: true } });
        if (!reference)
            throw AppError.notFound('Attendance not found.');
        await assertPayrollDateMutable(tx, reference.date);
        await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${`evolix_attendance_${reference.userId}`}))`;
        const before = await tx.attendance.findUniqueOrThrow({ where: { id: attendanceId }, include: { intervals: { orderBy: { startTime: 'asc' } }, overtimeEntries: true } });
        if (before.updatedAt.toISOString() !== input.expectedUpdatedAt)
            throw AppError.conflict('Attendance changed since you opened it. Refresh and review before saving.');
        const now = new Date(), cutoff = getIST10pmCutoff(before.date);
        if (!before.checkIn)
            throw AppError.conflict('Record a valid check-in before correcting lunch or breaks.');
        if (before.overtimeEntries.length || before.intervals.some(i => i.type === 'OVERTIME'))
            throw AppError.conflict('This shift includes overtime. Use reviewed attendance/payroll adjustments to preserve the overtime ledger.');
        const current = getISTDateString(getCurrentShiftDate(now)) === getISTDateString(before.date);
        if (input.action === 'REOPEN_CHECKOUT' && (!before.checkOut || !current || now >= cutoff))
            throw AppError.conflict('A mistaken checkout can only be reopened during the same regular workday before 10 PM.');
        const checkout = input.action === 'REOPEN_CHECKOUT' ? null : before.checkOut;
        const bound = checkout ? new Date(Math.min(checkout.getTime(), cutoff.getTime())) : new Date(Math.min(now.getTime(), cutoff.getTime()));
        let pauses = before.intervals.filter(i => i.type === 'LUNCH' || i.type === 'BREAK').map(i => ({ id: i.id, type: i.type as 'LUNCH' | 'BREAK', startTime: i.startTime, endTime: i.endTime, isPaid: i.isPaid, isFlagged: i.isFlagged, flagReason: i.flagReason, notes: i.notes }));
        if (input.action === 'SAVE_PAUSE') {
            if (input.intervalId && !pauses.some(p => p.id === input.intervalId && p.type === input.kind))
                throw AppError.notFound('Select a lunch or break from this attendance record.');
            const original = pauses.find(p => p.id === input.intervalId);
            const pause = { isPaid: original?.isPaid ?? true, isFlagged: false, flagReason: null, notes: original?.notes || null, id: input.intervalId || '', type: input.kind, startTime: new Date(input.start), endTime: input.end ? new Date(input.end) : null };
            if (!pause.endTime && (!current || checkout || now >= cutoff))
                throw AppError.badRequest('An open lunch/break is only allowed on a currently open regular shift. Enter its end time.');
            pauses = [...pauses.filter(p => p.id !== input.intervalId), pause];
        }
        if (input.action === 'REMOVE_PAUSE') {
            if (!pauses.some(p => p.id === input.intervalId))
                throw AppError.notFound('Select an existing lunch/break to remove.');
            pauses = pauses.filter(p => p.id !== input.intervalId);
        }
        pauses.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
        if (pauses.filter(p => p.type === 'LUNCH').length > 1)
            throw AppError.conflict('Only one daily lunch session is allowed. Edit the existing lunch instead.');
        let cursor = before.checkIn;
        let regular = 0, lunch = 0, breaks = 0;
        const rebuilt: Prisma.AttendanceIntervalCreateManyInput[] = [];
        const add = (type: 'REGULAR_WORK' | 'LUNCH' | 'BREAK', startTime: Date, endTime: Date | null, source?: {
            isPaid: boolean;
            isFlagged: boolean;
            flagReason: string | null;
            notes: string | null;
        }) => {
            const durationMins = endTime ? Math.max(0, Math.floor((endTime.getTime() - startTime.getTime()) / 60000)) : 0;
            rebuilt.push({ attendanceId, userId: before.userId, type, startTime, endTime, durationMins, isPaid: source?.isPaid ?? true, isFlagged: source?.isFlagged ?? false, flagReason: source?.flagReason || null, notes: [source?.notes, '[OWNER_CORRECTION] ' + input.reason].filter(Boolean).join(' | ') });
            if (type === 'REGULAR_WORK')
                regular += durationMins;
            else if (type === 'LUNCH')
                lunch += durationMins;
            else
                breaks += durationMins;
        };
        for (const p of pauses) {
            if (p.startTime < cursor || p.startTime > bound || (p.endTime && (p.endTime <= p.startTime || p.endTime > bound)))
                throw AppError.badRequest('Lunch/break times must be in order, without overlap, between check-in and checkout/current time.');
            if (p.startTime > cursor)
                add('REGULAR_WORK', cursor, p.startTime);
            add(p.type, p.startTime, p.endTime, p);
            cursor = p.endTime || bound;
        }
        const openPause = pauses.find(p => !p.endTime);
        if (openPause && pauses.at(-1) !== openPause)
            throw AppError.badRequest('An open lunch/break must be the last interval.');
        if (!openPause && (cursor < bound || !checkout && now < cutoff))
            add('REGULAR_WORK', cursor, checkout || now >= cutoff ? bound : null);
        if(previewOnly){const original=attendancePaidPreview(before,now),proposed=attendancePaidPreview({...before,checkOut:checkout,regularMinutes:regular,lunchMinutes:lunch,breakMinutes:breaks,intervals:rebuilt},now);return {previewOnly:true,timezone:'Asia/Kolkata',original,proposed,paidMinutesDelta:proposed.paidMinutes-original.paidMinutes,lockedPayroll:false};}
        await tx.attendanceInterval.deleteMany({ where: { attendanceId } });
        await tx.attendanceInterval.createMany({ data: rebuilt });
        const updated = await tx.attendance.update({ where: { id: attendanceId }, data: { checkOut: checkout, currentState: checkout ? 'CHECKED_OUT' : openPause ? openPause.type === 'LUNCH' ? 'ON_LUNCH' : 'ON_BREAK' : now >= cutoff ? 'REGULAR_SHIFT_CLOSED' : 'WORKING', isCutoffProcessed: now >= cutoff, regularMinutes: regular, lunchMinutes: lunch, breakMinutes: breaks, lunchOverageMinutes: Math.max(0, lunch - ATTENDANCE_POLICY.lunchDailyAllowanceMinutes), breakOverageMinutes: Math.max(0, breaks - ATTENDANCE_POLICY.breakDailyAllowanceMinutes), durationMinutes: checkout ? Math.max(0, Math.floor((checkout.getTime() - before.checkIn.getTime()) / 60000)) : null, notes: [before.notes, `[OWNER_${input.action}: ${input.reason}]`].filter(Boolean).join(' | ') }, include: { user: { select: { id: true, name: true, email: true, role: true } }, intervals: { orderBy: { startTime: 'asc' } }, nfcScanLogs: { where: { status: 'SUCCESS' }, select: { tagId: true, status: true } } } });
        const snapshot = (a: typeof before | typeof updated) => ({ checkIn: a.checkIn?.toISOString(), checkOut: a.checkOut?.toISOString() || null, currentState: a.currentState, status: a.status, regularMinutes: a.regularMinutes, lunchMinutes: a.lunchMinutes, breakMinutes: a.breakMinutes, intervals: a.intervals.map(i => ({ id: i.id, type: i.type, startTime: i.startTime.toISOString(), endTime: i.endTime?.toISOString() || null, durationMins: i.durationMins, isPaid: i.isPaid, isFlagged: i.isFlagged, flagReason: i.flagReason, notes: i.notes, createdAt: i.createdAt.toISOString() })) });
        const audit = await tx.activityLog.create({ data: { userId: actor.id, action: 'ATTENDANCE_STATUS_CHANGED', entityType: 'ATTENDANCE', entityId: attendanceId, metadata: { operation: input.action, actorId: actor.id, actorName: actor.name, actorEmail: actor.email, targetUserId: before.userId, shiftDate: getISTDateString(before.date), reason: input.reason, wordCount: countReasonWords(input.reason), before: snapshot(before), after: snapshot(updated) } } });
        const founders = await tx.user.findMany({ where: { isActive: true, role: 'CO_FOUNDER', email: { in: [...CORE_FOUNDER_EMAILS] } }, select: { id: true } });
        if (founders.length)
            await tx.notification.createMany({ data: founders.map(f => ({ userId: f.id, type: 'ATTENDANCE_UPDATED', title: 'Attendance timeline corrected', message: `${actor.name} corrected ${getISTDateString(before.date)}: ${input.reason.slice(0, 160)}`, entityType: 'ATTENDANCE', entityId: attendanceId })) });
        return { ...formatAttendance(updated, { hasAuditHistory: true, now }), auditLogId: audit.id };
    }, { timeout: 20000 });
}

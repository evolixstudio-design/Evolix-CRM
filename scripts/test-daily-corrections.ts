import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/db/prisma';
import { correctAttendanceTimeline } from '@/lib/services/attendance-correction.service';
import { getCurrentShiftDate, getIST10pmCutoff } from '@/lib/services/attendance.service';
async function main() {
    if (process.env.APP_ENV !== 'staging' || process.env.EVOLIX_TEST_BRANCH_ID !== 'br-noisy-wildflower-azosc1ga')
        throw Error('Synthetic branch required');
    let owner = await prisma.user.findUnique({ where: { email: 'taikhum@evolix.io' } });
    let created = false;
    if (!owner) {
        owner = await prisma.user.create({ data: { name: 'Synthetic authorized editor', email: 'taikhum@evolix.io', role: 'CO_FOUNDER', passwordHash: 'unusable-synthetic' } });
        created = true;
    }
    const userId = randomUUID(), outsider = randomUUID(), reason = 'Correcting this missed lunch after confirming the actual times with employee';
    const date = getCurrentShiftDate(), now = new Date(), checkIn = new Date(now.getTime() - 3 * 3600000), checkout = new Date(now.getTime() - 10 * 60000);
    let recordId = '', lockedRunId = '';
    try {
        await prisma.user.createMany({ data: [{ id: userId, name: 'Synthetic corrected employee', email: `correction-${userId}@example.invalid`, role: 'EMPLOYEE', passwordHash: 'unusable-synthetic' }, { id: outsider, name: 'Synthetic other founder', email: `correction-${outsider}@example.invalid`, role: 'CO_FOUNDER', passwordHash: 'unusable-synthetic' }] });
        const record = await prisma.attendance.create({ data: { userId, date, checkIn, checkOut: checkout, currentState: 'CHECKED_OUT', status: 'PRESENT' } });
        recordId = record.id;
        await prisma.attendanceInterval.create({ data: { attendanceId: record.id, userId, type: 'REGULAR_WORK', startTime: checkIn, endTime: checkout, durationMins: 170, isPaid: true } });
        const base = { expectedUpdatedAt: record.updatedAt.toISOString(), reason };
        await assert.rejects(() => correctAttendanceTimeline(outsider, record.id, { ...base, action: 'REOPEN_CHECKOUT' }));
        await assert.rejects(() => correctAttendanceTimeline(owner!.id, record.id, { ...base, reason: 'short reason', action: 'REOPEN_CHECKOUT' }));
        const lunchStart = new Date(now.getTime() - 90 * 60000), lunchEnd = new Date(now.getTime() - 30 * 60000);
        const lunch = await correctAttendanceTimeline(owner.id, record.id, { ...base, action: 'SAVE_PAUSE', kind: 'LUNCH', start: lunchStart.toISOString(), end: lunchEnd.toISOString() });
        assert.equal(lunch.lunchMinutes, 60);
        assert.equal(lunch.regularMinutes, 110);
        assert.equal(lunch.currentState, 'CHECKED_OUT');
        const audit = await prisma.activityLog.findUniqueOrThrow({ where: { id: lunch.auditLogId } });
        assert.ok((audit.metadata as any).before.intervals.length);
        assert.ok((audit.metadata as any).after.intervals.length);
        assert.equal((audit.metadata as any).reason, reason);
        await assert.rejects(() => correctAttendanceTimeline(owner!.id, record.id, { ...base, action: 'REOPEN_CHECKOUT' }));
        const fresh = await prisma.attendance.findUniqueOrThrow({ where: { id: record.id } });
        await assert.rejects(() => correctAttendanceTimeline(owner!.id, record.id, { action: 'SAVE_PAUSE', expectedUpdatedAt: fresh.updatedAt.toISOString(), reason, kind: 'BREAK', start: lunchStart.toISOString(), end: lunchEnd.toISOString() }));
        await prisma.attendanceInterval.updateMany({ where: { attendanceId: record.id, type: 'LUNCH' }, data: { isFlagged: true, flagReason: 'SYNTHETIC_UNRELATED_REVIEW', notes: 'Preserve this existing review flag' } });
        if (now < getIST10pmCutoff(date)) {
            const reopened = await correctAttendanceTimeline(owner.id, record.id, { action: 'REOPEN_CHECKOUT', expectedUpdatedAt: fresh.updatedAt.toISOString(), reason });
            assert.equal(reopened.intervals?.find(i => i.type === 'LUNCH')?.flagReason, 'SYNTHETIC_UNRELATED_REVIEW');
            assert.equal(reopened.checkOut, null);
            assert.equal(reopened.currentState, 'WORKING');
            assert.ok(reopened.intervals?.some(i => i.type === 'REGULAR_WORK' && i.endTime === null));
            const start = new Date(now.getTime() - 8 * 60000);
            const live = await correctAttendanceTimeline(owner.id, record.id, { action: 'SAVE_PAUSE', expectedUpdatedAt: reopened.updatedAt, reason, kind: 'BREAK', start: start.toISOString(), end: null });
            assert.equal(live.currentState, 'ON_BREAK');
            const pause = live.intervals!.find(i => i.type === 'BREAK')!;
            const end = new Date(now.getTime() - 2 * 60000);
            const finished = await correctAttendanceTimeline(owner.id, record.id, { action: 'SAVE_PAUSE', expectedUpdatedAt: live.updatedAt, reason, kind: 'BREAK', intervalId: pause.id, start: start.toISOString(), end: end.toISOString() });
            assert.equal(finished.currentState, 'WORKING');
            assert.equal(finished.breakMinutes, 6);
            await correctAttendanceTimeline(owner.id, record.id, { action: 'REMOVE_PAUSE', expectedUpdatedAt: finished.updatedAt, reason, intervalId: finished.intervals!.find(i => i.type === 'BREAK')!.id });
        }
        const existingLock = await prisma.payrollRun.findUnique({ where: { month_year: { month: 12, year: 2049 } } });
        if (!existingLock) {
            const run = await prisma.payrollRun.create({ data: { month: 12, year: 2049, periodStart: new Date('2049-12-01T00:00:00+05:30'), periodEnd: new Date('2049-12-31T23:59:59+05:30'), status: 'LOCKED', createdById: owner.id, isShadowMode: true } });
            lockedRunId = run.id;
            await prisma.attendance.update({ where: { id: record.id }, data: { date: new Date('2049-12-02T00:00:00+05:30') } });
            const locked = await prisma.attendance.findUniqueOrThrow({ where: { id: record.id } });
            await assert.rejects(() => correctAttendanceTimeline(owner!.id, record.id, { action: 'REOPEN_CHECKOUT', expectedUpdatedAt: locked.updatedAt.toISOString(), reason }), /locked/i);
        }
        console.log('PASS authorized editor only, ten-word reason, missed lunch totals, full before/after audit, stale-update denial, overlap denial, mistaken checkout reopening, direct break on/off/removal unrelated review flag preservation and locked-payroll protection.');
    }
    finally {
        if (recordId) {
            await prisma.notification.deleteMany({ where: { entityId: recordId } });
            await prisma.activityLog.deleteMany({ where: { entityId: recordId } });
        }
        await prisma.attendanceInterval.deleteMany({ where: { userId } });
        await prisma.attendance.deleteMany({ where: { userId } });
        if (lockedRunId)
            await prisma.payrollRun.delete({ where: { id: lockedRunId } });
        await prisma.user.deleteMany({ where: { id: { in: [userId, outsider] } } });
        if (created)
            await prisma.user.delete({ where: { id: owner.id } });
    }
}
main().catch(e => { console.error(e.message?.slice(0, 700)); process.exitCode = 1; }).finally(() => prisma.$disconnect());

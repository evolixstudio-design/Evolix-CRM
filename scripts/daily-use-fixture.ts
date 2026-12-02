import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from '@/lib/db/prisma';
import { getCurrentShiftDate } from '@/lib/services/attendance.service';
async function main() {
    assert.equal(process.env.APP_ENV, 'staging');
    assert.equal(process.env.EVOLIX_TEST_BRANCH_ID, 'br-noisy-wildflower-azosc1ga');
    const path = process.env.CONNECTED_FIXTURE_FILE!;
    assert.ok(path.startsWith('D:/Codex Output/'));
    const f = JSON.parse(readFileSync(path, 'utf8'));
    if (process.env.DAILY_FIXTURE_FIX_OWNER === 'true') {
        assert.equal(await prisma.user.count({ where: { email: 'taikhum@evolix.io' } }), 0, 'Canonical isolated editor identity already exists');
        const existing = await prisma.user.findUniqueOrThrow({ where: { id: f.daily.ownerId } });
        assert.equal(existing.email, 'TaIkHuM@evolix.io');
        assert.equal(existing.name, 'Synthetic attendance editor');
        await prisma.user.update({ where: { id: existing.id }, data: { email: 'taikhum@evolix.io' } });
        f.daily.ownerEmail = 'taikhum@evolix.io';
        writeFileSync(path, JSON.stringify(f));
        console.log('Synthetic editor sign-in identity normalized.');
        return;
    }
    if (process.env.DAILY_FIXTURE_CLEANUP === 'true') {
        const d = f.daily;
        if (!d)
            return;
        await prisma.notification.deleteMany({ where: { entityId: d.attendanceId } });
        await prisma.activityLog.deleteMany({ where: { OR: [{ entityId: d.attendanceId }, { userId: d.ownerId }] } });
        await prisma.attendanceInterval.deleteMany({ where: { attendanceId: d.attendanceId } });
        await prisma.attendance.delete({ where: { id: d.attendanceId } });
        await prisma.user.delete({ where: { id: d.ownerId } });
        await prisma.invoiceItem.deleteMany({ where: { invoiceId: d.invoiceId } });
        await prisma.invoice.delete({ where: { id: d.invoiceId } });
        await prisma.quotationItem.deleteMany({ where: { quotationId: d.quoteId } });
        await prisma.quotation.delete({ where: { id: d.quoteId } });
        console.log('Daily-use synthetic fixture cleaned.');
        return;
    }
    const ownerId = randomUUID(), email = 'taikhum@evolix.io';
    assert.equal(await prisma.user.count({ where: { email } }), 0, 'Synthetic editor already exists');
    await prisma.user.create({ data: { id: ownerId, email, name: 'Synthetic attendance editor', role: 'CO_FOUNDER', passwordHash: await hash(process.env.EVOLIX_TEST_PASSWORD!, 10) } });
    const now = new Date(), start = new Date(now.getTime() - 3 * 3600000), end = new Date(now.getTime() - 10 * 60000);
    const att = await prisma.attendance.create({ data: { userId: f.users[1], date: getCurrentShiftDate(now), checkIn: start, checkOut: end, currentState: 'CHECKED_OUT', status: 'PRESENT' } });
    await prisma.attendanceInterval.create({ data: { attendanceId: att.id, userId: f.users[1], type: 'REGULAR_WORK', startTime: start, endTime: end, durationMins: 170, isPaid: true } });
    const quote = await prisma.quotation.create({ data: { quotationNumber: 'SYN-QUOTE-' + randomUUID(), contactName: 'Synthetic document contact', companyName: 'Synthetic Agency Client', clientId: f.clientId, createdById: f.users[0], status: 'DRAFT', currency: 'INR', subtotal: 12000, totalAmount: 12000, terms: 'Advance: 50% before delivery. Final payment before handover.', notes: JSON.stringify({ serviceTitle: 'Brand identity design', deliverablesSummary: 'Brand guidelines and logo suite. No website work is included.', features: ['Primary logo', 'Colour palette'], estimatedTimeline: '10 working days' }), items: { create: [{ description: 'Brand strategy and identity', quantity: 1, unitRate: 12000, amount: 12000, order: 0 }] } } });
    const invoice = await prisma.invoice.create({ data: { invoiceNumber: 'SYN-INVOICE-' + randomUUID(), clientId: f.clientId, projectId: f.projectId, createdById: f.users[0], status: 'DRAFT', currency: 'INR', subtotal: 12000, totalAmount: 12000, issueDate: now, terms: 'Payment due within 15 days.', items: { create: [{ description: 'Brand identity advance', quantity: 1, unitRate: 12000, amount: 12000, order: 0 }] } } });
    f.daily = { ownerId, ownerEmail: email, attendanceId: att.id, quoteId: quote.id, invoiceId: invoice.id, start: start.toISOString(), end: end.toISOString() };
    writeFileSync(path, JSON.stringify(f));
    console.log('Synthetic editor, attendance and saved quotation/invoice prepared.');
}
main().catch(e => { console.error(String(e.message).slice(0, 300)); process.exitCode = 1; }).finally(() => prisma.$disconnect());

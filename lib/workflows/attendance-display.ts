import type { AttendanceItem } from '@/types/attendance';

export function attendanceWorkdayKey(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now.getTime() - 6 * 60 * 60 * 1000));
}

export function attendanceTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(date);
}

export function attendanceTimeline(record: AttendanceItem) {
  const events: { id: string; title: string; detail: string; start: string; end?: string | null; system?: boolean }[] = [];
  if (record.checkIn) events.push({ id: 'check-in', title: 'Checked in', detail: 'Recorded check-in', start: record.checkIn });
  for (const interval of record.intervals || []) {
    if (interval.type === 'REGULAR_WORK') continue;
    const title = { LUNCH: 'Lunch', BREAK: 'Break', OVERTIME: 'Overtime' }[interval.type] || interval.type.replaceAll('_', ' ');
    events.push({ id: interval.id, title, start: interval.startTime, end: interval.endTime, detail: interval.endTime ? `${interval.durationMins ?? '—'} minutes · ${interval.type === 'OVERTIME' ? 'recorded time, subject to review' : 'returned to work'}` : 'In progress' });
  }
  if (record.checkOut) events.push({ id: 'check-out', title: record.isCutoffProcessed ? 'Regular shift closed automatically' : 'Checked out', detail: record.isCutoffProcessed ? 'System action at the 10 PM boundary · not a physical exit scan' : 'Recorded checkout', start: record.checkOut, system: record.isCutoffProcessed });
  return events.sort((a, b) => a.start.localeCompare(b.start));
}

'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getStateBadge, formatMinutesCompact } from './attendance-visuals';
import { attendanceTime, attendanceTimeline } from '@/lib/workflows/attendance-display';
import type { AttendanceItem, TodayAttendanceStatus } from '@/types/attendance';

const panel = 'crm-panel min-w-0 rounded-xl border border-[#ede8df] bg-white dark:border-stone-800 dark:bg-[#171412]';

export function AttendanceTimeline({ record }: { record: AttendanceItem | null }) {
  const events = record ? attendanceTimeline(record) : [];
  return events.length ? <ol aria-label="Recorded workday events" className="space-y-7 border-l border-stone-200 pl-5 dark:border-stone-700">
    {events.map(event => <li key={event.id} className="relative text-sm">
      <span aria-hidden="true" className={`absolute -left-[25px] top-1.5 h-2 w-2 rounded-full ${event.system ? 'bg-amber-600' : 'bg-[#879875]'}`} />
      <h3 className="font-semibold text-stone-900 dark:text-stone-100">{event.title}</h3>
      <p className="mt-1 text-stone-600 dark:text-stone-300">{event.detail}</p>
      <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{attendanceTime(event.start)}{event.end ? ` – ${attendanceTime(event.end)}` : ''} · IST</p>
    </li>)}
  </ol> : <p className="py-4 text-sm text-stone-600 dark:text-stone-400">No punches recorded for this workday yet.</p>;
}

export function AttendanceDay({ name, today, founder, editor, onScan, onAudit, onCorrect, onRequest, onTags, onManual }: {
  name: string; today: TodayAttendanceStatus; founder: boolean; editor: boolean;
  onScan: (instruction: string) => void; onAudit: () => void; onCorrect: () => void; onRequest: () => void; onTags: () => void; onManual: () => void;
}) {
  const active = ['WORKING', 'ON_LUNCH', 'ON_BREAK', 'OVERTIME_WORKING'].includes(today.currentState);
  const regular = today.currentState !== 'OVERTIME_WORKING';
  const values = [
    ['Check-in', today.checkInTime || 'Not checked in'],
    ['Regular work', formatMinutesCompact(today.regularMinutes)],
    ['Lunch', `${today.lunchMinutesUsed}m / 60m`],
    ['Breaks', `${today.breakMinutesUsed}m / 30m`],
  ];
  return <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_290px]">
    <div className="min-w-0 space-y-5">
      <section aria-labelledby="current-shift-heading" className={`${panel} border-t-2 border-t-[#879875] p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="current-shift-heading" className="font-semibold">{name} · Current shift</h2>{getStateBadge(today.currentState)}</div>
        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-stone-200 bg-stone-200 sm:grid-cols-4 dark:border-stone-700 dark:bg-stone-700">
          {values.map(([label, value]) => <div key={label} className="min-w-0 bg-white p-4 dark:bg-[#171412]"><dt className="text-xs text-stone-500 dark:text-stone-400">{label}</dt><dd className="mt-2 text-sm font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        <p className="mt-3 text-xs text-stone-600 dark:text-stone-400">{today.hasTakenLunchToday ? 'Lunch completed for this workday' : `Paid lunch remaining: ${today.lunchMinutesRemaining}m`} · Paid breaks remaining: {today.breakMinutesRemaining}m. Overages require review.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {!today.hasCheckedIn && today.canCheckInToday !== false && <Button onClick={() => onScan('Tap your assigned desk tag to check in.')}>Scan to check in</Button>}
          {active && regular && today.currentState === 'WORKING' && <>{!today.hasTakenLunchToday && <Button variant="outline" onClick={() => onScan('Tap the lunch/break tag and choose Start lunch.')}>Start lunch</Button>}<Button variant="outline" onClick={() => onScan('Tap the lunch/break tag and choose Start break.')}>Start break</Button></>}
          {today.currentState === 'ON_LUNCH' && <Button variant="outline" onClick={() => onScan('Tap the lunch/break tag to end your lunch.')}>End lunch</Button>}
          {today.currentState === 'ON_BREAK' && <Button variant="outline" onClick={() => onScan('Tap the lunch/break tag to end your break.')}>End break</Button>}
          {active && <Button onClick={() => onScan('Tap the shared exit tag to check out and close any open interval.')}>Check out</Button>}
          {today.currentState === 'REGULAR_SHIFT_CLOSED' && <Button variant="outline" onClick={() => onScan('Tap your assigned desk tag to start verified overtime after 10 PM.')}>Scan for overtime</Button>}
        </div>
        {!active && today.checkInBlockedReason && <p role="status" className="mt-3 text-sm text-amber-800 dark:text-amber-300">{today.checkInBlockedReason}</p>}
        {today.hasCheckedOut && !active && <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">{today.record?.isCutoffProcessed ? 'Regular work closed by the system at 10 PM. This is not evidence of an exit scan.' : `Recorded checkout: ${today.checkOutTime}.`}</p>}
        {(today.overtimeMinutes > 0 || today.currentState === 'OVERTIME_WORKING') && <p className="mt-3 text-sm">Overtime recorded: <strong>{formatMinutesCompact(today.overtimeMinutes)}</strong> · approval and payable time are reviewed separately.</p>}
        <p className="mt-4 text-xs text-stone-500 dark:text-stone-400">These actions open the NFC scanner. A button click alone never records a punch. Manual web punches remain available below.</p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={onManual}>Manual check-in / checkout</Button>
      </section>
      <section aria-labelledby="today-timeline-heading" className={panel}>
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 p-5 dark:border-stone-800"><h2 id="today-timeline-heading" className="font-semibold">Today’s timeline</h2>{founder && today.record && <Button size="sm" variant="outline" onClick={onAudit}>Full audit</Button>}</div>
        <div className="p-6"><AttendanceTimeline record={today.record} /></div>
      </section>
      <section className={panel} aria-labelledby="nfc-entry-heading"><h2 id="nfc-entry-heading" className="border-b border-stone-100 p-5 font-semibold dark:border-stone-800">NFC check-in & checkout</h2><div className="space-y-4 p-5 text-sm"><p className="text-stone-600 dark:text-stone-300">Use a compatible Android phone with registered desk, lunch/break and exit tags.</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => onScan('Start the scanner, then tap the appropriate registered tag.')}>Open scanner</Button>{founder && <Button variant="outline" onClick={onTags}>Tag registrations</Button>}</div></div></section>
    </div>
    <aside className="space-y-5">
      <section className={panel}><h2 className="border-b border-stone-100 p-5 text-sm font-semibold dark:border-stone-800">Need a correction?</h2><div className="space-y-4 p-5 text-sm"><p className="text-stone-600 dark:text-stone-300">A missing or mistaken punch can be reviewed with the actual times and a reason.</p>{editor && today.record ? <Button variant="outline" size="sm" onClick={onCorrect}>Correct this workday</Button> : <Button variant="outline" size="sm" onClick={onRequest}>{founder ? 'Review attendance' : 'Request correction'}</Button>}</div></section>
      <section className={panel}><h2 className="border-b border-stone-100 p-5 text-sm font-semibold dark:border-stone-800">Attendance policy</h2><dl className="divide-y divide-stone-100 p-5 text-xs dark:divide-stone-800">{[['Schedule source', 'Agency calendar'], ['Paid lunch', '60 minutes'], ['Paid breaks', '30 minutes'], ['Overtime boundary', '10 PM IST'], ['Workday boundary', '6 AM IST']].map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-3"><dt className="text-stone-600 dark:text-stone-400">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl><Link href="/attendance/leave" className="m-5 mt-0 inline-block text-xs underline underline-offset-4">View leave and recorded allowance</Link></section>
      <p className="rounded-xl border border-stone-200 p-4 text-xs leading-6 text-stone-600 dark:border-stone-700 dark:text-stone-400">Shortfalls require review before a deduction. Automatic regular checkout is a system event, not a physical exit scan.</p>
    </aside>
  </div>;
}

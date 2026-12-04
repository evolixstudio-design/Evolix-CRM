'use client';

import * as React from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { CountUpValue } from '@/components/ui/count-up-value';
import { useWorkspaceUser } from '@/components/layout/workspace-user';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { LookupSelect } from '@/components/ui/lookup-select';
import { Modal } from '@/components/ui/modal';
import { AttendanceDay, AttendanceTimeline } from './attendance-day';
import { NfcTapScanner } from './nfc-tap-scanner';
import { formatMinutesCompact, getStateBadge } from './attendance-visuals';
import { attendanceTime, attendanceWorkdayKey } from '@/lib/workflows/attendance-display';
import type { AttendanceItem, PaginatedAttendanceResponse, TodayAttendanceStatus } from '@/types/attendance';
import type { OvertimeItem } from '@/lib/services/overtime.service';
import type { AuthUser } from '@/types';

const ReviewPanel = dynamic(() => import('./attendance-review-panel').then(m => m.AttendanceReviewPanel));
const AuditModal = dynamic(() => import('./attendance-audit-modals').then(m => m.AttendanceAuditTrailModal));
const CorrectionModal = dynamic(() => import('./attendance-audit-modals').then(m => m.EditAttendanceStatusModal));
const TagModal = dynamic(() => import('./nfc-tag-management-modal').then(m => m.NfcTagManagementModal));
const OvertimeModal = dynamic(() => import('./overtime-review-modal').then(m => m.OvertimeReviewModal));
const panel = 'crm-panel rounded-xl border border-[#ede8df] bg-white dark:border-stone-800 dark:bg-[#171412]';

async function read<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const json = await response.json();
  if (!response.ok || !json.success) throw Error(json.error?.message || 'Could not load attendance. Retry.');
  return json.data;
}

export function AttendanceWorkspace() {
  const user = useWorkspaceUser(), params = useSearchParams(), router = useRouter();
  const founder = user?.role === 'CO_FOUNDER';
  const editor = founder && user.email.trim().toLowerCase() === 'taikhum@evolix.io';
  const requestedView = params.get('view');
  const selectedView = requestedView === 'history' || requestedView === 'overtime' || requestedView === 'today' ? requestedView : params.get('userId') ? 'history' : 'today';
  const [view, setView] = React.useState(selectedView);
  React.useEffect(() => setView(selectedView), [selectedView]);
  const [today, setToday] = React.useState<TodayAttendanceStatus | null>(null);
  const [todayError, setTodayError] = React.useState(''), [historyError, setHistoryError] = React.useState(''), [overtimeError, setOvertimeError] = React.useState('');
  const [history, setHistory] = React.useState<PaginatedAttendanceResponse | null>(null), [overtime, setOvertime] = React.useState<OvertimeItem[] | null>(null);
  const [personId, setPersonId] = React.useState(params.get('userId') || ''), [status, setStatus] = React.useState(''), [exception, setException] = React.useState('');
  const [from, setFrom] = React.useState(''), [to, setTo] = React.useState(''), [page, setPage] = React.useState(1), [historyLoading, setHistoryLoading] = React.useState(false);
  const [asOf, setAsOf] = React.useState(''), [refreshing, setRefreshing] = React.useState(false), [notice, setNotice] = React.useState('');
  const [scanner, setScanner] = React.useState(''), [review, setReview] = React.useState(false), [reviewMonth, setReviewMonth] = React.useState(() => attendanceWorkdayKey(new Date()).slice(0, 7));
  const [auditId, setAuditId] = React.useState<string | null>(params.get('audit')), [recordDetails, setRecordDetails] = React.useState<AttendanceItem | null>(null), [correcting, setCorrecting] = React.useState<AttendanceItem | null>(null);
  const [reviewingOvertime, setReviewingOvertime] = React.useState<OvertimeItem | null>(null), [tags, setTags] = React.useState(false), [team, setTeam] = React.useState<AuthUser[]>([]);
  const [manual, setManual] = React.useState(false), [notes, setNotes] = React.useState(''), [saving, setSaving] = React.useState(false), [manualError, setManualError] = React.useState('');
  const scannerRef = React.useRef<HTMLElement>(null), reviewRef = React.useRef<HTMLElement>(null);
  const todayAbort = React.useRef<AbortController | null>(null), historyAbort = React.useRef<AbortController | null>(null), overtimeAbort = React.useRef<AbortController | null>(null);

  const loadToday = React.useCallback(async () => {
    todayAbort.current?.abort(); const controller = new AbortController(); todayAbort.current = controller;
    try { const result = await read<TodayAttendanceStatus>('/api/attendance/today', { signal: controller.signal }); if (!controller.signal.aborted) { setToday(result); setTodayError(''); setAsOf(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })); } }
    catch (error) { if (!controller.signal.aborted) setTodayError(error instanceof Error ? error.message : 'Could not refresh your workday.'); }
  }, []);

  const loadHistory = React.useCallback(async () => {
    historyAbort.current?.abort(); const controller = new AbortController(); historyAbort.current = controller;
    if (from && to && from > to) { setHistoryError('Choose an end date on or after the start date.'); setHistoryLoading(false); return; }
    setHistoryLoading(true);
    const query = new URLSearchParams({ page: String(page), limit: '20', ...(founder && personId ? { userId: personId } : {}), ...(from ? { startDate: from } : {}), ...(to ? { endDate: to } : {}), ...(status ? { status } : {}), ...(exception ? { exception } : {}) });
    try { const result = await read<PaginatedAttendanceResponse>('/api/attendance?' + query, { signal: controller.signal }); if (!controller.signal.aborted) { setHistory(result); setHistoryError(''); } }
    catch (error) { if (!controller.signal.aborted) setHistoryError(error instanceof Error ? error.message : 'Could not load history.'); }
    finally { if (!controller.signal.aborted) setHistoryLoading(false); }
  }, [page, founder, personId, from, to, status, exception]);

  const loadOvertime = React.useCallback(async () => {
    overtimeAbort.current?.abort(); const controller = new AbortController(); overtimeAbort.current = controller;
    try { const result = await read<OvertimeItem[]>('/api/attendance/overtime' + (founder && personId ? '?userId=' + personId : ''), { signal: controller.signal }); if (!controller.signal.aborted) { setOvertime(result); setOvertimeError(''); } }
    catch (error) { if (!controller.signal.aborted) setOvertimeError(error instanceof Error ? error.message : 'Could not load overtime.'); }
  }, [founder, personId]);

  const refresh = React.useCallback(async () => { await Promise.all([loadToday(), ...(view === 'history' ? [loadHistory()] : view === 'overtime' ? [loadOvertime()] : [])]); }, [loadToday, loadHistory, loadOvertime, view]);
  React.useEffect(() => { void loadToday(); return () => todayAbort.current?.abort(); }, [loadToday]);
  React.useEffect(() => { if (view === 'history') void loadHistory(); if (view === 'overtime') void loadOvertime(); return () => { historyAbort.current?.abort(); overtimeAbort.current?.abort(); }; }, [view, loadHistory, loadOvertime]);
  React.useEffect(() => { const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 30000); return () => clearInterval(timer); }, [refresh]);
  React.useEffect(() => { if (params.get('audit')) setAuditId(params.get('audit')); }, [params]);
  React.useEffect(() => { if (scanner) { scannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); scannerRef.current?.focus({ preventScroll: true }); } }, [scanner]);
  React.useEffect(() => { if (review) { reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); reviewRef.current?.focus({ preventScroll: true }); } }, [review]);

  const changeView = (next: string) => { setView(next); const query = new URLSearchParams(params.toString()); query.set('view', next); router.replace('/attendance' + (query.size ? '?' + query : ''), { scroll: false }); };
  const openRecord = (record: AttendanceItem) => founder ? setAuditId(record.id) : setRecordDetails(record);
  const openTags = async () => { try { setTeam(await read<AuthUser[]>('/api/team')); setTags(true); } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not load tag assignments. Retry.'); } };
  const closeAudit = () => { setAuditId(null); if (params.get('audit')) { const query = new URLSearchParams(params.toString()); query.delete('audit'); router.replace('/attendance?' + query, { scroll: false }); } };
  const workday = today?.record?.date || attendanceWorkdayKey(new Date());
  const workdayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(workday + 'T00:00:00Z'));
  const manualAction = today?.hasCheckedIn ? 'check-out' : 'check-in';
  const manualAllowed = today && (manualAction === 'check-in' ? today.canCheckInToday !== false : ['WORKING', 'ON_LUNCH', 'ON_BREAK'].includes(today.currentState));

  return <div className="space-y-6" data-attendance-ui="v1">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#c2410c] dark:text-orange-400">Attendance</p><h1 className="mt-2 text-2xl font-semibold tracking-tight">{view === 'history' ? founder ? 'Team attendance history' : 'Your attendance history' : view === 'overtime' ? 'Overtime review' : 'Today’s attendance'}</h1><p className="mt-2 text-sm text-stone-600 dark:text-stone-400">{view === 'today' ? `${workdayLabel} · IST · Workday starts at 6 AM` : 'Recorded workdays, their intervals and reviewed changes.'}</p></div><div className="flex flex-wrap gap-2"><Link href="/attendance/leave" className="inline-flex min-h-11 items-center rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium dark:border-stone-700 dark:bg-stone-900">Request leave</Link><Button variant="outline" onClick={() => changeView(view === 'today' ? 'history' : 'today')}>{view === 'today' ? 'History' : 'Today'}</Button><Button aria-label="Refresh attendance" variant="ghost" disabled={refreshing} onClick={async () => { setRefreshing(true); await refresh(); setRefreshing(false); }}><RefreshCw aria-hidden="true" className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /></Button></div></header>
    <nav aria-label="Attendance views" className="flex flex-wrap gap-2 border-b border-stone-200 pb-3 dark:border-stone-800">{[['today', 'Today'], ['history', founder ? 'Team history' : 'My history'], ['overtime', 'Overtime']].map(([key, label]) => <Button key={key} variant={view === key ? 'primary' : 'ghost'} size="sm" aria-pressed={view === key} onClick={() => changeView(key)}>{label}</Button>)}<p className="ml-auto self-center text-xs text-stone-500 dark:text-stone-400">{asOf ? `Refreshed ${asOf} IST · every 30s while visible` : 'Loading current workday…'}</p></nav>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    {todayError && <p role="alert" className="rounded-lg border border-rose-200 p-3 text-sm text-rose-800 dark:text-rose-300">{todayError} {today && 'Displayed values may be older.'} <button className="min-h-11 underline" onClick={() => void loadToday()}>Retry workday</button></p>}
    {view === 'today' && (today ? <AttendanceDay name={user?.name || 'Your workday'} today={today} founder={founder} editor={editor} onScan={setScanner} onAudit={() => today.record && setAuditId(today.record.id)} onCorrect={() => setCorrecting(today.record)} onRequest={() => setReview(true)} onTags={() => void openTags()} onManual={() => { setManualError(''); setNotes(''); setManual(true); }} /> : !todayError && <p role="status" className={`${panel} min-h-72 p-6 text-sm`}>Loading your workday and recorded intervals…</p>)}
    {scanner && <section ref={scannerRef} tabIndex={-1} aria-label="Attendance scan action" className="scroll-mt-24 space-y-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-600"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium">{scanner}</p><Button variant="ghost" size="sm" onClick={() => setScanner('')}>Close scanner</Button></div><NfcTapScanner currentUser={user} onAttendanceUpdated={() => void refresh()} /></section>}
    {view === 'history' && <section className="space-y-4" aria-label="Attendance history">
      <div className={`${panel} grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3`}>{founder && <LookupSelect kind="team" label="Person" value={personId} onChange={id => { setPersonId(id); setPage(1); }} />}<Input label="From date" type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} /><Input label="Through date" type="date" min={from || undefined} value={to} onChange={event => { setTo(event.target.value); setPage(1); }} /><Select label="Attendance status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} options={[{ value: '', label: 'All statuses' }, ...['PRESENT', 'HALF_DAY', 'ABSENT', 'LEAVE'].map(value => ({ value, label: value.replaceAll('_', ' ') }))]} /><Select label="Exception or source" value={exception} onChange={event => { setException(event.target.value); setPage(1); }} options={[{ value: '', label: 'All records' }, { value: 'REVIEW_REQUIRED', label: 'Flagged / allowance overage' }, { value: 'AUTO_CLOSED', label: 'Automatic regular close' }, { value: 'OPEN', label: 'Open work / pause / overtime' }]} /><div className="flex flex-wrap items-end gap-2"><Button variant="outline" onClick={() => { setPersonId(''); setStatus(''); setException(''); setFrom(''); setTo(''); setPage(1); }}>Clear filters</Button><Button onClick={() => setReview(true)}>{founder ? 'Review attendance' : 'Request correction'}</Button></div></div>
      {history && <dl aria-label="Matching workday totals" className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Present', history.summary.presentCount], ['Half day', history.summary.halfDayCount], ['Absent', history.summary.absentCount], ['Leave', history.summary.leaveCount]].map(([label, count]) => <div key={label} className={`${panel} p-4`}><dt className="text-xs text-stone-500">{label}</dt><dd className="mt-2 text-xl font-semibold tabular-nums"><CountUpValue value={Number(count)} /></dd></div>)}</dl>}
      {historyError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{historyError} {history && 'Previously loaded results may be older.'} <button className="min-h-11 underline" onClick={() => void loadHistory()}>Retry history</button></p>}
      <p role="status" className="text-sm text-stone-600 dark:text-stone-400">{historyLoading ? 'Loading matching workdays…' : history ? `${history.total} matching workdays${founder ? '' : ' · only your records'}` : 'Choose filters to load history.'}</p>
      {history && !historyLoading && <div className={`${panel} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-600 dark:bg-stone-900 dark:text-stone-400"><tr>{['Person / workday', 'Check-in', 'Checkout / state', 'Lunch / break', 'Review', 'Workday'].map(label => <th key={label} scope="col" className="px-4 py-4 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-stone-100 dark:divide-stone-800">{history.records.map(record => <tr key={record.id}><td className="px-4 py-5"><p className="font-medium">{record.user.name}</p><p className="mt-1 text-xs text-stone-500">{record.date} · {record.status.replaceAll('_', ' ')}</p></td><td className="px-4 py-5 tabular-nums">{attendanceTime(record.checkIn)}</td><td className="px-4 py-5">{record.isCutoffProcessed ? <span className="text-amber-800 dark:text-amber-300">Automatic regular close</span> : record.checkOut ? attendanceTime(record.checkOut) : getStateBadge(record.currentState)}</td><td className="px-4 py-5 tabular-nums">{record.lunchMinutes}m / {record.breakMinutes}m</td><td className="px-4 py-5">{record.hasFlaggedIntervals || (record.lunchOverageMinutes || 0) > 0 || (record.breakOverageMinutes || 0) > 0 ? 'Review flagged time' : record.hasAuditHistory ? 'Audited changes recorded' : 'No recorded flags'}</td><td className="px-4 py-5"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => openRecord(record)}>Open timeline</Button>{editor && <Button size="sm" variant="outline" onClick={() => setCorrecting(record)}>Correct</Button>}</div></td></tr>)}</tbody></table>{!history.records.length && <p className="p-6 text-sm text-stone-600">No workdays match these filters.</p>}</div><nav aria-label="Attendance history pages" className="flex items-center justify-between gap-3 border-t border-stone-100 p-4 dark:border-stone-800"><Button variant="ghost" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</Button><span className="text-xs">Page {history.page} of {Math.max(1, history.totalPages)}</span><Button variant="ghost" disabled={page >= history.totalPages} onClick={() => setPage(value => value + 1)}>Next</Button></nav></div>}
    </section>}
    {view === 'overtime' && <section className="space-y-4"><p className="text-sm text-stone-600 dark:text-stone-400">Recorded, verified and payable time stay separate. A missing rate is unconfigured.</p>{overtimeError && <p role="alert">{overtimeError} <button className="underline" onClick={() => void loadOvertime()}>Retry overtime</button></p>}{overtime === null ? !overtimeError && <p role="status">Loading overtime…</p> : !overtime.length ? <p className={`${panel} p-6 text-sm`}>No overtime entries in this view.</p> : overtime.map(entry => <article key={entry.id} className={`${panel} flex flex-wrap items-center justify-between gap-4 p-5`}><div><h2 className="font-semibold">{entry.userName} · {entry.date}</h2><p className="mt-2 text-sm">Recorded {formatMinutesCompact(entry.durationMinutes)} · verified {entry.verifiedMinutes === null ? 'Not reviewed' : formatMinutesCompact(entry.verifiedMinutes)} · {entry.approvalStatus.replaceAll('_', ' ')}</p><p className="mt-1 text-xs text-stone-600 dark:text-stone-400">{attendanceTime(entry.startTime)} – {attendanceTime(entry.endTime)} IST · Rate: {entry.hourlyRate === null ? 'Unconfigured' : `${entry.hourlyRate} / hour`}</p></div>{founder && <Button variant="outline" onClick={() => setReviewingOvertime(entry)}>Review overtime</Button>}</article>)}</section>}
    {review && <section ref={reviewRef} tabIndex={-1} aria-label="Attendance correction review" className="scroll-mt-24 space-y-4 focus:outline-none"><div className="flex flex-wrap items-end justify-between gap-3"><Input label="Review month" type="month" min="2020-01" max="2050-12" value={reviewMonth} onChange={event => setReviewMonth(event.target.value)} /><Button variant="ghost" onClick={() => setReview(false)}>Close review</Button></div>{/^\d{4}-\d{2}$/.test(reviewMonth) && <ReviewPanel key={reviewMonth} month={Number(reviewMonth.slice(5, 7))} year={Number(reviewMonth.slice(0, 4))} founder={founder} />}</section>}
    <Modal isOpen={manual} onClose={() => setManual(false)} title="Manual web punch" description="This records a manual action, never a verified NFC scan."><form className="space-y-4" onSubmit={async event => { event.preventDefault(); if (!manualAllowed) return; setSaving(true); setManualError(''); try { await read('/api/attendance/' + manualAction, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: notes || null }) }); setManual(false); setNotice(`Manual ${manualAction} recorded.`); await refresh(); } catch (error) { setManualError(error instanceof Error ? error.message : 'Could not save. Check the current workday before retrying.'); } finally { setSaving(false); } }}><p className="text-sm">{manualAllowed ? `Record a manual ${manualAction} for your own workday. Existing payroll and workday boundaries still apply.` : 'A manual punch is unavailable in this state. Use the appropriate registered tag or request a correction.'}</p><Input label="Optional punch notes" value={notes} maxLength={2000} onChange={event => setNotes(event.target.value)} />{manualError && <p role="alert" className="text-sm text-rose-700">{manualError}</p>}<Button type="submit" disabled={saving || !manualAllowed}>{saving ? 'Recording…' : `Record manual ${manualAction}`}</Button></form></Modal>
    <Modal isOpen={!!recordDetails} onClose={() => setRecordDetails(null)} title={recordDetails ? `Workday timeline · ${recordDetails.date}` : 'Workday timeline'} description="Your recorded intervals; no team audit information is exposed."><AttendanceTimeline record={recordDetails} /></Modal>
    {founder && auditId && <AuditModal isOpen attendanceId={auditId} onClose={closeAudit} />}
    {editor && correcting && <CorrectionModal isOpen record={correcting} onClose={() => setCorrecting(null)} onSaved={() => void refresh()} initialMode="timeline" />}
    {founder && tags && <TagModal isOpen onClose={() => setTags(false)} teamUsers={team} />}
    {founder && reviewingOvertime && <OvertimeModal entry={reviewingOvertime} onClose={() => setReviewingOvertime(null)} onSaved={refresh} />}
  </div>;
}

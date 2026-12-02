'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AttendanceItem } from '@/types/attendance';
import { countReasonWords } from '@/lib/validation/attendance';
export function TimelineCorrectionForm({ record, onSaved }: {
    record: AttendanceItem;
    onSaved: () => void;
}) {
    const [action, setAction] = useState('REOPEN_CHECKOUT'), [kind, setKind] = useState('LUNCH'), [id, setId] = useState(''), [start, setStart] = useState(''), [end, setEnd] = useState(''), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const field = 'mt-1 block w-full rounded-lg border border-stone-200 bg-transparent p-2 text-sm';
    async function save(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            const body = { action, expectedUpdatedAt: record.updatedAt, reason, ...(action === 'SAVE_PAUSE' ? { kind, ...(id ? { intervalId: id } : {}), start: new Date(start + '+05:30').toISOString(), end: end ? new Date(end + '+05:30').toISOString() : null } : action === 'REMOVE_PAUSE' ? { intervalId: id } : {}) };
            const r = await fetch(`/api/attendance/${record.id}/corrections`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await r.json();
            if (!r.ok || !j.success)
                throw Error(j.error?.message || 'Correction failed.');
            onSaved();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Check the entered times.');
        }
        finally {
            setBusy(false);
        }
    }
    return <form onSubmit={save} className="space-y-4"><p className="text-sm text-stone-500">Only Taikhum can make these corrections. Original values, corrected times and your reason remain in the audit trail. Locked payroll is protected.</p><label className="block text-sm">Correction<select aria-label="Correction action" className={field} value={action} onChange={e => setAction(e.target.value)}><option value="REOPEN_CHECKOUT">Undo mistaken checkout</option><option value="SAVE_PAUSE">Add or correct lunch / break</option><option value="REMOVE_PAUSE">Remove mistaken lunch / break</option></select></label>
  {action === 'REOPEN_CHECKOUT' ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Reopens regular work from the mistaken checkout. Available on the current workday before 10 PM. Shifts with overtime need separate review.</p> : <><label className="block text-sm">Session<select aria-label="Lunch or break session" className={field} value={id} onChange={e => { setId(e.target.value); const p = record.intervals?.find(p => p.id === e.target.value); if (p) {
        const local = (v: string) => new Date(new Date(v).getTime() + 19800000).toISOString().slice(0, 16);
        setKind(p.type);
        setStart(local(p.startTime));
        setEnd(p.endTime ? local(p.endTime) : '');
    } }}><option value="">Add missed session</option>{record.intervals?.filter(p => p.type === 'LUNCH' || p.type === 'BREAK').map(p => <option key={p.id} value={p.id}>{p.type} · {new Date(p.startTime).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}</option>)}</select></label>{action === 'SAVE_PAUSE' && <><label className="block text-sm">Type<select className={field} value={kind} onChange={e => setKind(e.target.value)}><option value="LUNCH">Lunch</option><option value="BREAK">Break</option></select></label><label className="block text-sm">Start (IST)<input required type="datetime-local" className={field} value={start} onChange={e => setStart(e.target.value)}/></label><label className="block text-sm">End (IST)<input type="datetime-local" className={field} value={end} onChange={e => setEnd(e.target.value)}/></label><p className="text-xs text-stone-500">Leave End empty only for a currently ongoing lunch or break.</p></>}</>}
  <label className="block text-sm">Reason (at least 10 words)<textarea aria-label="Reason (at least 10 words)" required rows={3} className={field} value={reason} onChange={e => setReason(e.target.value)}/><span className="mt-1 block text-xs text-stone-500">{countReasonWords(reason)} / 10 words minimum</span></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<Button type="submit" disabled={busy || countReasonWords(reason) < 10 || action === 'REMOVE_PAUSE' && !id}>{busy ? 'Saving…' : 'Save audited correction'}</Button>
 </form>;
}

'use client';
import { useState,useEffect } from 'react';
import { Button } from '@/components/ui/button';
import type { AttendanceItem } from '@/types/attendance';
import { countReasonWords } from '@/lib/validation/attendance';
export function TimelineCorrectionForm({ record, onSaved }: {
    record: AttendanceItem;
    onSaved: () => void;
}) {
    const [action, setAction] = useState('REOPEN_CHECKOUT'), [kind, setKind] = useState('LUNCH'), [id, setId] = useState(''), [start, setStart] = useState(''), [end, setEnd] = useState(''), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const [preview,setPreview]=useState<{original:{paidMinutes:number};proposed:{paidMinutes:number};paidMinutesDelta:number;timezone:string}|null>(null),[previewKey,setPreviewKey]=useState('');
    useEffect(()=>{setPreview(null);setPreviewKey('')},[action,kind,id,start,end,reason,record.updatedAt]);
    const field = 'mt-1 block w-full rounded-lg border border-stone-200 bg-transparent p-2 text-sm';
    async function save(e: React.SyntheticEvent,previewOnly=false) {
        e.preventDefault();
        const form=e.currentTarget;setBusy(true);
        setError('');
        try {
            const body = { action, expectedUpdatedAt: record.updatedAt, reason, ...(action === 'SAVE_PAUSE' ? { kind, ...(id ? { intervalId: id } : {}), start: new Date(start + '+05:30').toISOString(), end: end ? new Date(end + '+05:30').toISOString() : null } : action === 'REMOVE_PAUSE' ? { intervalId: id } : {}) };
            if(!previewOnly&&previewKey!==JSON.stringify(body))throw Error('Preview this exact correction before saving.');
            const r = await fetch(`/api/attendance/${record.id}/corrections${previewOnly?'?preview=true':''}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await r.json();
            if (!r.ok || !j.success)
                throw Error(j.error?.message || 'Correction failed.');
            if(previewOnly){setPreview(j.data);setPreviewKey(JSON.stringify(body));return;}form.dispatchEvent(new Event('evolix:form-saved',{bubbles:true}));onSaved();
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
  <div className="rounded-lg border bg-amber-50 p-3 text-sm"><strong>Before / proposed correction (IST)</strong><p>Original checkout: {record.checkOut?new Date(record.checkOut).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'Open'}. Original lunch: {record.lunchMinutes??0} min; break: {record.breakMinutes??0} min.</p><p>{action==='REOPEN_CHECKOUT'?'Proposed: reopen regular work from the recorded checkout.':action==='REMOVE_PAUSE'?'Proposed: remove the selected mistaken pause interval.':`Proposed ${kind.toLowerCase()}: ${start||'choose start'} → ${end||'ongoing'}.`}</p><p>The server validates overlap, recalculates paid minutes and rejects changes to locked payroll. Original events remain in the audit trail.</p></div><label className="block text-sm">Reason (at least 10 words)<textarea aria-label="Reason (at least 10 words)" required rows={3} className={field} value={reason} onChange={e => setReason(e.target.value)}/><span className="mt-1 block text-xs text-stone-500">{countReasonWords(reason)} / 10 words minimum</span></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<Button type="button" variant="outline" disabled={busy||countReasonWords(reason)<10} onClick={event=>void save(event,true)}>Preview paid-minute changes</Button>{preview&&<p role="status" className="rounded border bg-stone-50 p-3 text-sm">Paid minutes: {preview.original.paidMinutes} → {preview.proposed.paidMinutes} ({preview.paidMinutesDelta>=0?'+':''}{preview.paidMinutesDelta}). Timezone: IST. This preview made no changes; locked payroll was checked.</p>}<Button type="submit" disabled={busy || !preview || countReasonWords(reason) < 10 || action === 'REMOVE_PAUSE' && !id}>{busy ? 'Saving…' : 'Save audited correction'}</Button>
 </form>;
}

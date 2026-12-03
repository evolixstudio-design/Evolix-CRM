'use client';
import * as React from 'react';
import {Modal} from '@/components/ui/modal';
import {Button} from '@/components/ui/button';
import type {OvertimeItem} from '@/lib/services/overtime.service';

export function OvertimeReviewModal({entry,onClose,onSaved}:{entry:OvertimeItem;onClose:()=>void;onSaved:()=>Promise<void>}) {
  const [minutes,setMinutes]=React.useState(entry.verifiedMinutes??entry.durationMinutes??0);
  const [rate,setRate]=React.useState(entry.hourlyRate===null?'':String(entry.hourlyRate));
  const [decision,setDecision]=React.useState('APPROVED');
  const [reason,setReason]=React.useState(''),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
  return <Modal isOpen onClose={onClose} title="Review overtime" description={`${entry.userName} · ${entry.date}`}>
    <form className="space-y-4" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{
      const response=await fetch(`/api/attendance/overtime/${entry.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:decision,verifiedMinutes:minutes,...(rate!==''?{hourlyRate:rate}:{}),notes:reason})});
      const result=await response.json();if(!response.ok)throw new Error(result.error?.message||'Could not review overtime.');await onSaved();onClose();
    }catch(e){setError(e instanceof Error?e.message:'Could not save.')}finally{setBusy(false)}}}>
      <p className="text-sm text-stone-600">Recorded: {entry.durationMinutes??0} minutes. Verified: {minutes} minutes. Rate: {rate===''?'Not configured':`INR ${rate} per hour`}. Approval and actual payment remain separate.</p><p className="text-sm text-stone-600">Check the recorded shift before approving pay. Locked months require an adjustment in a later payroll period.</p>
      <label className="block text-sm">Decision<select className="block w-full rounded border p-2" value={decision} onChange={e=>setDecision(e.target.value)}><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label>
      <label className="block text-sm">Verified minutes<input required type="number" min={0} max={entry.durationMinutes??0} className="block w-full rounded border p-2" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}/></label>
      <label className="block text-sm">Hourly rate (INR)<input required={decision==='APPROVED'} type="number" min="0" max="999999" step="0.01" className="block w-full rounded border p-2" value={rate} onChange={e=>setRate(e.target.value)}/></label>
      <label className="block text-sm">Review reason<textarea required minLength={10} maxLength={2000} className="block w-full rounded border p-2" value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button disabled={busy}>Save overtime review</Button>
    </form>
  </Modal>;
}

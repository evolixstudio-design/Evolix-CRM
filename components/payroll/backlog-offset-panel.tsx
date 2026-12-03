'use client';
import * as React from 'react';
import {Button} from '@/components/ui/button';
import {LookupSelect} from '@/components/ui/lookup-select';

export function BacklogOffsetPanel({month,year}:{month:number;year:number}) {
  const [userId,setUserId]=React.useState(''),[data,setData]=React.useState<any>(null),[hours,setHours]=React.useState(''),[rate,setRate]=React.useState(''),[reason,setReason]=React.useState(''),[error,setError]=React.useState(''),[busy,setBusy]=React.useState(false);
  const load=React.useCallback(async(signal?:AbortSignal)=>{if(!userId){setData(null);return}const r=await fetch(`/api/attendance/backlog?userId=${userId}&month=${month}&year=${year}`,{cache:'no-store',signal});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not load reviewed shortfall.');setData(j.data)},[month,year,userId]);
  React.useEffect(()=>{const c=new AbortController();setData(null);setError('');void load(c.signal).catch(e=>{if(e.name!=='AbortError')setError(e.message)});return()=>c.abort()},[load]);
  async function save(body:unknown,method='POST'){setBusy(true);setError('');try{const r=await fetch('/api/attendance/backlog',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not save offset.');await load();setHours('');setReason('')}catch(e){setError(e instanceof Error?e.message:'Could not save.')}finally{setBusy(false)}}
  return <section className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Use approved overtime against reviewed shortfall</h3><p className="text-sm text-stone-600">Review attendance first. Allocated overtime reduces the approved deduction and is excluded from overtime pay. Locked months require a later payroll adjustment.</p>
    <LookupSelect kind="team" label="Employee for overtime offset" value={userId} onChange={setUserId}/>
    {error&&<p role="alert" className="text-sm text-red-700">{error} <button className="underline" onClick={()=>void load().catch(e=>setError(e.message))}>Retry</button></p>}
    {data&&<><p className="text-sm">Reviewed shortfall: {data.netShortfallHours} hours · Unallocated approved overtime: {data.approvedOvertimeHours} hours</p>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save({userId,month,year,offsetMinutes:Number(hours),hourlyRate:Number(rate),notes:reason})}}>
        <label className="block text-sm">Minutes to offset<input required type="number" min="1" step="1" max={Math.round(Math.min(data.netShortfallHours,data.approvedOvertimeHours)*60)} className="block w-full rounded border p-2" value={hours} onChange={e=>setHours(e.target.value)}/></label>
        <label className="block text-sm">Approved deduction credit per hour (INR)<input required type="number" min="0" max="999999" step="0.01" className="block w-full rounded border p-2" value={rate} onChange={e=>setRate(e.target.value)}/></label>
        <label className="block text-sm">Approval or cancellation reason<textarea required minLength={10} maxLength={2000} className="block w-full rounded border p-2" value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <p className="text-sm">After this allocation: {Math.max(0,Math.round(Number(data.netShortfallHours)*60)-Number(hours||0))} shortfall minutes and {Math.max(0,Math.round(Number(data.approvedOvertimeHours)*60)-Number(hours||0))} unallocated overtime minutes. The allocated portion cannot also be paid as overtime.</p><Button disabled={busy||!data.netShortfallHours||!data.approvedOvertimeHours}>Approve offset</Button>
      </form>
      <ul className="space-y-2 text-sm">{data.adjustments.map((a:any)=><li key={a.id} className="rounded border p-2">{a.offsetMinutes} minutes · INR {a.amount}<p>{a.reason}</p><Button size="sm" variant="outline" disabled={busy||reason.trim().length<10} onClick={()=>void save({id:a.id,reason},'PATCH')}>Cancel unlocked offset</Button></li>)}</ul>
    </>}
  </section>;
}

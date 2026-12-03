'use client';
import * as React from 'react';
import type {previewLeaveRequest} from '@/lib/services/leave.service';
export function LeaveRequestPreview({startDate,endDate,duration,userId,excludeRequestId}:{startDate:string;endDate:string;duration:string;userId?:string;excludeRequestId?:string}){
 const [data,setData]=React.useState<Awaited<ReturnType<typeof previewLeaveRequest>>|null>(null),[error,setError]=React.useState(''),[loading,setLoading]=React.useState(false),[retry,setRetry]=React.useState(0);
 React.useEffect(()=>{setData(null);setError('');if(!startDate||!endDate){setLoading(false);return;}const controller=new AbortController();setLoading(true);const timer=setTimeout(()=>{const params=new URLSearchParams({startDate,endDate,duration,...(userId?{userId}:{}),...(excludeRequestId?{excludeRequestId}:{})});fetch('/api/leave/preview?'+params,{signal:controller.signal,cache:'no-store'}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Could not load leave evidence.');if(!controller.signal.aborted)setData(result.data)}).catch(cause=>{if(!controller.signal.aborted)setError(cause.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)})},250);return()=>{clearTimeout(timer);controller.abort()}},[startDate,endDate,duration,userId,excludeRequestId,retry]);
 if(!startDate||!endDate)return <p className="text-xs text-stone-500">Choose dates to preview duration, recorded allowance and conflicts.</p>;
 return <section aria-label="Leave evidence preview" className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm">
  {loading&&<p role="status">Checking leave dates and recorded policy…</p>}{error&&<p role="alert">{error} <button type="button" className="underline" onClick={()=>setRetry(value=>value+1)}>Retry leave preview</button></p>}
  {data&&<><p><strong>{data.requestedDays} calendar {data.requestedDays===1?'day':'days'} requested</strong> · IST dates</p><p>{data.allowance?`Recorded monthly paid-leave allowance: ${data.allowance.monthlyQuota} days, policy effective ${data.allowance.effectiveDate} (as of the requested start date).`:'Paid-leave allowance: not configured for the requested start date. A founder must review the applicable agreement.'}</p>
   <p>Reference for review only. This does not approve leave, calculate salary or impose an automatic deduction.</p>
   {!data.active&&<p className="text-rose-800">This account is inactive; new leave approval is blocked.</p>}
   {data.conflicts.length>0&&<div className="text-amber-900"><strong>Overlapping requests</strong><ul>{data.conflicts.map(item=><li key={item.id}>{item.startDate} – {item.endDate} · {item.status}</li>)}</ul></div>}
   {data.attendance.length>0&&<p className="text-amber-900">Recorded attendance on {data.attendance.map(item=>item.date).join(', ')}. Full-day approval requires attendance reconciliation.</p>}
   {data.lockedPeriods.length>0&&<p className="text-amber-900">Locked or paid payroll: {data.lockedPeriods.map(item=>`${item.month}/${item.year} (${item.status})`).join(', ')}. Approval/cancellation requires the existing reviewed adjustment workflow.</p>}
   {!data.conflicts.length&&!data.attendance.length&&!data.lockedPeriods.length&&<p>No recorded overlap or locked-period blocker was found. Saving is checked again against current records.</p>}
  </>}
 </section>;
}

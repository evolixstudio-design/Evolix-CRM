"use client";
import * as React from 'react';
import Link from 'next/link';
import {Modal} from '@/components/ui/modal';
import {Button} from '@/components/ui/button';
import {LookupSelect} from '@/components/ui/lookup-select';
import type {QuotationItem} from '@/types/quotation';
export interface RecurringDealFormModalProps {isOpen:boolean;onClose:()=>void;onSuccess:()=>void;clients:{id:string;name:string;companyName?:string|null}[];projects:{id:string;name:string;clientId:string}[]}
export function RecurringDealFormModal({isOpen,onClose,onSuccess}:RecurringDealFormModalProps){
 const [clientId,setClientId]=React.useState(''),[quotationId,setQuotationId]=React.useState(''),[quotes,setQuotes]=React.useState<QuotationItem[]>([]),[page,setPage]=React.useState(1),[pages,setPages]=React.useState(1),[error,setError]=React.useState(''),[busy,setBusy]=React.useState(false),[retry,setRetry]=React.useState(0);
 React.useEffect(()=>{setQuotes([]);if(!isOpen||!clientId)return;const controller=new AbortController();fetch('/api/quotations?status=ACCEPTED&limit=20&page='+page+'&clientId='+encodeURIComponent(clientId),{signal:controller.signal,cache:'no-store'}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Could not load accepted quotations.');setQuotes(result.data.quotations.filter((quote:QuotationItem)=>quote.isRecurring));setPages(result.data.totalPages);setError('')}).catch(error=>{if(!controller.signal.aborted)setError(error.message)});return()=>controller.abort()},[isOpen,clientId,page,retry]);
 return <Modal isOpen={isOpen} onClose={onClose} title="Activate accepted recurring work" description="Use the exact accepted offer for the selected business. No invoice is sent and no payment is recorded."><form className="space-y-4" onSubmit={async event=>{event.preventDefault();setBusy(true);setError('');try{const response=await fetch('/api/recurring',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId,quotationId})});const result=await response.json();if(!response.ok||!result.success)throw Error(result.error?.message||'Could not activate. Retry safely.');onSuccess();onClose()}catch(error){setError(error instanceof Error?error.message:'Could not activate.')}finally{setBusy(false)}}}>
 <LookupSelect kind="clients" label="Client business" value={clientId} onChange={id=>{setClientId(id);setQuotationId('');setPage(1)}} optional={false}/>
 <label className="block text-sm">Accepted recurring quotation<select aria-label="Accepted recurring quotation" required className="mt-1 block w-full rounded border p-2" value={quotationId} onChange={event=>setQuotationId(event.target.value)}><option value="">Choose an accepted recurring offer</option>{quotes.map(quote=><option key={quote.id} value={quote.id}>{quote.quotationNumber} · revision {quote.revisionNumber} · {quote.currency} {quote.totalAmount}</option>)}</select></label>
 {clientId&&!quotes.length&&<p className="text-sm">No eligible recurring offer on this page. Review the business’s recurring request and record acceptance first.</p>}
 {pages>1&&<div className="flex gap-2"><Button type="button" variant="outline" disabled={page<=1} onClick={()=>setPage(value=>value-1)}>Previous offers</Button><span>Page {page} of {pages}</span><Button type="button" variant="outline" disabled={page>=pages} onClick={()=>setPage(value=>value+1)}>More offers</Button></div>}
 {quotationId&&<Link className="block text-sm underline" href={'/quotations?quotationId='+quotationId}>Review this saved quotation and its agreed cadence</Link>}
 <p className="rounded border bg-amber-50 p-3 text-sm">The server uses the accepted quotation’s price, currency, duration and billing frequency. Retries reuse its linked contract. Due periods prepare invoice drafts; payment requires a separate confirmed receipt.</p>
 {error&&<p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={()=>setRetry(value=>value+1)}>Reload eligible offers</button></p>}<Button disabled={busy||!quotationId||!clientId}>{busy?'Activating…':'Activate this accepted offer'}</Button>
 </form></Modal>;
}

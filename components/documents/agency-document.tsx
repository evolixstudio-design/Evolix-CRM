'use client';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import Image from 'next/image';
import {Button} from '@/components/ui/button';
import {useDialogFocus} from '@/components/ui/use-dialog-focus';
import type {QuotationItem} from '@/types/quotation';
import type {InvoiceItem} from '@/types/invoice';
import type {CommercialDocument} from '@/types/commercial-document';
import './commercial-document.css';

export function AgencyDocument({document:record,kind,onClose}:{document:QuotationItem|InvoiceItem;kind:'quotation'|'invoice';onClose:()=>void}){
 const [mounted,setMounted]=useState(false),[data,setData]=useState<CommercialDocument|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>setMounted(true),[]);
 const dialog=useDialogFocus(mounted,onClose);
 useEffect(()=>{
  const controller=new AbortController();setData(null);setError('');
  fetch(`/api/documents/${kind}/${record.id}`,{signal:controller.signal,cache:'no-store'}).then(async response=>{
   const result=await response.json();if(!response.ok||!result.success)throw new Error(result.error?.message||'Could not load saved document. Retry.');
   if(!controller.signal.aborted)setData(result.data);
  }).catch(reason=>{if(!controller.signal.aborted)setError(reason instanceof Error?reason.message:'Connection failed. Retry.');});
  return()=>controller.abort();
 },[record.id,kind,retry]);
 if(!mounted)return null;
 return createPortal(<div id="agency-document-portal" className="fixed inset-0 z-[80] overflow-y-auto bg-stone-950/60 p-3 sm:p-6"><div ref={dialog} role="dialog" aria-modal="true" aria-label={`${kind==='invoice'?'Invoice':'Quotation'} preview`} tabIndex={-1} className="mx-auto max-w-4xl outline-none">
 <div className="no-print sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 shadow"><div><p className="text-sm font-semibold">Saved {kind} preview</p><p className="text-xs text-stone-500">Printing creates a copy. It does not issue, send or record a payment.</p></div><div className="flex gap-2"><Button size="sm" disabled={!data||data.warnings.length>0} onClick={()=>window.print()}>Print / Save PDF</Button><Button size="sm" variant="outline" onClick={onClose}>Close preview</Button></div></div>
 {error?<div role="alert" className="no-print rounded-xl bg-white p-6"><p>{error}</p><Button onClick={()=>setRetry(x=>x+1)}>Retry document</Button></div>:!data?<p role="status" className="no-print rounded-xl bg-white p-6">Loading saved scope and receipt evidence…</p>:<CommercialDocumentSheet data={data}/>}
 </div></div>,window.document.body);
}

export function CommercialDocumentSheet({data}:{data:CommercialDocument}){
 const quote=data.kind==='quotation',heading=quote?'Quotation':'Invoice';
 const money=(value:string)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:data.currency,minimumFractionDigits:2}).format(Number(value));
 const day=(value:string|null)=>value?new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(value)):'Not set';
 const label=data.draft?'DRAFT · NOT ISSUED':data.status==='SENT'?(quote?'PUBLISHED':'ISSUED'):data.status==='CONVERTED'?'ACCEPTED · PROJECT LINKED':data.status.replaceAll('_',' ');
 return <article className="commercial-document agency-document-sheet" aria-label={`${heading} ${data.number}`}>
 <div className="commercial-brand-row"><div className="commercial-brand"><Image unoptimized src="/logo.jpg" alt="Evolix logo" width={42} height={48}/><div><strong>{data.seller?.name||'Seller not configured'}</strong>{data.seller?.tagline&&<p>{data.seller.tagline}</p>}</div></div><span className="commercial-badge">{data.testOnly?'TEST / ':''}{label}</span></div>
 {data.warnings.length>0&&<div role="alert" className="commercial-warning"><strong>Review required before printing</strong><ul>{data.warnings.map(w=><li key={w}>{w}</li>)}</ul></div>}
 <div className="commercial-heading"><div><h1>{heading}</h1><p>{data.title}</p></div><dl className="commercial-identifiers"><div><dt>{quote?'Quotation':'Invoice no.'}</dt><dd>{data.number}</dd></div><div><dt>{quote?'Revision':'Quote reference'}</dt><dd>{quote?String(data.revision).padStart(2,'0'):data.quoteReference||'No linked quotation'}</dd></div><div><dt>{data.draft?'Draft date':quote?'Published on':'Issued on'}</dt><dd>{day(data.datedAt)}</dd></div><div><dt>{quote?'Valid until':'Payment due'}</dt><dd>{day(quote?data.validUntil:data.dueDate)}</dd></div></dl></div>
 <div className="commercial-parties"><section><h2>{quote?'Prepared for':'Bill to'}</h2><strong>{data.recipient.companyName||data.recipient.name}</strong>{data.recipient.companyName&&data.recipient.companyName.trim().toLowerCase()!==data.recipient.name.trim().toLowerCase()&&<p>{data.recipient.name}</p>}{data.recipient.email&&<p>{data.recipient.email}</p>}{data.recipient.phone&&<p>{data.recipient.phone}</p>}</section><section><h2>{quote?'Prepared by':'Issued by'}</h2><strong>{data.seller?.legalName||'Seller not configured'}</strong>{data.seller?.address&&<p>{data.seller.address}</p>}{data.seller?.location&&<p>{data.seller.location}</p>}{data.seller?.email&&<p>{data.seller.email}</p>}{data.seller?.gstin&&<p>GSTIN: {data.seller.gstin}</p>}</section></div>
 <div className="commercial-section-title"><h2>{quote?'Scope and pricing':'Billed items'}</h2><p>All amounts in {data.currency}</p></div>
 <table className="commercial-document-lines"><thead><tr><th scope="col">{quote?'Deliverable':'Description'}</th><th scope="col">Qty</th><th scope="col">Unit rate</th><th scope="col">Amount</th></tr></thead><tbody>{data.items.map((item,i)=><tr key={i}><td>{item.description}</td><td>{item.quantity}</td><td>{money(item.unitRate)}</td><td>{money(item.amount)}</td></tr>)}</tbody></table>
 <div className="commercial-bottom"><section className="commercial-terms"><h2>{quote?'Delivery and terms':'Payment instructions'}</h2>{!quote&&<p>Use reference {data.number} when making payment.</p>}{data.paymentInstructions&&<p>{data.paymentInstructions}</p>}<p>{data.terms||(quote?'No additional terms recorded for this revision.':'No additional payment terms recorded.')}</p>{data.acceptedAt&&<p>Revision {data.revision} accepted on {day(data.acceptedAt)}.</p>}</section><dl className="commercial-totals"><div><dt>Subtotal</dt><dd>{money(data.subtotal)}</dd></div>{Number(data.discount)>0&&<div><dt>Discount</dt><dd>−{money(data.discount)}</dd></div>}{Number(data.taxAmount)>0&&<div><dt>Tax{Number(data.taxRate)>0?` (${data.taxRate}%)`:''}</dt><dd>{money(data.taxAmount)}</dd></div>}{!quote&&<><div><dt>Invoice total</dt><dd>{money(data.total)}</dd></div><div><dt>Less payment recorded</dt><dd>−{money(data.received)}</dd></div></>}<div className="commercial-total"><dt>{quote?'Quoted total':data.draft?'Draft balance':'Balance due'}</dt><dd>{money(quote?data.total:data.balance)}</dd></div><p>{quote?'This quotation is not an invoice.':data.draft?'Draft total is excluded from issued receivables.':`Due ${day(data.dueDate)} · receipts recorded below.`}</p></dl></div>
 {data.sections.map(section=><section className="commercial-scope" key={section.title}><h2>{section.title}</h2><p>{section.text}</p></section>)}
 {!quote&&data.receipts.length>0&&<section className="commercial-scope"><h2>Payments recorded</h2><ul>{data.receipts.map(r=><li key={r.id}>{day(r.datedAt)} · {r.reference||r.id} · {money(r.amount)}</li>)}</ul></section>}
 <div className="commercial-callout"><strong>{quote?'Approval':'Questions'}</strong><p>{quote?`Acceptance applies to ${data.number}, revision ${data.revision}. Please quote this reference when confirming acceptance.`:`Quote ${data.number} when contacting the studio about this bill.`}</p></div>
 <footer className="commercial-footer"><strong>{data.seller?.name||'Seller not configured'} / CLIENT DOCUMENT</strong><span>{data.testOnly?'Fictional test record · Not for issue':data.draft?'DRAFT · NOT ISSUED':data.seller?.website||data.seller?.email||'Client document'}</span></footer>
 </article>;
}

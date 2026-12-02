'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useDialogFocus } from '@/components/ui/use-dialog-focus';
import type { QuotationItem } from '@/types/quotation';
import type { InvoiceItem } from '@/types/invoice';
export function AgencyDocument({ document: doc, kind, onClose }: {
    document: QuotationItem | InvoiceItem;
    kind: 'quotation' | 'invoice';
    onClose: () => void;
}) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    const dialog = useDialogFocus(mounted, onClose);
    const quotation = kind === 'quotation' ? doc as QuotationItem : null, invoice = kind === 'invoice' ? doc as InvoiceItem : null;
    const recipient = quotation ? { name: quotation.contactName, companyName: quotation.companyName, email: quotation.email, phone: quotation.phone } : invoice!.client;
    const number = quotation?.quotationNumber || invoice!.invoiceNumber;
    const date = quotation?.createdAt || invoice!.issueDate;
    const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: doc.currency || 'INR', minimumFractionDigits: 2 }).format(Number(value));
    const day = (value: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value));
    let meta: Record<string, unknown> = {};
    try {
        if (quotation?.notes?.trim().startsWith('{'))
            meta = JSON.parse(quotation.notes);
    }
    catch { }
    const text = (key: string) => typeof meta[key] === 'string' ? meta[key] as string : '';
    if (!mounted)
        return null;
    return createPortal(<div id="agency-document-portal" className="fixed inset-0 z-[80] overflow-y-auto bg-stone-950/60 p-3 sm:p-6">
  <div ref={dialog} role="dialog" aria-modal="true" aria-label={`${kind === 'invoice' ? 'Invoice' : 'Quotation'} preview`} tabIndex={-1} className="mx-auto max-w-4xl outline-none">
   <div className="no-print sticky top-0 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 shadow"><div><p className="text-sm font-semibold">{kind === 'invoice' ? 'Invoice' : 'Quotation'} · {number}</p><p className="text-xs text-stone-500">A4 document · saved values</p></div><div className="flex gap-2"><Button size="sm" onClick={() => window.print()}>Print / Save PDF</Button><Button size="sm" variant="outline" onClick={onClose}>Close preview</Button></div></div>
   <article className="agency-document-sheet bg-white p-6 text-stone-900 shadow-xl sm:p-12">
    <div className="flex flex-wrap justify-between gap-6 border-b-2 border-[#c2410c] pb-7"><div><p className="text-xl font-bold tracking-[0.16em]">EVOLIX STUDIO</p><p className="mt-2 text-sm text-stone-500">evolix-studio.in</p></div><div className="text-right"><h1 className="text-3xl font-semibold tracking-tight">{kind === 'invoice' ? 'Invoice' : 'Quotation'}</h1><p className="mt-2 text-sm">{number}</p><p className="mt-1 text-xs uppercase tracking-wider text-stone-500">{doc.status.replaceAll('_', ' ')}</p></div></div>
    <div className="my-8 grid grid-cols-2 gap-6 text-sm"><div><h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500">{invoice ? 'Bill to' : 'Prepared for'}</h2><p className="font-semibold">{recipient.name}</p>{recipient.companyName && <p>{recipient.companyName}</p>}{recipient.email && <p className="mt-1 break-all text-stone-600">{recipient.email}</p>}{recipient.phone && <p className="text-stone-600">{recipient.phone}</p>}</div><dl className="space-y-2 text-right"><div><dt className="inline text-stone-500">Issued </dt><dd className="inline">{day(date)}</dd></div>{(quotation?.validUntil || invoice?.dueDate) && <div><dt className="inline text-stone-500">{quotation ? 'Valid until ' : 'Due '}</dt><dd className="inline">{day((quotation?.validUntil || invoice?.dueDate)!)}</dd></div>}{invoice?.project && <div><dt className="text-stone-500">Project</dt><dd>{invoice.project.name}</dd></div>}</dl></div>
    {quotation && (text('serviceTitle') || text('packageName') || text('deliverablesSummary')) && <section className="mb-6 rounded-lg bg-[#faf8f5] p-4"><h2 className="font-semibold">{text('serviceTitle') || text('packageName') || 'Scope of work'}</h2>{text('deliverablesSummary') && <p className="mt-2 whitespace-pre-wrap text-sm text-stone-600">{text('deliverablesSummary')}</p>}<div className="mt-3 flex flex-wrap gap-4 text-xs text-stone-500">{text('estimatedTimeline') && <span>Timeline: {text('estimatedTimeline')}</span>}{text('revisions') && <span>Revisions: {text('revisions')}</span>}</div></section>}
    <table className="w-full border-collapse text-sm"><thead><tr className="border-y border-stone-200 bg-[#faf8f5] text-left text-xs text-stone-500"><th className="p-3 font-medium">Description</th><th className="p-3 text-right font-medium">Qty</th><th className="p-3 text-right font-medium">Rate</th><th className="p-3 text-right font-medium">Amount</th></tr></thead><tbody>{doc.items.map((item, index) => <tr key={item.id || index} className="break-inside-avoid border-b border-stone-100"><td className="p-3 whitespace-pre-wrap">{item.description}</td><td className="p-3 text-right">{item.quantity}</td><td className="p-3 text-right whitespace-nowrap">{money(item.unitRate)}</td><td className="p-3 text-right whitespace-nowrap">{money(item.amount ?? item.quantity * item.unitRate)}</td></tr>)}</tbody></table>
    <dl className="ml-auto mt-6 w-full max-w-xs space-y-3 text-sm"><div className="flex justify-between"><dt className="text-stone-500">Subtotal</dt><dd>{money(doc.subtotal)}</dd></div>{doc.discountAmount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{money(doc.discountAmount)}</dd></div>}{doc.taxRate > 0 && <div className="flex justify-between"><dt>Tax rate</dt><dd>{doc.taxRate}%</dd></div>}<div className="flex justify-between border-t-2 border-stone-900 pt-3 text-lg font-semibold"><dt>Total</dt><dd>{money(doc.totalAmount)}</dd></div>{invoice && invoice.outstandingAmount !== undefined && <><div className="flex justify-between"><dt>Received</dt><dd>{money(invoice.receivedAmount || 0)}</dd></div><div className="flex justify-between font-semibold"><dt>Balance due</dt><dd>{money(invoice.outstandingAmount)}</dd></div></>}</dl>
    {doc.terms && <section className="mt-10 border-t border-stone-200 pt-5"><h2 className="text-sm font-semibold">{invoice ? 'Payment terms' : 'Terms & acceptance'}</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-stone-600">{doc.terms}</p></section>}
    {quotation && ['features', 'milestones', 'optionalIntegrations', 'clientRequirements', 'suitableFor', 'termsList', 'importantNotes'].map(key => { const value = meta[key]; if (!value)
        return null; return <section key={key} className="mt-6"><h2 className="text-sm font-semibold">{{ features: 'Included scope', milestones: 'Milestones', optionalIntegrations: 'Optional integrations', clientRequirements: 'Client requirements', suitableFor: 'Suitable for', termsList: 'Additional terms', importantNotes: 'Notes' }[key]}</h2><div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-stone-600">{typeof value === 'string' ? value : Array.isArray(value) ? value.map((v, index) => <p key={index}>{typeof v === 'string' ? v : typeof v === 'object' && v ? Object.entries(v).map(([k, x]) => `${k}: ${String(x)}`).join(' · ') : String(v)}</p>) : null}</div></section>; })}
    <footer className="mt-12 border-t border-stone-200 pt-4 text-xs text-stone-500">EVOLIX STUDIO · {kind === 'invoice' ? 'Payment status reflects recorded receipts.' : 'Acceptance applies to this saved quotation version.'}</footer>
   </article>
  </div>
 </div>, window.document.body);
}

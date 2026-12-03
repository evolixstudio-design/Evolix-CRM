"use client";

import * as React from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { QuotationItem, QuotationStatus } from "@/types/quotation";
import { formatDate } from "@/lib/utils";
import { FileText, Building, Mail, Phone, Calendar, ArrowRight, Printer, Eye } from "lucide-react";
import { QuotationDocumentPreview } from "./quotation-document-preview";
import { LookupSelect } from '@/components/ui/lookup-select';
import { ProjectServiceType } from '@prisma/client';
import {ClientLinksHistory} from '@/components/clients/client-links-history';
export type ConversionOptions = { clientId?: string; serviceType?: ProjectServiceType; advancePercent?: number };

export interface QuotationDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  quotation: QuotationItem | null;
  onStatusChange: (id: string, newStatus: QuotationStatus) => Promise<void>;
  onConvertToProject?: (id: string, options?: ConversionOptions) => Promise<void>;
  onLinkClient?: (id: string, clientId: string) => Promise<void>;
  onRevision?: (quotation:QuotationItem)=>void;
  isLoading?: boolean;
}

export function QuotationDetailsModal({
  isOpen,
  onClose,
  quotation,
  onStatusChange,
  onConvertToProject,
  onLinkClient,
  onRevision,
  isLoading = false,
}: QuotationDetailsModalProps) {
  const [isPreviewOpen, setIsPreviewOpen] = React.useState(false);
  const [clientId, setClientId] = React.useState("");
  const [serviceType, setServiceType] = React.useState<ProjectServiceType>('OTHER');
  const [advancePercent, setAdvancePercent] = React.useState(50);
  const [clientError, setClientError] = React.useState<string | null>(null);
  const [isLinking, setIsLinking] = React.useState(false);
  const [conversionReview,setConversionReview]=React.useState(false);
  const [privateLink,setPrivateLink]=React.useState('');
  React.useEffect(() => { setClientId(quotation?.clientId || ""); setServiceType('OTHER'); setAdvancePercent(50); setClientError(null);setPrivateLink(''); }, [quotation?.id, quotation?.clientId]);


  if (!quotation) return null;

  const handleStatusSelect = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newStatus = e.target.value as QuotationStatus;
    await onStatusChange(quotation.id, newStatus);
  };

  const getStatusBadge = (status: QuotationStatus) => {
    switch (status) {
      case QuotationStatus.DRAFT:
        return <Badge variant="secondary">DRAFT</Badge>;
      case QuotationStatus.SENT:
        return <Badge variant="info">PUBLISHED</Badge>;
      case QuotationStatus.VIEWED:
        return <Badge variant="warning">VIEWED</Badge>;
      case QuotationStatus.ACCEPTED:
        return <Badge variant="success">ACCEPTED</Badge>;
      case QuotationStatus.REJECTED:
        return <Badge variant="destructive">REJECTED</Badge>;
      case QuotationStatus.EXPIRED:
        return <Badge variant="outline">EXPIRED</Badge>;
      case QuotationStatus.CONVERTED:
        return <Badge variant="success" className="bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300">CONVERTED</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen && !isPreviewOpen}
        onClose={onClose}
        title={`Quotation #${quotation.quotationNumber}`}
        className="max-w-4xl"
      >
        <div className="space-y-6 text-slate-800 dark:text-slate-200">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-semibold">Revision {quotation.revisionNumber} · {quotation.quotationNumber}</p><p>Valid until: {quotation.validUntil?formatDate(quotation.validUntil):'Not set'}</p>{quotation.acceptedAt&&<p>Accepted: {formatDate(quotation.acceptedAt)}. Conversion uses this saved revision.</p>}<p className="mt-1 text-xs text-stone-600">Creating a private link does not send it. Status records and provider delivery are separate.</p></div>
          {/* Header & Status Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 gap-3">
            <div className="flex items-center space-x-3">
              <div className="h-10 w-10 rounded-lg bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 flex items-center justify-center font-bold">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white">{quotation.quotationNumber}</h3>
                  {getStatusBadge(quotation.status)}
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Created by {quotation.createdBy.name} &bull; {formatDate(quotation.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsPreviewOpen(true)}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                <Printer className="h-4 w-4 mr-1.5" />
                View & Print Proposal
              </Button>

              <div className="w-36">
                <Select
                  value={quotation.status}
                  aria-label="Quotation status"
                  disabled={quotation.status === QuotationStatus.CONVERTED}
                  onChange={handleStatusSelect}
                  options={[
                    { label: "Draft", value: QuotationStatus.DRAFT },
                    { label: "Published (not emailed)", value: QuotationStatus.SENT },
                    { label: "Viewed", value: QuotationStatus.VIEWED },
                    { label: "Accepted", value: QuotationStatus.ACCEPTED },
                    { label: "Rejected", value: QuotationStatus.REJECTED },
                    { label: "Expired", value: QuotationStatus.EXPIRED },
                    ...(quotation.status === QuotationStatus.CONVERTED ? [{ label: "Converted", value: QuotationStatus.CONVERTED }] : []),
                  ]}
                />
              </div>

              {/* Convert to Project Action Button for ACCEPTED quotations */}
              {quotation.status === QuotationStatus.ACCEPTED && onConvertToProject && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setConversionReview(true)}
                  disabled={isLoading || isLinking || !Number.isFinite(advancePercent) || advancePercent<0 || advancePercent>100}
                  className="bg-purple-600 hover:bg-purple-700 text-white font-bold"
                >
                  <ArrowRight className="h-4 w-4 mr-1.5" />
                  Review conversion
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {onRevision&&<Button size="sm" variant="outline" onClick={()=>onRevision(quotation)}>Create revised quotation</Button>}
            {['SENT','VIEWED'].includes(quotation.status)&&<Button size="sm" variant="outline" disabled={isLinking} onClick={async()=>{if(!window.confirm('Create a private review link for '+quotation.quotationNumber+' · revision '+quotation.revisionNumber+' for '+(quotation.companyName||quotation.contactName)+'? Review the document first. This does not send it.'))return;setIsLinking(true);setClientError(null);try{const r=await fetch('/api/client-links',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'QUOTATION_ACCEPTANCE',quotationId:quotation.id})});const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not create link.');setPrivateLink(`${location.origin}/client-action/${j.data.token}`)}catch(e){setClientError(e instanceof Error?e.message:'Could not create link.')}finally{setIsLinking(false)}}}>Create client acceptance link</Button>}
          </div>
          {privateLink&&<label className="block text-sm">Private acceptance link (7 days)<input readOnly className="w-full rounded border p-2" value={privateLink} onFocus={e=>e.target.select()}/></label>}
          <ClientLinksHistory quotationId={quotation.id}/>
          {clientError&&<p role="alert" className="text-sm text-red-700">{clientError}</p>}
          {quotation.recurringContractId?<Link href={`/recurring?contractId=${quotation.recurringContractId}`} className="text-sm underline">Open recurring contract</Link>:quotation.convertedProjectId ? (
            <Link href={`/projects?projectId=${quotation.convertedProjectId}`} className="inline-flex rounded-lg bg-purple-50 px-4 py-2 text-sm font-semibold text-purple-800 underline">Open converted project</Link>
          ) : quotation.status === QuotationStatus.CONVERTED ? (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">This legacy quotation is marked converted without a linked project. Review its history before creating another project.</p>
          ) : !quotation.isRecurring && onLinkClient && (
            <section className="space-y-3 rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-semibold">{quotation.isRecurring?"Recurring service activation":"Project setup"}</h3>
              <p className="text-xs text-slate-600">Select an existing business, or leave it empty to create one from this quotation. Conversion creates a planning project, onboarding checklist, service tasks and an advance invoice draft.</p>
              <LookupSelect kind="clients" label="Existing business (optional)" value={clientId} initialLabel={quotation.client?.name} onChange={setClientId} />
              {!quotation.isRecurring&&<Select aria-label="Delivery service" value={serviceType} onChange={event=>setServiceType(event.target.value as ProjectServiceType)} options={Object.values(ProjectServiceType).map(value=>({value,label:value.replaceAll('_',' ')}))} />}
              {!quotation.isRecurring&&<Input label="Required advance (%)" type="number" min={0} max={100} value={advancePercent} onChange={event=>setAdvancePercent(Number(event.target.value))} />}
              {clientError && <p role="alert" className="text-sm text-rose-700">{clientError}</p>}
              <Button size="sm" disabled={!clientId || isLinking || clientId === quotation.clientId} onClick={async () => {
                setIsLinking(true);
                try { await onLinkClient(quotation.id, clientId); } finally { setIsLinking(false); }
              }}>{isLinking ? "Linking…" : "Link CRM client"}</Button>
            </section>
          )}

          {quotation.isRecurring&&!quotation.recurringContractId&&<p className="rounded border p-3 text-sm">Activation uses the accepted monthly amount, billing frequency and duration. The existing business is retained; no separate project is created.</p>}
          {/* Contact Info Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                Recipient Contact
              </span>
              <h4 className="font-bold text-base text-slate-900 dark:text-white">{quotation.contactName}</h4>
              {quotation.companyName && (
                <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center mt-1">
                  <Building className="h-3.5 w-3.5 mr-1 text-slate-400" />
                  {quotation.companyName}
                </p>
              )}
            </div>

            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
              {quotation.email && (
                <p className="flex items-center">
                  <Mail className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
                  {quotation.email}
                </p>
              )}
              {quotation.phone && (
                <p className="flex items-center">
                  <Phone className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
                  {quotation.phone}
                </p>
              )}
              {quotation.validUntil && (
                <p className="flex items-center font-medium text-amber-700 dark:text-amber-400 mt-1">
                  <Calendar className="h-3.5 w-3.5 mr-1.5 text-amber-600" />
                  Valid Until: {formatDate(quotation.validUntil)}
                </p>
              )}
            </div>
          </div>

          {/* Line Items Breakdown Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Deliverables & Itemized Breakdown
            </h4>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="p-3">Deliverable</th>
                    <th className="p-3 text-center">Qty</th>
                    <th className="p-3 text-right">Rate ({quotation.currency})</th>
                    <th className="p-3 text-right">Amount ({quotation.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {quotation.items.map((it, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                      <td className="p-3 font-medium text-slate-900 dark:text-white">{it.description}</td>
                      <td className="p-3 text-center font-semibold">{it.quantity}</td>
                      <td className="p-3 text-right font-medium">
                        {it.unitRate > 0 ? `₹${it.unitRate.toLocaleString("en-IN")}` : "Included"}
                      </td>
                      <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                        {it.unitRate > 0 ? `₹${((it.quantity || 1) * (it.unitRate || 0)).toLocaleString("en-IN")}` : "Included"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Calculation Box (NO GST) */}
          <div className="flex justify-end">
            <div className="w-72 bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between font-medium text-slate-600 dark:text-slate-400">
                <span>Subtotal (Professional Fees):</span>
                <span>{quotation.currency} {quotation.subtotal.toLocaleString("en-IN")}</span>
              </div>
              {quotation.discountAmount > 0 && (
                <div className="flex justify-between font-medium text-rose-600">
                  <span>Discount:</span>
                  <span>- {quotation.currency} {quotation.discountAmount.toLocaleString("en-IN")}</span>
                </div>
              )}

              <div className="flex justify-between font-black text-sm text-slate-900 dark:text-white border-t border-amber-500 pt-2">
                <span>Total amount ({quotation.currency}):</span>
                <span className="text-amber-600 dark:text-amber-400">{quotation.currency} {quotation.totalAmount.toLocaleString("en-IN")}</span>
              </div>
              <div className="text-[10px] text-slate-400 text-right">Tax basis: {quotation.taxRate}% on the saved discounted subtotal</div>
            </div>
          </div>

          {/* Terms & Notes */}
          {quotation.terms && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
              <span className="font-bold text-slate-700 dark:text-slate-300 block">Terms & Conditions</span>
              <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap">{quotation.terms}</p>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsPreviewOpen(true)}
            >
              <Eye className="h-4 w-4 mr-1.5" />
              Full Page View
            </Button>

            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={conversionReview} onClose={()=>setConversionReview(false)} title="Confirm accepted work" description={quotation.quotationNumber+' · revision '+quotation.revisionNumber}><div className="space-y-3 text-sm"><p>Recipient: {quotation.companyName||quotation.contactName}. {quotation.clientId?'Retain the linked business.':clientId?'Use the selected business.':'Create a new business from this accepted quotation.'}</p><p>Creates or reuses one planning project, project onboarding checklist, service phases/tasks and an advance invoice draft. Service: {serviceType.replaceAll('_',' ')}. Advance: {advancePercent}% of {quotation.currency} {quotation.totalAmount.toLocaleString('en-IN')}.</p><p>No document is sent and no payment is recorded. Delivery remains blocked until readiness is satisfied.</p><Button disabled={isLoading} onClick={()=>{onConvertToProject?.(quotation.id,{clientId:clientId||undefined,serviceType,advancePercent});setConversionReview(false)}}>Confirm conversion</Button></div></Modal>
      {/* Full Document Printable Preview Modal */}
      {isPreviewOpen && (
        <QuotationDocumentPreview
          quotation={quotation}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}
    </>
  );
}

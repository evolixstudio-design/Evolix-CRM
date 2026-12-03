"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useRecordLink} from '@/components/ui/use-record-link';
import Link from "next/link";
import {
  FileText,
  Plus,
  Search,
  RefreshCw,
  Building,
  ArrowRight,
  Eye,
  Trash2,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
const QuotationFormModal = nextDynamic(() => import("@/components/quotations/quotation-form-modal").then(module => module.QuotationFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const QuotationDetailsModal = nextDynamic(() => import("@/components/quotations/quotation-details-modal").then(module => module.QuotationDetailsModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const QuotationDocumentPreview=nextDynamic(()=>import('@/components/quotations/quotation-document-preview').then(m=>m.QuotationDocumentPreview));
import { QuotationItem, QuotationStatus } from "@/types/quotation";
import { formatDate } from "@/lib/utils";

export default function QuotationsPage() {
  const linkedRecord=useRecordLink('quotationId');
  React.useEffect(()=>{const id=linkedRecord.id;if(!id){setIsDetailsOpen(false);return;}const c=new AbortController();fetch('/api/quotations/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open quotation.');setSelectedQuotation(j.data);setIsDetailsOpen(true)}).catch(e=>{if(!c.signal.aborted)setErrorMsg(e.message)});return()=>c.abort()},[linkedRecord.id]);
  const [quotations, setQuotations] = React.useState<QuotationItem[]>([]);
  const [leads, setLeads] = React.useState<any[]>([]);
  const [convertedProject, setConvertedProject] = React.useState<{ id: string; name: string; recurring?:boolean } | null>(null);
  const [convertingId, setConvertingId] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Filters & Search
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("");
  const [view,setView]=React.useState('');
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);

  // Modals
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [revisionOf,setRevisionOf]=React.useState<string|null>(null);
  const [selectedQuotation, setSelectedQuotation] = React.useState<QuotationItem | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [isPreviewDocOpen, setIsPreviewDocOpen] = React.useState(false);

  const fetchQuotations = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "10");
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);
      if (view) params.set('view',view);

      const res = await fetch(`/api/quotations?${params.toString()}`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message || "Failed to fetch quotations.");
        setIsLoading(false);
        return;
      }

      setQuotations(json.data.quotations || []);
      setTotalPages(json.data.totalPages || 1);
      setTotalCount(json.data.total || 0);
    } catch {
      setErrorMsg("Network error fetching quotations.");
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter,view]);

  const fetchLeads = async () => {
    try {
      const res = await fetch("/api/leads?limit=100");
      const json = await res.json();
      if (res.ok && json.success) {
        setLeads(json.data.leads || []);
      }
    } catch (e) {
      console.error("Failed to load leads for quotation modal", e);
    }
  };

  React.useEffect(() => {
    fetchQuotations();
  }, [fetchQuotations]);

  React.useEffect(() => {
    if(isFormOpen)fetchLeads();
  }, [isFormOpen]);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const previewId = params.get("previewId");
      if (previewId) {
        const found = quotations.find((q) => q.id === previewId || q.quotationNumber === previewId);
        if (found) {
          setSelectedQuotation(found);
          setIsPreviewDocOpen(true);
        } else {
          fetch(`/api/quotations/${previewId}`)
            .then((r) => r.json())
            .then((data) => {
              if (data.success && data.data) {
                setSelectedQuotation(data.data);
                setIsPreviewDocOpen(true);
              }
            })
            .catch(() => {});
        }
      }
    }
  }, [quotations]);

  const handleCreateQuotation = async (formData: any) => {
    try {
      const res = await fetch(revisionOf?`/api/quotations/${revisionOf}/revisions`:"/api/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Create Failed", message: json.error?.message || "Failed to create quotation." });
        return;
      }

      setToast({ type: "success", title: "Quotation Created", message: `Quotation #${json.data.quotationNumber} generated successfully.` });
      setIsFormOpen(false);
      setRevisionOf(null);
      fetchQuotations();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error creating quotation." });
    }
  };

  const handleStatusChange = async (id: string, newStatus: QuotationStatus) => {
    try {
      const res = await fetch(`/api/quotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();

      if (res.ok && json.success) {
        setToast({ type: "success", title: "Status Updated", message: `Quotation status updated to ${newStatus}` });
        fetchQuotations();
        if (selectedQuotation?.id === id) {
          setSelectedQuotation(json.data);
        }
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to update quotation status." });
    }
  };

  const handleLinkClient = async (id: string, clientId: string) => {
    try {
      const response = await fetch(`/api/quotations/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error?.message || "Could not link CRM client.");
      setSelectedQuotation(result.data);
      await fetchQuotations();
      setToast({ type: "success", title: "Client linked", message: "The quotation is linked to the selected CRM client." });
    } catch (error) {
      setToast({ type: "error", title: "Client link failed", message: error instanceof Error ? error.message : "Could not link CRM client." });
    }
  };

  const handleConvertToProject = async (id: string, options?: import('@/components/quotations/quotation-details-modal').ConversionOptions) => {
    if (convertingId) return;
    setConvertingId(id);
    try {
      const res = await fetch(`/api/quotations/${id}/convert`, { method: "POST", headers:{'Content-Type':'application/json'}, body:JSON.stringify(options||{}) });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Conversion Failed", message: json.error?.message || "Failed to create the project." });
        return;
      }

      setToast({
        type: "success",
        title: "Quotation Converted",
        message: json.data.contractId?`Recurring service ${json.data.projectName} is active.`:`Project ${json.data.projectName} is ready in Planning.`,
      });
      setConvertedProject({ id: json.data.contractId||json.data.projectId, name: json.data.projectName, recurring:Boolean(json.data.contractId) });
      setIsDetailsOpen(false);
      fetchQuotations();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error converting quotation." });
    } finally {
      setConvertingId(null);
    }
  };

  const handleDeleteQuotation = async (id: string) => {
    if (!confirm("Archive this quotation into Archive Vault (zero deletion)?")) return;
    try {
      const res = await fetch(`/api/quotations/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (res.ok && json.success) {
        setToast({ type: "success", title: "Quotation Archived", message: "Quotation moved to Archive Vault cleanly." });
        fetchQuotations();
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to archive quotation." });
    }
  };

  // Metrics
  const acceptedQuotationsVal = quotations
    .filter((q) => q.currency==='INR'&&(q.status === QuotationStatus.ACCEPTED || q.status === QuotationStatus.CONVERTED))
    .reduce((acc, q) => acc + q.totalAmount, 0);

  const draftCount = quotations.filter((q) => q.status === QuotationStatus.DRAFT).length;
  const sentCount = quotations.filter((q) => q.status === QuotationStatus.SENT || q.status === QuotationStatus.VIEWED).length;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <Toast
          type={toast.type}
          title={toast.title}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <FileText className="h-6 w-6 text-[#c2410c]" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Quotations & Proposals</h1>
          </div>
          <p className="text-xs text-stone-500 mt-1 font-medium">
            Review saved revisions, client replies and expiry before accepting or creating linked work.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button variant="outline" size="sm" onClick={fetchQuotations} className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]">
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedQuotation(null);
              setRevisionOf(null);
              setIsFormOpen(true);
            }}
            className="rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            New Quotation
          </Button>
        </div>
      </div>

      {/* Stat Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#ede8df] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-stone-400 uppercase tracking-wider block">Total Quotations</span>
          <span className="text-2xl font-black text-stone-900 block">{totalCount}</span>
          <span className="text-[11px] text-stone-400 block">Proposals generated</span>
        </div>

        <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider block">Shown accepted value (INR)</span>
          <span className="text-2xl font-black text-emerald-950 block">₹{acceptedQuotationsVal.toLocaleString("en-IN")}</span>
          <span className="text-[11px] text-emerald-700 block">Accepted / converted offers on this page</span>
        </div>

        <div className="p-4 bg-[#fff7ed] border border-[#fed7aa] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-[#c2410c] uppercase tracking-wider block">Shown awaiting reply</span>
          <span className="text-2xl font-black text-stone-900 block">{sentCount}</span>
          <span className="text-[11px] text-[#c2410c] block">Under client evaluation</span>
        </div>

        <div className="p-4 bg-[#faf8f5] border border-[#ede8df] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-stone-500 uppercase tracking-wider block">Shown drafts</span>
          <span className="text-2xl font-black text-stone-900 block">{draftCount}</span>
          <span className="text-[11px] text-stone-500 block">Awaiting review / dispatch</span>
        </div>
      </div>

      <nav aria-label="Quotation views" className="flex flex-wrap gap-2">{[['','All'],['DRAFT','Drafts'],['AWAITING_REPLY','Awaiting reply'],['EXPIRING','Expiring in 7 days']].map(([value,label])=><Button key={value} variant={view===value?'primary':'outline'} size="sm" aria-pressed={view===value} onClick={()=>{setView(value);setStatusFilter('');setPage(1)}}>{label}</Button>)}</nav>
      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-[#ede8df] bg-white shadow-xs">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <Input
            placeholder="Search quotations by number, client, company, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-[#faf8f5] border-[#ede8df] text-xs rounded-xl focus:bg-white"
          />
        </div>

        <div className="w-48">
          <Select
            placeholder="All Statuses"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { label: "Draft", value: QuotationStatus.DRAFT },
              { label: "Published (not emailed)", value: QuotationStatus.SENT },
              { label: "Viewed", value: QuotationStatus.VIEWED },
              { label: "Accepted", value: QuotationStatus.ACCEPTED },
              { label: "Rejected", value: QuotationStatus.REJECTED },
              { label: "Expired", value: QuotationStatus.EXPIRED },
              { label: "Converted", value: QuotationStatus.CONVERTED },
            ]}
            className="h-9 text-xs rounded-xl border-[#ede8df]"
          />
        </div>
      </div>

      {/* Quotations List Table */}
      {isLoading ? (
        <LoadingState label="Loading quotations and commercial proposals..." />
      ) : errorMsg ? (
        <ErrorState title="Failed to Load Quotations" message={errorMsg} onRetry={fetchQuotations} />
      ) : quotations.length === 0 ? (
        <div className="p-12 text-center rounded-3xl border border-[#ede8df] bg-white space-y-3">
          <FileText className="h-10 w-10 text-stone-400 mx-auto" />
          <h3 className="font-bold text-stone-900 text-base">No Quotations Found</h3>
          <p className="text-xs text-stone-500 max-w-sm mx-auto">
            {search || statusFilter
              ? "No quotations match your current search filters."
              : "Generate professional business quotations with service packages, deliverables, and commercial terms."}
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedQuotation(null);
              setIsFormOpen(true);
            }}
            className="rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Create First Quotation
          </Button>
        </div>
      ) : (
        <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#ede8df] bg-[#faf8f5] text-stone-600 font-semibold">
                <th className="p-3.5">Quotation #</th>
                <th className="p-3.5">Client & Company</th>
                <th className="p-3.5">Items</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Total Amount</th>
                <th className="p-3.5">Valid Until</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {quotations.map((q) => (
                <tr key={q.id} className="border-b border-[#ede8df] hover:bg-[#faf8f5] transition-colors">
                  <td className="p-3.5 font-bold text-stone-900">
                    <button
                      onClick={() => {
                        setSelectedQuotation(q);
                        setIsPreviewDocOpen(true);
                      }}
                      className="hover:text-[#c2410c] text-left underline decoration-stone-300 underline-offset-2"
                    >
                      {q.quotationNumber}<span className="block text-xs font-normal text-stone-500">Revision {q.revisionNumber} · Valid {q.validUntil?formatDate(q.validUntil):'not set'}</span>
                    </button>
                  </td>

                  <td className="p-3.5">
                    <div className="font-semibold text-stone-900">{q.contactName}</div>
                    {q.companyName && (
                      <div className="text-[11px] text-stone-500 flex items-center">
                        <Building className="h-3 w-3 mr-1 text-stone-400" />
                        {q.companyName}
                      </div>
                    )}
                  </td>

                  <td className="p-3.5 font-medium text-stone-600">
                    {q.items.length} item{q.items.length !== 1 ? "s" : ""}
                  </td>

                  <td className="p-3.5">
                    <Badge
                      variant={
                        q.status === "ACCEPTED"
                          ? "success"
                          : q.status === "SENT"
                          ? "info"
                          : q.status === "VIEWED"
                          ? "warning"
                          : q.status === "REJECTED"
                          ? "destructive"
                          : "outline"
                      }
                      className="text-[10px]"
                    >
                      {q.status}
                    </Badge>
                  </td>

                  <td className="p-3.5 text-right font-black text-stone-900">
                    {q.currency} {q.totalAmount.toLocaleString("en-IN")}
                  </td>

                  <td className="p-3.5 text-stone-500 font-medium">
                    {q.validUntil ? formatDate(q.validUntil) : "—"}
                  </td>

                  <td className="p-3.5 text-right">
                    <div className="flex items-center justify-end space-x-1">
                      {q.convertedProjectId && <Link href={`/projects?projectId=${q.convertedProjectId}`} className="px-2 text-xs font-semibold text-purple-800 underline">Open project</Link>}
                      {q.status === "ACCEPTED" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => { setSelectedQuotation(q); setIsDetailsOpen(true); }}
                          disabled={Boolean(convertingId)}
                          className="h-7 text-[11px] text-[#c2410c] border-[#fed7aa] bg-[#fff7ed] hover:bg-[#ffedd5] rounded-xl"
                          title="Review project setup and required advance"
                        >
                          <ArrowRight className="h-3 w-3 mr-1" />
                          Create project
                        </Button>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedQuotation(q);
                          setIsPreviewDocOpen(true);
                        }}
                        className="h-7 text-xs text-[#c2410c] hover:text-[#9a3412] hover:bg-[#fff7ed] rounded-xl"
                        title="Print / View Quotation Proposal"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedQuotation(q);
                          setIsPreviewDocOpen(true);
                        }}
                        className="h-7 text-xs text-stone-600 hover:text-stone-900 rounded-xl"
                        title="View & Print Proposal"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteQuotation(q.id)}
                        className="h-7 text-xs text-rose-600 hover:bg-rose-50 rounded-xl"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs">
              <span className="text-stone-500 font-medium">
                Showing Page {page} of {totalPages} ({totalCount} total quotations)
              </span>
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                  className="rounded-xl border-[#ede8df]"
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                  className="rounded-xl border-[#ede8df]"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {convertedProject && <p role="status" className="rounded-lg border border-purple-200 bg-purple-50 p-4 text-sm text-purple-950">{convertedProject.recurring?"Recurring service activated: ":"Project created: "}<Link href={convertedProject.recurring?`/recurring?contractId=${convertedProject.id}`:`/projects?projectId=${convertedProject.id}`} className="font-semibold underline">{convertedProject.name}</Link></p>}

      {/* Form Drawer & Details Modals */}
      {(isFormOpen) && <QuotationFormModal
        isOpen={isFormOpen}
        onClose={() => {setIsFormOpen(false);setRevisionOf(null)}}
        onSubmit={handleCreateQuotation}
        quotation={selectedQuotation}
        leads={leads}
      />}

      {(isDetailsOpen) && <QuotationDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => {setIsDetailsOpen(false);if(linkedRecord.id)linkedRecord.clear()}}
        quotation={selectedQuotation}
        onStatusChange={handleStatusChange}
        onConvertToProject={handleConvertToProject}
        onRevision={q=>{setRevisionOf(q.id);setSelectedQuotation({...q,status:QuotationStatus.DRAFT});setIsDetailsOpen(false);setIsFormOpen(true)}}
        onLinkClient={handleLinkClient}
        isLoading={Boolean(convertingId)}
      />}

      {isPreviewDocOpen && selectedQuotation && (
        <QuotationDocumentPreview
          quotation={selectedQuotation}
          onClose={() => setIsPreviewDocOpen(false)}
        />
      )}
    </div>
  );
}

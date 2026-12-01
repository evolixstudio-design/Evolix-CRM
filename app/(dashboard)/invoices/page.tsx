"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useRecordLink} from '@/components/ui/use-record-link';
import {
  CreditCard,
  Plus,
  RefreshCw,
  Building,
  FolderKanban,
  ShieldAlert,
  Eye,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
const InvoiceFormModal = nextDynamic(() => import("@/components/invoices/invoice-form-modal").then(module => module.InvoiceFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const InvoiceDetailsModal = nextDynamic(() => import("@/components/invoices/invoice-details-modal").then(module => module.InvoiceDetailsModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import { InvoiceItem, InvoiceStatus } from "@/types/invoice";
import { formatDate } from "@/lib/utils";

export default function InvoicesPage() {
  const linkedRecord=useRecordLink('invoiceId');
  React.useEffect(()=>{const id=linkedRecord.id;if(!id){setIsDetailsOpen(false);return;}const c=new AbortController();fetch('/api/invoices/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open invoice.');setSelectedInvoice(j.data);setIsDetailsOpen(true)}).catch(e=>{if(!c.signal.aborted)setErrorMsg(e.message)});return()=>c.abort()},[linkedRecord.id]);
  const [userRole, setUserRole] = React.useState<string>("CO_FOUNDER");
  const [isForbidden, setIsForbidden] = React.useState(false);
  const [invoices, setInvoices] = React.useState<InvoiceItem[]>([]);
  const [projects, setProjects] = React.useState<any[]>([]);
  const [clients, setClients] = React.useState<any[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Filters & Search
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("");
  const [page, setPage] = React.useState(1);
  const [limit, setLimit] = React.useState(50);
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalCount, setTotalCount] = React.useState(0);
  const [stats, setStats] = React.useState<{
    totalCount: number;
    draftCount: number;
    pendingAmount: number;
    paidAmount: number;
  } | null>(null);

  // Modals
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [selectedInvoice, setSelectedInvoice] = React.useState<InvoiceItem | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);

  const fetchContext = React.useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me");
      const meJson = await meRes.json();
      if (meJson.success && meJson.data?.role) {
        setUserRole(meJson.data.role);
        if (meJson.data.role === "INTERN") {
          setIsForbidden(true);
          setIsLoading(false);
          return;
        }
      }

      const clientsRes = await fetch("/api/clients?limit=100");
      const clientsJson = await clientsRes.json();
      if (clientsJson.success && clientsJson.data?.clients) {
        setClients(clientsJson.data.clients);
      }

      const projRes = await fetch("/api/projects?limit=100");
      const projJson = await projRes.json();
      if (projJson.success && projJson.data?.projects) {
        setProjects(projJson.data.projects);
      }
    } catch {
      console.error("Failed loading invoice relations");
    }
  }, []);

  const fetchInvoices = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/invoices?${params.toString()}`);
      if (res.status === 403) {
        setIsForbidden(true);
        setIsLoading(false);
        return;
      }
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message || "Failed to load invoices.");
        setIsLoading(false);
        return;
      }

      setInvoices(json.data.invoices || []);
      setTotalPages(json.data.totalPages || 1);
      setTotalCount(json.data.total || 0);
      if (json.data.stats) {
        setStats(json.data.stats);
      }
    } catch {
      setErrorMsg("Network error fetching invoices.");
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, search, statusFilter]);

  React.useEffect(() => {
    fetchContext();
  }, [fetchContext]);

  React.useEffect(() => {
    if (!isForbidden) {
      fetchInvoices();
    }
  }, [fetchInvoices, isForbidden]);

  const handleCreateInvoice = async (formData: any) => {
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Create Failed", message: json.error?.message || "Failed to create invoice." });
        return;
      }

      setToast({ type: "success", title: "Invoice Created", message: `Invoice #${json.data.invoiceNumber} created successfully.` });
      setIsFormOpen(false);
      fetchInvoices();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error creating invoice." });
    }
  };

  const handleStatusChange = async (id: string, newStatus: InvoiceStatus) => {
    try {
      const res = await fetch(`/api/invoices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();

      if (res.ok && json.success) {
        setToast({ type: "success", title: "Status Updated", message: `Invoice status updated to ${newStatus}` });
        fetchInvoices();
        if (selectedInvoice?.id === id) {
          setSelectedInvoice(json.data);
        }
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to update invoice status." });
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!confirm("Cancel & archive this unpaid invoice into Archive Vault (zero deletion)?")) return;
    try {
      const res = await fetch(`/api/invoices/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (res.ok && json.success) {
        setToast({ type: "success", title: "Invoice Archived", message: "Invoice cancelled and moved to Archive Vault." });
        fetchInvoices();
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to archive invoice." });
    }
  };

  // 403 Forbidden Rejection for Interns
  if (isForbidden) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-8 text-center space-y-4 shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-stone-900">HTTP 403 — Access Forbidden</h2>
            <p className="text-xs text-stone-600 max-w-md mx-auto font-medium">
              Invoice management and financial monetary values are strictly restricted to Co-Founders. Intern accounts are not authorized to access invoice data.
            </p>
          </div>
          <Badge variant="destructive" className="px-3 py-1 text-xs">
            Role: {userRole} (Financial Access Denied)
          </Badge>
        </div>
      </div>
    );
  }

  // Metrics: use server-wide aggregate stats if available, fallback to loaded items
  const paidVal = stats ? stats.paidAmount : invoices.filter((i) => i.status === InvoiceStatus.PAID).reduce((acc, i) => acc + i.totalAmount, 0);
  const pendingVal = stats ? stats.pendingAmount : invoices
    .filter((i) => i.status === InvoiceStatus.SENT || i.status === InvoiceStatus.PARTIALLY_PAID || i.status === InvoiceStatus.OVERDUE)
    .reduce((acc, i) => acc + i.totalAmount, 0);

  const draftCount = stats ? stats.draftCount : invoices.filter((i) => i.status === InvoiceStatus.DRAFT).length;
  const displayTotalCount = stats ? stats.totalCount : totalCount;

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
            <CreditCard className="h-6 w-6 text-[#c2410c]" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Invoice Management</h1>
            <Badge variant="peach" className="text-xs font-semibold">
              Co-Founder Only
            </Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1 font-medium">
            Generate and track client invoices (`INV-2026-XXXX`), linked to Projects & Clients with INR ₹ monetary values.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button variant="outline" size="sm" onClick={fetchInvoices} className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]">
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedInvoice(null);
              setIsFormOpen(true);
            }}
            className="rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Generate Invoice
          </Button>
        </div>
      </div>

      {/* Stat Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-white border border-[#ede8df] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-stone-400 uppercase tracking-wider block">Total Invoices</span>
          <span className="text-2xl font-black text-stone-900 block">{displayTotalCount}</span>
        </div>

        <div className="p-4 bg-[#faf8f5] border border-[#ede8df] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider block">Draft Invoices</span>
          <span className="text-2xl font-black text-stone-900 block">{draftCount}</span>
        </div>

        <div className="p-4 bg-[#fff7ed] border border-[#fed7aa] rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-[#c2410c] uppercase tracking-wider block">Pending Amount (₹)</span>
          <span className="text-2xl font-black text-stone-900 block">
            ₹{pendingVal.toLocaleString("en-IN")}
          </span>
        </div>

        <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-1 shadow-xs">
          <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider block">Paid Amount (₹)</span>
          <span className="text-2xl font-black text-emerald-950 block">
            ₹{paidVal.toLocaleString("en-IN")}
          </span>
        </div>
      </div>

      {/* Toolbar & Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-3 bg-white rounded-2xl border border-[#ede8df] shadow-xs text-xs">
        <div className="inline-flex items-center bg-[#faf8f5] p-1 rounded-xl border border-[#ede8df] space-x-1 overflow-x-auto">
          {[
            { label: "All Statuses", value: "" },
            { label: "Draft", value: InvoiceStatus.DRAFT },
            { label: "Sent", value: InvoiceStatus.SENT },
            { label: "Partially Paid", value: InvoiceStatus.PARTIALLY_PAID },
            { label: "Paid", value: InvoiceStatus.PAID },
            { label: "Overdue", value: InvoiceStatus.OVERDUE },
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => {
                setStatusFilter(tab.value);
                setPage(1);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                statusFilter === tab.value
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-64">
          <Input
            placeholder="Search invoice number, client..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-xs bg-[#faf8f5] border-[#ede8df] rounded-xl focus:bg-white"
          />
        </div>
      </div>

      {/* Invoices List Table */}
      {isLoading ? (
        <LoadingState label="Loading invoices..." />
      ) : errorMsg ? (
        <ErrorState title="Error Loading Invoices" message={errorMsg} onRetry={fetchInvoices} />
      ) : invoices.length === 0 ? (
        <div className="p-12 text-center bg-white border border-[#ede8df] rounded-3xl space-y-3">
          <CreditCard className="h-10 w-10 text-stone-300 mx-auto" />
          <h3 className="text-sm font-bold text-stone-700">No Invoices Found</h3>
          <p className="text-xs text-stone-500 max-w-sm mx-auto">
            Generate client invoices originating from Projects with line items, tax calculations, and payment tracking.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedInvoice(null);
              setIsFormOpen(true);
            }}
            className="rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Generate First Invoice
          </Button>
        </div>
      ) : (
        <div className="border border-[#ede8df] rounded-3xl overflow-hidden bg-white shadow-xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#faf8f5] border-b border-[#ede8df] text-stone-600 font-semibold text-xs">
              <tr>
                <th className="p-3.5">Invoice #</th>
                <th className="p-3.5">Billed Client</th>
                <th className="p-3.5">Project</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Total Amount (₹)</th>
                <th className="p-3.5">Due Date</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b border-[#ede8df] hover:bg-[#faf8f5] transition-colors">
                  <td className="p-3.5 font-bold text-stone-900">
                    <button
                      onClick={() => {
                        setSelectedInvoice(inv);
                        setIsDetailsOpen(true);
                      }}
                      className="hover:text-[#c2410c] text-left underline decoration-stone-300 underline-offset-2"
                    >
                      {inv.invoiceNumber}
                    </button>
                  </td>

                  <td className="p-3.5 font-medium text-stone-900">
                    <div className="flex items-center space-x-1">
                      <Building className="h-3.5 w-3.5 text-stone-400" />
                      <span>{inv.client.name}</span>
                    </div>
                  </td>

                  <td className="p-3.5 text-stone-600">
                    {inv.project ? (
                      <div className="flex items-center space-x-1">
                        <FolderKanban className="h-3.5 w-3.5 text-stone-400" />
                        <span>{inv.project.name}</span>
                      </div>
                    ) : (
                      <span className="text-stone-400 italic">—</span>
                    )}
                  </td>

                  <td className="p-3.5">
                    <Badge
                      variant={
                        inv.status === "PAID"
                          ? "success"
                          : inv.status === "PARTIALLY_PAID"
                          ? "peach"
                          : inv.status === "OVERDUE"
                          ? "destructive"
                          : "default"
                      }
                      className="text-[10px]"
                    >
                      {inv.status}
                    </Badge>
                  </td>

                  <td className="p-3.5 text-right font-black text-stone-900">
                    ₹{inv.totalAmount.toLocaleString("en-IN")}
                  </td>

                  <td className="p-3.5 text-stone-500 font-medium">
                    {inv.dueDate ? formatDate(inv.dueDate) : "—"}
                  </td>

                  <td className="p-3.5 text-right">
                    <div className="flex items-center justify-end space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setSelectedInvoice(inv);
                          setIsDetailsOpen(true);
                        }}
                        className="rounded-xl text-stone-500 hover:text-stone-800"
                        title="View Invoice Details"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteInvoice(inv.id)}
                        className="rounded-xl text-stone-400 hover:text-rose-600"
                        title="Delete Invoice"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col sm:flex-row items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs gap-3">
            <div className="flex items-center space-x-3 text-stone-500 font-medium">
              <span>
                Showing {invoices.length} of {totalCount} total invoices (Page {page} of {totalPages})
              </span>
              <div className="flex items-center space-x-1">
                <span className="text-[11px] text-stone-400">Rows:</span>
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-[#ede8df] bg-white px-2 py-1 text-xs text-stone-700 outline-none focus:ring-1 focus:ring-[#c2410c]"
                >
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>
            {totalPages > 1 && (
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
            )}
          </div>
        </div>
      )}

      {/* Form Drawer & Details Modals */}
      {(isFormOpen) && <InvoiceFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSubmit={handleCreateInvoice}
        projects={projects}
        clients={clients}
      />}

      {(isDetailsOpen) && <InvoiceDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => {setIsDetailsOpen(false);if(linkedRecord.id)linkedRecord.clear()}}
        invoice={selectedInvoice}
        onStatusChange={handleStatusChange}
      />}
    </div>
  );
}

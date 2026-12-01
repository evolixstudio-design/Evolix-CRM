"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useRecordLink} from '@/components/ui/use-record-link';
import {
  Zap,
  Plus,
  Search,
  ShieldAlert,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { RecurringContractItem } from "@/types/recurring";
import { formatDate } from "@/lib/utils";
import { RecurringDealFormModal } from "@/components/recurring/recurring-deal-form-modal";
import { RecurringDetailsModal } from "@/components/recurring/recurring-details-modal";

export default function RecurringPage() {
  const [userRole, setUserRole] = React.useState<string | null>(null);
  const [contracts, setContracts] = React.useState<RecurringContractItem[]>([]);
  const [clients, setClients] = React.useState<any[]>([]);
  const [projects, setProjects] = React.useState<any[]>([]);
  const [error,setError]=React.useState('');
  const [isLoading, setIsLoading] = React.useState(true);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [selectedContract, setSelectedContract] = React.useState<RecurringContractItem | null>(null);
  const [reminders, setReminders] = React.useState<any>(null);

  const linkedRecord=useRecordLink('contractId');
  React.useEffect(()=>{
    const contractId=linkedRecord.id;if(!contractId){setSelectedContract(null);return}
    const controller=new AbortController();
    fetch('/api/recurring/'+encodeURIComponent(contractId),{signal:controller.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open recurring contract.');setSelectedContract(j.data)}).catch(e=>{if(e.name!=='AbortError')setError(e.message)});
    return()=>controller.abort();
  },[linkedRecord.id]);

  const fetchData = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const meRes = await fetch("/api/auth/me");
      const meJson = await meRes.json();
      if (meJson.success && meJson.data?.role) {
        setUserRole(meJson.data.role);
        if (meJson.data.role !== "CO_FOUNDER") {
          setIsLoading(false);
          return;
        }
      }

      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (search) params.set("search", search);

      const [contractsRes, clientsRes, projectsRes, remindersRes] = await Promise.all([
        fetch(`/api/recurring?${params.toString()}`),
        fetch("/api/clients?limit=100"),
        fetch("/api/projects?limit=100"),
        fetch("/api/recurring/reminders"),
      ]);

      const [contractsJson, clientsJson, projectsJson, remindersJson] = await Promise.all([
        contractsRes.json(),
        clientsRes.json(),
        projectsRes.json(),
        remindersRes.json(),
      ]);

      if (contractsJson.success) {
        const contractList = Array.isArray(contractsJson.data?.contracts)
          ? contractsJson.data.contracts
          : Array.isArray(contractsJson.data)
          ? contractsJson.data
          : [];
        setContracts(contractList);
      }
      if (clientsJson.success) {
        setClients(
          Array.isArray(clientsJson.data?.clients)
            ? clientsJson.data.clients
            : Array.isArray(clientsJson.data)
            ? clientsJson.data
            : []
        );
      }
      if (projectsJson.success) {
        setProjects(
          Array.isArray(projectsJson.data?.projects)
            ? projectsJson.data.projects
            : Array.isArray(projectsJson.data)
            ? projectsJson.data
            : []
        );
      }
      if (remindersJson.success) setReminders(remindersJson.data || null);
    } catch (e) {
      console.error("Error loading recurring billing data:", e);
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, search]);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (userRole && userRole !== "CO_FOUNDER") {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-8 text-center space-y-4 shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-stone-900">HTTP 403 — Access Forbidden</h2>
            <p className="text-xs text-stone-600 max-w-md mx-auto font-medium">
              Recurring brand deals and automated retainers are strictly restricted to Co-Founders.
            </p>
          </div>
          <Badge variant="destructive" className="px-3 py-1 text-xs">
            Role: {userRole} (Access Denied)
          </Badge>
        </div>
      </div>
    );
  }

  // Summary Metrics
  const contractList = Array.isArray(contracts) ? contracts : [];
  const totalMonthlyVal = contractList
    .filter((c) => c.status === "ACTIVE")
    .reduce((acc, c) => acc + (c.monthlyAmount || 0), 0);

  const totalInvoicesGen = contractList.reduce((acc, c) => acc + (c.generatedInvoicesCount || 0), 0);
  const overdueCount = reminders?.summary?.overdueCount || 0;

  return (
    <div className="space-y-6">
      {error&&<p role="alert" className="rounded border p-3 text-sm text-red-700">{error}</p>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Zap className="h-6 w-6 text-[#c2410c]" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Recurring Brand Deals & Retainers</h1>
            <Badge variant="peach" className="text-xs font-semibold">
              Co-Founder Only
            </Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1 font-medium">
            Manage multi-month client retainer contracts with scheduled automatic invoice generation.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button variant="primary" size="sm" onClick={() => setIsFormOpen(true)} className="rounded-xl">
            <Plus className="h-4 w-4 mr-1.5" />
            New Brand Deal
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Active Deals</span>
          <span className="text-2xl font-black text-stone-900 block">
            {contractList.filter((c) => c.status === "ACTIVE").length}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Monthly Retainer Revenue</span>
          <span className="text-2xl font-black text-emerald-600 block">
            ₹{Number(totalMonthlyVal || 0).toLocaleString("en-IN")}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Generated Invoices</span>
          <span className="text-2xl font-black text-[#c2410c] block">{totalInvoicesGen}</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Overdue Periods</span>
          <span className="text-2xl font-black text-rose-600 block">{overdueCount}</span>
        </div>
      </div>

      {/* Reminders Alert Banner */}
      {reminders && (reminders.summary?.dueTodayCount > 0 || reminders.summary?.overdueCount > 0) && (
        <div className="p-4 bg-[#fff7ed] border border-[#fed7aa] rounded-2xl space-y-2 text-xs text-stone-900">
          <div className="flex items-center space-x-2 font-bold text-[#c2410c]">
            <AlertCircle className="h-4 w-4 text-[#c2410c]" />
            <span>Billing Schedule Reminders</span>
          </div>
          <div className="flex flex-wrap gap-4">
            {reminders.summary?.dueTodayCount > 0 && (
              <span className="font-semibold text-[#c2410c]">
                🔔 {reminders.summary.dueTodayCount} period(s) DUE TODAY!
              </span>
            )}
            {reminders.summary?.overdueCount > 0 && (
              <span className="font-semibold text-rose-700">
                ⚠️ {reminders.summary.overdueCount} period(s) OVERDUE!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Controls: Search & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-[#ede8df] shadow-xs">
        <div className="inline-flex items-center bg-[#faf8f5] p-1 rounded-xl border border-[#ede8df] space-x-1">
          {["ALL", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                statusFilter === st ? "bg-white text-stone-900 shadow-xs" : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-stone-400" />
          <Input
            placeholder="Search deal or client..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-8 text-xs bg-[#faf8f5] border-[#ede8df] rounded-xl focus:bg-white"
          />
        </div>
      </div>

      {/* Table View */}
      {isLoading ? (
        <LoadingState label="Loading recurring brand deals..." />
      ) : contractList.length === 0 ? (
        <EmptyState
          title="No Recurring Brand Deals Found"
          description="Create your first 12-month brand deal retainer to automate monthly schedule invoices."
          actionLabel="Create Brand Deal"
          onAction={() => setIsFormOpen(true)}
          icon={<Zap className="h-6 w-6" />}
        />
      ) : (
        <div className="border border-[#ede8df] rounded-3xl bg-white shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#faf8f5] text-stone-600 font-semibold border-b border-[#ede8df]">
                <th className="py-3.5 px-4">Deal Title</th>
                <th className="py-3.5 px-4">Client / Project</th>
                <th className="py-3.5 px-4">Monthly Rate</th>
                <th className="py-3.5 px-4">Duration</th>
                <th className="py-3.5 px-4">Invoices</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ede8df]">
              {contractList.map((c) => (
                <tr key={c.id} className="hover:bg-[#faf8f5] transition-colors">
                  <td className="py-3.5 px-4">
                    <span className="font-bold text-stone-900 block">{c.title}</span>
                    <span className="text-[10px] text-stone-400">
                      Start: {formatDate(c.startDate)}
                    </span>
                  </td>

                  <td className="py-3.5 px-4">
                    <span className="font-semibold text-stone-800 block">{c.client?.name ?? "Unknown Client"}</span>
                    {c.project?.name && <span className="text-[10px] text-stone-400">Proj: {c.project.name}</span>}
                  </td>

                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    ₹{Number(c.monthlyAmount || 0).toLocaleString("en-IN")}/mo
                  </td>

                  <td className="py-3.5 px-4 font-medium text-stone-700">
                    {c.durationMonths} Months
                  </td>

                  <td className="py-3.5 px-4">
                    <Badge variant="peach">
                      {c.generatedInvoicesCount} / {c.durationMonths} Invoices
                    </Badge>
                  </td>

                  <td className="py-3.5 px-4">
                    <Badge variant={c.status === "ACTIVE" ? "success" : "default"}>
                      {c.status}
                    </Badge>
                  </td>

                  <td className="py-3.5 px-4 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedContract(c)}
                      className="h-7 text-xs rounded-xl border-[#ede8df] text-stone-700 hover:bg-[#faf8f5]"
                    >
                      View Schedule
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Form & Details Modals */}
      <RecurringDealFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSuccess={() => {
          setIsFormOpen(false);
          fetchData();
        }}
        clients={clients}
        projects={projects}
      />

      <RecurringDetailsModal
        isOpen={Boolean(selectedContract)}
        onClose={() => {setSelectedContract(null);if(linkedRecord.id)linkedRecord.clear()}}
        contract={selectedContract}
        onRefresh={async () => {
          await fetchData();
        }}
      />
    </div>
  );
}

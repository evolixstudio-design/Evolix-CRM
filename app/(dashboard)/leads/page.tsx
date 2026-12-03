"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useWorkspaceUser} from "@/components/layout/workspace-user";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  RefreshCw,
  LayoutGrid,
  Table as TableIcon,
  BarChart3,
  Users,
  Megaphone,
  GitBranch,
  Clock,
  Handshake,
  Package,
  Archive,
  Upload,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Toast } from "@/components/ui/toast";
import { CrmOverviewView } from "@/components/crm/crm-overview-view";
import { CrmLeadsTable } from "@/components/crm/crm-leads-table";
const CrmCampaignsView = nextDynamic(() => import("@/components/crm/crm-campaigns-view").then(module => module.CrmCampaignsView), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const PipelineKanban = nextDynamic(() => import("@/components/crm/pipeline-kanban").then(module => module.PipelineKanban), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const TodayFollowUpsView = nextDynamic(() => import("@/components/crm/today-followups-view").then(module => module.TodayFollowUpsView), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const ImportWizard = nextDynamic(() => import("@/components/crm/import-wizard").then(module => module.ImportWizard), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const CrmAnalyticsView = nextDynamic(() => import("@/components/crm/crm-analytics-view").then(module => module.CrmAnalyticsView), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const CreateLeadModal = nextDynamic(() => import("@/components/crm/create-lead-modal").then(module => module.CreateLeadModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const LeadProfileDrawer = nextDynamic(() => import("@/components/crm/lead-profile-drawer").then(module => module.LeadProfileDrawer), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import {
  ALL_SALES_STAGES,
  CONTACT_TYPE_OPTIONS,
  SALES_STAGE_LABELS,
} from "@/lib/crm/constants";
import { SalesStage } from "@prisma/client";

type CrmNavTab =
  | "overview"
  | "all"
  | "campaigns"
  | "pipeline"
  | "today_followups"
  | "b2b_partners"
  | "vendors"
  | "closed"
  | "import"
  | "analytics";

const NAV_TABS: { id: CrmNavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "all", label: "All Leads", icon: Users },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "pipeline", label: "Sales Pipeline", icon: GitBranch },
  { id: "today_followups", label: "Today's Follow-ups", icon: Clock },
  { id: "b2b_partners", label: "B2B Partners", icon: Handshake },
  { id: "vendors", label: "Vendor Directory", icon: Package },
  { id: "closed", label: "Closed Leads", icon: Archive },
  { id: "import", label: "Import Leads", icon: Upload },
  { id: "analytics", label: "Analytics", icon: TrendingUp },
];

function CrmV2LeadsInner() {
  const searchParams = useSearchParams();
  const currentUser=useWorkspaceUser();
  const [leadView,setLeadView]=React.useState<"all"|"mine"|"unassigned"|"due">("all");
  const [activeTab, setActiveTab] = React.useState<CrmNavTab>("all");
  const [pipelineViewMode, setPipelineViewMode] = React.useState<"table" | "kanban">("kanban");

  const [loadError,setLoadError]=React.useState("");
  const [page,setPage]=React.useState(1);
  const [overview, setOverview] = React.useState<any>(null);
  const [analytics, setAnalytics] = React.useState<any>(null);
  const [campaigns, setCampaigns] = React.useState<any[]>([]);
  const [owners, setOwners] = React.useState<{ id: string; name: string; email?: string }[]>([]);
  const [leads, setLeads] = React.useState<any[]>([]);
  const [totalLeads, setTotalLeads] = React.useState(0);
  const [isLoadingLeads, setIsLoadingLeads] = React.useState(false);

  const [filters, setFilters] = React.useState({
    search: "",
    campaignId: "",
    ownerId: "",
    contactType: "",
    salesStage: "",
    priority: "",
    dateFrom: "",
    dateTo: "",
  });

  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const [drawerLeadId, setDrawerLeadId] = React.useState<string | null>(null);
  const [convertTargetLead, setConvertTargetLead] = React.useState<any | null>(null);
  const [isConverting, setIsConverting] = React.useState(false);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Respect URL deep-links (e.g. from Notifications bell)
  React.useEffect(() => {
    const viewParam = searchParams.get("view") as CrmNavTab | null;
    const leadParam = searchParams.get("leadId");
    if (viewParam && NAV_TABS.some((t) => t.id === viewParam)) {
      setActiveTab(viewParam);
    }
    if (leadParam) {
      setDrawerLeadId(leadParam);
    }
  }, [searchParams]);

  const fetchOverviewAndMeta = React.useCallback(async () => {
    try {
      const [ovRes, campRes, teamRes] = await Promise.all([
        activeTab==="overview"?fetch("/api/crm/overview"):Promise.resolve(new Response(JSON.stringify({success:false}))),
        fetch("/api/crm/campaigns"),
        fetch("/api/team"),
      ]);
      const [ovJson, campJson, teamJson] = await Promise.all([ovRes.json(), campRes.json(), teamRes.json()]);

      if (ovJson.success) setOverview(ovJson.data);
      if (campJson.success) setCampaigns(campJson.data || []);
      if (teamJson.success && Array.isArray(teamJson.data?.members || teamJson.data)) {
        const list = teamJson.data?.members || teamJson.data;
        setOwners(list.filter((u: any) => u.isActive !== false && u.role === "CO_FOUNDER"));
      }
    } catch (err) {
      console.error("Failed loading CRM overview metadata:", err);
    }
  }, [activeTab]);

  const fetchLeads = React.useCallback(async (signal?:AbortSignal) => {
    setLoadError("");
    setIsLoadingLeads(true);
    try {
      const viewMap: Partial<Record<CrmNavTab, string>> = {
        all: "all",
        pipeline: "pipeline",
        b2b_partners: "b2b_partners",
        vendors: "vendors",
        closed: "closed",
      };
      const params = new URLSearchParams();
      params.set("limit", activeTab==="pipeline"?"100":"25");params.set("page",String(page));
      if (viewMap[activeTab]) params.set("view", viewMap[activeTab]!);
      if (filters.search) params.set("search", filters.search);
      if (filters.campaignId) params.set("campaignId", filters.campaignId);
      if(activeTab==='all'&&leadView==='mine'&&currentUser)params.set('ownerId',currentUser.id);
      else if(activeTab==='all'&&leadView==='unassigned')params.set('ownerId','UNASSIGNED');
      else if (filters.ownerId) params.set("ownerId", filters.ownerId);
      if(activeTab==='all'&&leadView==='due')params.set('followUpDue','true');
      if (filters.contactType) params.set("contactType", filters.contactType);
      if (filters.salesStage) params.set("salesStage", filters.salesStage);
      if (filters.priority) params.set("priority", filters.priority);
      if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) params.set("dateTo", filters.dateTo);

      const res = await fetch(`/api/crm/leads?${params.toString()}`,{signal,cache:"no-store"});
      const json = await res.json();
      if(!res.ok||!json.success)throw new Error(json.error?.message||"Could not load leads. Retry.");
      if (json.success && json.data) {
        setLeads(json.data.leads || []);
        setTotalLeads(json.data.total || 0);
      }
    } catch (err) {
      if(!signal?.aborted)setLoadError(err instanceof Error?err.message:"Could not load leads.");
    } finally {
      setIsLoadingLeads(false);
    }
  }, [activeTab, filters,page,leadView,currentUser]);

  const fetchAnalytics = React.useCallback(async () => {
    try {
      const res = await fetch("/api/crm/analytics");
      const json = await res.json();
      if (json.success) setAnalytics(json.data);
    } catch { }
  }, []);

  React.useEffect(() => {
    fetchOverviewAndMeta();
  }, [fetchOverviewAndMeta]);

  React.useEffect(()=>setPage(1),[activeTab,filters,leadView]);
  React.useEffect(() => {
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
    if (["all", "pipeline", "b2b_partners", "vendors", "closed"].includes(activeTab)) {
      timer=setTimeout(()=>void fetchLeads(controller.signal),250);
    } else if (activeTab === "analytics") {
      fetchAnalytics();
    }
    return()=>{controller.abort();clearTimeout(timer)};
  }, [activeTab, fetchLeads, fetchAnalytics]);

  const refreshAll = React.useCallback(() => {
    fetchOverviewAndMeta();
    if (["all", "pipeline", "b2b_partners", "vendors", "closed"].includes(activeTab)) {
      fetchLeads();
    } else if (activeTab === "analytics") {
      fetchAnalytics();
    }
  }, [activeTab, fetchOverviewAndMeta, fetchLeads, fetchAnalytics]);

  const handleStageChange = async (leadId: string, newStage: SalesStage) => {
    const res = await fetch(`/api/crm/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salesStage: newStage }),
    });
    if (res.ok) {
      refreshAll();
    }
  };

  const handleNavigateTab = (tab: CrmNavTab, extra?: { campaignId?: string; salesStage?: string }) => {
    if (extra?.campaignId !== undefined || extra?.salesStage !== undefined) {
      setFilters((prev) => ({
        ...prev,
        campaignId: extra.campaignId ?? prev.campaignId,
        salesStage: extra.salesStage ?? prev.salesStage,
      }));
    }
    setActiveTab(tab);
  };

  const handleConfirmConvert = async () => {
    if (!convertTargetLead) return;
    setIsConverting(true);
    try {
      const res = await fetch(`/api/leads/${convertTargetLead.id}/convert`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to convert lead");
      }
      setToast({
        type: "success",
        title: "Converted to Client",
        message: `Client '${json.data.client.name}' created and Onboarding initialized.`,
      });
      setConvertTargetLead(null);
      setDrawerLeadId(null);
      refreshAll();
    } catch (err: any) {
      setToast({ type: "error", title: "Conversion Failed", message: err.message });
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50">
          <Toast
            type={toast.type}
            title={toast.title}
            message={toast.message}
            onClose={() => setToast(null)}
          />
        </div>
      )}

      {/* Clean Enterprise Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#ede8df] dark:border-stone-800 pb-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-white">
            Leads
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Add a lead, record the next follow-up, then prepare a quotation when they’re ready.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={refreshAll} title="Refresh CRM data">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setActiveTab("import")}>
            <Upload className="w-3.5 h-3.5 mr-1.5" /> Import
          </Button>
          <Button size="sm" variant="primary" onClick={() => setIsCreateOpen(true)}>
            <Plus className="w-4 h-4 mr-1" /> New Lead
          </Button>
        </div>
      </div>

      {/* Primary 10-Section CRM Navigation */}
      <nav
        aria-label="CRM Navigation"
        className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#ede8df] dark:border-stone-800"
      >
        {NAV_TABS.filter(tab=>["all","today_followups","pipeline","overview"].includes(tab.id)).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-xl whitespace-nowrap border-b-2 transition-colors ${isActive
                ? "border-[#c2410c] text-[#c2410c] dark:text-orange-400 bg-white dark:bg-[#171412]"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-[#f5f2eb]/60 dark:hover:bg-stone-900/40"
                }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        <select aria-label="More lead views" value={["all","today_followups","pipeline","overview"].includes(activeTab)?"":activeTab} onChange={e=>{if(e.target.value)setActiveTab(e.target.value as CrmNavTab)}} className="rounded-lg border border-stone-200 bg-transparent px-3 py-2 text-xs"><option value="">More views…</option>{NAV_TABS.filter(t=>!["all","today_followups","pipeline","overview"].includes(t.id)).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>
      </nav>

      {loadError&&<p role="alert" className="rounded-lg border border-red-200 p-3 text-sm text-red-700">{loadError} <button className="underline" onClick={()=>void fetchLeads()}>Retry</button></p>}
      {activeTab!=="pipeline"&&["all","b2b_partners","vendors","closed"].includes(activeTab)&&totalLeads>25&&<div className="flex items-center justify-end gap-3 text-sm"><span>Page {page} of {Math.ceil(totalLeads/25)}</span><Button size="sm" variant="outline" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</Button><Button size="sm" variant="outline" disabled={page*25>=totalLeads} onClick={()=>setPage(p=>p+1)}>Next</Button></div>}
      {/* Active View Body */}
      {activeTab === "overview" && (
        <CrmOverviewView metrics={overview} onNavigateTab={handleNavigateTab} />
      )}

      {activeTab === "campaigns" && (
        <CrmCampaignsView
          campaigns={campaigns}
          onRefresh={refreshAll}
          onViewCampaignLeads={(cid) => handleNavigateTab("all", { campaignId: cid })}
        />
      )}

      {activeTab === "all" && (
        <div className="space-y-3">
          <div className="flex justify-between items-center text-xs text-stone-500">
            <span>Showing {leads.length} of {totalLeads} unique CRM contacts</span>
          </div>
          <div aria-label="Lead queues" className="flex flex-wrap gap-2">{([['all','All leads'],['mine','My leads'],['unassigned','Unassigned'],['due','Follow-up due']] as const).map(([key,label])=><button key={key} aria-pressed={leadView===key} disabled={key==='mine'&&!currentUser} onClick={()=>setLeadView(key)} className={leadView===key?'rounded-lg bg-orange-700 px-3 py-2 text-xs text-white':'rounded-lg border border-stone-200 px-3 py-2 text-xs'}>{label}</button>)}</div>
          <CrmLeadsTable
            leads={leads}
            isLoading={isLoadingLeads}
            campaigns={campaigns}
            owners={owners}
            filters={filters}
            onFiltersChange={(next) => setFilters((prev) => ({ ...prev, ...next }))}
            onResetFilters={() =>
              setFilters({
                search: "",
                campaignId: "",
                ownerId: "",
                contactType: "",
                salesStage: "",
                priority: "",
                dateFrom: "",
                dateTo: "",
              })
            }
            onSelectLead={(id) => setDrawerLeadId(id)}
            onStageChange={handleStageChange}
          />
        </div>
      )}

      {activeTab === "pipeline" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-stone-500">{leads.length} active pipeline records</span>
            <div className="inline-flex rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPipelineViewMode("kanban")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${pipelineViewMode === "kanban"
                  ? "bg-[#1c1917] dark:bg-white text-white dark:text-[#1c1917]"
                  : "text-stone-600 dark:text-stone-400"
                  }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Kanban
              </button>
              <button
                type="button"
                onClick={() => setPipelineViewMode("table")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${pipelineViewMode === "table"
                  ? "bg-[#1c1917] dark:bg-white text-white dark:text-[#1c1917]"
                  : "text-stone-600 dark:text-stone-400"
                  }`}
              >
                <TableIcon className="w-3.5 h-3.5" /> Table
              </button>
            </div>
          </div>

          {pipelineViewMode === "kanban" ? (
            <div className="space-y-3">
              {/* Complete Filter Strip above Kanban */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs p-3 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800">
                <select
                  aria-label="Pipeline campaign filter"
                  value={filters.campaignId}
                  onChange={(e) => setFilters({ ...filters, campaignId: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  <option value="">All Campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pipeline owner filter"
                  value={filters.ownerId}
                  onChange={(e) => setFilters({ ...filters, ownerId: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  <option value="">All Owners</option>
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pipeline contact type filter"
                  value={filters.contactType}
                  onChange={(e) => setFilters({ ...filters, contactType: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  <option value="">All Contact Types</option>
                  {CONTACT_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pipeline sales stage filter"
                  value={filters.salesStage}
                  onChange={(e) => setFilters({ ...filters, salesStage: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  <option value="">All Sales Stages</option>
                  {ALL_SALES_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {SALES_STAGE_LABELS[st]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Pipeline priority filter"
                  value={filters.priority}
                  onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                >
                  <option value="">All Priorities</option>
                  <option value="URGENT">Urgent</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
                <input
                  type="date"
                  aria-label="Pipeline date from"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                />
                <input
                  type="date"
                  aria-label="Pipeline date to"
                  value={filters.dateTo}
                  onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setFilters({
                      search: "",
                      campaignId: "",
                      ownerId: "",
                      contactType: "",
                      salesStage: "",
                      priority: "",
                      dateFrom: "",
                      dateTo: "",
                    })
                  }
                >
                  Reset
                </Button>
              </div>
              <PipelineKanban
                leads={leads}
                onSelectLead={(id) => setDrawerLeadId(id)}
                onStageChange={handleStageChange}
              />
            </div>
          ) : (
            <CrmLeadsTable
              leads={leads}
              isLoading={isLoadingLeads}
              campaigns={campaigns}
              owners={owners}
              filters={filters}
              onFiltersChange={(next) => setFilters((prev) => ({ ...prev, ...next }))}
              onResetFilters={() =>
                setFilters({
                  search: "",
                  campaignId: "",
                  ownerId: "",
                  contactType: "",
                  salesStage: "",
                  priority: "",
                  dateFrom: "",
                  dateTo: "",
                })
              }
              onSelectLead={(id) => setDrawerLeadId(id)}
              onStageChange={handleStageChange}
            />
          )}
        </div>
      )}

      {activeTab === "today_followups" && (
        <TodayFollowUpsView
          owners={owners}
          onSelectLead={(id) => setDrawerLeadId(id)}
          onRefreshNeeded={refreshAll}
        />
      )}

      {activeTab === "b2b_partners" && (
        <CrmLeadsTable
          leads={leads}
          isLoading={isLoadingLeads}
          campaigns={campaigns}
          owners={owners}
          filters={filters}
          onFiltersChange={(next) => setFilters((prev) => ({ ...prev, ...next }))}
          onResetFilters={() =>
            setFilters({
              search: "",
              campaignId: "",
              ownerId: "",
              contactType: "",
              salesStage: "",
              priority: "",
              dateFrom: "",
              dateTo: "",
            })
          }
          onSelectLead={(id) => setDrawerLeadId(id)}
          onStageChange={handleStageChange}
          showContactTypeFilter={false}
        />
      )}

      {activeTab === "vendors" && (
        <CrmLeadsTable
          leads={leads}
          isLoading={isLoadingLeads}
          campaigns={campaigns}
          owners={owners}
          filters={filters}
          onFiltersChange={(next) => setFilters((prev) => ({ ...prev, ...next }))}
          onResetFilters={() =>
            setFilters({
              search: "",
              campaignId: "",
              ownerId: "",
              contactType: "",
              salesStage: "",
              priority: "",
              dateFrom: "",
              dateTo: "",
            })
          }
          onSelectLead={(id) => setDrawerLeadId(id)}
          onStageChange={handleStageChange}
          showContactTypeFilter={false}
        />
      )}

      {activeTab === "closed" && (
        <CrmLeadsTable
          leads={leads}
          isLoading={isLoadingLeads}
          campaigns={campaigns}
          owners={owners}
          filters={filters}
          onFiltersChange={(next) => setFilters((prev) => ({ ...prev, ...next }))}
          onResetFilters={() =>
            setFilters({
              search: "",
              campaignId: "",
              ownerId: "",
              contactType: "",
              salesStage: "",
              priority: "",
              dateFrom: "",
              dateTo: "",
            })
          }
          onSelectLead={(id) => setDrawerLeadId(id)}
          onStageChange={handleStageChange}
          showStageFilter={false}
        />
      )}

      {activeTab === "import" && (
        <ImportWizard campaigns={campaigns} owners={owners} onImportComplete={refreshAll} />
      )}

      {activeTab === "analytics" && <CrmAnalyticsView analytics={analytics} />}

      {/* Modals & Drawers */}
      {(isCreateOpen) && <CreateLeadModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={(created) => {
          setToast({
            type: "success",
            title: created.linkedExisting ? "Contact Linked to Campaign" : "Lead Created",
            message: created.linkedExisting
              ? "Existing contact associated with selected campaign."
              : `Saved ${created.lead?.name || "new lead"} successfully.`,
          });
          refreshAll();
        }}
        campaigns={campaigns}
        owners={owners}
      />}

      {(Boolean(drawerLeadId)) && <LeadProfileDrawer
        isOpen={Boolean(drawerLeadId)}
        leadId={drawerLeadId}
        campaigns={campaigns}
        owners={owners}
        onClose={() => setDrawerLeadId(null)}
        onLeadUpdated={refreshAll}
        onConvertLead={(l) => setConvertTargetLead(l)}
      />}

      <ConfirmDialog
        isOpen={Boolean(convertTargetLead)}
        onClose={() => setConvertTargetLead(null)}
        onConfirm={handleConfirmConvert}
        title="Convert Lead to Client?"
        description={`This will mark '${convertTargetLead?.name}' as WON, create a Client record, and start Onboarding.`}
        confirmLabel="Convert to Client"
        variant="primary"
        isLoading={isConverting}
      />
    </div>
  );
}

export default function CrmV2LeadsPage() {
  return (
    <React.Suspense
      fallback={<div className="p-8 text-xs text-stone-400">Loading Evolix Studio CRM...</div>}
    >
      <CrmV2LeadsInner />
    </React.Suspense>
  );
}

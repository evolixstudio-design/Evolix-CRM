"use client";
import nextDynamic from "next/dynamic";

import {readDomainEvidence} from '@/lib/workflows/site-evidence';
import * as React from "react";
import {useWorkspaceUser} from "@/components/layout/workspace-user";
import {useRecordLink} from '@/components/ui/use-record-link';
import { BentoStatCard } from "@/components/ui/bento-card";
import { SiteListView } from "@/components/sites/site-list-view";
const SiteFormModal=nextDynamic(()=>import("@/components/sites/site-form-modal").then(m=>m.SiteFormModal),{loading:()=> <p role="status">Loading…</p>});
const ComponentFormModal=nextDynamic(()=>import("@/components/sites/component-form-modal").then(m=>m.ComponentFormModal),{loading:()=> <p role="status">Loading…</p>});
const DomainFormModal=nextDynamic(()=>import("@/components/sites/domain-form-modal").then(m=>m.DomainFormModal),{loading:()=> <p role="status">Loading…</p>});
const SiteDetailDrawer=nextDynamic(()=>import("@/components/sites/site-detail-drawer").then(m=>m.SiteDetailDrawer),{loading:()=> <p role="status">Loading…</p>});
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Globe,
  Server,
  Layers,
  Activity,
  Plus,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  Edit2,
  Trash2,
} from "lucide-react";
import { AuthUser } from "@/types";

export default function SitesPage() {
  const [deepLinkError,setDeepLinkError]=React.useState('');
  const linkedRecord=useRecordLink('siteId');
  React.useEffect(()=>{const c=new AbortController();const id=linkedRecord.id;if(!id){setIsDetailDrawerOpen(false);return}if(id)fetch('/api/sites/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open linked site.');setSelectedSite(j.data);setIsDetailDrawerOpen(true)}).catch(e=>{if(!c.signal.aborted)setDeepLinkError(e.message)});return()=>c.abort()},[linkedRecord.id]);
  const currentUser=useWorkspaceUser();
  const [activeTab, setActiveTab] = React.useState<"sites" | "domains">("sites");

  // Sites state
  const [sites, setSites] = React.useState<any[]>([]);
  const [totalSites, setTotalSites] = React.useState(0);
  const [isLoadingSites, setIsLoadingSites] = React.useState(true);

  // Domains state
  const [domains, setDomains] = React.useState<any[]>([]);
  const [totalDomains, setTotalDomains] = React.useState(0);
  const [isLoadingDomains, setIsLoadingDomains] = React.useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string | undefined>();
  const [statusFilter, setStatusFilter] = React.useState<string | undefined>();
  const [healthFilter, setHealthFilter] = React.useState<string | undefined>();
  const [needsAttention,setNeedsAttention]=React.useState(false);

  // Modals & Drawers
  const [isSiteModalOpen, setIsSiteModalOpen] = React.useState(false);
  const [editingSite, setEditingSite] = React.useState<any | null>(null);

  const [isComponentModalOpen, setIsComponentModalOpen] = React.useState(false);
  const [targetSiteIdForComponent, setTargetSiteIdForComponent] = React.useState<string>("");

  const [isDomainModalOpen, setIsDomainModalOpen] = React.useState(false);
  const [editingDomain, setEditingDomain] = React.useState<any | null>(null);

  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = React.useState(false);
  const [selectedSite, setSelectedSite] = React.useState<any | null>(null);

  // Reference lists
  const [clients, setClients] = React.useState<{ id: string; name: string }[]>([]);
  const [projects, setProjects] = React.useState<{ id: string; name: string }[]>([]);
  const [credentials, setCredentials] = React.useState<{ id: string; accountTitle: string }[]>([]);


  // Fetch sites list
  const fetchSites = React.useCallback(async () => {
    setIsLoadingSites(true);setListError("");
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set("search", searchTerm);
      if (typeFilter) params.set("siteType", typeFilter);
      if (statusFilter) params.set("verificationStatus", statusFilter);
      if (healthFilter) params.set("healthStatus", healthFilter);
      if (needsAttention) params.set('needsAttention','true');
      params.set("limit", "50");

      const res = await fetch(`/api/sites?${params.toString()}`);
      if(!res.ok)throw new Error("Could not load sites. Please retry.");
      if (res.ok) {
        const json = await res.json();
        setSites(json.data || []);
        setTotalSites(json.pagination?.total || (json.data || []).length);
      }
    } catch (err) {
      setListError(err instanceof Error?err.message:"Could not load records.");
    } finally {
      setIsLoadingSites(false);
    }
  }, [searchTerm, typeFilter, statusFilter, healthFilter,needsAttention]);

  // Fetch domains list
  const fetchDomains = React.useCallback(async () => {
    setIsLoadingDomains(true);
    try {
      const res = await fetch("/api/domains?limit=50");
      if (res.ok) {
        const json = await res.json();
        setDomains(json.data || []);
        setTotalDomains(json.pagination?.total || (json.data || []).length);
      }
    } catch (err) {
      console.error("Failed to fetch domains:", err);
    } finally {
      setIsLoadingDomains(false);
    }
  }, []);

  React.useEffect(() => {
    const timer=setTimeout(()=>void fetchSites(),250);return()=>clearTimeout(timer);
  }, [fetchSites]);

  React.useEffect(() => {
    if (activeTab === "domains") {
      fetchDomains();
    }
  }, [activeTab, fetchDomains]);

  const [listError,setListError]=React.useState("");
  const isCoFounder = currentUser?.role === "CO_FOUNDER";

  // Compute metrics
  const metrics = React.useMemo(() => {
    const total = sites.length;
    const internal = sites.filter((s) => s.isInternalProduct).length;
    const totalEnvs = sites.reduce(
      (acc, s) => acc + (s.environments?.length || 1),
      0
    );
    const healthy = sites.filter((s) => s.healthStatus === "HEALTHY").length;
    return { total, internal, totalEnvs, healthy };
  }, [sites]);

  const handleCreateOrUpdateSite = async (formData: any,addHosting=false) => {
    try {
      const url = editingSite ? `/api/sites/${editingSite.id}` : "/api/sites";
      const method = editingSite ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || "Failed to save site");
      }

      const saved=await res.json();if(!saved.success||!saved.data?.id)throw new Error("The save was not confirmed. Keep this form and retry.");
      if(addHosting){setSelectedSite(saved.data);setTargetSiteIdForComponent(saved.data.id);setIsComponentModalOpen(true);}
      setIsSiteModalOpen(false);
      setEditingSite(null);
      await fetchSites();
    } catch (e: any) {
      throw e;
    }
  };

  const handleArchiveSite = async (siteId: string) => {
    if (!confirm("Are you sure you want to archive this site?")) return;
    try {
      const res = await fetch(`/api/sites/${siteId}`, { method: "DELETE" });
      if (res.ok) {
        await fetchSites();
      }
    } catch (e) {
      console.error("Archive error:", e);
    }
  };

  const handlePingHealth = async (siteId: string) => {
    const res = await fetch(`/api/sites/${siteId}/ping`, { method: "POST" });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || "Health check failed");
    }
    const json = await res.json();
    await fetchSites();

    // Update active drawer if open
    if (selectedSite && selectedSite.id === siteId && json.data?.site) {
      setSelectedSite(json.data.site);
    }
  };

  const handleCreateComponent = async (formData: any) => {
    try {
      const res = await fetch(`/api/sites/${formData.siteId}/components`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || "Failed to add component");
      }

      const saved=await res.json();if(!saved.success||!saved.data?.id)throw new Error("Hosting save was not confirmed. Review this form before retrying.");
      setIsComponentModalOpen(false);
      await fetchSites();

      // Refresh drawer if open
      if (selectedSite) {
        const updated = await fetch(`/api/sites/${selectedSite.id}`).then((r) => r.json());
        if (updated.data) setSelectedSite(updated.data);
      }
    } catch (e: any) {
      throw e;
    }
  };

  const handleCreateOrUpdateDomain = async (formData: any) => {
    try {
      const url = editingDomain ? `/api/domains/${editingDomain.id}` : "/api/domains";
      const method = editingDomain ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message || "Failed to save domain");
      }

      const saved=await res.json();if(!saved.success||!saved.data?.id)throw new Error("Domain save was not confirmed. Review this form before retrying.");
      setIsDomainModalOpen(false);
      setEditingDomain(null);
      await fetchDomains();
    } catch (e: any) {
      throw e;
    }
  };

  const handleDeleteDomain = async (domainId: string) => {
    if (!confirm("Are you sure you want to delete this domain record?")) return;
    try {
      const res = await fetch(`/api/domains/${domainId}`, { method: "DELETE" });
      if (res.ok) {
        await fetchDomains();
      }
    } catch (e) {
      console.error("Delete domain error:", e);
    }
  };

  return (
    <div className="space-y-6">
      <p className="rounded-xl border border-[#ede8df] bg-white p-4 text-sm text-stone-600">Open a site to see its hosting, database, domain and owning account. Link it to a project once so the same information appears there.</p>
      {listError&&<p role="alert" className="text-sm text-red-700">{listError} <button className="underline" onClick={()=>void fetchSites()}>Retry</button></p>}
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
              Sites & Access Manager
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 dark:bg-orange-950 text-[#c2410c] dark:text-orange-300">
              <Globe className="w-3.5 h-3.5" />
              Full Stack Infra
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Internal SaaS products, client websites, infrastructure components, and SSRF-safe health monitoring.
          </p>
        </div>

      {deepLinkError&&<p role="alert" className="text-sm text-red-700">{deepLinkError}</p>}
      {/* Tab buttons */}
        <div className="flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800">
          <button
            type="button"
            onClick={() => setActiveTab("sites")}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors ${
              activeTab === "sites"
                ? "bg-white dark:bg-[#171412] text-stone-900 dark:text-stone-100 shadow-sm"
                : "text-stone-500 hover:text-stone-900 dark:hover:text-stone-200"
            }`}
          >
            Sites & Products
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("domains")}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors ${
              activeTab === "domains"
                ? "bg-white dark:bg-[#171412] text-stone-900 dark:text-stone-100 shadow-sm"
                : "text-stone-500 hover:text-stone-900 dark:hover:text-stone-200"
            }`}
          >
            Domains & SSL ({domains.length || totalDomains})
          </button>
        </div>
      </div>

      <details className="rounded-xl border border-stone-200 p-3"><summary className="cursor-pointer text-sm text-stone-500">Summary of loaded records</summary>      {/* Metrics Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <BentoStatCard
          title="Total Sites & Assets"
          value={isLoadingSites || listError ? null : metrics.total}
          subtitle="Internal & client platforms"
          icon={Globe}
          iconColor="text-[#c2410c] dark:text-orange-400"
          iconBg="bg-[#fff7ed] dark:bg-orange-950/50"
        />
        <BentoStatCard
          title="Internal Agency Products"
          value={isLoadingSites || listError ? null : metrics.internal}
          subtitle="e.g. ClientRidge, Evolix CRM"
          icon={Server}
          iconColor="text-indigo-600 dark:text-indigo-400"
          iconBg="bg-indigo-50 dark:bg-indigo-950/50"
        />
        <BentoStatCard
          title="Active Environments"
          value={isLoadingSites || listError ? null : metrics.totalEnvs}
          subtitle="Production, staging & preview"
          icon={Layers}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-50 dark:bg-blue-950/50"
        />
        <BentoStatCard
          title="Monitored Healthy"
          value={isLoadingSites || listError ? null : metrics.healthy}
          subtitle="Passing public HTTPS probe"
          icon={Activity}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-50 dark:bg-emerald-950/50"
        />
      </div>

      <Button variant={needsAttention?"primary":"outline"} size="sm" aria-pressed={needsAttention} onClick={()=>setNeedsAttention(v=>!v)}>Needs attention: health, account, owner or renewal</Button>
      {/* Tab 1: Sites & Products */}
</details>
      {activeTab === "sites" && (
        <SiteListView
          sites={sites}
          totalCount={totalSites}
          isLoading={isLoadingSites}
          onSearch={setSearchTerm}
          onTypeFilter={setTypeFilter}
          onStatusFilter={setStatusFilter}
          onHealthFilter={setHealthFilter}
          onViewDetails={async (site) => {
            // Fetch complete site with relations
            try {
              const res = await fetch(`/api/sites/${site.id}`);
              if (res.ok) {
                const json = await res.json();
                setSelectedSite(json.data);
              } else {
                setSelectedSite(site);
              }
            } catch {
              setSelectedSite(site);
            }
            setIsDetailDrawerOpen(true);
          }}
          onEditSite={(site) => {
            setEditingSite(site);
            setIsSiteModalOpen(true);
          }}
          onArchiveSite={handleArchiveSite}
          onPingHealth={handlePingHealth}
          onAddNew={() => {
            setEditingSite(null);
            setIsSiteModalOpen(true);
          }}
          isCoFounder={isCoFounder}
        />
      )}

      {/* Tab 2: Domains & SSL Management */}
      {activeTab === "domains" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 rounded-3xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                Registered Domain Records & SSL Expiry
              </h3>
              <p className="text-xs text-stone-500">
                Track registrars, DNS proxies, SSL status, and renewal responsibilities.
              </p>
            </div>
            {isCoFounder && (
              <Button
                onClick={() => {
                  setEditingDomain(null);
                  setIsDomainModalOpen(true);
                }}
                className="bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs h-9 rounded-xl"
              >
                <Plus className="w-4 h-4 mr-1.5" />
                <span>Register Domain</span>
              </Button>
            )}
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento overflow-hidden">
            {isLoadingDomains ? (
              <div className="p-12 text-center text-xs text-stone-400">Loading domains...</div>
            ) : domains.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Globe className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
                  No domain records registered
                </p>
                {isCoFounder && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingDomain(null);
                      setIsDomainModalOpen(true);
                    }}
                    className="bg-[#ea580c] text-white text-xs"
                  >
                    Register First Domain
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50 text-stone-500 text-[11px] uppercase tracking-wider font-semibold">
                      <th className="py-3 px-4">Domain Name</th>
                      <th className="py-3 px-4">Registrar & DNS</th>
                      <th className="py-3 px-4">Renewal Responsibility</th>
                      <th className="py-3 px-4">SSL Status</th>
                      <th className="py-3 px-4">Expires</th>
                      <th className="py-3 px-4">Linked Sites</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                    {domains.map((dom) => (
                      <tr key={dom.id} className="hover:bg-stone-50/80 dark:hover:bg-stone-900/60">
                        <td className="py-3.5 px-4 font-bold text-stone-900 dark:text-stone-100">
                          {dom.domainName}<p className="mt-1 text-xs font-normal text-stone-500">Owner: {readDomainEvidence(dom.notes).renewalOwner||'Not recorded'} · Last registrar review: {readDomainEvidence(dom.notes).verifiedAt||'Unverified'}</p><p className="text-xs font-normal text-stone-500">Auto-renew: {readDomainEvidence(dom.notes).autoRenew.toLowerCase()} · Source: {readDomainEvidence(dom.notes).source||'Not recorded'}</p>
                        </td>
                        <td className="py-3.5 px-4 text-stone-600 dark:text-stone-400">
                          {dom.registrar} • {dom.dnsProvider}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                            {dom.renewalResponsibility?.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge
                            variant={
                              dom.sslStatus === "ACTIVE_MANAGED"
                                ? "success"
                                : dom.sslStatus === "EXPIRED"
                                ? "destructive"
                                : "warning"
                            }
                            className="text-[10px]"
                          >
                            {dom.sslStatus}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-stone-500 text-[11px]">
                          {dom.expiresAt
                            ? new Date(dom.expiresAt).toLocaleDateString()
                            : "Not Set"}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1">
                            {dom.siteLinks?.map((sl: any) => (
                              <span
                                key={sl.siteId}
                                className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[10px]"
                              >
                                {sl.site?.name}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isCoFounder && (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDomain(dom);
                                  setIsDomainModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-[#ea580c]"
                                title="Edit Domain"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDomain(dom.id)}
                                className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 text-stone-500 hover:text-rose-600"
                                title="Delete Domain"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Site Form Modal */}
      {isSiteModalOpen&&<SiteFormModal
        isOpen={isSiteModalOpen}
        onClose={() => {
          setIsSiteModalOpen(false);
          setEditingSite(null);
        }}
        onSubmit={handleCreateOrUpdateSite}
        initialData={editingSite}
        clients={clients}
        projects={projects}
      />}

      {/* Component Form Modal */}
      {isComponentModalOpen&&<ComponentFormModal
        isOpen={isComponentModalOpen}
        onClose={() => setIsComponentModalOpen(false)}
        siteId={targetSiteIdForComponent}
        environments={selectedSite?.environments || []}
        credentials={credentials}
        onSubmit={handleCreateComponent}
      />}

      {/* Domain Form Modal */}
      {isDomainModalOpen&&<DomainFormModal
        isOpen={isDomainModalOpen}
        onClose={() => {
          setIsDomainModalOpen(false);
          setEditingDomain(null);
        }}
        onSubmit={handleCreateOrUpdateDomain}
        initialData={editingDomain}
        sites={sites}
      />}

      {/* Detail Drawer */}
      {isDetailDrawerOpen&&<SiteDetailDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => {
          setIsDetailDrawerOpen(false);if(linkedRecord.id)linkedRecord.clear();
          setSelectedSite(null);
        }}
        site={selectedSite}
        onEditSite={(s) => {
          setIsDetailDrawerOpen(false);
          setEditingSite(s);
          setIsSiteModalOpen(true);
        }}
        onAddComponent={(siteId) => {
          setTargetSiteIdForComponent(siteId);
          setIsComponentModalOpen(true);
        }}
        onPingHealth={handlePingHealth}
        isCoFounder={isCoFounder}
      />}
    </div>
  );
}

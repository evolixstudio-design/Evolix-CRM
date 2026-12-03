"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Globe,
  Server,
  Activity,
  ExternalLink,
  Layers,
  Search,
  Plus,
  RefreshCw,
  Eye,
  Edit2,
  Trash2,
  Building2,
  ShieldCheck,
} from "lucide-react";
import {
  SiteType,
  SiteVerificationStatus,
  SiteHealthStatus,
} from "@prisma/client";

export interface SiteListViewProps {
  sites: any[];
  totalCount: number;
  isLoading: boolean;
  onSearch: (term: string) => void;
  onTypeFilter: (type?: string) => void;
  onStatusFilter: (status?: string) => void;
  onHealthFilter: (health?: string) => void;
  onViewDetails: (site: any) => void;
  onEditSite: (site: any) => void;
  onArchiveSite: (id: string) => void;
  onPingHealth: (siteId: string) => Promise<void>;
  onAddNew: () => void;
  isCoFounder: boolean;
}

export function SiteListView({
  sites,
  totalCount,
  isLoading,
  onSearch,
  onTypeFilter,
  onStatusFilter,
  onHealthFilter,
  onViewDetails,
  onEditSite,
  onArchiveSite,
  onPingHealth,
  onAddNew,
  isCoFounder,
}: SiteListViewProps) {
  const [searchTerm, setSearchTerm] = React.useState("");
  const [pingingId, setPingingId] = React.useState<string | null>(null);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchTerm(val);
    onSearch(val);
  };

  const handlePing = async (siteId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPingingId(siteId);
    try {
      await onPingHealth(siteId);
    } finally {
      setPingingId(null);
    }
  };

  const getHealthBadge = (health: string) => {
    switch (health) {
      case "HEALTHY":
        return <Badge variant="success">HEALTHY</Badge>;
      case "DEGRADED":
        return <Badge variant="warning">DEGRADED</Badge>;
      case "DOWN":
        return <Badge variant="destructive">DOWN</Badge>;
      default:
        return <Badge variant="secondary">UNKNOWN</Badge>;
    }
  };

  return (
    <div className="space-y-4">
      {/* Search and Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-3xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Search sites by name, domain, or notes..."
              value={searchTerm}
              onChange={handleSearchChange}
              className="pl-9 text-xs h-10 rounded-2xl bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            placeholder="All Site Types"
            onChange={(e) => onTypeFilter(e.target.value || undefined)}
            className="text-xs h-10 w-36"
            options={[
              { value: "", label: "All Types" },
              { value: SiteType.INTERNAL_PRODUCT, label: "Internal Product" },
              { value: SiteType.CLIENT_PROJECT, label: "Client Project" },
              { value: SiteType.CLIENT_PORTAL, label: "Client Portal" },
              { value: SiteType.ECOMMERCE, label: "E-Commerce" },
              { value: SiteType.WEB_APP, label: "Web Application" },
            ]}
          />

          <Select
            placeholder="All Health Statuses"
            onChange={(e) => onHealthFilter(e.target.value || undefined)}
            className="text-xs h-10 w-32"
            options={[
              { value: "", label: "All Health" },
              { value: SiteHealthStatus.HEALTHY, label: "Healthy" },
              { value: SiteHealthStatus.DEGRADED, label: "Degraded" },
              { value: SiteHealthStatus.DOWN, label: "Down" },
              { value: SiteHealthStatus.UNKNOWN, label: "Unknown" },
            ]}
          />

          {isCoFounder && (
            <Button
              onClick={onAddNew}
              className="bg-gradient-to-r from-[#ea580c] to-[#c2410c] hover:from-[#c2410c] hover:to-[#9a3412] text-white text-xs h-10 rounded-2xl px-4 shadow-orange-glow/30"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              <span>Register Site</span>
            </Button>
          )}
        </div>
      </div>

      {/* Grid of Bento Site Cards */}
      {isLoading ? (
        <div className="p-12 text-center text-xs text-stone-400">Loading sites & infrastructure...</div>
      ) : sites.length === 0 ? (
        <div className="p-12 text-center space-y-3 bg-white dark:bg-[#171412] rounded-3xl border border-[#ede8df] dark:border-stone-800">
          <Globe className="w-10 h-10 mx-auto text-stone-300 dark:text-stone-700" />
          <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
            No sites registered yet
          </p>
          <p className="text-xs text-stone-400 max-w-sm mx-auto">
            Register internal products (ClientRidge, Evolix CRM) and client project websites to monitor deployments and health.
          </p>
          {isCoFounder && (
            <Button
              onClick={onAddNew}
              size="sm"
              className="bg-[#ea580c] text-white text-xs rounded-xl"
            >
              Register First Site
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sites.map((site) => (
            <div
              key={site.id}
              onClick={() => onViewDetails(site)}
              className="rounded-3xl p-5 bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 shadow-bento hover:shadow-bento-hover transition-all duration-200 cursor-pointer flex flex-col justify-between space-y-4 group"
            >
              {/* Header */}
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100 group-hover:text-[#ea580c] transition-colors">
                      {site.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-stone-500 mt-0.5">
                      {site.isInternalProduct ? (
                        <span className="font-semibold text-[#c2410c] dark:text-orange-400">
                          Agency Proprietary Product
                        </span>
                      ) : (
                        <span>Client: {site.client?.name || "Unassigned"}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    {getHealthBadge(site.lastCheckedAt?site.healthStatus:'UNKNOWN')}
                    {site.isInternalProduct && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-100 dark:bg-orange-950 text-[#c2410c] dark:text-orange-400">
                        INTERNAL
                      </span>
                    )}
                  </div>
                </div>

                <a
                  href={site.primaryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-xs text-[#ea580c] hover:underline flex items-center gap-1 truncate"
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{site.primaryUrl}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </a>
              </div>

              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-950">Technical owner: {site.project?.owner?.name||'Review service owners'} · {site.components?.filter((c:any)=>!c.linkedCredentialId).length||0} missing account links</p>
              {/* Status & Environments */}
              <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800/80 text-xs">
                <div className="flex items-center justify-between text-[11px] text-stone-500">
                  <span className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{site.environments?.length || 1} Env</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Server className="w-3.5 h-3.5" />
                    <span>{site.components?.length || 0} Components</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5" />
                    <span>{site.domainLinks?.length || 0} Domains</span>
                  </span>
                </div>

                {site.statusMessage && (
                  <p className="text-[11px] font-mono text-stone-600 dark:text-stone-400 truncate bg-stone-50 dark:bg-stone-900 px-2 py-1 rounded-lg">
                    {site.statusMessage}
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div
                className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800"
                onClick={(e) => e.stopPropagation()}
              >
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => handlePing(site.id, e)}
                  disabled={pingingId === site.id}
                  className="h-8 text-xs gap-1 px-2.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${pingingId === site.id ? "animate-spin text-[#ea580c]" : ""}`}
                  />
                  <span>{pingingId === site.id ? "Pinging..." : "Check"}</span>
                </Button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onViewDetails(site)}
                    className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-900"
                    title="View Details"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  {isCoFounder && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditSite(site)}
                        className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-[#ea580c]"
                        title="Edit Site"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onArchiveSite(site.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 text-stone-500 hover:text-rose-600"
                        title="Archive Site"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { Drawer } from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Globe,
  Server,
  Activity,
  ExternalLink,
  Shield,
  Layers,
  Database,
  Plus,
  RefreshCw,
  Trash2,
  Edit2,
  Clock,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from "lucide-react";

export interface SiteDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  site: any;
  onEditSite?: (site: any) => void;
  onAddComponent?: (siteId: string) => void;
  onPingHealth: (siteId: string) => Promise<void>;
  isCoFounder?: boolean;
}

export function SiteDetailDrawer({
  isOpen,
  onClose,
  site,
  onEditSite,
  onAddComponent,
  onPingHealth,
  isCoFounder = true,
}: SiteDetailDrawerProps) {
  const [isPinging, setIsPinging] = React.useState(false);
  const [pingResultMsg, setPingResultMsg] = React.useState<string | null>(null);

  if (!site) return null;

  const handlePing = async () => {
    setIsPinging(true);
    setPingResultMsg(null);
    try {
      await onPingHealth(site.id);
      setPingResultMsg("Ping completed.");
    } catch (e: any) {
      setPingResultMsg(e?.message || "Health check failed.");
    } finally {
      setIsPinging(false);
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
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={site.name}
      description={
        site.isInternalProduct
          ? "Internal Agency Product (Proprietary Asset)"
          : `Client Project • ${site.client?.name || "Unassigned"}`
      }
      className="max-w-2xl"
    >
      <div className="p-6 space-y-6 overflow-y-auto">
        {/* Live Health Check Action Bento */}
        <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                System Health
              </span>
              {getHealthBadge(site.healthStatus)}
              <Badge variant={site.verificationStatus === "VERIFIED" ? "success" : "warning"}>
                {site.verificationStatus}
              </Badge>
            </div>
            <p className="text-xs font-mono text-stone-700 dark:text-stone-300">
              {site.statusMessage || "No ping executed yet"}
            </p>
            {site.lastCheckedAt && (
              <p className="text-[10px] text-stone-400">
                HTTPS probe: {new Date(site.lastCheckedAt).toLocaleString()} · Source: saved probe URL
              </p>
            )}
          </div>

          <Button
            size="sm"
            onClick={handlePing}
            disabled={isPinging}
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs h-9 shrink-0 gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? "animate-spin" : ""}`} />
            <span>{isPinging ? "Pinging DNS & HTTPS..." : "Ping Health"}</span>
          </Button>
        </div>

        {pingResultMsg && (
          <div className="p-2.5 text-xs rounded-xl bg-orange-50 dark:bg-orange-950/30 text-[#ea580c] border border-orange-200">
            {pingResultMsg}
          </div>
        )}

        <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><h4 className="font-semibold">Account linkage and handover</h4><p>{site.components?.filter((c:any)=>!c.linkedCredentialId).length||0} services need an account link. Missing linkage is separate from an unchecked health probe.</p><p>Production/staging environments are listed below. Transfer of account access, backup ownership and client acceptance must be reviewed separately in the project handover checklist.</p>{site.projectId&&<a className="underline" href={'/projects?projectId='+site.projectId}>Review project handover and approval</a>}</section>
        {/* Primary URL */}
        <div className="p-4 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-2">
          <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Primary URL & Endpoints
          </span>
          <div className="flex items-center justify-between">
            <a
              href={site.primaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-[#ea580c] hover:underline flex items-center gap-1.5"
            >
              <span>{site.primaryUrl}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {site.healthCheckUrl && (
              <span className="text-[11px] text-stone-400 font-mono">
                Probe: {site.healthCheckUrl}
              </span>
            )}
          </div>
        </div>

        {/* Environments */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-stone-500" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                Deployment Environments ({site.environments?.length || 0})
              </h4>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {site.environments?.map((env: any) => (
              <div
                key={env.id}
                className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-stone-900 dark:text-stone-100">
                    {env.name}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                    {env.type}
                  </span>
                </div>
                <a
                  href={env.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#ea580c] hover:underline block truncate"
                >
                  {env.url}
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* Infrastructure Components */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-stone-500" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                Infrastructure Components ({site.components?.length || 0})
              </h4>
            </div>
            {isCoFounder && onAddComponent && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onAddComponent(site.id)}
                className="h-7 text-xs px-2.5 gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Component</span>
              </Button>
            )}
          </div>

          {site.components?.length === 0 ? (
            <p className="text-xs text-stone-400 italic p-3 bg-stone-50 dark:bg-stone-900 rounded-xl">
              No components registered yet.
            </p>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
              {site.components?.map((comp: any) => (
                <div
                  key={comp.id}
                  className="p-3 bg-white dark:bg-stone-900 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-stone-900 dark:text-stone-100">
                        {comp.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                        {comp.provider}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500">
                      {comp.type?.replace(/_/g, " ")}
                      <span className="block">Environment: {site.environments?.find((e:any)=>e.id===comp.environmentId)?.type||'Not linked'} · Account: {comp.linkedCredential?.accountTitle||'Missing account link'}</span>
                      <span className="block">Technical owner: {comp.responsibleOwner?.name||'Unassigned'} · Renewal payer: {comp.billingOwner||'Not recorded'}</span><span className="block">Workspace: {comp.workspaceName||'Not recorded'} · Backup owner/location: {comp.backupLocation||'Not recorded'}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {comp.serviceUrl && (
                      <a
                        href={comp.serviceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#ea580c] hover:underline text-[11px] flex items-center gap-1"
                      >
                        <span>Endpoint</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {comp.dashboardUrl && (
                      <a
                        href={comp.dashboardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-stone-500 hover:text-stone-900 text-[11px] flex items-center gap-1"
                      >
                        <span>Console</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Linked Domains */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-stone-500" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
              Domains & SSL ({site.domainLinks?.length || 0})
            </h4>
          </div>

          {site.domainLinks?.length === 0 ? (
            <p className="text-xs text-stone-400 italic p-3 bg-stone-50 dark:bg-stone-900 rounded-xl">
              No domains linked directly to this site.
            </p>
          ) : (
            <div className="space-y-2">
              {site.domainLinks?.map((dl: any) => (
                <div
                  key={dl.domainId}
                  className="p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-stone-900 dark:text-stone-100">
                      {dl.domain?.domainName}
                    </span>
                    <p className="text-[11px] text-stone-500">
                      Registrar: {dl.domain?.registrar} • DNS: {dl.domain?.dnsProvider}
                    </p>
                  </div>
                  <Badge
                    variant={
                      dl.domain?.sslStatus === "ACTIVE_MANAGED"
                        ? "success"
                        : dl.domain?.sslStatus === "EXPIRED"
                        ? "destructive"
                        : "warning"
                    }
                  >
                    SSL: {dl.domain?.sslStatus}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Linked Credentials (CO_FOUNDER ONLY) */}
        {isCoFounder && site.credentialLinks && site.credentialLinks.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#ea580c]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                Linked Provider Accounts (Founder Only)
              </h4>
            </div>
            <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              {site.credentialLinks.map((cl: any) => (
                <div
                  key={cl.credentialId}
                  className="p-3 bg-white dark:bg-stone-900 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold text-stone-900 dark:text-stone-100">
                      {cl.credential?.accountTitle}
                    </p>
                    <p className="text-[11px] text-stone-500 font-mono">
                      {cl.credential?.loginUsernameOrEmail} • {cl.credential?.vaultProvider}
                    </p>
                  </div>
                  {cl.credential?.vaultItemUrl && (
                    <a
                      href={cl.credential.vaultItemUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-orange-50 text-[#c2410c] text-[11px] font-semibold flex items-center gap-1"
                    >
                      <span>Vault</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50">
        {isCoFounder && onEditSite && (
          <Button
            onClick={() => onEditSite(site)}
            className="bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs h-8"
          >
            Edit Site
          </Button>
        )}
        <Button variant="outline" onClick={onClose} className="text-xs h-8">
          Close
        </Button>
      </div>
    </Drawer>
  );
}

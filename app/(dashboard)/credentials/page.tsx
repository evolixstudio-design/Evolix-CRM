"use client";
import nextDynamic from "next/dynamic";

import * as React from "react";
import {useWorkspaceUser} from "@/components/layout/workspace-user";
import {useRecordLink} from '@/components/ui/use-record-link';
import { BentoStatCard } from "@/components/ui/bento-card";
import { CredentialListTable } from "@/components/credentials/credential-list-table";
const CredentialFormModal=nextDynamic(()=>import("@/components/credentials/credential-form-modal").then(m=>m.CredentialFormModal),{loading:()=> <p role="status">Loading…</p>});
const CredentialDetailDrawer=nextDynamic(()=>import("@/components/credentials/credential-detail-drawer").then(m=>m.CredentialDetailDrawer),{loading:()=> <p role="status">Loading…</p>});
const CredentialAccessModal=nextDynamic(()=>import("@/components/credentials/credential-access-modal").then(m=>m.CredentialAccessModal),{loading:()=> <p role="status">Loading…</p>});
import {
  KeyRound,
  ShieldCheck,
  Share2,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { AuthUser } from "@/types";

export default function CredentialsPage() {
  const [deepLinkError,setDeepLinkError]=React.useState('');
  const linkedRecord=useRecordLink('credentialId');
  React.useEffect(()=>{const c=new AbortController();const id=linkedRecord.id;if(!id){setIsDetailDrawerOpen(false);return}if(id)fetch('/api/credentials/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open linked account.');setSelectedCredential(j.data);setIsDetailDrawerOpen(true)}).catch(e=>{if(!c.signal.aborted)setDeepLinkError(e.message)});return()=>c.abort()},[linkedRecord.id]);
  const currentUser=useWorkspaceUser();
  const [credentials, setCredentials] = React.useState<any[]>([]);
  const [totalCount, setTotalCount] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(true);

  // Filters & Search
  const [searchTerm, setSearchTerm] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string | undefined>();
  const [vaultFilter, setVaultFilter] = React.useState<string | undefined>();
  const [statusFilter, setStatusFilter] = React.useState<string | undefined>();

  // Modals & Drawers
  const [isFormModalOpen, setIsFormModalOpen] = React.useState(false);
  const [editingCredential, setEditingCredential] = React.useState<any | null>(null);

  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = React.useState(false);
  const [selectedCredential, setSelectedCredential] = React.useState<any | null>(null);

  const [isAccessModalOpen, setIsAccessModalOpen] = React.useState(false);
  const [accessTargetCredential, setAccessTargetCredential] = React.useState<any | null>(null);

  // Reference lists
  const [clients, setClients] = React.useState<{ id: string; name: string }[]>([]);
  const [projects, setProjects] = React.useState<{ id: string; name: string }[]>([]);
  const [sites, setSites] = React.useState<{ id: string; name: string }[]>([]);
  const [teamMembers, setTeamMembers] = React.useState<any[]>([]);
  React.useEffect(()=>{
    if(!isAccessModalOpen)return;const c=new AbortController();
    fetch('/api/team',{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw Error('Could not load access choices. Close and reopen to retry.');setTeamMembers(j.data?.members||j.data||[])}).catch(e=>{if(!c.signal.aborted)setListError(e.message)});
    return()=>c.abort();
  },[isAccessModalOpen]);


  // Fetch credentials list
  const fetchCredentials = React.useCallback(async () => {
    setIsLoading(true);setListError("");
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set("search", searchTerm);
      if (categoryFilter) params.set("category", categoryFilter);
      if (vaultFilter) params.set("vaultProvider", vaultFilter);
      if (statusFilter) params.set("verificationStatus", statusFilter);
      params.set("limit", "50");

      const res = await fetch(`/api/credentials?${params.toString()}`);
      if(!res.ok)throw new Error("Could not load credentials. Please retry.");
      if (res.ok) {
        const json = await res.json();
        setCredentials(json.data || []);
        setTotalCount(json.pagination?.total || (json.data || []).length);
      }
    } catch (err) {
      setListError(err instanceof Error?err.message:"Could not load records.");
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, categoryFilter, vaultFilter, statusFilter]);

  React.useEffect(() => {
    const timer=setTimeout(()=>void fetchCredentials(),250);return()=>clearTimeout(timer);
  }, [fetchCredentials]);

  const [listError,setListError]=React.useState("");
  const isCoFounder = currentUser?.role === "CO_FOUNDER";

  // Compute stat metrics
  const stats = React.useMemo(() => {
    const total = credentials.length;
    const shared = credentials.filter((c) => c.isSharedAgencyAccount).length;
    const mfaCount = credentials.filter((c) =>
      c.mfaStatus?.startsWith("ENABLED")
    ).length;
    const unverifiedOrExpired = credentials.filter(
      (c) =>
        c.verificationStatus === "UNVERIFIED" ||
        c.verificationStatus === "EXPIRED" ||
        c.verificationStatus === "FAILED"
    ).length;

    return { total, shared, mfaCount, unverifiedOrExpired };
  }, [credentials]);

  const handleCreateOrUpdate = async (formData: any) => {
    try {
      const url = editingCredential
        ? `/api/credentials/${editingCredential.id}`
        : "/api/credentials";
      const method = editingCredential ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error?.message || "Failed to save credential");
      }

      setIsFormModalOpen(false);
      setEditingCredential(null);
      const saved=await res.json();
      const details=await fetch(`/api/credentials/${saved.data.id}`).then(r=>r.json());
      if(details.success){setSelectedCredential(details.data);setIsDetailDrawerOpen(true)}
      await fetchCredentials();
    } catch (err: any) {
      alert(err.message || "An error occurred");
    }
  };

  const handleArchive = async (id: string) => {
    if (!confirm("Are you sure you want to archive this credential registry record?")) return;
    try {
      const res = await fetch(`/api/credentials/${id}`, { method: "DELETE" });
      if (res.ok) {
        await fetchCredentials();
      }
    } catch (e) {
      console.error("Archive error:", e);
    }
  };

  const handleGrantAccess = async (
    credentialId: string,
    grant: { userId: string; role: string; notes?: string }
  ) => {
    const res = await fetch(`/api/credentials/${credentialId}/access`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(grant),
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error?.message || "Failed to grant access");
    }

    await fetchCredentials();
    // Update active modal instance
    const updated = await fetch(`/api/credentials/${credentialId}`).then((r) => r.json());
    if (updated.data) setAccessTargetCredential(updated.data);
  };

  const handleRevokeAccess = async (credentialId: string, userId: string) => {
    const res = await fetch(
      `/api/credentials/${credentialId}/access?userId=${userId}`,
      { method: "DELETE" }
    );

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error?.message || "Failed to revoke access");
    }

    await fetchCredentials();
    const updated = await fetch(`/api/credentials/${credentialId}`).then((r) => r.json());
    if (updated.data) setAccessTargetCredential(updated.data);
  };

  return (
    <div className="space-y-6">
      <p className="rounded-xl border border-[#ede8df] bg-white p-4 text-sm text-stone-600">Add an account, link its projects, then save its password or token in the encrypted secret panel. Access is granted separately.</p>
      {listError&&<p role="alert" className="text-sm text-red-700">{listError} <button className="underline" onClick={()=>void fetchCredentials()}>Retry</button></p>}
      {/* Header Bento / Title */}
      {deepLinkError&&<p role="alert" className="text-sm text-red-700">{deepLinkError}</p>}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
              Accounts & credentials
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Encrypted access
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Account ownership, project links and encrypted passwords or tokens.
          </p>
        </div>
      </div>

      {/* Metrics Bento Grid */}
      <details className="rounded-xl border border-stone-200 p-3"><summary className="cursor-pointer text-sm text-stone-500">Summary of loaded records</summary>      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <BentoStatCard
          title="Total Registered Accounts"
          value={isLoading || listError ? null : stats.total}
          subtitle="Vault-referenced identities"
          icon={KeyRound}
          iconColor="text-[#c2410c] dark:text-orange-400"
          iconBg="bg-[#fff7ed] dark:bg-orange-950/50"
        />
        <BentoStatCard
          title="Shared Agency Accounts"
          value={isLoading || listError ? null : stats.shared}
          subtitle="Cross-product infrastructure"
          icon={Share2}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-50 dark:bg-blue-950/50"
        />
        <BentoStatCard
          title="MFA Protected"
          value={isLoading || listError ? null : stats.mfaCount}
          subtitle={isLoading || listError ? "Coverage unavailable" : `${Math.round((stats.mfaCount / (stats.total || 1)) * 100)}% coverage`}
          icon={ShieldCheck}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-50 dark:bg-emerald-950/50"
        />
        <BentoStatCard
          title="Unverified / Expired"
          value={isLoading || listError ? null : stats.unverifiedOrExpired}
          subtitle="Requires attention or audit"
          icon={AlertTriangle}
          iconColor="text-amber-600 dark:text-amber-400"
          iconBg="bg-amber-50 dark:bg-amber-950/50"
        />
      </div>

</details>
      {/* Main Table View */}
      <CredentialListTable
        credentials={credentials}
        totalCount={totalCount}
        isLoading={isLoading}
        onSearch={setSearchTerm}
        onCategoryFilter={setCategoryFilter}
        onVaultFilter={setVaultFilter}
        onStatusFilter={setStatusFilter}
        onViewDetails={(cred) => {
          setSelectedCredential(cred);
          setIsDetailDrawerOpen(true);
        }}
        onEdit={(cred) => {
          setEditingCredential(cred);
          setIsFormModalOpen(true);
        }}
        onManageAccess={(cred) => {
          setAccessTargetCredential(cred);
          setIsAccessModalOpen(true);
        }}
        onArchive={handleArchive}
        onAddNew={() => {
          setEditingCredential(null);
          setIsFormModalOpen(true);
        }}
        isCoFounder={isCoFounder}
      />

      {/* Create / Edit Modal */}
      {isFormModalOpen&&<CredentialFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingCredential(null);
        }}
        onSubmit={handleCreateOrUpdate}
        initialData={editingCredential}
        clients={clients}
        projects={projects}
        sites={sites}
      />}

      {/* Detail Drawer */}
      {isDetailDrawerOpen&&<CredentialDetailDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => {
          setIsDetailDrawerOpen(false);if(linkedRecord.id)linkedRecord.clear();
          setSelectedCredential(null);
        }}
        credential={selectedCredential}
        onEdit={(cred) => {
          setIsDetailDrawerOpen(false);
          setEditingCredential(cred);
          setIsFormModalOpen(true);
        }}
        onManageAccess={(cred) => {
          setIsDetailDrawerOpen(false);
          setAccessTargetCredential(cred);
          setIsAccessModalOpen(true);
        }}
        isCoFounder={isCoFounder}
      />}

      {/* Access Management Modal */}
      {isAccessModalOpen&&<CredentialAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => {
          setIsAccessModalOpen(false);
          setAccessTargetCredential(null);
        }}
        credential={accessTargetCredential}
        teamMembers={teamMembers}
        onGrantAccess={handleGrantAccess}
        onRevokeAccess={handleRevokeAccess}
      />}
    </div>
  );
}

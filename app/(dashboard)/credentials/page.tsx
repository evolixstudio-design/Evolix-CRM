"use client";

import * as React from "react";
import { BentoStatCard } from "@/components/ui/bento-card";
import { CredentialListTable } from "@/components/credentials/credential-list-table";
import { CredentialFormModal } from "@/components/credentials/credential-form-modal";
import { CredentialDetailDrawer } from "@/components/credentials/credential-detail-drawer";
import { CredentialAccessModal } from "@/components/credentials/credential-access-modal";
import {
  KeyRound,
  ShieldCheck,
  Share2,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { AuthUser } from "@/types";

export default function CredentialsPage() {
  const [currentUser, setCurrentUser] = React.useState<AuthUser | null>(null);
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

  // Fetch current user
  React.useEffect(() => {
    async function loadUser() {
      try {
        const res = await fetch("/api/auth/me");
        if (res.ok) {
          const json = await res.json();
          setCurrentUser(json.user || json.data);
        }
      } catch (err) {
        console.error("Failed to load user:", err);
      }
    }
    loadUser();
  }, []);

  // Fetch references (clients, sites, team)
  React.useEffect(() => {
    async function loadReferences() {
      try {
        const [cRes, sRes, tRes] = await Promise.all([
          fetch("/api/clients?limit=100"),
          fetch("/api/sites?limit=100"),
          fetch("/api/team"),
        ]);

        if (cRes.ok) {
          const cData = await cRes.json();
          const clientList = Array.isArray(cData.data?.clients)
            ? cData.data.clients
            : Array.isArray(cData.data)
            ? cData.data
            : [];
          setClients(clientList.map((c: any) => ({ id: c.id, name: c.name })));
        }
        if (sRes.ok) {
          const sData = await sRes.json();
          const siteList = Array.isArray(sData.data?.sites)
            ? sData.data.sites
            : Array.isArray(sData.data)
            ? sData.data
            : [];
          setSites(siteList.map((s: any) => ({ id: s.id, name: s.name })));
        }
        if (tRes.ok) {
          const tData = await tRes.json();
          const teamList = Array.isArray(tData.data?.users)
            ? tData.data.users
            : Array.isArray(tData.data)
            ? tData.data
            : [];
          setTeamMembers(teamList);
        }
      } catch (e) {
        console.error("Failed to load credential form references:", e);
      }
    }
    loadReferences();
  }, []);

  // Fetch credentials list
  const fetchCredentials = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set("search", searchTerm);
      if (categoryFilter) params.set("category", categoryFilter);
      if (vaultFilter) params.set("vaultProvider", vaultFilter);
      if (statusFilter) params.set("verificationStatus", statusFilter);
      params.set("limit", "50");

      const res = await fetch(`/api/credentials?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setCredentials(json.data || []);
        setTotalCount(json.pagination?.total || (json.data || []).length);
      }
    } catch (err) {
      console.error("Failed to fetch credentials:", err);
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, categoryFilter, vaultFilter, statusFilter]);

  React.useEffect(() => {
    fetchCredentials();
  }, [fetchCredentials]);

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
      {/* Header Bento / Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-50">
              Credentials Registry
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Zero-Secret Mode
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Secure metadata index & external vault pointers for agency, client, and infrastructure accounts.
          </p>
        </div>
      </div>

      {/* Metrics Bento Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <BentoStatCard
          title="Total Registered Accounts"
          value={stats.total}
          subtitle="Vault-referenced identities"
          icon={KeyRound}
          iconColor="text-[#c2410c] dark:text-orange-400"
          iconBg="bg-[#fff7ed] dark:bg-orange-950/50"
        />
        <BentoStatCard
          title="Shared Agency Accounts"
          value={stats.shared}
          subtitle="Cross-product infrastructure"
          icon={Share2}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-50 dark:bg-blue-950/50"
        />
        <BentoStatCard
          title="MFA Protected"
          value={stats.mfaCount}
          subtitle={`${Math.round((stats.mfaCount / (stats.total || 1)) * 100)}% coverage`}
          icon={ShieldCheck}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-50 dark:bg-emerald-950/50"
        />
        <BentoStatCard
          title="Unverified / Expired"
          value={stats.unverifiedOrExpired}
          subtitle="Requires attention or audit"
          icon={AlertTriangle}
          iconColor="text-amber-600 dark:text-amber-400"
          iconBg="bg-amber-50 dark:bg-amber-950/50"
        />
      </div>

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
      <CredentialFormModal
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
      />

      {/* Detail Drawer */}
      <CredentialDetailDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => {
          setIsDetailDrawerOpen(false);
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
      />

      {/* Access Management Modal */}
      <CredentialAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => {
          setIsAccessModalOpen(false);
          setAccessTargetCredential(null);
        }}
        credential={accessTargetCredential}
        teamMembers={teamMembers}
        onGrantAccess={handleGrantAccess}
        onRevokeAccess={handleRevokeAccess}
      />
    </div>
  );
}

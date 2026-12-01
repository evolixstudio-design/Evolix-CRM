"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useRecordLink} from '@/components/ui/use-record-link';
import { Plus, Users, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ClientFilterBar } from "@/components/clients/client-filter-bar";
import { ClientListTable } from "@/components/clients/client-list-table";
const ClientFormModal = nextDynamic(() => import("@/components/clients/client-form-modal").then(module => module.ClientFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const ClientProfileModal = nextDynamic(() => import("@/components/clients/client-profile-modal").then(module => module.ClientProfileModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const OpportunityWizardModal = nextDynamic(() => import("@/components/opportunities/opportunity-wizard-modal").then(module => module.OpportunityWizardModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const WhatsAppMessageModal = nextDynamic(() => import("@/components/communications/whatsapp-message-modal").then(module => module.WhatsAppMessageModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import { ClientItem } from "@/types/client";

export default function ClientsPage() {
  const linkedRecord=useRecordLink('clientId');
  React.useEffect(()=>{const id=linkedRecord.id;if(!id){setIsProfileOpen(false);return;}const c=new AbortController();fetch('/api/clients/'+encodeURIComponent(id),{signal:c.signal,cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error?.message||'Could not open client.');setSelectedClientProfile(j.data);setIsProfileOpen(true)}).catch(e=>{if(!c.signal.aborted)setErrorMsg(e.message)});return()=>c.abort()},[linkedRecord.id]);
  const [clients, setClients] = React.useState<ClientItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // User role context
  const [userRole, setUserRole] = React.useState<string>("CO_FOUNDER");

  // Filters state
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");

  // Team members list
  const [coFounders, setCoFounders] = React.useState<{ id: string; name: string }[]>([]);
  const [interns, setInterns] = React.useState<{ id: string; name: string }[]>([]);

  // Modals state
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [editingClient, setEditingClient] = React.useState<ClientItem | null>(null);
  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const [selectedClientProfile, setSelectedClientProfile] = React.useState<ClientItem | null>(null);
  const [deletingClient, setDeletingClient] = React.useState<ClientItem | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Opportunity & WhatsApp Modal state
  const [isOpportunityOpen, setIsOpportunityOpen] = React.useState(false);
  const [opportunityClient, setOpportunityClient] = React.useState<ClientItem | null>(null);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = React.useState(false);
  const [whatsAppClient, setWhatsAppClient] = React.useState<ClientItem | null>(null);

  const fetchUserRole = React.useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me");
      const meJson = await meRes.json();
      if (meJson.success && meJson.data?.role) {
        setUserRole(meJson.data.role);
      }

    } catch (e) {
      console.error("Failed user context fetch:", e);
    }
  }, []);

  React.useEffect(() => {
    if (!isFormOpen) return;
    const controller = new AbortController();
    const fetchTeam = async () => {
      try {
      const teamRes = await fetch("/api/team", {signal:controller.signal,cache:'no-store'});
      const teamJson = await teamRes.json();
      if (!teamRes.ok || !teamJson.success) throw new Error('Could not load team choices. Close and reopen the form to retry.');
      if (teamJson.success && Array.isArray(teamJson.data)) {
        setCoFounders(
          teamJson.data
            .filter((m: { role: string; id: string; name: string }) => m.role === "CO_FOUNDER")
            .map((m: { id: string; name: string }) => ({ id: m.id, name: m.name }))
        );
        setInterns(
          teamJson.data
            .filter((m: { role: string; id: string; name: string }) => m.role === "INTERN")
            .map((m: { id: string; name: string }) => ({ id: m.id, name: m.name }))
        );
      }
      } catch (e) {
        if(!controller.signal.aborted)setToast({type:'error',title:'Team choices unavailable',message:e instanceof Error?e.message:'Close and reopen the form to retry.'});
      }
    };
    void fetchTeam();
    return () => controller.abort();
  }, [isFormOpen]);

  const fetchClients = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "10");
      if (search) params.set("search", search);
      if (statusFilter) params.set("status", statusFilter);

      const res = await fetch(`/api/clients?${params.toString()}`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message || "Failed to fetch clients.");
        setIsLoading(false);
        return;
      }

      setClients(json.data.clients);
      setTotal(json.data.total);
      setTotalPages(json.data.totalPages);
    } catch {
      setErrorMsg("Network error fetching clients.");
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter]);

  React.useEffect(() => {
    fetchUserRole();
  }, [fetchUserRole]);

  React.useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const handleResetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setPage(1);
  };

  const handleCreateOpen = () => {
    setEditingClient(null);
    setIsFormOpen(true);
  };

  const handleEditOpen = (client: ClientItem) => {
    setEditingClient(client);
    setIsFormOpen(true);
  };

  const handleViewProfile = async (client: ClientItem) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/clients/${client.id}`);
      const json = await res.json();

      if (res.ok && json.success) {
        setSelectedClientProfile(json.data);
        setIsProfileOpen(true);
      } else {
        setToast({ type: "error", title: "Access Error", message: json.error?.message || "Client profile restricted." });
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to load client profile." });
    } finally {
      setIsLoading(false);
    }
  };

  const handleFormSubmit = async (formData: Record<string, unknown>) => {
    try {
      const isEditing = Boolean(editingClient);
      const url = isEditing ? `/api/clients/${editingClient!.id}` : "/api/clients";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({
          type: "error",
          title: "Save Failed",
          message: json.error?.message || "Failed to save client.",
        });
        return;
      }

      setToast({
        type: "success",
        title: isEditing ? "Client Updated" : "Client Created",
        message: `Successfully saved ${json.data.name}`,
      });
      setIsFormOpen(false);
      fetchClients();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error saving client." });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingClient) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/clients/${deletingClient.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({
          type: "error",
          title: "Delete Failed",
          message: json.error?.message || "Failed to delete client account.",
        });
        return;
      }
      setToast({
        type: "success",
        title: "Client Archived",
        message: `Archived client account ${deletingClient.name} (preserved in Archive Vault).`,
      });
      setDeletingClient(null);
      fetchClients();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error deleting client." });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Clients</h1>
            <Badge variant={userRole === "CO_FOUNDER" ? "default" : "info"}>
              {userRole === "CO_FOUNDER" ? "All Accounts" : "Assigned Accounts"}
            </Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Client directory, contact details, account managers, and associated projects.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchClients}
            title="Refresh"
            className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
          {userRole === "CO_FOUNDER" && (
            <Button variant="primary" size="sm" onClick={handleCreateOpen} className="rounded-xl">
              <Plus className="h-4 w-4 mr-1.5" />
              Add Client
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <ClientFilterBar
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        onResetFilters={handleResetFilters}
      />

      {/* Main Table / States */}
      {errorMsg ? (
        <ErrorState title="Error Loading Clients" message={errorMsg} onRetry={fetchClients} />
      ) : isLoading ? (
        <LoadingState label="Loading clients directory..." />
      ) : clients.length === 0 ? (
        <EmptyState
          title="No Clients Found"
          description={
            search || statusFilter
              ? "No clients match your active search filters."
              : userRole === "INTERN"
              ? "You do not have any assigned clients at the moment."
              : "No clients exist in the system yet. Click 'Add Client' to create your first account."
          }
          actionLabel={search || statusFilter ? "Reset Filters" : userRole === "CO_FOUNDER" ? "Add Client" : undefined}
          onAction={search || statusFilter ? handleResetFilters : handleCreateOpen}
          icon={<Users className="h-6 w-6" />}
        />
      ) : (
        <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-hidden">
          <ClientListTable
            clients={clients}
            userRole={userRole}
            onViewProfile={handleViewProfile}
            onEditClient={handleEditOpen}
            onDeleteClient={setDeletingClient}
            onNewOpportunity={(client) => {
              setOpportunityClient(client);
              setIsOpportunityOpen(true);
            }}
            onWhatsAppMessage={(client) => {
              setWhatsAppClient(client);
              setIsWhatsAppOpen(true);
            }}
          />

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs">
              <span className="text-stone-500 font-medium">
                Showing Page {page} of {totalPages} ({total} total clients)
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

      {/* Form Drawer (Create / Edit) */}
      {(isFormOpen) && <ClientFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSubmit={handleFormSubmit}
        client={editingClient}
        coFounders={coFounders}
        interns={interns}
        userRole={userRole}
      />}

      {/* Client Profile Modal */}
      {(isProfileOpen) && <ClientProfileModal
        isOpen={isProfileOpen}
        onClose={() => {setIsProfileOpen(false);if(linkedRecord.id)linkedRecord.clear()}}
        client={selectedClientProfile}
        userRole={userRole}
      />}

      {/* New Opportunity Wizard Modal */}
      {opportunityClient && (
        <OpportunityWizardModal
          isOpen={isOpportunityOpen}
          onClose={() => {
            setIsOpportunityOpen(false);
            setOpportunityClient(null);
          }}
          clientId={opportunityClient.id}
          clientName={opportunityClient.companyName || opportunityClient.name}
          clientProjects={opportunityClient.projects?.map((p: { id: string; name: string; contractValue?: number | string | null }) => ({
            id: p.id,
            name: p.name,
            contractValue: p.contractValue ? Number(p.contractValue) : null,
          }))}
          onSuccess={() => {
            setToast({
              type: "success",
              title: "Opportunity Created",
              message: "The new client request has been classified and routed successfully.",
            });
            fetchClients();
          }}
        />
      )}

      {/* Zero-Cost WhatsApp Click-to-Chat Modal */}
      {whatsAppClient && (
        <WhatsAppMessageModal
          isOpen={isWhatsAppOpen}
          onClose={() => {
            setIsWhatsAppOpen(false);
            setWhatsAppClient(null);
          }}
          recipientName={whatsAppClient.name}
          recipientPhone={whatsAppClient.phone || whatsAppClient.whatsapp || ""}
          clientId={whatsAppClient.id}
          defaultTemplateKey="LEAD_ACKNOWLEDGEMENT"
          variables={{
            contactName: whatsAppClient.name,
            companyName: whatsAppClient.companyName || "your business",
          }}
          onSentConfirmed={() => {
            setToast({
              type: "success",
              title: "Message Logged",
              message: "WhatsApp communication recorded as sent.",
            });
          }}
        />
      )}

      {/* Confirm Client Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingClient)}
        onClose={() => setDeletingClient(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Client Account"
        description={`Are you sure you want to permanently delete '${deletingClient?.name}'? This action cannot be undone.`}
        confirmLabel={isDeleting ? "Deleting..." : "Delete Account"}
        variant="destructive"
        isLoading={isDeleting}
      />
    </div>
  );
}

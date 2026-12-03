"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { UserPlus, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Toast } from "@/components/ui/toast";
import { TeamListTable } from "@/components/team/team-list-table";
import { UserCreateModal } from "@/components/team/intern-form-modal";
import { TeamMemberDetailsModal } from "@/components/team/team-member-details-modal";
import { UserEditModal } from "@/components/team/user-edit-modal";
import { TeamMemberItem } from "@/types/team";

export default function TeamPage() {
  const [roleFilter,setRoleFilter]=React.useState(''),[assignmentFilter,setAssignmentFilter]=React.useState('ALL');
  const [members, setMembers] = React.useState<TeamMemberItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Modals state
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [creationErrors, setCreationErrors] = React.useState<Record<string, string[]>>({});
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [selectedMemberDetails, setSelectedMemberDetails] = React.useState<TeamMemberItem | null>(null);

  const [editingMember, setEditingMember] = React.useState<TeamMemberItem | null>(null);

  const fetchTeamMembers = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/team");
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message || "Failed to load team directory.");
        setIsLoading(false);
        return;
      }
      setMembers(json.data);
    } catch {
      setErrorMsg("Network error loading team members.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchTeamMembers();
  }, [fetchTeamMembers]);

  const handleCreateUserSubmit = async (formData: any) => {
    setCreationErrors({});
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const fields: Record<string, string[]> = json.error?.fields || {};
        setCreationErrors(fields);
        setToast({ type: "error", title: "Creation Failed", message: Object.values(fields).flat().join(" ") || json.error?.message || "Failed to create user." });
        return;
      }
      setToast({
        type: "success",
        title: "User Created",
        message: `Successfully provisioned credentials for ${json.data.name} (${json.data.role}).`,
      });
      setIsFormOpen(false);
      fetchTeamMembers();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error saving user." });
    }
  };

  const handleViewDetails = async (member: TeamMemberItem) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/team/${member.id}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setSelectedMemberDetails(json.data);
        setIsDetailsOpen(true);
      } else {
        setToast({ type: "error", title: "Access Error", message: json.error?.message || "Failed to load dossier." });
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to fetch workload details." });
    } finally {
      setIsLoading(false);
    }
  };

  if (errorMsg && errorMsg.includes("Access Denied")) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-3xl border border-[#ede8df] shadow-xs text-center">
          <ShieldAlert className="h-12 w-12 text-rose-500 mb-3" />
          <h3 className="text-lg font-bold text-stone-900">Access Restricted</h3>
          <p className="text-xs text-stone-500 max-w-md mt-1">
            User Management and Team Directory configuration are restricted to Co-Founders.
          </p>
        </div>
      </div>
    );
  }

  const cofoundersCount = members.filter((m) => m.role === "CO_FOUNDER").length;
  const employeesCount = members.filter((m) => m.role === "EMPLOYEE").length;
  const internsCount = members.filter((m) => m.role === "INTERN").length;

  return (
    <div className="space-y-6">
      {toast && (
        <Toast
          type={toast.type}
          title={toast.title}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#ede8df] pb-4 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">User Management</h1>
          <p className="text-xs text-stone-500 font-medium mt-1">
            Team directory, roles, departments, responsibilities & operational workload tracking
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => { setCreationErrors({}); setIsFormOpen(true); }}
          className="rounded-xl"
        >
          <UserPlus className="h-4 w-4 mr-1.5" />
          Add Team Member
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Total Users</span>
          <span className="text-2xl font-black text-stone-900 block">{members.length}</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Co-Founders</span>
          <span className="text-2xl font-black text-[#c2410c] block">{cofoundersCount}</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Employees</span>
          <span className="text-2xl font-black text-emerald-600 block">{employeesCount}</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#ede8df] shadow-xs space-y-1">
          <span className="text-xs text-stone-400 font-semibold uppercase block">Interns</span>
          <span className="text-2xl font-black text-stone-700 block">{internsCount}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-3"><label htmlFor="team-role-filter" className="text-sm">Role<select aria-label="Role" id="team-role-filter" className="ml-2 rounded border p-2" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="">All roles</option><option value="CO_FOUNDER">Founder</option><option value="EMPLOYEE">Employee</option><option value="INTERN">Intern</option></select></label><label htmlFor="team-assignment-filter" className="text-sm">Assignment<select aria-label="Assignment" id="team-assignment-filter" className="ml-2 rounded border p-2" value={assignmentFilter} onChange={e=>setAssignmentFilter(e.target.value)}><option value="ALL">All people</option><option value="ASSIGNED">Open tasks or projects</option><option value="AVAILABLE">No open assignments</option></select></label><p className="text-xs text-stone-500">Workload counts open assigned tasks and active project memberships; it does not measure hours or availability.</p></div>
      {/* Table */}
      {isLoading ? (
        <LoadingState label="Loading user directory & workloads..." />
      ) : members.length === 0 ? (
        <EmptyState
          title="No Users Registered"
          description="Register user accounts to manage team responsibilities."
          actionLabel="Add Team Member"
          onAction={() => { setCreationErrors({}); setIsFormOpen(true); }}
        />
      ) : (
        <div className="border border-[#ede8df] rounded-3xl bg-white shadow-xs overflow-hidden">
          <TeamListTable
            members={members.filter(m=>(!roleFilter||m.role===roleFilter)&&(assignmentFilter==='ALL'||(assignmentFilter==='ASSIGNED')===(m.workload.activeTasksCount+m.workload.activeProjectsCount>0)))}
            onViewDetails={handleViewDetails}
            onEditMember={(m) => setEditingMember(m)}
          />
        </div>
      )}

      {/* Modals */}
      <UserCreateModal
        isOpen={isFormOpen}
        onClose={() => { setCreationErrors({}); setIsFormOpen(false); }}
        onSubmit={handleCreateUserSubmit}
        fieldErrors={creationErrors}
      />

      <TeamMemberDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        member={selectedMemberDetails} onToggleStatus={async member=>{setIsDetailsOpen(false);setEditingMember(member)}}
      />

      <UserEditModal
        isOpen={!!editingMember}
        onClose={() => setEditingMember(null)}
        member={editingMember}
        onSuccess={fetchTeamMembers}
      />
    </div>
  );
}

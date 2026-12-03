"use client";
import nextDynamic from "next/dynamic";

export const dynamic = "force-dynamic";

import * as React from "react";
import {useWorkspaceUser} from '@/components/layout/workspace-user';
import {useRecordLink} from '@/components/ui/use-record-link';
import { Plus, FolderKanban, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
import { ProjectFilterBar } from "@/components/projects/project-filter-bar";
import { ProjectListTable } from "@/components/projects/project-list-table";
const ProjectFormModal = nextDynamic(() => import("@/components/projects/project-form-modal").then(module => module.ProjectFormModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
const ProjectDetailsModal = nextDynamic(() => import("@/components/projects/project-details-modal").then(module => module.ProjectDetailsModal), {loading: () => <p role="status" className="p-3 text-sm text-stone-600">Loading…</p>});
import { ProjectItem } from "@/types/project";

export default function ProjectsPage() {
  const [projects, setProjects] = React.useState<ProjectItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // User role & context lists
  const userRole=useWorkspaceUser()?.role||'INTERN';
  const [clients, setClients] = React.useState<{ id: string; name: string }[]>([]);
  const [teamMembers, setTeamMembers] = React.useState<{ id: string; name: string }[]>([]);

  // Modals state
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [editingProject, setEditingProject] = React.useState<ProjectItem | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [selectedProjectDetails, setSelectedProjectDetails] = React.useState<ProjectItem | null>(null);

  // Filters state
  const [atRisk,setAtRisk]=React.useState(false);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [priorityFilter, setPriorityFilter] = React.useState("");
  const [serviceTypeFilter, setServiceTypeFilter] = React.useState("");

  const fetchProjects = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "10");
      if (search) params.set('search', search);
      if(atRisk)params.set('atRisk','true');
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (serviceTypeFilter) params.set("serviceType", serviceTypeFilter);

      const res = await fetch(`/api/projects?${params.toString()}&view=summary`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message || "Failed to fetch projects.");
        setIsLoading(false);
        return;
      }

      setProjects(json.data.projects);
      setTotal(json.data.total);
      setTotalPages(json.data.totalPages);
    } catch {
      setErrorMsg("Network error fetching projects.");
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter, priorityFilter, serviceTypeFilter,atRisk]);



  React.useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const linkedRecord=useRecordLink('projectId');
  React.useEffect(() => {
    const projectId = linkedRecord.id;
    if (!projectId) {setIsDetailsOpen(false);return;}
    const controller = new AbortController();
    fetch(`/api/projects/${encodeURIComponent(projectId)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error?.message || "Could not load the linked project.");
        setSelectedProjectDetails(result.data);
        setIsDetailsOpen(true);
      }).catch((error) => {
        if (error.name !== "AbortError") setToast({ type: "error", title: "Project unavailable", message: error.message });
      });
    return () => controller.abort();
  }, [linkedRecord.id]);

  const handleResetFilters = () => {
    setSearch("");
    setStatusFilter("");
    setPriorityFilter("");
    setServiceTypeFilter("");
    setPage(1);
  };

  const handleCreateOpen = () => {
    setEditingProject(null);
    setIsFormOpen(true);
  };

  const handleEditOpen = async (project: ProjectItem) => {
    setIsLoading(true);
    try {
      const response=await fetch(`/api/projects/${project.id}`,{cache:'no-store'});
      const result=await response.json();
      if(!response.ok||!result.success)throw new Error(result.error?.message||'Could not load this project for editing. Retry from the project row.');
      setEditingProject(result.data);
      setIsFormOpen(true);
    } catch(error) {
      setToast({type:'error',title:'Project not loaded',message:error instanceof Error?error.message:'Retry loading the project before editing.'});
    } finally {setIsLoading(false);}
  };

  const handleViewDetails = async (project: ProjectItem) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`);
      const json = await res.json();

      if (res.ok && json.success) {
        setSelectedProjectDetails(json.data);
        setIsDetailsOpen(true);
      } else {
        setToast({ type: "error", title: "Access Error", message: json.error?.message || "Project details restricted." });
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to load project details." });
    } finally {
      setIsLoading(false);
    }
  };

  const handleFormSubmit = async (formData: Record<string, unknown>) => {
    try {
      const isEditing = Boolean(editingProject);
      const url = isEditing ? `/api/projects/${editingProject!.id}` : "/api/projects";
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
          message: json.error?.message || "Failed to save project.",
        });
        return;
      }

      setToast({
        type: "success",
        title: isEditing ? "Project Updated" : "Project Created",
        message: `Successfully saved ${json.data.name}`,
      });
      setIsFormOpen(false);
      fetchProjects();
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error saving project." });
    }
  };

  const handleAddMember = async (projectId: string, memberUserId: string) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: memberUserId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Error", message: json.error?.message || "Failed to add member." });
        return;
      }

      setSelectedProjectDetails(json.data);
      setToast({ type: "success", title: "Member Added", message: "Successfully assigned team member to project." });
      fetchProjects();
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to add team member." });
    }
  };

  const handleRemoveMember = async (projectId: string, memberUserId: string) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/members?userId=${memberUserId}`, {
        method: "DELETE",
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Error", message: json.error?.message || "Failed to remove member." });
        return;
      }

      setSelectedProjectDetails(json.data);
      setToast({ type: "success", title: "Member Removed", message: "Successfully unassigned team member from project." });
      fetchProjects();
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to remove team member." });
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
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Projects</h1>
            <Badge variant={userRole === "CO_FOUNDER" ? "default" : "info"}>
              {userRole === "CO_FOUNDER" ? "All Projects" : "Assigned Projects"}
            </Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Track client deliverables, team member assignments, deadlines, and task completion.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchProjects}
            title="Refresh"
            className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
          {userRole === "CO_FOUNDER" && (
            <Button variant="primary" size="sm" onClick={handleCreateOpen} className="rounded-xl">
              <Plus className="h-4 w-4 mr-1.5" />
              Add Project
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <Button size="sm" variant={atRisk?"primary":"outline"} aria-pressed={atRisk} onClick={()=>{setAtRisk(value=>!value);setPage(1)}}>At risk: overdue, delayed or missing owner</Button>
      <ProjectFilterBar
        search={search}
        onSearchChange={setSearch}
        status={statusFilter}
        onStatusChange={setStatusFilter}
        priority={priorityFilter}
        onPriorityChange={setPriorityFilter}
        serviceType={serviceTypeFilter}
        onServiceTypeChange={setServiceTypeFilter}
        onResetFilters={handleResetFilters}
      />

      {/* Main Table / States */}
      {errorMsg ? (
        <ErrorState title="Error Loading Projects" message={errorMsg} onRetry={fetchProjects} />
      ) : isLoading ? (
        <LoadingState label="Loading projects..." />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No Projects Found"
          description={
            search || statusFilter || priorityFilter || serviceTypeFilter
              ? "No projects match your active search filters."
              : userRole === "INTERN"
              ? "You are not assigned to any projects at the moment."
              : "No projects exist in the system yet. Click 'Add Project' to create your first project."
          }
          actionLabel={search || statusFilter ? "Reset Filters" : userRole === "CO_FOUNDER" ? "Add Project" : undefined}
          onAction={search || statusFilter ? handleResetFilters : handleCreateOpen}
          icon={<FolderKanban className="h-6 w-6" />}
        />
      ) : (
        <div className="rounded-3xl border border-[#ede8df] bg-white shadow-xs overflow-hidden">
          <ProjectListTable
            projects={projects}
            userRole={userRole}
            onViewDetails={handleViewDetails}
            onEditProject={handleEditOpen}
          />

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#ede8df] p-4 bg-[#faf8f5] text-xs">
              <span className="text-stone-500 font-medium">
                Showing Page {page} of {totalPages} ({total} total projects)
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
      {(isFormOpen) && <ProjectFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSubmit={handleFormSubmit}
        project={editingProject}
        clients={clients}
        teamMembers={teamMembers}
        userRole={userRole}
      />}

      {/* Project Details Modal */}
      {(isDetailsOpen) && <ProjectDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => {setIsDetailsOpen(false);if(linkedRecord.id)linkedRecord.clear()}}
        project={selectedProjectDetails}
        allTeamMembers={teamMembers}
        userRole={userRole}
        onAddMember={handleAddMember}
        onRemoveMember={handleRemoveMember}
        onRefreshProject={async () => {
          if (selectedProjectDetails) {
            await handleViewDetails(selectedProjectDetails);
          }
          await fetchProjects();
        }}
      />}
    </div>
  );
}

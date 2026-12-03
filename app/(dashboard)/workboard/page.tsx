"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import {
  ShieldAlert,
  FolderKanban,
  CheckSquare,
  Clock,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Filter,
  RefreshCw,
  Layers,
  Building,
  Check,
  X,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { Toast } from "@/components/ui/toast";
import { TaskDetailsModal } from "@/components/tasks/task-details-modal";
import { TaskStatus, TaskPriority } from "@prisma/client";
import { formatDate } from "@/lib/utils";

export default function WorkboardPage() {
  const [userRole, setUserRole] = React.useState<string>("CO_FOUNDER");
  const [isLoading, setIsLoading] = React.useState(true);
  const [isForbidden, setIsForbidden] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  // Workboard Data
  const [workboardData, setWorkboardData] = React.useState<any>(null);

  // Filters
  const [selectedLeaderId, setSelectedLeaderId] = React.useState<string>("");
  const [projectFilter, setProjectFilter] = React.useState<string>(()=>typeof window!=="undefined"?new URLSearchParams(window.location.search).get("projectId")||"":"");
  const [statusFilter, setStatusFilter] = React.useState<string>(()=>typeof window!=="undefined"?new URLSearchParams(window.location.search).get("status")||"":"");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("");
  const [dueDateFilter, setDueDateFilter] = React.useState<string>("");

  // Modals
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [selectedTaskDetails, setSelectedTaskDetails] = React.useState<any>(null);

  const fetchWorkboard = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const meRes = await fetch("/api/auth/me");
      const meJson = await meRes.json();
      if (meJson.success && meJson.data?.role) {
        setUserRole(meJson.data.role);
        if (meJson.data.role === "INTERN") {
          setIsForbidden(true);
          setIsLoading(false);
          return;
        }
      }

      const params = new URLSearchParams();
      if (selectedLeaderId) params.set("leaderId", selectedLeaderId);
      if (projectFilter) params.set("projectId", projectFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (dueDateFilter) params.set("dueDate", dueDateFilter);

      const res = await fetch(`/api/workboard?${params.toString()}`);
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      const json = await res.json();

      if (res.status === 403 || !res.ok) {
        if (res.status === 403) {
          setIsForbidden(true);
        } else {
          setErrorMsg(json.error?.message || "Failed to load Team Leader Workboard.");
        }
        setIsLoading(false);
        return;
      }

      setWorkboardData(json.data);
    } catch {
      setErrorMsg("Network error fetching Team Leader Workboard.");
    } finally {
      setIsLoading(false);
    }
  }, [selectedLeaderId, projectFilter, statusFilter, priorityFilter, dueDateFilter]);

  React.useEffect(() => {
    fetchWorkboard();
  }, [fetchWorkboard]);

  const handleResetFilters = () => {
    setSelectedLeaderId("");
    setProjectFilter("");
    setStatusFilter("");
    setPriorityFilter("");
    setDueDateFilter("");
  };

  const handleAcceptTask = async (taskId: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/accept`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Accept Failed", message: json.error?.message || "Failed to accept task." });
        return;
      }
      setToast({ type: "success", title: "Task Accepted", message: "Task assignment accepted successfully." });
      fetchWorkboard();
      if (selectedTaskDetails?.id === taskId) {
        setSelectedTaskDetails(json.data);
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error accepting task." });
    }
  };

  const handleDeclineTask = async (taskId: string, declineReason: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ declineReason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setToast({ type: "error", title: "Decline Failed", message: json.error?.message || "Failed to decline task." });
        return;
      }
      setToast({ type: "success", title: "Task Declined", message: "Task assignment declined." });
      fetchWorkboard();
      if (selectedTaskDetails?.id === taskId) {
        setSelectedTaskDetails(json.data);
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Network error declining task." });
    }
  };

  const handleStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setToast({ type: "success", title: "Status Updated", message: `Task status changed to ${newStatus.replace("_", " ")}` });
        fetchWorkboard();
        if (selectedTaskDetails?.id === taskId) {
          setSelectedTaskDetails(json.data);
        }
      }
    } catch {
      setToast({ type: "error", title: "Error", message: "Failed to update task status." });
    }
  };

  const handleViewTaskDetails = async (taskId: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setSelectedTaskDetails(json.data);
        setIsDetailsOpen(true);
      }
    } catch (e) {
      console.error("Failed to load task details:", e);
    }
  };

  // 403 Forbidden Component for Intern Rejection
  if (isForbidden) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        <div className="rounded-3xl border border-rose-200 bg-rose-50/70 p-8 text-center space-y-4 shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-stone-900">HTTP 403 — Access Forbidden</h2>
            <p className="text-xs text-stone-600 max-w-md mx-auto font-medium">
              The Team Leader Workboard is reserved strictly for Co-Founders. Intern accounts are not authorized to view operational workboards.
            </p>
          </div>
          <Badge variant="destructive" className="px-3 py-1 text-xs">
            Role: {userRole} (Access Denied)
          </Badge>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <LoadingState label="Loading Team Leader Workboard..." />;
  }

  if (errorMsg || !workboardData) {
    return <ErrorState title="Failed to Load Workboard" message={errorMsg || "No workboard data found."} onRetry={fetchWorkboard} />;
  }

  const { summary, projects, tasks, leadersWorkload, selectedLeader } = workboardData;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <Toast
          type={toast.type}
          title={toast.title}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <CheckSquare className="h-6 w-6 text-[#c2410c]" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Team Leader Workboard</h1>
            <Badge variant="peach" className="text-xs font-semibold">
              Co-Founder Only
            </Badge>
          </div>
          <p className="text-xs text-stone-500 mt-1 font-medium">
            Dedicated operational workboard for Team Leaders ({selectedLeader.name} &bull; {selectedLeader.domain}).
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <Button variant="outline" size="sm" onClick={fetchWorkboard} className="rounded-xl border-[#ede8df] hover:bg-[#faf8f5]">
            <RefreshCw className="h-4 w-4 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Leader Domain Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {leadersWorkload.map((leader: { userId: string; name: string; domain: string; assignedTasksCount: number; pendingAcceptanceCount: number; inProgressCount: number; overdueCount: number }) => {
          const isSelected = leader.userId === selectedLeader.id;
          return (
            <button
              key={leader.userId}
              type="button"
              onClick={() => setSelectedLeaderId(leader.userId)}
              className={`p-4 rounded-2xl border text-left transition-all ${
                isSelected
                  ? "bg-[#201d1a] text-white border-[#201d1a] shadow-sm ring-2 ring-[#c2410c]"
                  : "bg-white border-[#ede8df] text-stone-800 hover:border-[#fed7aa] hover:bg-[#faf8f5]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">{leader.name}</span>
                <Badge
                  variant={isSelected ? "secondary" : "outline"}
                  className="text-[10px] uppercase font-bold"
                >
                  {leader.assignedTasksCount} Tasks
                </Badge>
              </div>
              <p className={`text-xs mt-1 truncate ${isSelected ? "text-stone-300" : "text-stone-500"}`}>
                {leader.domain}
              </p>

              <div className="flex items-center space-x-3 mt-3 text-[11px]">
                <span className={isSelected ? "text-amber-300" : "text-[#c2410c] font-semibold"}>
                  {leader.pendingAcceptanceCount} Pending
                </span>
                <span className={isSelected ? "text-stone-300" : "text-stone-600 font-semibold"}>
                  {leader.inProgressCount} Active
                </span>
                {leader.overdueCount > 0 && (
                  <span className={isSelected ? "text-rose-300 font-bold" : "text-rose-600 font-bold"}>
                    {leader.overdueCount} Overdue
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Operational Metric Cards (8 Stat Cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="p-3 bg-white border border-[#ede8df] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">My Projects</span>
          <span className="text-xl font-black text-stone-900 block">{summary.myProjectsCount}</span>
        </div>

        <div className="p-3 bg-white border border-[#ede8df] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">My Tasks</span>
          <span className="text-xl font-black text-stone-900 block">{summary.myTasksCount}</span>
        </div>

        <div className="p-3 bg-[#fff7ed] border border-[#fed7aa] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-[#c2410c] uppercase tracking-wider block">Pending</span>
          <span className="text-xl font-black text-stone-900 block">{summary.pendingAcceptanceCount}</span>
        </div>

        <div className="p-3 bg-[#faf8f5] border border-[#ede8df] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider block">In Progress</span>
          <span className="text-xl font-black text-stone-900 block">{summary.inProgressCount}</span>
        </div>

        <div className="p-3 bg-[#faf8f5] border border-[#ede8df] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider block">Submitted</span>
          <span className="text-xl font-black text-stone-900 block">{summary.submittedCount}</span>
        </div>

        <div className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Completed</span>
          <span className="text-xl font-black text-emerald-950 block">{summary.completedCount}</span>
        </div>

        <div className="p-3 bg-rose-50/60 border border-rose-200 rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wider block">Overdue</span>
          <span className="text-xl font-black text-rose-950 block">{summary.overdueCount}</span>
        </div>

        <div className="p-3 bg-[#fff7ed] border border-[#fed7aa] rounded-2xl space-y-1">
          <span className="text-[10px] font-bold text-[#c2410c] uppercase tracking-wider block">Avg Progress</span>
          <span className="text-xl font-black text-[#c2410c] block">{summary.avgProgressPercentage}%</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl border border-[#ede8df] bg-white space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs font-bold text-stone-700">
            <Filter className="h-4 w-4 text-[#c2410c]" />
            <span>Filter Operational Workboard</span>
          </div>

          {(projectFilter || statusFilter || priorityFilter || dueDateFilter) && (
            <Button variant="ghost" size="sm" onClick={handleResetFilters} className="text-xs text-stone-500 rounded-xl">
              <X className="h-3.5 w-3.5 mr-1" />
              Reset Filters
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <Select
            placeholder="All Projects"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            options={projects.map((p: { id: string; name: string }) => ({ label: p.name, value: p.id }))}
            className="rounded-xl border-[#ede8df]"
          />

          <Select
            placeholder="All Statuses"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { label: "Assigned (Pending)", value: TaskStatus.ASSIGNED },
              { label: "Accepted", value: TaskStatus.ACCEPTED },
              { label: "Declined", value: TaskStatus.DECLINED },
              { label: "In Progress", value: TaskStatus.IN_PROGRESS },
              { label: "Submitted", value: TaskStatus.SUBMITTED },
              { label: "Completed", value: TaskStatus.COMPLETED },
              { label: "Blocked", value: TaskStatus.BLOCKED },
              { label: "Waiting Client", value: TaskStatus.WAITING_CLIENT },
            ]}
            className="rounded-xl border-[#ede8df]"
          />

          <Select
            placeholder="All Priorities"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            options={[
              { label: "Low", value: TaskPriority.LOW },
              { label: "Medium", value: TaskPriority.MEDIUM },
              { label: "High", value: TaskPriority.HIGH },
              { label: "Urgent", value: TaskPriority.URGENT },
            ]}
            className="rounded-xl border-[#ede8df]"
          />

          <Select
            placeholder="Due Date Filter"
            value={dueDateFilter}
            onChange={(e) => setDueDateFilter(e.target.value)}
            options={[
              { label: "Today", value: "today" },
              { label: "This Week", value: "week" },
              { label: "Overdue", value: "overdue" },
            ]}
            className="rounded-xl border-[#ede8df]"
          />
        </div>
      </div>

      {/* Main Workspace Layout (Projects Overview Left + Task Deliverables Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Projects under Selected Leader */}
        <div className="space-y-4">
          <div className="flex items-center space-x-2">
            <FolderKanban className="h-5 w-5 text-[#c2410c]" />
            <h2 className="text-base font-bold text-stone-900">
              Assigned Projects ({projects.length})
            </h2>
          </div>

          {projects.length === 0 ? (
            <div className="p-6 text-center rounded-2xl border border-[#ede8df] bg-white text-xs text-stone-400">
              No projects assigned to {selectedLeader.name}.
            </div>
          ) : (
            <div className="space-y-3">
              {projects.map((p: any) => (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl border border-[#ede8df] bg-white shadow-xs hover:border-[#fed7aa] transition-all space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-stone-900 text-sm">{p.name}</h3>
                      <p className="text-xs text-stone-500 font-medium flex items-center mt-0.5">
                        <Building className="h-3 w-3 mr-1 text-stone-400" />
                        {p.client?.name}
                      </p>
                    </div>
                    <Badge variant={p.status === "COMPLETED" ? "success" : "default"} className="text-[10px]">
                      {p.status}
                    </Badge>
                  </div>

                  {/* Project Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-stone-600">
                      <span>Milestones & Tasks</span>
                      <span className="text-[#c2410c]">{p.overallProgress || p.progressPercentage}%</span>
                    </div>
                    <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] rounded-full transition-all duration-300"
                        style={{ width: `${p.overallProgress || p.progressPercentage}%` }}
                      />
                    </div>
                  </div>

                  {/* Phases Mini Breakdown */}
                  {p.phases && p.phases.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[#ede8df]">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Phases</span>
                      <div className="flex flex-wrap gap-1">
                        {p.phases.map((ph: any) => (
                          <span
                            key={ph.id}
                            className={`text-[10px] px-2 py-0.5 rounded-lg border font-medium ${
                              ph.status === "COMPLETED"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : ph.status === "IN_PROGRESS"
                                ? "bg-[#fff7ed] border-[#fed7aa] text-[#c2410c]"
                                : "bg-[#faf8f5] border-[#ede8df] text-stone-600"
                            }`}
                          >
                            {ph.name} ({ph.progress}%)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-stone-400 pt-1 font-medium">
                    <span>Deadline: {p.deadline ? formatDate(p.deadline) : "None"}</span>
                    <span>{p.tasksCount} Tasks</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Task Queue & Kanban Deliverables */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <CheckSquare className="h-5 w-5 text-[#c2410c]" />
              <h2 className="text-base font-bold text-stone-900">
                Tasks & Deliverables Queue ({tasks.length})
              </h2>
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-[#ede8df] bg-white text-xs text-stone-400">
              No tasks currently in queue matching the active filters.
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((t: any) => (
                <div
                  key={t.id}
                  className={`p-4 rounded-2xl border transition-all space-y-2 bg-white ${
                    t.status === "ASSIGNED"
                      ? "border-[#fed7aa] bg-[#fff7ed]"
                      : t.status === "DECLINED"
                      ? "border-rose-200 bg-rose-50/30"
                      : "border-[#ede8df] hover:border-[#fed7aa]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => handleViewTaskDetails(t.id)}
                          className="font-bold text-sm text-stone-900 hover:text-[#c2410c] text-left"
                        >
                          {t.title}
                        </button>
                        <Badge
                          variant={
                            t.status === "ASSIGNED"
                              ? "warning"
                              : t.status === "ACCEPTED"
                              ? "info"
                              : t.status === "DECLINED"
                              ? "destructive"
                              : t.status === "COMPLETED"
                              ? "success"
                              : "default"
                          }
                          className="text-[10px]"
                        >
                          {t.status}
                        </Badge>
                      </div>

                      <p className="text-xs text-stone-500 font-medium">
                        Client: {t.client.name} &bull; Project: {t.project.name}
                        {t.phase && ` &bull; Phase: ${t.phase.name}`}
                      </p>
                    </div>

                    <div className="flex items-center space-x-1">
                      {/* Accept / Decline Quick Actions */}
                      {t.status === "ASSIGNED" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const r = prompt("Reason for declining task:");
                              if (r) handleDeclineTask(t.id, r);
                            }}
                            className="h-7 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 rounded-xl"
                          >
                            <X className="h-3 w-3 mr-1" />
                            Decline
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => handleAcceptTask(t.id)}
                            className="h-7 text-xs rounded-xl"
                          >
                            <Check className="h-3 w-3 mr-1" />
                            Accept
                          </Button>
                        </>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleViewTaskDetails(t.id)}
                        className="h-7 text-xs rounded-xl text-stone-600 hover:text-stone-900 hover:bg-[#faf8f5]"
                      >
                        Details &rarr;
                      </Button>
                    </div>
                  </div>

                  {t.declineReason && (
                    <div className="text-xs p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                      <strong>Decline Reason:</strong> {t.declineReason}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-stone-400 border-t border-[#ede8df] pt-2 font-medium">
                    <span>Priority: {t.priority}</span>
                    <span>Due: {t.dueDate ? formatDate(t.dueDate) : "No Due Date"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Task Details Modal Integration */}
      <TaskDetailsModal
        isOpen={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        task={selectedTaskDetails}
        userRole={userRole}
        onStatusChange={handleStatusChange}
        onAcceptTask={handleAcceptTask}
        onDeclineTask={handleDeclineTask}
        onAddComment={async (taskId, content) => {
          const response=await fetch(`/api/tasks/${taskId}/comments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
          });
          const result=await response.json();if(!response.ok||!result.success)throw new Error(result.error?.message||"Could not post comment. Your draft is retained.");
          setSelectedTaskDetails(result.data);
        }}
      />
    </div>
  );
}

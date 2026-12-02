"use client";

import * as React from "react";
import {
  Building,
  Users,
  CheckSquare,
  UserPlus,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {LookupSelect} from '@/components/ui/lookup-select';
import { ProjectItem } from "@/types/project";
import { formatDate } from "@/lib/utils";
import { NoteAttachments } from "@/components/ui/note-attachments";
import { ProjectPhasesPanel } from "@/components/projects/project-phases-panel";
import { ProjectWorkflowPanel } from './project-workflow-panel';
import { ProjectInfrastructurePanel } from './project-infrastructure-panel';

export interface ProjectDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectItem | null;
  allTeamMembers: { id: string; name: string }[];
  userRole?: string;
  onAddMember: (projectId: string, userId: string) => Promise<void>;
  onRemoveMember: (projectId: string, userId: string) => Promise<void>;
  onRefreshProject?: () => Promise<void>;
  isLoading?: boolean;
}

export function ProjectDetailsModal({
  isOpen,
  onClose,
  project,
  allTeamMembers,
  userRole = "CO_FOUNDER",
  onAddMember,
  onRemoveMember,
  onRefreshProject,
}: ProjectDetailsModalProps) {
  const [selectedMemberToAdd, setSelectedMemberToAdd] = React.useState("");
  const [tab,setTab]=React.useState("delivery");
  if (!project) return null;

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberToAdd) return;
    await onAddMember(project.id, selectedMemberToAdd);
    setSelectedMemberToAdd("");
  };

  const handleDummyRefresh = async () => {
    if (onRefreshProject) {
      await onRefreshProject();
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#ede8df] pb-4 gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-xl font-bold text-stone-900">{project.name}</h3>
              <Badge variant={project.status === "COMPLETED" ? "success" : "default"}>
                {project.status.replace("_", " ")}
              </Badge>
              <Badge variant="outline" className="text-xs font-semibold border-[#ede8df]">
                {project.currency || "INR"} ₹
              </Badge>
            </div>
            <p className="text-xs text-stone-500 font-medium flex items-center mt-1">
              <Building className="h-3.5 w-3.5 mr-1 text-stone-400" />
              Client: {project.client.name}
            </p>
          </div>

          {project.owner && (
            <div className="flex items-center space-x-2 bg-[#fff7ed] px-3 py-1.5 rounded-xl border border-[#fed7aa]">
              <span className="text-[10px] text-[#c2410c] font-bold">Team Leader:</span>
              <span className="text-xs font-bold text-stone-900">{project.owner.name}</span>
            </div>
          )}
        </div>

        <nav aria-label="Project sections" className="flex flex-wrap gap-2">{[["delivery","Delivery & readiness"],["work","Phases & tasks"],["hosting","Hosting & accounts"],["team","Team & details"]].map(([key,label])=><Button key={key} size="sm" variant={tab===key?"primary":"outline"} onClick={()=>setTab(key)}>{label}</Button>)}</nav>
        {tab==="delivery"&&<ProjectWorkflowPanel projectId={project.id} onRefresh={onRefreshProject} />}
        {tab==="hosting"&&<ProjectInfrastructurePanel projectId={project.id}/>}
        {tab==="team"&&<>
        {/* Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#faf8f5] p-3.5 rounded-2xl border border-[#ede8df]">
          <div>
            <span className="text-stone-400 font-medium block">Service Category</span>
            <span className="font-semibold text-stone-800 mt-0.5 block">
              {project.serviceType.replace("_", " ")}
            </span>
          </div>

          <div>
            <span className="text-stone-400 font-medium block">Priority / Status</span>
            <span className="font-semibold text-stone-800 mt-0.5 block">
              {project.priority} • {project.status}
            </span>
          </div>

          <div>
            <span className="text-stone-400 font-medium block">Duration / Deadline</span>
            <span className="font-semibold text-stone-800 mt-0.5 block">
              {project.duration || "—"} ({formatDate(project.deadline)})
            </span>
          </div>

          {userRole === "CO_FOUNDER" && (
            <div>
              <span className="text-stone-400 font-medium block">Contract Value (INR ₹)</span>
              <span className="font-bold text-emerald-950 mt-0.5 block">
                {project.contractValue !== undefined && project.contractValue !== null
                  ? `₹${project.contractValue.toLocaleString("en-IN")}`
                  : "—"}{" "}
                <span className="text-[10px] text-stone-400">({project.paymentStatus})</span>
              </span>
            </div>
          )}
        </div>

        </>}
        {tab==="work"&&<>
        {/* Project Phases & Overall Progress Panel */}
        <ProjectPhasesPanel
          projectId={project.id}
          clientId={project.clientId}
          phases={project.phases || []}
          overallProgress={project.overallProgress || project.progressPercentage || 0}
          taskCompletionPercentage={project.taskCompletionPercentage || 0}
          totalTasks={project._count?.tasks ?? project.tasks?.length ?? 0}
          completedTasks={
            project.tasks ? project.tasks.filter((t) => t.status === "COMPLETED").length : 0
          }
          projectValue={project.projectValue || project.contractValue || 0}
          amountReceived={project.amountReceived || 0}
          amountPending={project.amountPending || 0}
          paymentStatus={project.paymentStatus || "UNPAID"}
          onRefreshProject={handleDummyRefresh}
          userRole={userRole}
        />

        </>}
        {tab==="team"&&<>
        {/* Description / Notes */}
        {project.description && (
          <div className="space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Description & Deliverables
            </h4>
            <p className="text-xs text-stone-700 bg-white p-3 rounded-xl border border-[#ede8df]">
              {project.description}
            </p>
          </div>
        )}

        {/* Team Members Section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Users className="h-4 w-4 text-[#c2410c]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Assigned Team Members ({project.members.length})
              </h4>
            </div>

            {userRole === "CO_FOUNDER" && (
              <form onSubmit={handleAddMemberSubmit} className="flex items-center space-x-2">
                <LookupSelect kind="team" label="Add project member" value={selectedMemberToAdd} onChange={setSelectedMemberToAdd}/>
                <Button variant="primary" size="sm" type="submit" disabled={!selectedMemberToAdd} className="rounded-xl h-8">
                  <UserPlus className="h-3.5 w-3.5 mr-1" />
                  Add
                </Button>
              </form>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {project.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-xl border border-[#ede8df] p-2.5 bg-white text-xs">
                <div className="flex items-center space-x-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-800 text-white font-bold text-[10px]">
                    {m.user.name.charAt(0)}
                  </div>
                  <div>
                    <span className="font-bold text-stone-900 block">{m.user.name}</span>
                    <span className="text-[10px] text-stone-400">{m.user.email}</span>
                  </div>
                </div>

                {userRole === "CO_FOUNDER" && m.role !== "OWNER" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveMember(project.id, m.userId)}
                    className="h-7 w-7 p-0 text-stone-400 hover:text-rose-600 rounded-lg"
                    title="Remove member"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        </>}
        {tab==="work"&&<>
        {/* Tasks Section */}
        <div className="space-y-2">
          <div className="flex items-center space-x-2">
            <CheckSquare className="h-4 w-4 text-[#c2410c]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
              Project Tasks ({project.tasks ? project.tasks.length : 0})
            </h4>
          </div>

          <div className="space-y-1.5">
            {project.tasks && project.tasks.length > 0 ? (
              project.tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl border border-[#ede8df] p-3 bg-white text-xs">
                  <div>
                    <span className="font-medium text-stone-900">{t.title}</span>
                    {t.assignedTo && (
                      <span className="ml-2 text-stone-400">({t.assignedTo.name})</span>
                    )}
                  </div>
                  <Badge variant={t.status === "COMPLETED" ? "success" : "info"}>
                    {t.status}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-stone-400 italic">No tasks created for this project yet.</p>
            )}
          </div>
        </div>

        </>}
        {/* File Attachments */}
        {tab==="team"&&<NoteAttachments entityType="PROJECT" entityId={project.id} />}
      </div>
    </Modal>
  );
}

"use client";

import * as React from "react";
import { Briefcase, CheckSquare, Clock, AlertTriangle, UserCheck, UserX } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TeamMemberItem } from "@/types/team";

export interface TeamMemberDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: TeamMemberItem | null;
  onToggleStatus?: (member: TeamMemberItem) => Promise<void>;
  isLoading?: boolean;
}

export function TeamMemberDetailsModal({
  isOpen,
  onClose,
  member,
  onToggleStatus,
  isLoading = false,
}: TeamMemberDetailsModalProps) {
  if (!member) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl">
      <div className="space-y-6"><nav aria-label="Person-specific work" className="flex flex-wrap gap-3 text-sm"><a className="underline" href={'/tasks?assignedToId='+member.id}>Assigned work</a><a className="underline" href={'/attendance?userId='+member.id}>Attendance and exceptions</a><a className="underline" href={'/activity?entityType=USER&entityId='+member.id}>Profile and access decisions</a></nav><p className="text-xs text-stone-600">Workload reflects assigned tasks; salary and payroll remain in the founder-only payroll workspace.</p>
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4 gap-3">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-white font-bold text-sm">
              {member.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-xl font-bold text-slate-900">{member.name}</h3>
                {member.role === "CO_FOUNDER" ? (
                  <Badge variant="default" className="bg-indigo-700 text-white font-bold">
                    CO-FOUNDER
                  </Badge>
                ) : member.role === "EMPLOYEE" ? (
                  <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                    EMPLOYEE
                  </Badge>
                ) : (
                  <Badge variant="info" className="bg-sky-50 text-sky-700 border border-sky-200 font-bold">
                    INTERN
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">{member.email}</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              variant={member.isActive ? "outline" : "primary"}
              size="sm"
              onClick={() => onToggleStatus && onToggleStatus(member)}
              disabled={isLoading||!onToggleStatus}
            >
              {member.isActive ? (
                <>
                  <UserX className="h-3.5 w-3.5 mr-1 text-rose-600" />
                  Review account access
                </>
              ) : (
                <>
                  <UserCheck className="h-3.5 w-3.5 mr-1" />
                  Review account access
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Operational Workload Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
            <Briefcase className="h-4 w-4 mx-auto text-indigo-500" />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mt-1">
              Active Projects
            </span>
            <span className="text-lg font-bold text-slate-900 mt-0.5 block">
              {member.workload.activeProjectsCount}
            </span>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
            <CheckSquare className="h-4 w-4 mx-auto text-teal-500" />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mt-1">
              Active Tasks
            </span>
            <span className="text-lg font-bold text-slate-900 mt-0.5 block">
              {member.workload.activeTasksCount}
            </span>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
            <Clock className="h-4 w-4 mx-auto text-amber-500" />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mt-1">
              Pending Tasks
            </span>
            <span className="text-lg font-bold text-slate-900 mt-0.5 block">
              {member.workload.pendingTasksCount}
            </span>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
            <AlertTriangle className="h-4 w-4 mx-auto text-rose-500" />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mt-1">
              Overdue Tasks
            </span>
            <span className="text-lg font-bold text-rose-600 mt-0.5 block">
              {member.workload.overdueTasksCount}
            </span>
          </div>
        </div>

        {/* Assigned Projects Section */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Assigned Projects ({member.projects ? member.projects.length : 0})
          </h4>

          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {member.projects && member.projects.length > 0 ? (
              member.projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 bg-white text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{p.name}</span>
                    <span className="ml-2 text-slate-400">({p.serviceType})</span>
                  </div>
                  <Badge variant="outline">{p.status}</Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 italic">No assigned projects found.</p>
            )}
          </div>
        </div>

        {/* Assigned Tasks Section */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Assigned Tasks ({member.tasks ? member.tasks.length : 0})
          </h4>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {member.tasks && member.tasks.length > 0 ? (
              member.tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5 bg-white text-xs">
                  <span className="font-medium text-slate-900">{t.title}</span>
                  <Badge variant={t.status === "COMPLETED" ? "success" : "info"}>
                    {t.status}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 italic">No assigned tasks found.</p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

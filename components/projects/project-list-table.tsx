"use client";

import * as React from "react";
import { Eye, Edit2, Calendar, Building } from "lucide-react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProjectItem } from "@/types/project";
import { formatCurrency, formatDate } from "@/lib/utils";
import { ProjectStatus, ProjectPriority } from "@prisma/client";

export interface ProjectListTableProps {
  projects: ProjectItem[];
  userRole?: string;
  onViewDetails: (project: ProjectItem) => void;
  onEditProject: (project: ProjectItem) => void;
}

export function ProjectListTable({
  projects,
  userRole = "CO_FOUNDER",
  onViewDetails,
  onEditProject,
}: ProjectListTableProps) {
  const getStatusBadge = (status: ProjectStatus) => {
    switch (status) {
      case "COMPLETED":
        return <Badge variant="success">COMPLETED</Badge>;
      case "IN_PROGRESS":
        return <Badge variant="info">IN PROGRESS</Badge>;
      case "ON_HOLD":
        return <Badge variant="warning">ON HOLD</Badge>;
      case "CANCELLED":
        return <Badge variant="destructive">CANCELLED</Badge>;
      default:
        return <Badge variant="default">PLANNING</Badge>;
    }
  };

  const getPriorityBadge = (priority: ProjectPriority) => {
    switch (priority) {
      case "URGENT":
        return <Badge variant="destructive">URGENT</Badge>;
      case "HIGH":
        return <Badge variant="warning">HIGH</Badge>;
      case "MEDIUM":
        return <Badge variant="orange">MEDIUM</Badge>;
      case "LOW":
        return <Badge variant="outline">LOW</Badge>;
    }
  };

  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b border-[#ede8df] bg-[#faf8f5]">
          <TableHead className="text-xs font-semibold text-stone-600">Project & Client</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Status</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Priority</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Service</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Progress</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Team Members</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Deadline</TableHead>
          {userRole === "CO_FOUNDER" && <TableHead className="text-xs font-semibold text-stone-600">Contract Value</TableHead>}
          <TableHead className="text-right text-xs font-semibold text-stone-600">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {projects.map((project) => (
          <TableRow key={project.id} className="hover:bg-[#faf8f5] transition-colors border-b border-[#ede8df]">
            <TableCell>
              <div>
                <button
                  onClick={() => onViewDetails(project)}
                  className="font-bold text-stone-900 hover:text-[#c2410c] transition-colors text-left"
                >
                  {project.name}
                </button>
                <p className="text-xs text-stone-500 font-medium flex items-center mt-0.5">
                  <Building className="h-3 w-3 mr-1 text-stone-400" />
                  {project.client.name}</p><p className="mt-1 text-xs text-amber-900">{project.blocker||'No recorded onboarding blocker'} · Owner: {project.owner?.name||'Unassigned'}{project.nextDeadline&&' · Next deadline: '+new Date(project.nextDeadline).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}
                </p>
              </div>
            </TableCell>

            <TableCell>{getStatusBadge(project.status)}</TableCell>

            <TableCell>{getPriorityBadge(project.priority)}</TableCell>

            <TableCell>
              <span className="inline-flex items-center rounded-lg bg-[#faf8f5] border border-[#ede8df] px-2 py-0.5 text-[11px] font-medium text-stone-700">
                {project.serviceType.replace("_", " ")}
              </span>
            </TableCell>

            <TableCell>
              <div className="w-28 space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-stone-700">
                  <span className="text-[#c2410c]">{project.progressPercentage}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-300"
                    style={{ width: `${project.progressPercentage}%` }}
                  />
                </div>
              </div>
            </TableCell>

            <TableCell>
              <div className="flex items-center -space-x-1.5 overflow-hidden">
                {project.members.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-800 text-[10px] font-bold text-white ring-2 ring-white"
                    title={`${m.user.name} (${m.role})`}
                  >
                    {m.user.name.charAt(0)}
                  </div>
                ))}
                {(project._count?.members ?? project.members.length) > 4 && (
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-200 text-[10px] font-bold text-stone-600 ring-2 ring-white">
                    +{(project._count?.members ?? project.members.length) - 4}
                  </div>
                )}
              </div>
            </TableCell>

            <TableCell>
              {project.deadline ? (
                <div className="flex items-center space-x-1 text-xs text-stone-600">
                  <Calendar className="h-3.5 w-3.5 text-stone-400" />
                  <span>{formatDate(project.deadline)}</span>
                </div>
              ) : (
                <span className="text-xs text-stone-400">—</span>
              )}
            </TableCell>

            {userRole === "CO_FOUNDER" && (
              <TableCell className="font-semibold text-stone-900">
                {project.contractValue !== undefined ? formatCurrency(project.contractValue) : "—"}
              </TableCell>
            )}

            <TableCell className="text-right">
              <div className="flex items-center justify-end space-x-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onViewDetails(project)}
                  title="View Details"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditProject(project)}
                  title="Edit Project"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Edit2 className="h-4 w-4" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

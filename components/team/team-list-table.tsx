"use client";

import * as React from "react";
import { Eye, Edit3 } from "lucide-react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TeamMemberItem } from "@/types/team";
import { formatDate } from "@/lib/utils";

export interface TeamListTableProps {
  members: TeamMemberItem[];
  onViewDetails: (member: TeamMemberItem) => void;
  onEditMember: (member: TeamMemberItem) => void;
}

export function TeamListTable({
  members,
  onViewDetails,
  onEditMember,
}: TeamListTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="bg-[#faf8f5] border-b border-[#ede8df]">
          <TableHead className="text-xs font-semibold text-stone-600">User / Contact</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Role</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Department / Responsibilities</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Status</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Joined Date</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Last Activity</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Workload (Proj / Tasks / Overdue)</TableHead>
          <TableHead className="text-right text-xs font-semibold text-stone-600">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((m) => (
          <TableRow key={m.id} className="hover:bg-[#faf8f5] transition-colors border-b border-[#ede8df]">
            <TableCell>
              <div className="flex items-center space-x-3">
                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-stone-800 text-white font-bold text-xs">
                  {m.name.charAt(0)}
                </div>
                <div>
                  <button
                    onClick={() => onViewDetails(m)}
                    className="font-bold text-stone-900 hover:text-[#c2410c] transition-colors text-left block"
                  >
                    {m.name}
                  </button>
                  <p className="text-xs text-stone-500 font-medium">{m.email}</p>
                  {m.phone && <p className="text-[10px] text-stone-400 font-mono">{m.phone}</p>}
                </div>
              </div>
            </TableCell>

            <TableCell>
              {m.role === "CO_FOUNDER" ? (
                <Badge variant="peach" className="font-bold">
                  CO-FOUNDER
                </Badge>
              ) : m.role === "EMPLOYEE" ? (
                <Badge variant="secondary" className="font-bold">
                  EMPLOYEE
                </Badge>
              ) : (
                <Badge variant="info" className="font-bold">
                  INTERN
                </Badge>
              )}
            </TableCell>

            <TableCell>
              {m.department ? (
                <div className="max-w-[180px]">
                  <Badge variant="outline" className="text-[11px] font-semibold bg-[#faf8f5] border-[#ede8df] text-stone-700">
                    {m.department}
                  </Badge>
                </div>
              ) : (
                <span className="text-xs text-stone-400">—</span>
              )}
            </TableCell>

            <TableCell>
              {m.isActive ? (
                <Badge variant="success">ACTIVE</Badge>
              ) : (
                <Badge variant="destructive">INACTIVE</Badge>
              )}
            </TableCell>

            <TableCell className="text-xs text-stone-600 font-medium">
              {formatDate(m.createdAt)}
            </TableCell>

            <TableCell className="text-xs text-stone-600 font-medium">
              {m.lastActivityAt ? formatDate(m.lastActivityAt) : "—"}
            </TableCell>

            <TableCell>
              <div className="flex items-center space-x-3 text-xs font-semibold">
                <span className="text-stone-700" title="Active Projects">
                  {m.workload.activeProjectsCount} Proj
                </span>
                <span className="text-[#c2410c]" title="Active Tasks">
                  {m.workload.activeTasksCount} Tasks
                </span>
                {m.workload.overdueTasksCount > 0 ? (
                  <span className="text-rose-600 font-bold" title="Overdue Tasks">
                    {m.workload.overdueTasksCount} Overdue
                  </span>
                ) : (
                  <span className="text-stone-400 font-normal">0 Overdue</span>
                )}
              </div>
            </TableCell>

            <TableCell className="text-right">
              <div className="flex items-center justify-end space-x-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onViewDetails(m)}
                  title="View Member Dossier"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditMember(m)}
                  title="Edit User Profile"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Edit3 className="h-4 w-4" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

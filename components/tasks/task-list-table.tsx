"use client";

import * as React from "react";
import { Eye, Edit2, Calendar, FolderKanban, Building, Trash2 } from "lucide-react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TaskItem } from "@/types/task";
import { formatDate } from "@/lib/utils";
import { TaskStatus, TaskPriority } from "@prisma/client";

export interface TaskListTableProps {
  tasks: TaskItem[];
  userRole?: string;
  onViewDetails: (task: TaskItem) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask?: (task: TaskItem) => void;
}

export function TaskListTable({
  tasks,
  userRole = "CO_FOUNDER",
  onViewDetails,
  onEditTask,
  onDeleteTask,
}: TaskListTableProps) {
  const getStatusBadge = (status: TaskStatus) => {
    switch (status) {
      case "ASSIGNED":
        return <Badge variant="warning">ASSIGNED</Badge>;
      case "ACCEPTED":
        return <Badge variant="info">ACCEPTED</Badge>;
      case "DECLINED":
        return <Badge variant="destructive">DECLINED</Badge>;
      case "IN_PROGRESS":
        return <Badge variant="info">IN PROGRESS</Badge>;
      case "SUBMITTED":
        return <Badge variant="peach">SUBMITTED</Badge>;
      case "COMPLETED":
        return <Badge variant="success">COMPLETED</Badge>;
      case "CANCELLED":
        return <Badge variant="default">CANCELLED</Badge>;
      default:
        return <Badge variant="default">{String(status)}</Badge>;
    }
  };

  const getPriorityBadge = (priority: TaskPriority) => {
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
          <TableHead className="text-xs font-semibold text-stone-600">Task Title & Details</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Status</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Priority</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Project / Client</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Assignee</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Due Date</TableHead>
          <TableHead className="text-right text-xs font-semibold text-stone-600">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tasks.map((task) => (
          <TableRow key={task.id} className="hover:bg-[#faf8f5] transition-colors border-b border-[#ede8df]">
            <TableCell>
              <div>
                <button
                  onClick={() => onViewDetails(task)}
                  className="font-bold text-stone-900 hover:text-[#c2410c] transition-colors text-left"
                >
                  {task.title}
                </button>
                {task.description && (
                  <p className="text-xs text-stone-500 line-clamp-1 max-w-xs font-normal">
                    {task.description}
                  </p>
                )}
              </div>
            </TableCell>

            <TableCell>{getStatusBadge(task.status)}</TableCell>

            <TableCell>{getPriorityBadge(task.priority)}</TableCell>

            <TableCell>
              <div className="space-y-0.5 text-xs">
                {task.project ? (
                  <p className="font-semibold text-stone-800 flex items-center">
                    <FolderKanban className="h-3 w-3 mr-1 text-stone-400" />
                    {task.project.name}
                  </p>
                ) : task.client ? (
                  <p className="font-semibold text-stone-700 flex items-center">
                    <Building className="h-3 w-3 mr-1 text-stone-400" />
                    {task.client.name}
                  </p>
                ) : (
                  <span className="text-stone-400 italic">—</span>
                )}
              </div>
            </TableCell>

            <TableCell>
              {task.assignedTo ? (
                <div className="flex items-center space-x-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-800 text-[10px] font-bold text-white">
                    {task.assignedTo.name.charAt(0)}
                  </div>
                  <span className="text-xs font-medium text-stone-700 truncate max-w-[100px]">
                    {task.assignedTo.name}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-400 italic">Unassigned</span>
              )}
            </TableCell>

            <TableCell>
              {task.dueDate ? (
                <div className="flex items-center space-x-1 text-xs text-stone-600">
                  <Calendar className="h-3.5 w-3.5 text-stone-400" />
                  <span>{formatDate(task.dueDate)}</span>
                </div>
              ) : (
                <span className="text-xs text-stone-400">—</span>
              )}
            </TableCell>

            <TableCell className="text-right">
              <div className="flex items-center justify-end space-x-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onViewDetails(task)}
                  title="View Task Details"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Eye className="h-4 w-4" />
                </Button>
                {userRole === "CO_FOUNDER" && <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditTask(task)}
                  title="Edit Task"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Edit2 className="h-4 w-4" />
                </Button>}
                {userRole === "CO_FOUNDER" && onDeleteTask && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeleteTask(task)}
                    className="text-stone-400 hover:text-rose-600 rounded-xl"
                    title="Delete Task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

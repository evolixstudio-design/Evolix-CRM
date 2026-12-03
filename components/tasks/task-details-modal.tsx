"use client";

import * as React from "react";
import {
  MessageSquare,
  Send,
  AlertCircle,
  Check,
  X,
  Plus,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TaskItem } from "@/types/task";
import { formatDate } from "@/lib/utils";
import { TaskStatus } from "@prisma/client";
import { NoteAttachments } from "@/components/ui/note-attachments";
import { TaskDeclineModal } from "@/components/tasks/task-decline-modal";

export interface TaskDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  task: TaskItem | null;
  userRole?: string;
  onStatusChange: (taskId: string, status: TaskStatus) => Promise<void>;
  onAcceptTask?: (taskId: string) => Promise<void>;
  onDeclineTask?: (taskId: string, reason: string) => Promise<void>;
  onAddComment: (taskId: string, content: string) => Promise<void>;
  onRefreshTask?: () => void;
  onAddAttachment?: (taskId: string, fileData: any) => Promise<void>;
  isLoading?: boolean;
}

export function TaskDetailsModal({
  isOpen,
  onClose,
  task,
  userRole,
  onStatusChange,
  onAcceptTask,
  onDeclineTask,
  onAddComment,
  onRefreshTask,
}: TaskDetailsModalProps) {
  const [actionError,setActionError]=React.useState('');
  const [commentText, setCommentText] = React.useState("");
  const [isPostingComment, setIsPostingComment] = React.useState(false);
  const [isDeclineModalOpen, setIsDeclineModalOpen] = React.useState(false);
  const [isSubmittingAction, setIsSubmittingAction] = React.useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = React.useState("");
  const [isAddingSubtask, setIsAddingSubtask] = React.useState(false);

  if (!task) return null;

  const handleToggleSubtask = async (subtaskId: string, isCompleted: boolean) => {
    try {
      const response=await fetch(`/api/tasks/subtasks/${subtaskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted }),
      });
      if(!response.ok){const result=await response.json();throw new Error(result.error?.message||'Could not save subtask. Retry.');}setActionError('');
      if (onRefreshTask) onRefreshTask();
    } catch (e) {
      setActionError(e instanceof Error?e.message:'Could not update subtask. Retry.');
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    try {
      const response=await fetch(`/api/tasks/subtasks/${subtaskId}`, {
        method: "DELETE",
      });
      if(!response.ok){const result=await response.json();throw new Error(result.error?.message||'Could not save subtask. Retry.');}setActionError('');
      if (onRefreshTask) onRefreshTask();
    } catch (e) {
      setActionError(e instanceof Error?e.message:'Could not delete subtask. Retry.');
    }
  };

  const handleAddSubtaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;
    setIsAddingSubtask(true);
    try {
      const response=await fetch(`/api/tasks/${task.id}/subtasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newSubtaskTitle.trim() }),
      });
      if(!response.ok){const result=await response.json();throw new Error(result.error?.message||'Could not save subtask. Retry.');}setActionError('');
      setNewSubtaskTitle("");
      if (onRefreshTask) onRefreshTask();
    } catch (e) {
      setActionError(e instanceof Error?e.message:'Could not add subtask. Retry.');
    } finally {
      setIsAddingSubtask(false);
    }
  };

  const handleStatusClick = async (newStatus: TaskStatus) => {
    await onStatusChange(task.id, newStatus);
  };

  const handleAcceptClick = async () => {
    if (!onAcceptTask) return;
    setIsSubmittingAction(true);
    try {
      await onAcceptTask(task.id);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleDeclineConfirm = async (reason: string) => {
    if (!onDeclineTask) return;
    setIsSubmittingAction(true);
    try {
      await onDeclineTask(task.id, reason);
      setIsDeclineModalOpen(false);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    const submittedForm=e.currentTarget;
    setIsPostingComment(true);
    try {
      await onAddComment(task.id, commentText);
      setCommentText("");
      submittedForm.dispatchEvent(new Event("evolix:form-saved",{bubbles:true}));
      setActionError('');
    } catch(error) {
      setActionError(error instanceof Error?error.message:'Could not post the comment. Your draft is retained.');
    } finally {
      setIsPostingComment(false);
    }
  };

  const getStatusBadge = (status: TaskStatus) => {
    switch (status) {
      case "ASSIGNED":
        return <Badge variant="warning">Assigned</Badge>;
      case "ACCEPTED":
        return <Badge variant="info">Accepted</Badge>;
      case "DECLINED":
        return <Badge variant="destructive">Declined</Badge>;
      case "IN_PROGRESS":
        return <Badge variant="info">In Progress</Badge>;
      case "SUBMITTED":
        return <Badge variant="peach">Submitted</Badge>;
      case "COMPLETED":
        return <Badge variant="success">Completed</Badge>;
      case "BLOCKED":
        return <Badge variant="destructive">Blocked</Badge>;
      case "WAITING_CLIENT":
        return <Badge variant="warning">Waiting Client</Badge>;
      case "CANCELLED":
        return <Badge variant="default">Cancelled</Badge>;
      default:
        return <Badge variant="default">{String(status)}</Badge>;
    }
  };

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl">
        <div className="space-y-6">
          {/* Header & Status Workflow Bar */}
          <div className="space-y-3 border-b border-[#ede8df] pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <h3 className="text-xl font-bold text-stone-900">{task.title}</h3>
                  {getStatusBadge(task.status)}
                </div>
                <p className="text-xs text-stone-500 font-medium">
                  Client: {task.client.name} • Project: {task.project.name}
                  {task.phase && ` • Phase: ${task.phase.name}`}
                </p>
              </div>
            </div>

            {/* Accept / Decline Action Banner for Team Leader */}
            {task.status === "ASSIGNED" && (
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#fff7ed] border border-[#fed7aa] text-xs">
                <div className="flex items-center space-x-2 text-[#c2410c] font-medium">
                  <AlertCircle className="h-4 w-4 text-[#c2410c]" />
                  <span>Task assigned to you as Team Leader. Please Accept or Decline.</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDeclineModalOpen(true)}
                    disabled={isSubmittingAction}
                    className="h-8 text-xs text-rose-600 hover:bg-rose-50 border-rose-200 rounded-xl"
                  >
                    <X className="h-3.5 w-3.5 mr-1" />
                    Decline
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleAcceptClick}
                    disabled={isSubmittingAction}
                    className="h-8 text-xs rounded-xl"
                  >
                    <Check className="h-3.5 w-3.5 mr-1" />
                    Accept Task
                  </Button>
                </div>
              </div>
            )}

            {/* Decline Reason Callout Box */}
            {task.status === "DECLINED" && task.declineReason && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                <div className="flex items-center space-x-1.5 text-rose-900 font-bold">
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                  <span>Task Declined Reason:</span>
                </div>
                <p className="text-stone-700 font-medium bg-white p-2.5 rounded-xl border border-rose-100">
                  {task.declineReason}
                </p>
              </div>
            )}

            {actionError&&<p role="alert" className="text-sm text-red-700">{actionError}</p>}
            <p className="text-xs text-stone-600">Submit for review sends completed work to the internal reviewer; it does not record client approval. After accepting, mark Blocked and explain a handback in comments if reassignment is needed.</p>
            {/* Workflow Status Progression */}
            <div className="flex flex-wrap items-center gap-1.5 bg-[#faf8f5] p-2 rounded-2xl border border-[#ede8df] text-xs">
              <span className="text-[11px] font-bold text-stone-500 mr-2 uppercase tracking-wider">
                Status Flow:
              </span>

              <Button
                variant={task.status === "ACCEPTED" ? "primary" : "ghost"}
                size="sm"
                onClick={() => handleStatusClick(TaskStatus.ACCEPTED)}
                disabled={userRole !== "CO_FOUNDER" && task.status !== "ASSIGNED"}
                className="h-7 text-xs rounded-lg"
              >
                Accepted
              </Button>
              <Button
                variant={task.status === "IN_PROGRESS" ? "primary" : "ghost"}
                size="sm"
                onClick={() => handleStatusClick(TaskStatus.IN_PROGRESS)}
                disabled={userRole !== "CO_FOUNDER" && !["ACCEPTED", "BLOCKED", "WAITING_CLIENT"].includes(task.status)}
                className="h-7 text-xs rounded-lg"
              >
                In Progress
              </Button>
              <Button
                variant={task.status === "SUBMITTED" ? "primary" : "ghost"}
                size="sm"
                onClick={() => handleStatusClick(TaskStatus.SUBMITTED)}
                disabled={userRole !== "CO_FOUNDER" && !["ACCEPTED", "IN_PROGRESS", "BLOCKED", "WAITING_CLIENT"].includes(task.status)}
                className="h-7 text-xs rounded-lg"
              >
                Submit for internal review
              </Button>
              {userRole === "CO_FOUNDER" && <Button
                variant={task.status === "COMPLETED" ? "primary" : "ghost"}
                size="sm"
                onClick={() => handleStatusClick(TaskStatus.COMPLETED)}
                className="h-7 text-xs rounded-lg"
              >
                Completed
              </Button>}
              <Button
                variant={task.status === "BLOCKED" ? "destructive" : "ghost"}
                size="sm"
                onClick={() => handleStatusClick(TaskStatus.BLOCKED)}
                disabled={userRole !== "CO_FOUNDER" && !["ACCEPTED", "IN_PROGRESS", "WAITING_CLIENT"].includes(task.status)}
                className="h-7 text-xs rounded-lg"
              >
                Blocked
              </Button>
            </div>
          </div>

          {/* Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#faf8f5] p-3.5 rounded-2xl border border-[#ede8df] text-xs">
            <div>
              <span className="text-stone-400 font-medium block">Priority</span>
              <span className="font-semibold text-stone-800 mt-0.5 block">{task.priority}</span>
            </div>
            <div>
              <span className="text-stone-400 font-medium block">Team Leader</span>
              <span className="font-semibold text-stone-800 mt-0.5 block">
                {task.assignedTo?.name || "Unassigned"}
              </span>
            </div>
            <div>
              <span className="text-stone-400 font-medium block">Assigned Intern</span>
              <span className="font-semibold text-stone-800 mt-0.5 block">
                {task.assignedIntern?.name || "None"}
              </span>
            </div>
            <div>
              <span className="text-stone-400 font-medium block">Due Date</span>
              <span className="font-semibold text-stone-800 mt-0.5 block">
                {task.dueDate ? formatDate(task.dueDate) : "No Due Date"}
              </span>
            </div>
          </div>

          {/* Task Instructions */}
          {task.description && (
            <div className="space-y-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Instructions & Details
              </h4>
              <p className="text-xs text-stone-700 bg-white p-3.5 rounded-2xl border border-[#ede8df]">
                {task.description}
              </p>
            </div>
          )}

          {/* Subtasks Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Subtasks / Steps ({task.subtasks ? task.subtasks.filter((s) => s.isCompleted).length : 0}/
                {task.subtasks ? task.subtasks.length : 0})
              </h4>
            </div>

            {/* Subtasks Progress */}
            {task.subtasks && task.subtasks.length > 0 && (
              <div className="h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-300 rounded-full"
                  style={{
                    width: `${Math.round(
                      (task.subtasks.filter((s) => s.isCompleted).length / task.subtasks.length) * 100
                    )}%`,
                  }}
                />
              </div>
            )}

            {/* Subtasks List */}
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {task.subtasks && task.subtasks.length > 0 ? (
                task.subtasks.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-[#ede8df] bg-white text-xs hover:border-[#fed7aa] transition-colors"
                  >
                    <label className="flex items-center space-x-2.5 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={st.isCompleted}
                        onChange={() => handleToggleSubtask(st.id, !st.isCompleted)}
                        className="h-4 w-4 rounded border-stone-300 text-[#c2410c] focus:ring-[#c2410c]"
                      />
                      <span className={st.isCompleted ? "line-through text-stone-400 truncate" : "font-medium text-stone-800 truncate"}>
                        {st.title}
                      </span>
                    </label>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteSubtask(st.id)}
                      className="h-6 w-6 text-stone-400 hover:text-rose-600 rounded-lg flex-shrink-0"
                      title="Remove subtask"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))
              ) : (
                <p className="text-xs text-stone-400 italic">No subtasks added yet. Subdivide this task below.</p>
              )}
            </div>

            {/* Add Subtask Form */}
            <form onSubmit={handleAddSubtaskSubmit} className="flex gap-2">
              <Input
                placeholder="Subdivide task into a small step..."
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                className="text-xs h-9 rounded-xl bg-[#faf8f5] border-[#ede8df]"
              />
              <Button
                variant="outline"
                size="sm"
                type="submit"
                disabled={isAddingSubtask || !newSubtaskTitle.trim()}
                className="h-9 text-xs font-semibold rounded-xl border-[#ede8df] text-stone-700 hover:bg-[#faf8f5]"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Step
              </Button>
            </form>
          </div>

          {/* Comments Section */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <MessageSquare className="h-4 w-4 text-[#c2410c]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
                Discussion & Activity ({task.comments ? task.comments.length : 0})
              </h4>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto p-2.5 bg-[#faf8f5] rounded-2xl border border-[#ede8df]">
              {task.comments && task.comments.length > 0 ? (
                task.comments.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-white border border-[#ede8df] text-xs space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-stone-400">
                      <span className="font-bold text-stone-800">{c.user.name}</span>
                      <span>{formatDate(c.createdAt)}</span>
                    </div>
                    <p className="text-stone-700">{c.content}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-stone-400 italic p-2 text-center">No comments added yet.</p>
              )}
            </div>

            <form onSubmit={handleCommentSubmit} className="flex gap-2">
              <Input
                placeholder="Write a comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="text-xs h-9 rounded-xl bg-white border-[#ede8df]"
              />
              <Button variant="primary" size="sm" type="submit" disabled={isPostingComment || !commentText.trim()} className="rounded-xl">
                <Send className="h-3.5 w-3.5 mr-1" />
                Post
              </Button>
            </form>
          </div>

          {/* File Attachments */}
          <NoteAttachments entityType="TASK" entityId={task.id} />
        </div>
      </Modal>

      {/* Task Decline Modal */}
      <TaskDeclineModal
        isOpen={isDeclineModalOpen}
        onClose={() => setIsDeclineModalOpen(false)}
        onConfirmDecline={handleDeclineConfirm}
        taskTitle={task.title}
        isLoading={isSubmittingAction}
      />
    </>
  );
}

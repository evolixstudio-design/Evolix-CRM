"use client";

import * as React from "react";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { TaskItem } from "@/types/task";
import { TaskStatus, TaskPriority } from "@prisma/client";

export interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: any) => Promise<void>;
  task?: TaskItem | null;
  projects: { id: string; name: string }[];
  clients: { id: string; name: string }[];
  teamMembers: { id: string; name: string }[];
  userRole?: string;
  isLoading?: boolean;
}

export function TaskFormModal({
  isOpen,
  onClose,
  onSubmit,
  task,
  projects,
  clients,
  teamMembers,
  userRole = "CO_FOUNDER",
  isLoading = false,
}: TaskFormModalProps) {
  const isEditing = Boolean(task);

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [status, setStatus] = React.useState<TaskStatus>(TaskStatus.ASSIGNED);
  const [priority, setPriority] = React.useState<TaskPriority>(TaskPriority.MEDIUM);
  const [projectId, setProjectId] = React.useState("");
  const [phaseId,setPhaseId]=React.useState(''),[phases,setPhases]=React.useState<{id:string;name:string}[]>([]),[phaseError,setPhaseError]=React.useState(''),[retryPhases,setRetryPhases]=React.useState(0);
  const [clientId, setClientId] = React.useState("");
  const [assignedToId, setAssignedToId] = React.useState("");
  const [assignedInternId, setAssignedInternId] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");

  React.useEffect(() => {
    if (task) {
      setTitle(task.title || "");
      setDescription(task.description || "");
      setStatus(task.status || TaskStatus.ASSIGNED);
      setPriority(task.priority || TaskPriority.MEDIUM);
      setProjectId(task.projectId || "");setPhaseId(task.phaseId||'');
      setClientId(task.clientId || "");
      setAssignedToId(task.assignedToId || "");
      setAssignedInternId(task.assignedInternId || "");
      setStartDate(task.startDate ? task.startDate.split("T")[0] : "");
      setDueDate(task.dueDate ? task.dueDate.split("T")[0] : "");
    } else {
      setTitle("");
      setDescription("");
      setStatus(TaskStatus.ASSIGNED);
      setPriority(TaskPriority.MEDIUM);
      setProjectId('');setPhaseId('');
      setClientId('');
      setAssignedToId(teamMembers[0]?.id || "");
      setAssignedInternId("");
      setStartDate("");
      setDueDate("");
    }
  }, [task, isOpen, projects, clients, teamMembers]);

  React.useEffect(()=>{setPhases([]);setPhaseError('');if(!isOpen||!projectId)return;const controller=new AbortController();fetch('/api/projects/'+projectId+'/phases',{signal:controller.signal,cache:'no-store'}).then(async response=>{const result=await response.json();if(!response.ok)throw Error(result.error?.message||'Could not load project phases.');setPhases(result.data?.phases||result.data||[])}).catch(error=>{if(!controller.signal.aborted)setPhaseError(error.message)});return()=>controller.abort()},[isOpen,projectId,retryPhases]);
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title,
      description: description || null,
      status,
      priority,
      projectId: projectId || null,phaseId:phaseId||null,
      clientId: clientId || null,
      assignedToId: assignedToId || null,
      assignedInternId: assignedInternId || null,
      startDate: startDate ? new Date(startDate).toISOString() : null,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
    };
    if(phaseError)return;await onSubmit(payload);
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Task" : "Create New Task"}
      description={
        isEditing
          ? "Update task status, priority, or assigned Team Leader."
          : "Create a new deliverable task and assign to a Team Leader."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4 pb-6">
        <Input
          label="Task Title *"
          placeholder="e.g. Design homepage hero section"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          disabled={userRole === "INTERN" && isEditing}
        />

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Client *"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            options={clients.map((c) => ({ label: c.name, value: c.id }))}
            disabled={userRole === "INTERN" && isEditing}
          />

          <Select
            label="Project *"
            value={projectId}
            onChange={(e) => {setProjectId(e.target.value);setPhaseId('')}}
            options={projects.map((p) => ({ label: p.name, value: p.id }))}
            disabled={userRole === "INTERN" && isEditing}
          />
        </div>

        <label className="block text-sm">Project phase<select aria-label="Project phase" className="block w-full rounded border p-2" value={phaseId} onChange={e=>setPhaseId(e.target.value)} disabled={!projectId}><option value="">No phase</option>{phases.map(phase=><option key={phase.id} value={phase.id}>{phase.name}</option>)}</select></label>{phaseError&&<p role="alert" className="text-sm text-red-700">{phaseError} <button type="button" onClick={()=>setRetryPhases(v=>v+1)}>Retry phases</button></p>}<p className="text-xs text-stone-600">The assignee owns delivery. Internal review is performed by an authorised founder; client approval is recorded separately.</p>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Task assignee *"
            value={assignedToId}
            onChange={(e) => setAssignedToId(e.target.value)}
            options={teamMembers.map((m) => ({ label: `👤 ${m.name}`, value: m.id }))}
            disabled={userRole === "INTERN" && isEditing}
          />

          <Select
            label="Assigned Intern (Optional)"
            value={assignedInternId}
            onChange={(e) => setAssignedInternId(e.target.value)}
            options={[
              { label: "None", value: "" },
              ...teamMembers.map((m) => ({ label: `🎓 ${m.name}`, value: m.id })),
            ]}
            disabled={userRole === "INTERN" && isEditing}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Task Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            options={[
              { label: "Assigned", value: TaskStatus.ASSIGNED },
              { label: "Accepted", value: TaskStatus.ACCEPTED },
              { label: "Declined", value: TaskStatus.DECLINED },
              { label: "In Progress", value: TaskStatus.IN_PROGRESS },
              { label: "Submitted", value: TaskStatus.SUBMITTED },
              { label: "Completed", value: TaskStatus.COMPLETED },
              { label: "Blocked", value: TaskStatus.BLOCKED },
              { label: "Waiting Client", value: TaskStatus.WAITING_CLIENT },
              { label: "Cancelled", value: TaskStatus.CANCELLED },
            ]}
          />

          <Select
            label="Priority Level"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            options={[
              { label: "Low", value: TaskPriority.LOW },
              { label: "Medium", value: TaskPriority.MEDIUM },
              { label: "High", value: TaskPriority.HIGH },
              { label: "Urgent", value: TaskPriority.URGENT },
            ]}
            disabled={userRole === "INTERN" && isEditing}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            disabled={userRole === "INTERN" && isEditing}
          />

          <Input
            label="Due Date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            disabled={userRole === "INTERN" && isEditing}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-stone-700">Task Instructions & Description</label>
          <textarea
            rows={4}
            className="w-full rounded-xl border border-[#ede8df] bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#c2410c]"
            placeholder="Detailed instructions, design links, technical requirements..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-end space-x-3 pt-4 border-t border-[#ede8df]">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isLoading} className="rounded-xl border-[#ede8df]">
            Cancel
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={isLoading} className="rounded-xl">
            {isLoading ? "Saving..." : isEditing ? "Save Task" : "Create Task"}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}

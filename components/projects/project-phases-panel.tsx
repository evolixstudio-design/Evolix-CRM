"use client";

import * as React from "react";
import { Plus, Edit2, Trash2, Layers, IndianRupee, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { ProjectPhaseItem, PhaseStatus } from "@/types/project";
import { formatDate } from "@/lib/utils";

export interface ProjectPhasesPanelProps {
  projectId: string;
  clientId?: string;
  phases: ProjectPhaseItem[];
  overallProgress: number;
  taskCompletionPercentage: number;
  totalTasks: number;
  completedTasks: number;
  projectValue?: number;
  amountReceived?: number;
  amountPending?: number;
  paymentStatus?: string;
  onRefreshProject: () => Promise<void>;
  userRole?: string;
}

export function ProjectPhasesPanel({
  projectId,
  clientId,
  phases = [],
  overallProgress = 0,
  taskCompletionPercentage = 0,
  totalTasks = 0,
  completedTasks = 0,
  projectValue = 0,
  amountReceived = 0,
  amountPending = 0,
  paymentStatus = "UNPAID",
  onRefreshProject,
  userRole = "CO_FOUNDER",
}: ProjectPhasesPanelProps) {
  const [isAddingPhase, setIsAddingPhase] = React.useState(false);
  const [editingPhaseId, setEditingPhaseId] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // New Phase State
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [invoiceId, setInvoiceId] = React.useState("");

  // Edit Phase State
  const [editStatus, setEditStatus] = React.useState<PhaseStatus>(PhaseStatus.NOT_STARTED);
  const [editProgress, setEditProgress] = React.useState(0);
  const [editAmount, setEditAmount] = React.useState("");
  const [editDueDate, setEditDueDate] = React.useState("");

  // Record Payment Modal State
  const [paymentPhaseId, setPaymentPhaseId] = React.useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState("BANK_TRANSFER");
  const [paymentReference, setPaymentReference] = React.useState("");

  const [error,setError]=React.useState('');
  const receipt=React.useRef<{identity:string;key:string;date:string}|null>(null);

  const handleAddPhase = async (phaseName: string, phaseAmt?: number) => {
    setIsSubmitting(true);setError('');
    try {
      const res = await fetch(`/api/projects/${projectId}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: phaseName,
          description: description || null,
          startDate: startDate ? new Date(startDate).toISOString() : null,
          endDate: endDate ? new Date(endDate).toISOString() : null,
          dueDate: dueDate ? new Date(dueDate).toISOString() : (endDate ? new Date(endDate).toISOString() : null),
          amount: phaseAmt !== undefined ? phaseAmt : (amount ? Number(amount) : 0),
          invoiceId: invoiceId || null,
          order: phases.length,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Could not save the project milestone. Retry safely.");
      if (res.ok && json.success) {
        setIsAddingPhase(false);
        setName("");
        setDescription("");
        setStartDate("");
        setEndDate("");
        setDueDate("");
        setAmount("");
        setInvoiceId("");
        await onRefreshProject();
      }
    } catch (e) {
      setError(e instanceof Error?e.message:"Could not save. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdatePhase = async (phaseId: string, status: PhaseStatus, progress: number, newAmount?: number, newDueDate?: string) => {
    setIsSubmitting(true);setError('');
    try {
      const bodyPayload: Record<string, unknown> = { status, progress };
      if (newAmount !== undefined) bodyPayload.amount = newAmount;
      if (newDueDate !== undefined) bodyPayload.dueDate = newDueDate ? new Date(newDueDate).toISOString() : null;

      const res = await fetch(`/api/projects/phases/${phaseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Could not save the project milestone. Retry safely.");
      if (res.ok && json.success) {
        setEditingPhaseId(null);
        await onRefreshProject();
      }
    } catch (e) {
      setError(e instanceof Error?e.message:"Could not save. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeletePhase = async (phaseId: string) => {
    if (!confirm("Are you sure you want to delete this project phase milestone?")) return;
    setIsSubmitting(true);setError('');
    try {
      const res = await fetch(`/api/projects/phases/${phaseId}`, {
        method: "DELETE",
      });
      const json=await res.json();if(!res.ok)throw new Error(json.error?.message||"Could not remove milestone.");
      if (res.ok) {
        await onRefreshProject();
      }
    } catch (e) {
      setError(e instanceof Error?e.message:"Could not save. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecordMilestonePayment = async () => {
    if (!paymentPhaseId || !paymentAmount || !clientId) return;
    if(!paymentReference.trim()){setError("Enter the reference for money actually received.");return;}
    const identity=JSON.stringify([clientId,projectId,paymentPhaseId,paymentAmount,paymentMethod,paymentReference]);if(receipt.current?.identity!==identity)receipt.current={identity,key:crypto.randomUUID(),date:new Date().toISOString()};
    setIsSubmitting(true);setError('');
    try {
      const targetPhase = phases.find(p => p.id === paymentPhaseId);
      const res = await fetch("/api/finance/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          projectId,
          phaseId: paymentPhaseId,
          invoiceId: targetPhase?.invoiceId || null,
          amount: Number(paymentAmount),
          paymentDate: receipt.current.date,
          requestKey: receipt.current.key,
          method: paymentMethod,
          status: "PAID",
          reference: paymentReference || `Milestone Payment - ${targetPhase?.name || "Phase"}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Could not save the project milestone. Retry safely.");
      if (res.ok && json.success) {
        receipt.current=null;setPaymentPhaseId(null);
        setPaymentAmount("");
        setPaymentReference("");
        await onRefreshProject();
      }
    } catch (e) {
      setError(e instanceof Error?e.message:"Could not save. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPaymentBadge = (pStatus: string) => {
    switch (pStatus) {
      case "PAID":
        return <Badge variant="success">Paid</Badge>;
      case "PARTIALLY_PAID":
      case "PARTIAL":
        return <Badge variant="info">Partially Paid</Badge>;
      case "OVERDUE":
        return <Badge variant="destructive">Overdue</Badge>;
      default:
        return <Badge variant="warning">Not Paid</Badge>;
    }
  };

  const getPhaseBadge = (status: PhaseStatus) => {
    switch (status) {
      case "COMPLETED":
        return <Badge variant="success">Completed</Badge>;
      case "IN_PROGRESS":
        return <Badge variant="info">In Progress</Badge>;
      case "ON_HOLD":
        return <Badge variant="warning">On Hold</Badge>;
      default:
        return <Badge variant="default">Not Started</Badge>;
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#ede8df] bg-white p-4">
      {error&&<p role="alert" className="rounded border border-red-200 p-3 text-sm text-red-700">{error}</p>}
      {/* Financial Payment Summary Box (Co-Founder Only) */}
      {userRole === "CO_FOUNDER" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gradient-to-r from-[#201d1a] to-[#2e2925] border border-[#3d3731] text-white p-4 rounded-2xl shadow-xs">
          <div>
            <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider block">Project Value</span>
            <span className="text-base font-bold text-white mt-0.5 block">
              ₹{projectValue.toLocaleString("en-IN")}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-emerald-400 font-semibold uppercase tracking-wider block">Amount Received</span>
            <span className="text-base font-bold text-emerald-400 mt-0.5 block">
              ₹{amountReceived.toLocaleString("en-IN")}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-amber-300 font-semibold uppercase tracking-wider block">Amount Pending</span>
            <span className="text-base font-bold text-amber-300 mt-0.5 block">
              ₹{amountPending.toLocaleString("en-IN")}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-stone-400 font-semibold uppercase tracking-wider block">Payment Status</span>
            <div className="mt-1">
              {getPaymentBadge(paymentStatus)}
            </div>
          </div>
        </div>
      )}

      {/* Progress Breakdown Bar Header */}
      <div className="space-y-2 border-b border-[#ede8df] pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Layers className="h-4 w-4 text-[#c2410c]" />
            <h4 className="text-sm font-bold text-stone-900">Project Milestones & Phases</h4>
          </div>
          <span className="text-sm font-black text-[#c2410c]">{overallProgress}% Complete</span>
        </div>

        {/* Visual Progress Bar */}
        <div className="h-2.5 w-full bg-stone-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-500 rounded-full"
            style={{ width: `${overallProgress}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-stone-500 pt-1">
          <span>Overall Phase Weight Progress: <strong className="text-stone-800">{overallProgress}%</strong></span>
          <span>Task Progress: <strong className="text-stone-800">{completedTasks}/{totalTasks}</strong> ({taskCompletionPercentage}%)</span>
        </div>
      </div>

      {/* Phase Action Toolbar */}
      {userRole === "CO_FOUNDER" && (
        <div className="flex flex-wrap items-center justify-between gap-2">

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsAddingPhase(!isAddingPhase)}
            className="text-xs rounded-xl border-[#ede8df] text-[#c2410c] hover:bg-[#fff7ed]"
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            {isAddingPhase ? "Cancel" : "Add Custom Phase"}
          </Button>
        </div>
      )}

      {/* Add Custom Phase Drawer/Card */}
      {isAddingPhase && (
        <div className="p-3.5 rounded-2xl bg-[#faf8f5] border border-[#ede8df] space-y-3">
          <h5 className="text-xs font-bold text-stone-900">Add New Milestone Phase</h5>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              label="Phase Name *"
              placeholder="e.g. Phase 1 - UI/UX Delivery"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="text-xs bg-white rounded-xl"
            />
            <Input
              label="Amount (INR ₹)"
              type="number"
              placeholder="e.g. 30000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="text-xs bg-white rounded-xl"
            />
            <Input
              label="Due Date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="text-xs bg-white rounded-xl"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-[#ede8df]">
            <Button variant="ghost" size="sm" onClick={() => setIsAddingPhase(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!name.trim() || isSubmitting}
              onClick={() => handleAddPhase(name.trim(), amount ? Number(amount) : 0)}
              className="rounded-xl"
            >
              Save Phase
            </Button>
          </div>
        </div>
      )}

      {/* Phases List */}
      <div className="space-y-2.5">
        {phases.length === 0 ? (
          <p className="text-xs text-stone-400 italic text-center py-4 bg-[#faf8f5] rounded-2xl border border-dashed border-[#ede8df]">
            No delivery phases yet. Add the agreed milestones for this service.
          </p>
        ) : (
          phases.map((ph, idx) => {
            const isEditing = editingPhaseId === ph.id;
            return (
              <div
                key={ph.id}
                className={`p-3.5 rounded-2xl border transition-all ${
                  ph.status === "COMPLETED"
                    ? "bg-[#faf8f5] border-[#ede8df] opacity-90"
                    : "bg-white border-[#ede8df] hover:border-[#fed7aa] shadow-xs"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#c2410c] text-[10px] font-bold">
                        {idx + 1}
                      </span>
                      <h5 className="font-bold text-stone-900 text-sm">Phase {ph.order+1} · {ph.name}</h5>
                      {getPhaseBadge(ph.status)}
                    </div>
                    {ph.description && <p className="text-xs text-stone-500 pl-7">{ph.description}</p>}
                    <div className="flex items-center space-x-3 text-[11px] text-stone-400 pl-7">
                      {ph.dueDate && <span>Due: {formatDate(ph.dueDate)}</span>}
                      {ph.amount !== undefined && ph.amount > 0 && (
                        <span className="font-semibold text-stone-700">₹{ph.amount.toLocaleString("en-IN")}</span>
                      )}
                    </div>
                  </div>

                  {userRole === "CO_FOUNDER" && (
                    <div className="flex items-center space-x-1.5 self-end sm:self-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setPaymentPhaseId(ph.id);
                          setPaymentAmount(String(ph.amount || 0));
                        }}
                        className="h-7 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl"
                      >
                        <CreditCard className="h-3 w-3 mr-1" />
                        Record Pay
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setEditingPhaseId(isEditing ? null : ph.id);
                          setEditStatus(ph.status);
                          setEditProgress(ph.progress);
                          setEditAmount(String(ph.amount || 0));
                          setEditDueDate(ph.dueDate ? ph.dueDate.split("T")[0] : "");
                        }}
                        className="h-7 w-7 text-stone-400 hover:text-stone-700 rounded-xl"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeletePhase(ph.id)}
                        className="h-7 w-7 text-stone-400 hover:text-rose-600 rounded-xl"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Progress Bar per Phase */}
                <div className="mt-2.5 h-1.5 w-full bg-stone-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-300 rounded-full"
                    style={{ width: `${ph.progress}%` }}
                  />
                </div>

                {/* Inline Edit form */}
                {isEditing && (
                  <div className="mt-3 p-3 rounded-xl bg-[#faf8f5] border border-[#ede8df] space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <Select
                        label="Phase Status"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as PhaseStatus)}
                        options={[
                          { label: "Not Started", value: PhaseStatus.NOT_STARTED },
                          { label: "In Progress", value: PhaseStatus.IN_PROGRESS },
                          { label: "Completed", value: PhaseStatus.COMPLETED },
                          { label: "On Hold", value: PhaseStatus.ON_HOLD },
                        ]}
                      />

                      <Input
                        label="Amount ₹"
                        type="number"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="rounded-xl"
                      />

                      <Input
                        label="Due Date"
                        type="date"
                        value={editDueDate}
                        onChange={(e) => setEditDueDate(e.target.value)}
                        className="rounded-xl"
                      />

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-stone-700">
                          Progress ({editProgress}%)
                        </label>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="5"
                          value={editProgress}
                          onChange={(e) => setEditProgress(Number(e.target.value))}
                          className="w-full h-2 bg-stone-200 rounded-lg appearance-none cursor-pointer accent-[#c2410c]"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleUpdatePhase(ph.id, editStatus, editProgress, Number(editAmount), editDueDate)}
                        disabled={isSubmitting}
                        className="h-7 text-xs rounded-xl"
                      >
                        Save Milestone Update
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Record Milestone Payment Modal */}
      {paymentPhaseId && (
        <Modal isOpen={true} onClose={() => setPaymentPhaseId(null)} className="max-w-md">
          <div className="space-y-4">
      {error&&<p role="alert" className="rounded border border-red-200 p-3 text-sm text-red-700">{error}</p>}
            <h3 className="text-base font-bold text-stone-900 border-b border-[#ede8df] pb-2">
              Record Milestone Payment
            </h3>

            <div className="space-y-3 text-xs">
              <Input
                label="Payment Amount (INR ₹)"
                type="number"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="rounded-xl"
              />

              <Select
                label="Payment Method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                options={[
                  { label: "Bank Transfer", value: "BANK_TRANSFER" },
                  { label: "UPI", value: "UPI" },
                  { label: "Cash", value: "CASH" },
                  { label: "Card", value: "CARD" },
                  { label: "Other", value: "OTHER" },
                ]}
              />

              <Input
                label="Reference / Transaction Notes"
                placeholder="e.g. UTR #, Cheque #, Phase 1 settlement"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                className="rounded-xl"
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-[#ede8df]">
              <Button variant="ghost" size="sm" onClick={() => setPaymentPhaseId(null)} className="rounded-xl">
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleRecordMilestonePayment} disabled={isSubmitting || !paymentAmount} className="rounded-xl">
                Confirm & Record Payment
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

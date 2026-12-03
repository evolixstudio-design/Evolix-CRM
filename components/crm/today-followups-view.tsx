"use client";

import * as React from "react";
import {useSearchParams} from "next/navigation";
import {
  Clock,
  Phone,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  ShieldAlert,
  BellRing,
  FileText,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {useDialogFocus} from "@/components/ui/use-dialog-focus";
import { Badge } from "@/components/ui/badge";
import { FollowUpOutcome } from "@/lib/services/crm-followup.service";
import { ALL_SALES_STAGES, SALES_STAGE_LABELS } from "@/lib/crm/constants";
import { SalesStage } from "@prisma/client";

interface TodayFollowUpsViewProps {
  owners: { id: string; name: string; email?: string }[];
  onSelectLead: (leadId: string) => void;
  onRefreshNeeded: () => void;
}

const OUTCOME_PREVIEW: Record<FollowUpOutcome, string> = {
  HOT_LEAD: "Auto-recommends next follow-up in 2 days",
  NEGOTIATION: "Auto-recommends next follow-up in 2 days",
  QUOTATION_SHARED: "Auto-recommends next follow-up in 3 days",
  PROTOTYPE_SHARED: "Auto-recommends next follow-up in 3 days",
  UNRESPONSIVE: "Auto-recommends retry in 7 days (unlocks conditional retries)",
  B2B_PARTNER: "Schedules recurring B2B partner check-in in 15 days",
  VENDOR: "Schedules recurring vendor relationship review in 30 days",
  FUNDING_HOLD: "Moves to Funding Hold — enter client-agreed date below or leave blank",
  WON: "Marks Won and clears remaining open reminders",
  LOST: "Marks Lost and cancels obsolete reminders",
  DISQUALIFIED: "Marks Disqualified and cancels obsolete reminders",
};

export function TodayFollowUpsView({
  owners,
  onSelectLead,
  onRefreshNeeded,
}: TodayFollowUpsViewProps) {
  const selectedFollowUp=useSearchParams().get("followUpId");
  const [ownerId, setOwnerId] = React.useState("ALL");
  const [data, setData] = React.useState<any>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [digestStatus, setDigestStatus] = React.useState<string | null>(null);

  // Outcome completion modal
  const [activeTask, setActiveTask] = React.useState<any | null>(null);
  const outcomeDialog=useDialogFocus(Boolean(activeTask),()=>setActiveTask(null));
  const [outcome, setOutcome] = React.useState<FollowUpOutcome>("HOT_LEAD");
  const [outcomeNotes, setOutcomeNotes] = React.useState("");
  const [customNextDate, setCustomNextDate] = React.useState("");
  const [noFollowUpNeeded,setNoFollowUpNeeded]=React.useState(false);
  const [actionError,setActionError]=React.useState('');
  const [loadError,setLoadError]=React.useState('');
  React.useEffect(()=>{setNoFollowUpNeeded(false);setCustomNextDate('');setOutcomeNotes('');setActionError('')},[activeTask?.id]);

  // Reschedule modal
  const [rescheduleTask, setRescheduleTask] = React.useState<any | null>(null);
  const [rescheduleDate, setRescheduleDate] = React.useState("");
  const [rescheduleNote, setRescheduleNote] = React.useState("");

  // Quick note modal
  const [noteLead, setNoteLead] = React.useState<{ id: string; name: string } | null>(null);
  const [quickNote, setQuickNote] = React.useState("");

  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const fetchData = React.useCallback(async () => {
    setIsLoading(true);setLoadError('');
    try {
      const qs = ownerId && ownerId !== "ALL" ? `?ownerId=${ownerId}` : "";
      const res = await fetch(`/api/crm/follow-ups${qs}`);
      const json = await res.json();
      if(!res.ok||!json.success)throw new Error(json.error?.message||'Could not load follow-ups. Retry.');
      setData(json.data);
    } catch (err) {
      setLoadError(err instanceof Error?err.message:'Could not load follow-ups. Retry.');
    } finally {
      setIsLoading(false);
    }
  }, [ownerId]);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  React.useEffect(()=>{
    if(!selectedFollowUp||!data)return;
    const open=Object.values(data).filter(Array.isArray).flat().find((item:any)=>item.id===selectedFollowUp);
    if(open)setActiveTask(open);
  },[selectedFollowUp,data]);

  const handleRunDigestNow = async () => {
    setDigestStatus("Generating 09:00 AM IST briefing...");
    try {
      const res = await fetch("/api/cron/followup-digest", { method: "POST" });
      const json = await res.json();
      if (res.ok && json.success) {
        const d = json.data;
        setDigestStatus(
          d.alreadyGenerated
            ? `Briefing already generated for ${d.dateIST} IST (${d.summary.clientOutreachCount} outreach, ${d.summary.complianceReviewCount} compliance).`
            : `Briefing delivered to ${d.ownerName}: ${d.summary.dueTodayCount} due today, ${d.summary.overdueCount} overdue.`
        );
        window.dispatchEvent(new Event("evolix:notifications:refresh"));
      } else {
        setDigestStatus("Failed to trigger briefing.");
      }
    } catch {
      setDigestStatus("Error triggering briefing.");
    }
  };

  const handleCompleteOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    setIsSubmitting(true);
    setActionError('');
    try {
      const res = await fetch("/api/crm/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType: "COMPLETE",
          followUpId: activeTask.id,
          outcome,
          notes: outcomeNotes,
          customNextDate: customNextDate || null,
          noFollowUpNeeded,
        }),
      });
      const result=await res.json();
      if(!res.ok||!result.success)throw new Error(result.error?.message||'Could not save. Your input has been kept; retry.');
      if (res.ok) {
        setActiveTask(null);
        setOutcomeNotes("");
        setCustomNextDate("");
        setNoFollowUpNeeded(false);
        await fetchData();
        onRefreshNeeded();
      }
    } catch(error){setActionError(error instanceof Error?error.message:'Connection failed. Your input has been kept; retry.')} finally {
      setIsSubmitting(false);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTask || !rescheduleDate) return;
    setIsSubmitting(true);
    setActionError('');
    try {
      const res = await fetch("/api/crm/follow-ups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionType: "RESCHEDULE",
          followUpId: rescheduleTask.id,
          dueDate: rescheduleDate,
          notes: rescheduleNote || null,
        }),
      });
      const result=await res.json();
      if(!res.ok||!result.success)throw new Error(result.error?.message||'Could not save. Your input has been kept; retry.');
      if (res.ok) {
        setRescheduleTask(null);
        setRescheduleDate("");
        setRescheduleNote("");
        await fetchData();
        onRefreshNeeded();
      }
    } catch(error){setActionError(error instanceof Error?error.message:'Connection failed. Your input has been kept; retry.')} finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteLead || !quickNote.trim()) return;
    setIsSubmitting(true);
    setActionError('');
    try {
      const res = await fetch(`/api/crm/leads/${noteLead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "NOTE", content: quickNote.trim() }),
      });
      const result=await res.json();
      if(!res.ok||!result.success)throw new Error(result.error?.message||'Could not save. Your input has been kept; retry.');
      if (res.ok) {
        setNoteLead(null);
        setQuickNote("");
        await fetchData();
        onRefreshNeeded();
      }
    } catch(error){setActionError(error instanceof Error?error.message:'Connection failed. Your input has been kept; retry.')} finally {
      setIsSubmitting(false);
    }
  };

  const handleLeadStageQuickUpdate = async (leadId: string, newStage: SalesStage) => {
    const res = await fetch(`/api/crm/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salesStage: newStage }),
    });
    if (res.ok) {
      await fetchData();
      onRefreshNeeded();
    }
  };

  if (isLoading) {
    return (
      <div className="p-10 text-center text-xs text-stone-500 bg-white dark:bg-[#171412] rounded-2xl border border-[#ede8df] dark:border-stone-800">
        Loading follow-ups…
      </div>
    );
  }

  if(loadError)return <div role="alert" className="rounded-xl border border-rose-200 bg-white p-4 text-sm"><p>{loadError}</p><Button onClick={fetchData}>Retry follow-ups</Button></div>;

  const {
    internalComplianceReviews = [],
    clientOutreachDueToday = [],
    clientOutreachOverdue = [],
    upcomingTasks = [],
    conditionalTasks = [],
  } = data || {};

  return (
    <div className="space-y-5">
      {actionError&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{actionError}</p>}
      {/* Header Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1c1917] dark:bg-white text-white dark:text-[#1c1917] flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">
              Follow-ups
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {clientOutreachDueToday.length} due today •{" "}
              <span className="text-rose-600 font-semibold">{clientOutreachOverdue.length} overdue</span> •{" "}
              {internalComplianceReviews.length} internal compliance • {upcomingTasks.length} upcoming •{" "}
              {conditionalTasks.length} dormant conditional
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter follow-ups by owner"
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 text-xs"
          >
            <option value="ALL">All Owners</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <Button size="sm" variant="outline" onClick={handleRunDigestNow}>
            <BellRing className="w-3.5 h-3.5 mr-1.5 text-[#c2410c]" />
            Send 9 AM IST Digest Notification
          </Button>
          <Button size="sm" variant="ghost" onClick={fetchData} title="Refresh">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {digestStatus && (
        <div className="p-3 rounded-xl bg-[#fff7ed] dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/40 text-xs text-stone-800 dark:text-orange-200">
          {digestStatus}
        </div>
      )}

      {/* Overdue Outreach */}
      {clientOutreachOverdue.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Overdue Follow-Ups ({clientOutreachOverdue.length})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {clientOutreachOverdue.map((task: any) => (
              <FollowUpCard
                key={task.id}
                task={task}
                onSelectLead={onSelectLead}
                onComplete={() => setActiveTask(task)}
                onReschedule={() => {
                  setRescheduleTask(task);
                  setRescheduleDate(task.dueDate);
                }}
                onAddNote={() => setNoteLead({ id: task.lead.id, name: task.lead.name })}
                onStageChange={handleLeadStageQuickUpdate}
              />
            ))}
          </div>
        </div>
      )}

      {/* Due Today */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-[#c2410c]" /> Today&apos;s Scheduled Follow-Ups ({clientOutreachDueToday.length})
        </h4>
        {clientOutreachDueToday.length === 0 ? (
          <div className="p-6 text-center bg-white dark:bg-[#171412] rounded-2xl border border-[#ede8df] dark:border-stone-800 text-xs text-stone-400">
            No outreach follow-ups due today.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {clientOutreachDueToday.map((task: any) => (
              <FollowUpCard
                key={task.id}
                task={task}
                onSelectLead={onSelectLead}
                onComplete={() => setActiveTask(task)}
                onReschedule={() => {
                  setRescheduleTask(task);
                  setRescheduleDate(task.dueDate);
                }}
                onAddNote={() => setNoteLead({ id: task.lead.id, name: task.lead.name })}
                onStageChange={handleLeadStageQuickUpdate}
              />
            ))}
          </div>
        )}
      </div>

      {/* Isolated Compliance Reviews */}
      {internalComplianceReviews.length > 0 && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            INTERNAL COMPLIANCE REVIEWS ({internalComplianceReviews.length}) — AUTOMATED CLIENT OUTREACH BLOCKED
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {internalComplianceReviews.map((task: any) => (
              <div
                key={task.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-amber-300 dark:border-amber-800/50 space-y-2 text-xs"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-mono text-[10px] text-amber-700">{task.importTaskId || "COMPLIANCE"}</span>
                    <h4
                      onClick={() => onSelectLead(task.lead.id)}
                      className="font-bold text-stone-900 dark:text-white cursor-pointer hover:text-[#c2410c]"
                    >
                      {task.lead.externalId ? `${task.lead.externalId} — ` : ""}
                      {task.lead.name}
                    </h4>
                  </div>
                  <Badge variant="outline" className="text-[10px] border-amber-400 text-amber-700">
                    Internal Only • Due {task.dueDate}
                  </Badge>
                </div>
                <p className="text-stone-700 dark:text-stone-300">{task.action}</p>
                <div className="flex justify-between items-center pt-2 border-t border-stone-100 dark:border-stone-800">
                  <Button size="sm" variant="ghost" onClick={() => onSelectLead(task.lead.id)} className="h-7 text-xs">
                    Open Lead Profile
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setActiveTask(task)} className="h-7 text-xs">
                    Record Internal Review Outcome
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming & Dormant Conditional Queue */}
      {(upcomingTasks.length > 0 || conditionalTasks.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5 text-xs">
            <h4 className="font-bold text-stone-800 dark:text-stone-200">
              Upcoming Open Queue ({upcomingTasks.length})
            </h4>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {upcomingTasks.map((t: any) => (
                <div
                  key={t.id}
                  onClick={() => onSelectLead(t.lead.id)}
                  className="p-2.5 rounded-xl bg-[#faf9f5] dark:bg-stone-900/50 border border-[#ede8df] dark:border-stone-800 flex justify-between items-center cursor-pointer hover:border-[#c2410c]/50"
                >
                  <div className="truncate pr-2">
                    <span className="font-bold text-stone-900 dark:text-white">{t.lead.name}</span>
                    <span className="text-[11px] text-stone-500 block truncate">{t.action}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-[10px] font-semibold block">{t.dueDate}</span>
                    {t.repeatDays && (
                      <span className="text-[10px] text-[#c2410c]">Repeats {t.repeatDays}d</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5 text-xs">
            <h4 className="font-bold text-stone-800 dark:text-stone-200">
              Dormant Conditional Tasks ({conditionalTasks.length})
            </h4>
            <p className="text-[11px] text-stone-500">
              Held dormant until preceding task completes with an unresolved / unresponsive outcome.
            </p>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {conditionalTasks.map((t: any) => (
                <div
                  key={t.id}
                  onClick={() => onSelectLead(t.lead.id)}
                  className="p-2.5 rounded-xl bg-[#faf9f5] dark:bg-stone-900/50 border border-amber-200/70 dark:border-amber-900/40 flex justify-between items-center cursor-pointer"
                >
                  <div className="truncate pr-2">
                    <span className="font-bold text-stone-900 dark:text-white">{t.lead.name}</span>
                    <span className="text-[10px] font-mono text-amber-700 block">
                      Waits for: {t.dependsOnTaskId}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-stone-500 shrink-0">{t.dueDate}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record Outcome */}
      {activeTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div ref={outcomeDialog} role="dialog" aria-modal="true" aria-label="Record follow-up outcome" tabIndex={-1} className="bg-[#faf9f5] dark:bg-[#141210] border border-[#ede8df] dark:border-stone-800 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-6 shadow-2xl space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Record outcome and next action
              </h3>
              <p className="text-stone-500 mt-1">
                Lead: <strong className="text-stone-900 dark:text-white">{activeTask.lead.name}</strong> (
                {activeTask.lead.phoneDisplay})
              </p>
            </div>

            <form onSubmit={handleCompleteOutcome} className="space-y-3">
              {actionError&&<p role="alert" className="text-rose-700">{actionError}</p>}
              <p>Previous action: {activeTask.action}. Saving records the outcome; it does not send a message.</p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={noFollowUpNeeded} onChange={e=>setNoFollowUpNeeded(e.target.checked)}/>Do not schedule another follow-up</label>
              <div>
                <label className="block font-semibold mb-1">Outcome *</label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as FollowUpOutcome)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 font-medium"
                >
                  <option value="HOT_LEAD">Hot lead (+1–2 days)</option>
                  <option value="NEGOTIATION">Negotiation (+2 days)</option>
                  <option value="QUOTATION_SHARED">Quotation shared (+3 days)</option>
                  <option value="PROTOTYPE_SHARED">Prototype shared (+2–3 days)</option>
                  <option value="UNRESPONSIVE">Unresponsive (+7 days)</option>
                  <option value="B2B_PARTNER">B2B referral partner (+15 days)</option>
                  <option value="VENDOR">Vendor relationship (+30 days)</option>
                  <option value="FUNDING_HOLD">Funding hold (client-agreed date or none)</option>
                  <option value="WON">Won (no further reminders)</option>
                  <option value="LOST">Lost (cancel open reminders)</option>
                  <option value="DISQUALIFIED">Disqualified (cancel open reminders)</option>
                </select>
                <p className="text-[11px] text-[#c2410c] mt-1 font-medium">{OUTCOME_PREVIEW[outcome]}</p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Conversation Summary Notes</label>
                <textarea
                  rows={3}
                  value={outcomeNotes}
                  onChange={(e) => setOutcomeNotes(e.target.value)}
                  placeholder="Key outcome, objections, pricing discussed..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Manual Next Follow-Up Date Override (Optional)</label>
                <input
                  type="date"
                  value={customNextDate}
                  onChange={(e) => setCustomNextDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <Button type="button" variant="ghost" onClick={() => setActiveTask(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Save outcome"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reschedule */}
      {rescheduleTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <form
            onSubmit={handleReschedule}
            className="bg-[#faf9f5] dark:bg-[#141210] border border-[#ede8df] dark:border-stone-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">Reschedule Follow-Up: {rescheduleTask.lead.name}</h3>
            <div>
              <label className="block font-semibold mb-1">New Due Date *</label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Reason / Note</label>
              <input
                value={rescheduleNote}
                onChange={(e) => setRescheduleNote(e.target.value)}
                placeholder="Client asked to call back later"
                className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setRescheduleTask(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSubmitting}>
                Save New Date
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Quick Conversation Note */}
      {noteLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <form
            onSubmit={handleQuickNote}
            className="bg-[#faf9f5] dark:bg-[#141210] border border-[#ede8df] dark:border-stone-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">Add Conversation Note: {noteLead.name}</h3>
            <textarea
              rows={3}
              required
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="Write latest call / WhatsApp summary..."
              className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setNoteLead(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSubmitting}>
                Save Note
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function FollowUpCard({
  task,
  onSelectLead,
  onComplete,
  onReschedule,
  onAddNote,
  onStageChange,
}: {
  task: any;
  onSelectLead: (id: string) => void;
  onComplete: () => void;
  onReschedule: () => void;
  onAddNote: () => void;
  onStageChange: (leadId: string, stage: SalesStage) => void;
}) {
  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5 text-xs flex flex-col justify-between">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-mono text-[10px] text-stone-400">
              {task.lead.externalId || task.importTaskId || "TASK"} • {task.dueDate}
              {task.timeIST ? ` @ ${task.timeIST} IST` : ""}
            </span>
            <h4
              onClick={() => onSelectLead(task.lead.id)}
              className="font-bold text-stone-900 dark:text-white hover:text-[#c2410c] cursor-pointer text-sm mt-0.5"
            >
              {task.lead.name}
            </h4>
          </div>
          <Badge variant="outline" className="text-[10px]">
            {task.lead.priority}
          </Badge>
        </div>

        <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2">
          <strong className="text-stone-800 dark:text-stone-200">Req:</strong>{" "}
          {task.lead.requirement || "Not established"}
        </p>

        {task.lead.lastContactDetail && (
          <p className="text-[11px] text-stone-500 line-clamp-2">
            <strong>Last:</strong> {task.lead.lastContactDetail}
          </p>
        )}

        {task.lead.commercialNotes && (
          <p className="text-[11px] font-semibold text-[#c2410c] dark:text-orange-400 truncate">
            Pricing: {task.lead.commercialNotes}
          </p>
        )}

        <div className="p-2 rounded-lg bg-[#faf9f5] dark:bg-stone-900/60 border border-[#ede8df] dark:border-stone-800 text-[11px]">
          <strong className="text-stone-800 dark:text-stone-200">Next Action:</strong> {task.action}
        </div>
      </div>

      {/* All 6 Quick Actions */}
      <div className="pt-2.5 border-t border-[#ede8df] dark:border-stone-800 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="font-mono text-[11px] font-semibold text-stone-700 dark:text-stone-300">
            {task.lead.phoneDisplay}
          </span>
          <div className="flex items-center gap-1">
            {task.lead.telLink && (
              <a
                href={task.lead.telLink}
                title="Call"
                className="px-2 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-800 dark:text-stone-200 inline-flex items-center gap-1 text-[10px] font-semibold"
              >
                <Phone className="w-3 h-3" /> Call
              </a>
            )}
            {task.lead.whatsAppLink && (
              <a
                href={task.lead.whatsAppLink}
                target="_blank"
                rel="noopener noreferrer"
                title="Open WhatsApp"
                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 text-[10px] font-semibold"
              >
                <MessageSquare className="w-3 h-3" /> WhatsApp
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={onAddNote} className="h-7 px-2 text-[11px]">
            <FileText className="w-3 h-3 mr-1" /> Note
          </Button>
          <Button size="sm" variant="ghost" onClick={onReschedule} className="h-7 px-2 text-[11px]">
            <Calendar className="w-3 h-3 mr-1" /> Reschedule
          </Button>
          <select
            aria-label="Update lead status"
            value={task.lead.salesStage}
            onChange={(e) => onStageChange(task.lead.id, e.target.value as SalesStage)}
            className="h-7 px-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 text-[10px] font-semibold max-w-[125px]"
          >
            {ALL_SALES_STAGES.map((s) => (
              <option key={s} value={s}>
                {SALES_STAGE_LABELS[s]}
              </option>
            ))}
          </select>
          <Button size="sm" variant="primary" onClick={onComplete} className="h-7 px-2.5 text-[11px] ml-auto">
            <CheckCircle2 className="w-3 h-3 mr-1" /> Complete
          </Button>
        </div>
      </div>
    </div>
  );
}

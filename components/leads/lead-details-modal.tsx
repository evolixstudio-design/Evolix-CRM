"use client";

import * as React from "react";
import {
  Calendar,
  IndianRupee,
  User,
  Phone,
  Mail,
  Building,
  ArrowRightLeft,
  MessageSquare,
  Plus,
  Send,
  PhoneCall,
  Clock,
  CheckCircle2,
  Sparkles,
  Bot,
  RefreshCw,
  Check,
  AlertCircle,
  FileText,
  Volume2,
  ShieldCheck,
  Headphones,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { LeadItem, LeadActivityItem, LeadFollowUpItem } from "@/types/lead";
import { formatCurrency, formatDate } from "@/lib/utils";
import { LeadStatus, LeadPriority, LeadActivityType } from "@prisma/client";
import { getSourceConfig } from "@/lib/lead-source-utils";
import { NoteAttachments } from "@/components/ui/note-attachments";
import { formatLeadSummaryNote } from "@/lib/utils/ai-summary";
import { LeadEmailModal } from "@/components/communications/lead-email-modal";

export interface LeadDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: (LeadItem & { activities?: LeadActivityItem[]; followUps?: LeadFollowUpItem[] }) | null;
  coFounders: { id: string; name: string }[];
  onStatusChange: (leadId: string, status: LeadStatus) => Promise<void>;
  onAssignChange: (leadId: string, founderId: string | null) => Promise<void>;
  onAddActivity: (leadId: string, type: LeadActivityType, content: string, metadata?: any) => Promise<void>;
  onConvertLead: (lead: LeadItem) => void;
  onAiSummaryApproved?: (leadId: string) => Promise<void>;
  onLogCall?: (lead: LeadItem) => void;
  onAddFollowUp?: (lead: LeadItem) => void;
  onScheduleMeeting?: (lead: LeadItem) => void;
  onToggleFollowUpComplete?: (followUpId: string, isCompleted: boolean) => Promise<void>;
  isLoading?: boolean;
}

export function LeadDetailsModal({
  isOpen,
  onClose,
  lead,
  coFounders,
  onStatusChange,
  onAssignChange,
  onAddActivity,
  onConvertLead,
  onAiSummaryApproved,
  onLogCall,
  onAddFollowUp,
  onScheduleMeeting,
  onToggleFollowUpComplete,
  isLoading = false,
}: LeadDetailsModalProps) {
  const [activityType, setActivityType] = React.useState<LeadActivityType>(LeadActivityType.NOTE);
  const [activityContent, setActivityContent] = React.useState("");
  const [isSubmittingActivity, setIsSubmittingActivity] = React.useState(false);

  // AI Summary State
  const [aiStatus, setAiStatus] = React.useState<"IDLE" | "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED">("IDLE");
  const [aiResult, setAiResult] = React.useState<any>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const [isSavingToNotes, setIsSavingToNotes] = React.useState(false);
  const [savedToNotes, setSavedToNotes] = React.useState(false);
  const [aiJob, setAiJob] = React.useState<{ id: string; leadId: string } | null>(null);
  const [reviewedAiNote, setReviewedAiNote] = React.useState("");
  const [aiSaveError, setAiSaveError] = React.useState<string | null>(null);
  const aiPoll = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const callPoll = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const activeLead = React.useRef({ id: lead?.id, open: isOpen });
  activeLead.current = { id: lead?.id, open: isOpen };

  // AI Call Intelligence State
  const [showCallAiSection, setShowCallAiSection] = React.useState(false);
  const [callAiStatus, setCallAiStatus] = React.useState<"IDLE" | "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED">("IDLE");
  const [callAiResult, setCallAiResult] = React.useState<any>(null);
  const [callAiError, setCallAiError] = React.useState<string | null>(null);
  const [callAiJobId, setCallAiJobId] = React.useState<string | null>(null);
  const [recordings, setRecordings] = React.useState<any[]>([]);
  const [isLoadingRecordings, setIsLoadingRecordings] = React.useState(false);
  const [selectedRecordingId, setSelectedRecordingId] = React.useState<string>("");
  const [callAudioUrl, setCallAudioUrl] = React.useState("");
  const [callConsentObtained, setCallConsentObtained] = React.useState(true);
  const [isSavingCallNotes, setIsSavingCallNotes] = React.useState(false);
  const [savedCallNotes, setSavedCallNotes] = React.useState(false);
  const [showFullTranscript, setShowFullTranscript] = React.useState(false);
  const [isEditingCallNotes, setIsEditingCallNotes] = React.useState(false);
  const [editedCallNotes, setEditedCallNotes] = React.useState("");
  const [isEmailModalOpen, setIsEmailModalOpen] = React.useState(false);

  // Authoritatively fetch call recordings bound to this lead
  React.useEffect(() => {
    if (isOpen && lead?.id) {
      setIsLoadingRecordings(true);
      fetch(`/api/leads/${lead.id}/recordings`)
        .then((res) => res.json())
        .then((json) => {
          if (json.success && Array.isArray(json.data)) {
            setRecordings(json.data);
            if (json.data.length > 0) {
              setSelectedRecordingId(json.data[0].id);
              setCallAudioUrl(json.data[0].audioUrl);
            } else {
              setSelectedRecordingId("");
              setCallAudioUrl("");
            }
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingRecordings(false));
    }
  }, [isOpen, lead?.id]);

  // Helper to format call intelligence into human-reviewed note text
  const formatCallIntelligenceForNote = (res: any): string => {
    if (!res) return "";
    const requirements = (res.customerRequirements || []).join("\n• ");
    const recommendations = (res.suggestedRecommendations || []).join("\n• ");
    const decisions = (res.agreedDecisions || []).join("\n• ");
    const commitments = (res.followUpCommitments || []).join("\n• ");
    const actions = (res.actionItems || []).join("\n• ");
    const flags = (res.uncertaintyFlags || []).join("\n• ");

    return `[AI CALL INTELLIGENCE — HUMAN REVIEWED]
Executive Summary:
${res.executiveSummary || "No summary available"}

• Stated Budget: ${res.statedBudget || "Not explicitly mentioned"}
• Sentiment: ${res.sentiment || "NEUTRAL"}
• Services Discussed: ${(res.servicesDiscussed || []).join(", ") || "General"}

Customer Requirements:
• ${requirements || "None stated"}

Suggested Recommendations (Pending Confirmation):
• ${recommendations || "None"}

Agreed Decisions (Mutually Confirmed):
• ${decisions || "None finalized"}

Follow-up Commitments:
• ${commitments || "None logged"}

Action Items:
• ${actions || "None"}${flags ? `\n\n⚠️ Acoustic & Dialogue Flags:\n• ${flags}` : ""}${res.diarizationNotice ? `\n\nℹ️ Diarization Notice: ${res.diarizationNotice}` : ""}`;
  };

  // Reset AI state when lead changes
  React.useEffect(() => {
    setAiStatus("IDLE");
    setAiResult(null);
    setAiError(null);
    setSavedToNotes(false);
    setAiJob(null);
    setReviewedAiNote("");
    setAiSaveError(null);
    setIsSavingToNotes(false);
    if (aiPoll.current) clearInterval(aiPoll.current);
    if (callPoll.current) clearInterval(callPoll.current);
    aiPoll.current = null;
    callPoll.current = null;
    setCallAiJobId(null);
    setCallAiStatus("IDLE");
    setCallAiResult(null);
    setCallAiError(null);
    setSavedCallNotes(false);
    setIsEditingCallNotes(false);
    setEditedCallNotes("");
    return () => {
      if (aiPoll.current) clearInterval(aiPoll.current);
      if (callPoll.current) clearInterval(callPoll.current);
    };
  }, [lead?.id, isOpen]);

  React.useEffect(() => () => { activeLead.current.open = false; }, []);

  const handleGenerateAiSummary = async () => {
    if (!lead) return;
    const targetLeadId = lead.id;
    setAiError(null);
    setAiSaveError(null);
    setAiJob(null);
    setReviewedAiNote("");
    setAiStatus("QUEUED");
    setSavedToNotes(false);

    try {
      const res = await fetch("/api/ai/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType: "LEAD_SUMMARY",
          payload: { leadId: lead.id },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to create AI summary job.");
      }

      if (activeLead.current.id !== targetLeadId || !activeLead.current.open) return;
      const jobId = data.data.id;
      setAiJob({ id: jobId, leadId: targetLeadId });

      // Poll until completed or failed
      const interval = setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/ai/jobs/${jobId}`);
          const pollData = await pollRes.json();
          if (activeLead.current.id !== targetLeadId || !activeLead.current.open) { clearInterval(interval); return; }
          if (pollRes.ok && pollData.success) {
            const currentJob = pollData.data;
            setAiStatus(currentJob.status);

            if (currentJob.status === "COMPLETED") {
              clearInterval(interval);
              setAiResult(currentJob.result);
              setReviewedAiNote(formatLeadSummaryNote(currentJob.result));
            } else if (currentJob.status === "FAILED") {
              clearInterval(interval);
              setAiError(currentJob.errorMessage || "Local AI worker failed to generate summary.");
            }
          }
        } catch {
          // Ignore transient poll errors
        }
      }, 3000);
      aiPoll.current = interval;
    } catch (err: any) {
      if (activeLead.current.id !== targetLeadId || !activeLead.current.open) return;
      setAiStatus("FAILED");
      setAiError(err.message || "Could not queue AI summary.");
    }
  };

  const handleSaveSummaryToNotes = async () => {
    if (!lead || !aiJob || aiJob.leadId !== lead.id || !reviewedAiNote.trim()) return;
    const targetLeadId = lead.id;
    const targetJobId = aiJob.id;
    const confirmed = window.confirm("Approve this reviewed AI summary and save it to the original lead's notes?");
    if (!confirmed) return;

    setIsSavingToNotes(true);
    setAiSaveError(null);
    try {
      const response = await fetch(`/api/ai/jobs/${targetJobId}/approve`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: reviewedAiNote.trim() }),
      });
      const result = await response.json();
      if (activeLead.current.id !== targetLeadId || !activeLead.current.open) return;
      if (!response.ok || !result.success) throw new Error(result.error?.message || "The summary could not be saved.");
      setSavedToNotes(true);
      await onAiSummaryApproved?.(targetLeadId);
    } catch (error) {
      if (activeLead.current.id === targetLeadId && activeLead.current.open) setAiSaveError(error instanceof Error ? error.message : "The summary could not be saved.");
    } finally {
      if (activeLead.current.id === targetLeadId && activeLead.current.open) setIsSavingToNotes(false);
    }
  };

  const handleGenerateCallIntelligence = async () => {
    if (!lead) return;
    if (!selectedRecordingId) {
      alert("Please select a verified call recording associated with this lead.");
      return;
    }
    if (!callConsentObtained) {
      alert("Call intelligence requires affirmative participant consent before processing.");
      return;
    }

    setCallAiError(null);
    setCallAiStatus("QUEUED");
    setSavedCallNotes(false);
    setShowCallAiSection(true);

    try {
      const res = await fetch("/api/ai/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType: "CALL_SUMMARY",
          payload: {
            leadId: lead.id,
            recordingId: selectedRecordingId,
            audioUrl: callAudioUrl,
            consentObtained: true,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to create call intelligence job.");
      }

      const jobId = data.data.id;
      setCallAiJobId(jobId);

      // Poll until completed or failed
      const interval = setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/ai/jobs/${jobId}`);
          const pollData = await pollRes.json();
          if (pollRes.ok && pollData.success) {
            const currentJob = pollData.data;
            setCallAiStatus(currentJob.status);

            if (currentJob.status === "COMPLETED") {
              clearInterval(interval);
              setCallAiResult(currentJob.result);
              setEditedCallNotes(formatCallIntelligenceForNote(currentJob.result));
            } else if (currentJob.status === "FAILED") {
              clearInterval(interval);
              setCallAiError(currentJob.errorMessage || "Local AI worker failed to analyze call recording.");
            }
          }
        } catch {
          // Ignore transient poll errors
        }
      }, 3000);
    } catch (err: any) {
      setCallAiStatus("FAILED");
      setCallAiError(err.message || "Could not queue call intelligence job.");
    }
  };

  const handleSaveCallIntelligenceToNotes = async () => {
    if (!lead || !callAiResult) return;
    const confirmed = window.confirm(
      "Approve and save this verified AI Call Intelligence summary into the lead's interaction timeline as a note? (Financial records and lead status will remain unchanged)"
    );
    if (!confirmed) return;

    setIsSavingCallNotes(true);
    try {
      const finalNote = editedCallNotes.trim() || formatCallIntelligenceForNote(callAiResult);
      await onAddActivity(lead.id, LeadActivityType.NOTE, finalNote, {
        source: "AI_CALL_INTELLIGENCE",
        aiJobId: callAiJobId,
        recordingId: selectedRecordingId,
        humanEdited: isEditingCallNotes,
      });
      setSavedCallNotes(true);
      setIsEditingCallNotes(false);
    } finally {
      setIsSavingCallNotes(false);
    }
  };

  if (!lead) return null;

  const handleAddActivitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityContent.trim()) return;

    setIsSubmittingActivity(true);
    try {
      await onAddActivity(lead.id, activityType, activityContent);
      setActivityContent("");
    } finally {
      setIsSubmittingActivity(false);
    }
  };

  const getOutcomeBadge = (outcome?: string) => {
    if (!outcome) return null;
    const label = outcome.replace(/_/g, " ");
    switch (outcome) {
      case "CONNECTED":
        return <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">{label}</span>;
      case "MEETING_FIXED":
        return <span className="inline-flex items-center rounded-full bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">{label}</span>;
      case "INTERESTED":
        return <span className="inline-flex items-center rounded-full bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">{label}</span>;
      case "CALL_BACK":
        return <span className="inline-flex items-center rounded-full bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">{label}</span>;
      case "NOT_CONNECTED":
      case "BUSY":
        return <span className="inline-flex items-center rounded-full bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">{label}</span>;
      case "NOT_INTERESTED":
      case "WRONG_NUMBER":
        return <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">{label}</span>;
      default:
        return <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">{label}</span>;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Top Header & Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4 gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-xl font-bold text-slate-900">{lead.name}</h3>
              <Badge variant={lead.status === "WON" ? "success" : "default"}>
                {lead.status}
              </Badge>
            </div>
            {lead.companyName && (
              <p className="text-xs text-slate-500 font-medium flex items-center mt-1">
                <Building className="h-3.5 w-3.5 mr-1 text-slate-400" />
                {lead.companyName}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onLogCall && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onLogCall(lead)}
                className="text-xs text-stone-700 dark:text-stone-300 border-[#ede8df] dark:border-stone-700 hover:bg-[#faf9f5]"
              >
                <PhoneCall className="h-3.5 w-3.5 mr-1.5 text-stone-500" />
                Log Call
              </Button>
            )}

            {lead.email && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEmailModalOpen(true)}
                className="text-xs text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100"
              >
                <Mail className="h-3.5 w-3.5 mr-1.5 text-blue-600 dark:text-blue-400" />
                Send Email
              </Button>
            )}

            {onAddFollowUp && (
              <Button
                variant="peach"
                size="sm"
                onClick={() => onAddFollowUp(lead)}
                className="text-xs"
              >
                <Clock className="h-3.5 w-3.5 mr-1.5" />
                + Follow-up
              </Button>
            )}

            {onScheduleMeeting && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onScheduleMeeting(lead)}
                className="text-xs text-stone-700 dark:text-stone-300 border-[#ede8df] dark:border-stone-700 hover:bg-[#faf9f5]"
              >
                <Calendar className="h-3.5 w-3.5 mr-1.5 text-stone-500" />
                Schedule Meeting
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleGenerateAiSummary}
              disabled={aiStatus === "QUEUED" || aiStatus === "PROCESSING"}
              className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100"
            >
              {aiStatus === "QUEUED" || aiStatus === "PROCESSING" ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                  {aiStatus === "QUEUED" ? "Queued in Local AI..." : "Running Ollama..."}
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 mr-1.5 text-indigo-600 dark:text-indigo-400" />
                  Generate AI Summary
                </>
              )}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCallAiSection(!showCallAiSection)}
              disabled={callAiStatus === "QUEUED" || callAiStatus === "PROCESSING"}
              className="text-xs font-semibold text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100"
            >
              {callAiStatus === "QUEUED" || callAiStatus === "PROCESSING" ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin text-teal-600 dark:text-teal-400" />
                  {callAiStatus === "QUEUED" ? "Queued in Local ASR..." : "Analyzing Speech..."}
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 mr-1.5 text-teal-600 dark:text-teal-400" />
                  AI Call Intelligence
                </>
              )}
            </Button>

            {lead.convertedClient ? (
              <Badge variant="success" className="px-3 py-1 text-xs">
                ✓ Converted to Client
              </Badge>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onConvertLead(lead)}
                disabled={isLoading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                <ArrowRightLeft className="h-4 w-4 mr-1.5" />
                CONVERT TO CLIENT
              </Button>
            )}
          </div>
        </div>

        {/* Lead Details Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 font-medium block">Est. Contract Value</span>
            <span className="text-sm font-bold text-slate-900 mt-0.5 block">
              {formatCurrency(lead.estimatedValue)}
            </span>
          </div>

          <div>
            <span className="text-slate-400 font-medium block">Priority</span>
            <span className="font-semibold text-slate-800 mt-0.5 block">
              {lead.priority}
            </span>
          </div>

          <div>
            <span className="text-slate-400 font-medium block">Source</span>
            {(() => {
              const cfg = getSourceConfig(lead.source);
              return (
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold mt-1 ${cfg.badgeClass}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} />
                  {cfg.emoji} {cfg.label}
                </span>
              );
            })()}
          </div>

          <div>
            <span className="text-slate-400 font-medium block">Next Follow-up</span>
            <span className={`font-semibold mt-0.5 block ${lead.nextFollowUpAt ? "text-teal-700 font-bold" : "text-slate-800"}`}>
              {formatDate(lead.nextFollowUpAt)}
            </span>
          </div>
        </div>

        {/* AI Lead Summary Dossier */}
        {aiStatus !== "IDLE" && (
          <div className="rounded-2xl border border-indigo-100 dark:border-indigo-900/60 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 dark:from-indigo-950/20 dark:via-[#171412] dark:to-slate-900/20 p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100/70 dark:border-indigo-900/40 pb-3">
              <div className="flex items-center space-x-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
                  <Bot className="h-4 w-4" />
                </span>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    Executive AI Lead Summary
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                      Local Ollama
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Confidential on-premise inference • Draft mode
                  </p>
                </div>
              </div>

              {aiStatus === "COMPLETED" && (
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateAiSummary}
                    className="h-8 text-[11px] text-slate-600 border-slate-200 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Re-run
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSaveSummaryToNotes}
                    disabled={isSavingToNotes || savedToNotes || !aiJob || !reviewedAiNote.trim()}
                    className="h-8 text-[11px] bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                  >
                    {savedToNotes ? (
                      <>
                        <Check className="h-3.5 w-3.5 mr-1 text-emerald-300" />
                        Saved to Notes
                      </>
                    ) : (
                      <>
                        <FileText className="h-3.5 w-3.5 mr-1" />
                        {isSavingToNotes ? "Saving..." : "Approve & Save to Notes"}
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>

            {/* In-Flight Status Feedback */}
            {(aiStatus === "QUEUED" || aiStatus === "PROCESSING") && (
              <div className="flex items-center space-x-3 py-3 px-4 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/60 text-xs text-indigo-900 dark:text-indigo-200">
                <RefreshCw className="h-4 w-4 animate-spin text-indigo-600 flex-shrink-0" />
                <div>
                  <p className="font-semibold">
                    {aiStatus === "QUEUED"
                      ? "Job Queued in Local AI Pipeline"
                      : "Local Ollama Worker Processing Inference..."}
                  </p>
                  <p className="text-[11px] text-indigo-600/80 dark:text-indigo-300/80 mt-0.5">
                    Analyzing contact requirements, scope, timeline, and interaction history on local machine.
                  </p>
                </div>
              </div>
            )}

            {/* Error Feedback */}
            {aiStatus === "FAILED" && (
              <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-xs text-rose-800 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-bold">AI Generation Failed</p>
                  <p className="text-[11px] text-rose-600 dark:text-rose-300 mt-0.5">
                    {aiError || "Local AI worker was unreachable or timed out."}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleGenerateAiSummary}
                  className="h-7 text-[10px] border-rose-300 text-rose-700 hover:bg-rose-100"
                >
                  Retry
                </Button>
              </div>
            )}

            {/* Completed Result Dossier */}
            {aiStatus === "COMPLETED" && aiResult && (
              <div className="space-y-3.5 text-xs">
                <label className="block font-medium">Review note before approval
                  <textarea aria-label="Reviewed AI lead summary" value={reviewedAiNote} onChange={(event) => setReviewedAiNote(event.target.value)} disabled={isSavingToNotes || savedToNotes} maxLength={20_000} rows={8} className="mt-2 w-full rounded-lg border border-indigo-200 bg-white p-3 text-xs text-slate-900 dark:bg-slate-900 dark:text-slate-100" />
                </label>
                {aiSaveError && <p role="alert" className="text-rose-700">{aiSaveError}</p>}
                {/* Executive Summary */}
                <div className="bg-white dark:bg-slate-900/60 p-3.5 rounded-xl border border-indigo-50 dark:border-slate-800 shadow-2xs">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-600 dark:text-indigo-400 block mb-1">
                    Executive Overview
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                    {aiResult.summary}
                  </p>
                </div>

                {/* Requirements & Services Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Customer Requirements
                    </span>
                    <ul className="space-y-1">
                      {aiResult.customerRequirements && aiResult.customerRequirements.length > 0 ? (
                        aiResult.customerRequirements.map((req: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 mr-2 mt-1.5 flex-shrink-0" />
                            <span>{req}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-400 italic">No explicit requirements logged.</li>
                      )}
                    </ul>
                  </div>

                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Services & Stated Budget
                    </span>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {aiResult.servicesRequested && aiResult.servicesRequested.length > 0 ? (
                        aiResult.servicesRequested.map((srv: string, i: number) => (
                          <Badge key={i} variant="outline" className="text-[10px] bg-slate-50">
                            {srv}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-slate-400 italic">None</span>
                      )}
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 font-medium block">Extracted Budget:</span>
                      <span className={`font-bold mt-0.5 block ${aiResult.budget ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 italic font-normal"}`}>
                        {aiResult.budget || "Not explicitly specified in records"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Follow-up & Action Items */}
                <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-teal-700 dark:text-teal-400 block">
                    Suggested Next Follow-up
                  </span>
                  <p className="text-slate-700 dark:text-slate-300 font-medium">
                    {aiResult.suggestedFollowUp}
                  </p>

                  {aiResult.actionItems && aiResult.actionItems.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-2">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block mb-1">
                        Recommended Action Items
                      </span>
                      <ul className="space-y-1">
                        {aiResult.actionItems.map((act: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300 text-[11px]">
                            <span className="text-teal-600 font-bold mr-1.5">•</span>
                            <span>{act}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiResult.unansweredQuestions && aiResult.unansweredQuestions.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-2">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-amber-700 dark:text-amber-400 block mb-1">
                        Open Questions to Clarify
                      </span>
                      <ul className="space-y-1">
                        {aiResult.unansweredQuestions.map((q: string, i: number) => (
                          <li key={i} className="flex items-start text-amber-900 dark:text-amber-300 text-[11px]">
                            <span className="text-amber-600 font-bold mr-1.5">?</span>
                            <span>{q}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Call Intelligence & Speech ASR Dossier */}
        {(showCallAiSection || callAiStatus !== "IDLE") && (
          <div className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-gradient-to-br from-teal-50/60 via-white to-slate-50 dark:from-teal-950/20 dark:via-[#171412] dark:to-slate-900/20 p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100 dark:border-teal-900/40 pb-3">
              <div className="flex items-center space-x-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white shadow-xs">
                  <Headphones className="h-4 w-4" />
                </span>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    AI Call Intelligence & Speech ASR
                    <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300">
                      Local Whisper + Ollama
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-teal-600" />
                    Zero-retention privacy • Audio deleted after transcription • Draft review mode
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                {callAiStatus === "COMPLETED" && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateCallIntelligence}
                      className="h-8 text-[11px] text-slate-600 border-slate-200 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Re-run
                    </Button>

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleSaveCallIntelligenceToNotes}
                      disabled={isSavingCallNotes || savedCallNotes}
                      className="h-8 text-[11px] bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                    >
                      {savedCallNotes ? (
                        <>
                          <Check className="h-3 w-3 mr-1" />
                          Saved to CRM
                        </>
                      ) : isSavingCallNotes ? (
                        "Saving..."
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          Approve & Save Notes to CRM
                        </>
                      )}
                    </Button>
                  </>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCallAiSection(false)}
                  className="h-7 text-[10px] text-slate-400 hover:text-slate-600 border-transparent hover:border-slate-200"
                >
                  Hide
                </Button>
              </div>
            </div>

            {/* Audio Recording Selection & Consent Controls */}
            {callAiStatus === "IDLE" && (
              <div className="bg-white dark:bg-slate-900/60 p-4 rounded-xl border border-teal-100 dark:border-slate-800 space-y-3">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  Select Consented Call Recording for Local Analysis
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600 block mb-1">
                      Authoritative Call Recording:
                    </label>
                    {isLoadingRecordings ? (
                      <p className="text-[11px] text-slate-400 italic py-2">Loading recordings for this lead...</p>
                    ) : recordings.length === 0 ? (
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-[11px] text-amber-800 dark:text-amber-300">
                        No audio recordings found for this lead. In production, upload an audio recording to this lead or attach a call log before analyzing.
                      </div>
                    ) : (
                      <select
                        value={selectedRecordingId}
                        onChange={(e) => {
                          const recId = e.target.value;
                          setSelectedRecordingId(recId);
                          const found = recordings.find((r) => r.id === recId);
                          if (found) setCallAudioUrl(found.audioUrl);
                        }}
                        className="w-full text-xs rounded-lg border border-slate-200 bg-white p-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        {recordings.map((rec) => (
                          <option key={rec.id} value={rec.id}>
                            {rec.isTestFixture ? "🧪 " : "🎙️ "}
                            {rec.fileName} {rec.durationSeconds ? `(${rec.durationSeconds}s)` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex flex-col justify-end">
                    <label className="flex items-start space-x-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={callConsentObtained}
                        onChange={(e) => setCallConsentObtained(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span className="text-[11px] leading-tight">
                        <strong>Mandatory Consent:</strong> All call participants have given affirmative consent for recording and AI speech transcription.
                      </span>
                    </label>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleGenerateCallIntelligence}
                    disabled={!callConsentObtained || !selectedRecordingId || recordings.length === 0}
                    className="bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs"
                  >
                    <Volume2 className="h-3.5 w-3.5 mr-1.5" />
                    Transcribe & Extract Call Intelligence
                  </Button>
                </div>
              </div>
            )}

            {/* In-Flight Spinner State */}
            {(callAiStatus === "QUEUED" || callAiStatus === "PROCESSING") && (
              <div className="flex items-center space-x-3 py-6 px-4 bg-white dark:bg-slate-900/60 rounded-xl border border-teal-100 dark:border-slate-800">
                <RefreshCw className="h-5 w-5 animate-spin text-teal-600" />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {callAiStatus === "QUEUED"
                      ? "Call transcription job queued in Evolix AI pipeline..."
                      : "Transcribing speech with local Whisper & generating intelligence via Ollama (qwen3.5:4b)..."}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Audio is processed entirely on the local Windows laptop. Temporary buffers are wiped immediately.
                  </p>
                </div>
              </div>
            )}

            {/* Error State */}
            {callAiStatus === "FAILED" && (
              <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-400">
                <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-bold">Call Intelligence Failed</p>
                  <p className="text-[11px] text-rose-600 dark:text-rose-300 mt-0.5">
                    {callAiError || "Local speech worker encountered an error."}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleGenerateCallIntelligence}
                  className="h-7 text-[10px] border-rose-300 text-rose-700 hover:bg-rose-100"
                >
                  Retry
                </Button>
              </div>
            )}

            {/* Completed Call Intelligence Dossier */}
            {callAiStatus === "COMPLETED" && callAiResult && (
              <div className="space-y-3.5 text-xs">
                {/* Metrics Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-teal-100 dark:bg-teal-900/50 text-teal-800 dark:text-teal-200 font-semibold text-[11px]">
                    🌐 Language: {callAiResult.detectedLanguage?.toUpperCase() || "AUTO"}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                    ⏱ Duration: {callAiResult.durationSeconds}s
                  </span>
                  <span className={`px-2.5 py-1 rounded-full font-semibold text-[11px] ${
                    callAiResult.averageConfidence >= 0.8
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                  }`}>
                    🎯 {(callAiResult.averageConfidence * 100).toFixed(1)}% ASR Confidence
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 font-semibold text-[11px]">
                    💬 Sentiment: {callAiResult.sentiment}
                  </span>
                </div>

                {/* Acoustic & Low Confidence Uncertainty Flags */}
                {callAiResult.uncertaintyFlags && callAiResult.uncertaintyFlags.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 space-y-1">
                    <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                      Acoustic & Dialogue Flags (Human Review Advised):
                    </span>
                    <ul className="list-disc pl-5 text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                      {callAiResult.uncertaintyFlags.map((flag: string, idx: number) => (
                        <li key={idx}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Diarization & Speaker Identity Disclaimer */}
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 text-[11px] text-blue-800 dark:text-blue-300 flex items-start gap-2">
                  <span className="font-bold flex-shrink-0">ℹ️ Speaker Attribution:</span>
                  <span>{callAiResult.diarizationNotice || "Speaker identities are unverified. Turns are estimated from speech pauses (>0.8s); acoustic voiceprint diarization was not performed."}</span>
                </div>

                {/* Human Review & Editable Draft Section */}
                <div className="bg-white dark:bg-slate-900/60 p-3.5 rounded-xl border border-teal-200 dark:border-teal-900/50 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase font-bold tracking-wider text-teal-800 dark:text-teal-300">
                      Human Review & Correction Gate
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditingCallNotes(!isEditingCallNotes)}
                      className="h-6 text-[10px] px-2 text-teal-700 border-teal-300 hover:bg-teal-50"
                    >
                      {isEditingCallNotes ? "Close Edit Mode" : "Edit / Correct Notes Before Approving"}
                    </Button>
                  </div>

                  {isEditingCallNotes ? (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] text-slate-500">
                        Make corrections to amounts, customer details, or decisions. The exact text below will be recorded in the interaction timeline:
                      </p>
                      <textarea
                        value={editedCallNotes}
                        onChange={(e) => setEditedCallNotes(e.target.value)}
                        rows={10}
                        className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Review extracted intelligence below. You can make adjustments via <strong>Edit / Correct Notes</strong> before approving to CRM.
                    </p>
                  )}
                </div>

                {/* Executive Call Summary */}
                <div className="bg-white dark:bg-slate-900/60 p-3.5 rounded-xl border border-teal-50 dark:border-slate-800 shadow-2xs">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-teal-700 dark:text-teal-400 block mb-1">
                    Executive Call Summary
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                    {callAiResult.executiveSummary}
                  </p>
                </div>

                {/* Requirements & Budget Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Customer Requirements
                    </span>
                    <ul className="space-y-1">
                      {callAiResult.customerRequirements && callAiResult.customerRequirements.length > 0 ? (
                        callAiResult.customerRequirements.map((req: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-teal-500 mr-2 mt-1.5 flex-shrink-0" />
                            <span>{req}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-400 italic">None stated</li>
                      )}
                    </ul>
                  </div>

                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Services & Stated Budget
                    </span>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {callAiResult.servicesDiscussed && callAiResult.servicesDiscussed.length > 0 ? (
                        callAiResult.servicesDiscussed.map((srv: string, i: number) => (
                          <Badge key={i} variant="outline" className="text-[10px] bg-slate-50">
                            {srv}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-slate-400 italic">None</span>
                      )}
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[10px] text-slate-400 font-medium block">Stated Budget:</span>
                      <span className={`font-bold mt-0.5 block ${callAiResult.statedBudget ? "text-emerald-700 dark:text-emerald-400 text-sm" : "text-slate-500 italic font-normal"}`}>
                        {callAiResult.statedBudget || "Not explicitly mentioned"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Recommendations, Decisions & Follow-up Commitments */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Suggested Recommendations (Unconfirmed)
                    </span>
                    <ul className="space-y-1">
                      {callAiResult.suggestedRecommendations && callAiResult.suggestedRecommendations.length > 0 ? (
                        callAiResult.suggestedRecommendations.map((rec: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300">
                            <span className="text-amber-500 font-bold mr-1.5 flex-shrink-0">?</span>
                            <span>{rec}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-400 italic">None</li>
                      )}
                    </ul>
                  </div>

                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Agreed Decisions (Confirmed)
                    </span>
                    <ul className="space-y-1">
                      {callAiResult.agreedDecisions && callAiResult.agreedDecisions.length > 0 ? (
                        callAiResult.agreedDecisions.map((dec: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300">
                            <span className="text-emerald-600 font-bold mr-1.5 flex-shrink-0">✓</span>
                            <span>{dec}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-400 italic">No formal decisions finalized.</li>
                      )}
                    </ul>
                  </div>

                  <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                      Follow-up Commitments
                    </span>
                    <ul className="space-y-1">
                      {callAiResult.followUpCommitments && callAiResult.followUpCommitments.length > 0 ? (
                        callAiResult.followUpCommitments.map((com: string, i: number) => (
                          <li key={i} className="flex items-start text-slate-700 dark:text-slate-300">
                            <span className="text-teal-600 font-bold mr-1.5 flex-shrink-0">→</span>
                            <span>{com}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-400 italic">None logged.</li>
                      )}
                    </ul>
                  </div>
                </div>

                {/* Collapsible Timestamped Dialogue Transcript */}
                <div className="bg-white dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
                      Multi-Speaker Audio Transcript ({callAiResult.transcript?.segments?.length || 0} segments)
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowFullTranscript(!showFullTranscript)}
                      className="h-6 text-[10px] px-2"
                    >
                      {showFullTranscript ? "Collapse Transcript" : "View Full Transcript"}
                    </Button>
                  </div>

                  {showFullTranscript && (
                    <div className="max-h-60 overflow-y-auto space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono text-[11px]">
                      {callAiResult.transcript?.segments?.map((seg: any, idx: number) => (
                        <div key={idx} className="p-2 rounded bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 space-y-0.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="font-bold text-teal-700 dark:text-teal-300">{seg.speaker}</span>
                            <span>
                              {Math.floor(seg.startSecond / 60)}:{(seg.startSecond % 60).toString().padStart(2, "0")} -{" "}
                              {Math.floor(seg.endSecond / 60)}:{(seg.endSecond % 60).toString().padStart(2, "0")} ({(seg.confidence * 100).toFixed(0)}% conf)
                            </span>
                          </div>
                          <p className="text-slate-800 dark:text-slate-200">{seg.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Contact Info & Assignment Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <span className="text-[11px] text-slate-400 font-medium">Contact Details</span>
            {lead.email && (
              <p className="text-xs font-medium text-slate-700 flex items-center">
                <Mail className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
                {lead.email}
              </p>
            )}
            {lead.phone && (
              <p className="text-xs font-medium text-slate-700 flex items-center">
                <Phone className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
                {lead.phone}
              </p>
            )}
          </div>

          <div>
            <Select
              label="Lead Status"
              value={lead.status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onStatusChange(lead.id, e.target.value as LeadStatus)}
              options={[
                { label: "New", value: LeadStatus.NEW },
                { label: "Contacted", value: LeadStatus.CONTACTED },
                { label: "Qualified", value: LeadStatus.QUALIFIED },
                { label: "Meeting", value: LeadStatus.MEETING },
                { label: "Proposal Sent", value: LeadStatus.PROPOSAL_SENT },
                { label: "Negotiation", value: LeadStatus.NEGOTIATION },
                { label: "Won", value: LeadStatus.WON },
                { label: "Lost", value: LeadStatus.LOST },
              ]}
            />
          </div>

          <div>
            <Select
              label="Assigned Co-Founder"
              value={lead.assignedToId || ""}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onAssignChange(lead.id, e.target.value || null)}
              placeholder="Unassigned"
              options={coFounders.map((f) => ({ label: f.name, value: f.id }))}
            />
          </div>
        </div>

        {/* Scheduled Follow-ups List */}
        {lead.followUps && lead.followUps.length > 0 && (
          <div className="space-y-2.5 bg-[#fff7ed]/70 dark:bg-orange-950/20 p-4 rounded-2xl border border-[#fed7aa] dark:border-orange-900/40">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#9a3412] dark:text-orange-300 flex items-center">
                <Clock className="h-3.5 w-3.5 mr-1.5 text-[#c2410c] dark:text-orange-400" />
                Scheduled Follow-ups ({lead.followUps.filter((f) => !f.isCompleted).length} Pending)
              </span>
              {onAddFollowUp && (
                <button
                  type="button"
                  onClick={() => onAddFollowUp(lead)}
                  className="text-[11px] font-bold text-[#c2410c] dark:text-orange-400 hover:underline"
                >
                  + Add New
                </button>
              )}
            </div>

            <div className="space-y-2">
              {lead.followUps.map((f) => (
                <div
                  key={f.id}
                  className={`flex items-center justify-between p-2.5 rounded-xl border text-xs bg-white dark:bg-[#171412] ${
                    f.isCompleted
                      ? "opacity-60 border-[#ede8df] dark:border-stone-800"
                      : "border-[#fed7aa]/80 dark:border-orange-900/60 shadow-xs"
                  }`}
                >
                  <div className="flex items-center space-x-2.5 min-w-0 flex-1">
                    {onToggleFollowUpComplete && (
                      <input
                        type="checkbox"
                        checked={f.isCompleted}
                        onChange={(e) => onToggleFollowUpComplete(f.id, e.target.checked)}
                        className="h-4 w-4 rounded border-stone-300 text-[#c2410c] focus:ring-orange-500 cursor-pointer accent-[#c2410c]"
                      />
                    )}
                    <Badge variant="peach" className="text-[10px] px-1.5 py-0">
                      {f.type}
                    </Badge>
                    <span className={`truncate ${f.isCompleted ? "line-through text-slate-400" : "text-slate-800 font-medium"}`}>
                      {f.notes || "Follow-up"}
                    </span>
                  </div>

                  <span className="text-[11px] font-bold text-slate-600 flex-shrink-0 ml-2">
                    {formatDate(f.dueDate)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Activity Timeline Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Activity Timeline & Interaction History
            </h4>
          </div>

          {/* Add Activity Form */}
          <form onSubmit={handleAddActivitySubmit} className="space-y-3 bg-slate-50/70 p-3 rounded-xl border border-slate-100">
            <div className="flex items-center space-x-2">
              <Select
                value={activityType}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setActivityType(e.target.value as LeadActivityType)}
                options={[
                  { label: "Note", value: LeadActivityType.NOTE },
                  { label: "Call", value: LeadActivityType.CALL },
                  { label: "Email", value: LeadActivityType.EMAIL },
                  { label: "WhatsApp", value: LeadActivityType.WHATSAPP },
                  { label: "Meeting", value: LeadActivityType.MEETING },
                  { label: "Follow-up", value: LeadActivityType.FOLLOW_UP },
                ]}
                className="w-36 h-9 text-xs"
              />
              <Input
                placeholder="Log activity, call notes, or meeting summary..."
                value={activityContent}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setActivityContent(e.target.value)}
                className="flex-1 h-9 text-xs bg-white"
              />
              <Button variant="primary" size="sm" type="submit" disabled={isSubmittingActivity}>
                <Send className="h-3.5 w-3.5 mr-1" />
                Log
              </Button>
            </div>
          </form>

          {/* Timeline Feed */}
          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {lead.activities && lead.activities.length > 0 ? (
              lead.activities.map((act) => (
                <div key={act.id} className="flex items-start space-x-3 rounded-lg border border-slate-100 p-3 bg-white text-xs">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-slate-800 text-white font-bold text-[10px]">
                    {act.user.name.charAt(0)}
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{act.user.name}</span>
                      <span className="text-[10px] text-slate-400">{formatDate(act.createdAt)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[9px] uppercase px-1.5 py-0">
                        {act.type}
                      </Badge>

                      {act.metadata?.outcome && getOutcomeBadge(act.metadata.outcome)}
                    </div>

                    <p className="text-slate-700">{act.content}</p>

                    {/* Metadata indicators */}
                    {act.metadata?.nextFollowUpAt && (
                      <p className="text-[11px] font-medium text-teal-700 flex items-center mt-1">
                        <Clock className="h-3 w-3 mr-1" />
                        Next Follow-up: {formatDate(act.metadata.nextFollowUpAt)}
                      </p>
                    )}
                    {act.metadata?.nextMeetingAt && (
                      <p className="text-[11px] font-medium text-indigo-700 flex items-center mt-0.5">
                        <Calendar className="h-3 w-3 mr-1" />
                        Meeting Fixed: {formatDate(act.metadata.nextMeetingAt)}
                      </p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400 italic text-center py-4">No activities logged yet.</p>
            )}
          </div>
        </div>

        {/* File Attachments */}
        <NoteAttachments entityType="LEAD" entityId={lead.id} />
      </div>

      {/* Sendcorex Lead Email Modal */}
      <LeadEmailModal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        lead={lead}
        onSuccess={() => {
          setIsEmailModalOpen(false);
        }}
      />
    </Modal>
  );
}

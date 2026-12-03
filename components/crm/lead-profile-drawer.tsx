"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { LeadEmailModal } from "@/components/communications/lead-email-modal";
import { EmailInbox } from "@/components/communications/email-inbox";
import {
  X,
  Phone,
  MessageSquare,
  Building2,
  Calendar,
  ExternalLink,
  Plus,
  AlertTriangle,
  ShieldAlert,
  ArrowRightLeft,
  Clock,
  Send,
  Mail,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NoteAttachments } from "@/components/ui/note-attachments";
import { getWhatsAppLink, getTelLink } from "@/lib/utils/phone";
import {
  ALL_SALES_STAGES,
  COMMERCIAL_MODEL_LABELS,
  CONTACT_TYPE_OPTIONS,
  SALES_STAGE_LABELS,
  getPriorityBadgeClass,
  getSalesStageBadgeClass,
} from "@/lib/crm/constants";
import { CommercialModel, ContactType, SalesStage } from "@prisma/client";

interface LeadProfileDrawerProps {
  isOpen: boolean;
  leadId: string | null;
  campaigns: { id: string; code: string; name: string }[];
  owners: { id: string; name: string }[];
  onClose: () => void;
  onLeadUpdated: () => void;
  onConvertLead?: (lead: any) => void;
}

export function LeadProfileDrawer({
  isOpen,
  leadId,
  campaigns,
  owners,
  onClose,
  onLeadUpdated,
  onConvertLead,
}: LeadProfileDrawerProps) {
  const [lead, setLead] = React.useState<any>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [emailOpen, setEmailOpen] = React.useState(false);
  const [contactOpen, setContactOpen] = React.useState(false);
  const [contactEmail, setContactEmail] = React.useState("");
  const [contactPhone, setContactPhone] = React.useState("");
  const [composeAfterContact, setComposeAfterContact] = React.useState(false);
  const [contactBusy, setContactBusy] = React.useState(false);
  const [contactError, setContactError] = React.useState<string | null>(null);
  const activeContact=React.useRef(leadId);activeContact.current=leadId;
  const contactRequest=React.useRef<AbortController|null>(null);
  React.useEffect(()=>{setContactBusy(false);return()=>{contactRequest.current?.abort()}},[leadId,isOpen]);
  const request = React.useRef<AbortController | null>(null);
  const dialog = React.useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = React.useState<
    "overview" | "opportunities" | "commercial" | "meetings_docs" | "followups" | "timeline" | "email"
  >("overview");

  // Quick note / call state
  const [noteContent, setNoteContent] = React.useState("");
  const [noteType, setNoteType] = React.useState<"NOTE" | "CALL" | "WHATSAPP">("NOTE");
  const [linkCampaignId, setLinkCampaignId] = React.useState("");

  // Add Opportunity state
  const [showAddOpp, setShowAddOpp] = React.useState(false);
  const [oppTitle, setOppTitle] = React.useState("");
  const [oppServiceItemId, setOppServiceItemId] = React.useState("");
  const [oppReq, setOppReq] = React.useState("");
  const [oppQuoted, setOppQuoted] = React.useState("");
  const [oppNextFollowUpDate, setOppNextFollowUpDate] = React.useState("");
  const [oppThirdPartyIds, setOppThirdPartyIds] = React.useState<string[]>([]);
  const [serviceCatalogue, setServiceCatalogue] = React.useState<any[]>([]);
  const [thirdPartyCatalogue, setThirdPartyCatalogue] = React.useState<any[]>([]);

  // Add Commercial Option state
  const [showAddOffer, setShowAddOffer] = React.useState(false);
  const [offerModel, setOfferModel] = React.useState<CommercialModel>(CommercialModel.ONE_TIME);
  const [offerPlan, setOfferPlan] = React.useState("");
  const [offerMin, setOfferMin] = React.useState("");
  const [offerMax, setOfferMax] = React.useState("");
  const [offerStatus, setOfferStatus] = React.useState("Shared");

  // Schedule Meeting state
  const [showAddMeeting, setShowAddMeeting] = React.useState(false);
  const [meetingTitle, setMeetingTitle] = React.useState("");
  const [meetingDate, setMeetingDate] = React.useState("");
  const [meetingTime, setMeetingTime] = React.useState("15:00");

  // Quick Follow-up state
  const [fuDate, setFuDate] = React.useState("");
  const [fuAction, setFuAction] = React.useState("");

  // Progressive Overview & Commercial Ledger Edit state
  const [isEditingDetails, setIsEditingDetails] = React.useState(false);
  const [editReq, setEditReq] = React.useState("");
  const [editNextAction, setEditNextAction] = React.useState("");
  const [editLastContactDate, setEditLastContactDate] = React.useState("");
  const [editLastContactDetail, setEditLastContactDetail] = React.useState("");
  const [editProtoStatus, setEditProtoStatus] = React.useState("");
  const [editProtoUrl, setEditProtoUrl] = React.useState("");
  const [editQuoteStatus, setEditQuoteStatus] = React.useState("");

  const [isEditingLedger, setIsEditingLedger] = React.useState(false);
  const [ledgerEst, setLedgerEst] = React.useState("");
  const [ledgerQuoted, setLedgerQuoted] = React.useState("");
  const [ledgerNeg, setLedgerNeg] = React.useState("");
  const [ledgerAgreed, setLedgerAgreed] = React.useState("");
  const [ledgerReceived, setLedgerReceived] = React.useState("");

  const fetchProfile = React.useCallback(async (id: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setIsLoading(true);
    setProfileError(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) throw new Error(res.status === 404 ? "This lead was not found." : "Could not load lead details. Please retry.");
      if (!controller.signal.aborted) setLead(json.data);
    } catch (error) {
      if (!controller.signal.aborted) setProfileError(error instanceof Error && error.message === "This lead was not found." ? error.message : "Could not load lead details. Please retry.");
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (isOpen && leadId) {
      setLead(null);
      setEmailOpen(false);
      setContactOpen(false); setContactError(null); setComposeAfterContact(false);
      setActiveTab("overview");
      fetchProfile(leadId);
    } else setLead(null);
    return () => request.current?.abort();
  }, [isOpen, leadId, fetchProfile]);

  React.useEffect(() => {
      let active = true;
      if (isOpen && serviceCatalogue.length === 0) {
        Promise.all([
          fetch("/api/settings/services").then((r) => r.json()).catch(() => null),
          fetch("/api/settings/third-party-services").then((r) => r.json()).catch(() => null),
        ]).then(([srvRes, tpRes]) => {
          if (!active) return;
          if (srvRes?.success && Array.isArray(srvRes.data)) setServiceCatalogue(srvRes.data);
          if (tpRes?.success && Array.isArray(tpRes.data)) setThirdPartyCatalogue(tpRes.data);
        });
      }
      return () => { active = false; };
  }, [isOpen, serviceCatalogue.length]);

  const patchLead = async (payload: Record<string, any>) => {
    if (!lead) return;
    const res = await fetch(`/api/crm/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !noteContent.trim()) return;
    const res = await fetch(`/api/crm/leads/${lead.id}/activities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: noteType, content: noteContent.trim() }),
    });
    if (res.ok) {
      setNoteContent("");
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleLinkCampaign = async () => {
    if (!lead || !linkCampaignId) return;
    const res = await fetch(`/api/crm/leads/${lead.id}/campaigns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: linkCampaignId }),
    });
    if (res.ok) {
      setLinkCampaignId("");
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleAddOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !oppTitle.trim()) return;
    const res = await fetch(`/api/crm/leads/${lead.id}/opportunities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessLabel: oppTitle.trim(),
        serviceItemId: oppServiceItemId || null,
        requirement: oppReq.trim() || null,
        quotedValueInr: oppQuoted ? Number(oppQuoted) : null,
        nextFollowUpDate: oppNextFollowUpDate || null,
        thirdPartyRequirements: oppThirdPartyIds.map((tpId) => {
          const tp = thirdPartyCatalogue.find((item) => item.id === tpId);
          return {
            thirdPartyItemId: tpId,
            customName: tp?.name || null,
            billingMode: tp?.defaultBillingMode || "THIRD_PARTY_PASS_THROUGH",
            estimatedInternalCost: tp?.defaultEstimatedCostInr ?? null,
            estimatedClientCharge: tp?.defaultClientChargeInr ?? null,
          };
        }),
      }),
    });
    if (res.ok) {
      setShowAddOpp(false);
      setOppTitle("");
      setOppServiceItemId("");
      setOppReq("");
      setOppQuoted("");
      setOppNextFollowUpDate("");
      setOppThirdPartyIds([]);
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleAddCommercialOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !offerMin) return;
    const min = Number(offerMin);
    const max = offerMax ? Number(offerMax) : min;
    const res = await fetch(`/api/crm/leads/${lead.id}/commercial`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        billingModel: offerModel,
        plan: offerPlan.trim() || null,
        minInr: min,
        maxInr: Math.max(min, max),
        status: offerStatus,
      }),
    });
    if (res.ok) {
      setShowAddOffer(false);
      setOfferPlan("");
      setOfferMin("");
      setOfferMax("");
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleAddMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !meetingTitle || !meetingDate) return;
    const res = await fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId: lead.id,
        title: meetingTitle,
        meetingDate,
        startTime: meetingTime,
        endTime: meetingTime,
        type: "GOOGLE_MEET",
      }),
    });
    if (res.ok) {
      setShowAddMeeting(false);
      setMeetingTitle("");
      setMeetingDate("");
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  const handleScheduleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !fuDate || !fuAction.trim()) return;
    const res = await fetch("/api/crm/follow-ups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actionType: "CREATE",
        leadId: lead.id,
        dueDate: fuDate,
        action: fuAction.trim(),
      }),
    });
    if (res.ok) {
      setFuDate("");
      setFuAction("");
      await fetchProfile(lead.id);
      onLeadUpdated();
    }
  };

  React.useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement as HTMLElement | null;
    if (!emailOpen) dialog.current?.focus();
    const close = (event: KeyboardEvent) => {
      if (emailOpen) return;
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key === "Tab") {
        const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') || []).filter(node => node.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("keydown", close); before?.focus(); };
  }, [isOpen, emailOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const isCompliance = lead?.salesStage === SalesStage.COMPLIANCE_HOLD;
  const whatsAppLink = lead && !isCompliance ? getWhatsAppLink(lead.phoneNormalized || lead.phone) : null;
  const telLink = lead && !isCompliance ? getTelLink(lead.phoneNormalized || lead.phone) : null;

  return createPortal(<>
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Lead details" className="fixed inset-0 z-50 overflow-hidden bg-black/50 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="absolute inset-y-0 right-0 flex w-full max-w-2xl sm:pl-8">
        <div className="w-full min-w-0 bg-[#faf9f5] dark:bg-[#141210] border-l border-[#ede8df] dark:border-stone-800 shadow-2xl flex flex-col">
          {/* Header */}
          <div className="p-5 border-b border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {lead?.externalId && (
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {lead.externalId}
                    </span>
                  )}
                  <h2 className="break-words text-base font-extrabold text-stone-900 dark:text-white">
                    {lead?.displayName || lead?.name || "Loading..."}
                  </h2>
                  {lead?.priority && (
                    <Badge className={`text-[10px] border-none ${getPriorityBadgeClass(lead.priority)}`}>
                      {lead.priority}
                    </Badge>
                  )}
                </div>

                {lead?.companyName && (
                  <p className="text-xs text-stone-500 flex items-center gap-1 mt-0.5">
                    <Building2 className="w-3.5 h-3.5" /> {lead.companyName}
                    {lead.endClient ? ` (End client: ${lead.endClient})` : ""}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5 mt-2.5">
                  <Button size="sm" variant="outline" disabled={!lead || isLoading} onClick={() => {
                    if (lead?.email) setEmailOpen(true);
                    else { setContactEmail(""); setContactPhone(lead?.phone || ""); setContactError(null); setComposeAfterContact(true); setContactOpen(true); }
                  }}><Mail className="h-3.5 w-3.5 mr-1" />{lead?.email ? "Send Email" : "Add email"}</Button>
                  <Button size="sm" variant="ghost" disabled={!lead || isLoading} onClick={() => { setContactEmail(lead?.email || ""); setContactPhone(lead?.phone || ""); setContactError(null); setComposeAfterContact(false); setContactOpen(!contactOpen); }}>Edit contact</Button>
                  {lead?.email && <span className="break-all text-xs text-stone-600 dark:text-stone-300">{lead.email}</span>}
                  <span className="font-mono text-xs font-bold text-stone-900 dark:text-white">
                    {lead?.phoneDisplay || lead?.phone || "No phone"}
                  </span>
                  {lead?.alternatePhoneDisplay && (
                    <span className="font-mono text-[11px] text-stone-500">
                      Alt: {lead.alternatePhoneDisplay}
                    </span>
                  )}
                  {isCompliance ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                      <ShieldAlert className="w-3.5 h-3.5" /> Internal Compliance Review Only
                    </span>
                  ) : (
                    <>
                      {whatsAppLink && (
                        <a
                          href={whatsAppLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          <MessageSquare className="w-3 h-3" /> WhatsApp
                        </a>
                      )}
                      {telLink && (
                        <a
                          href={telLink}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 text-stone-900 dark:text-white text-[11px] font-semibold"
                        >
                          <Phone className="w-3 h-3" /> Call
                        </a>
                      )}
                    </>
                  )}
                  {lead && !lead.convertedClient && onConvertLead && (
                    <Button size="sm" variant="outline" onClick={() => onConvertLead(lead)} className="h-7 text-[11px]">
                      <ArrowRightLeft className="w-3 h-3 mr-1" /> Convert to Client
                    </Button>
                  )}
                </div>
              </div>

              <button
                onClick={onClose}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {lead&&<section aria-label="Lead next action" className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs"><p className="font-semibold">Next action</p><p className="mt-1">{lead.nextAction||'No next action recorded'}</p><p className="mt-1 text-stone-600">Lead owner: {lead.assignedTo?.name||'Unassigned'} · {lead.nextFollowUpAt||'No follow-up scheduled'}</p><div className="mt-2 flex flex-wrap gap-2"><a href={`/leads?view=today_followups${lead.followUps?.find((task:any)=>!task.isCompleted&&task.taskStatus==='OPEN')?'&followUpId='+lead.followUps.find((task:any)=>!task.isCompleted&&task.taskStatus==='OPEN').id:''}`} className="rounded border border-orange-200 bg-white px-3 py-2">Open follow-ups / record outcome</a>{lead.quotations?.find((q:any)=>['ACCEPTED','CONVERTED'].includes(q.status))&&<a className="rounded bg-orange-700 px-3 py-2 text-white" href={`/quotations?quotationId=${lead.quotations.find((q:any)=>['ACCEPTED','CONVERTED'].includes(q.status)).id}`}>View accepted quotation</a>}</div></section>}
            {contactOpen && <form aria-label="Edit contact" className="space-y-2 rounded-lg border border-stone-200 p-3 dark:border-stone-700" onSubmit={async event => {
              event.preventDefault(); if (!lead || contactBusy) return;
              const savedLeadId=lead.id;const controller=new AbortController();contactRequest.current=controller;
              setContactBusy(true); setContactError(null);
              try {
                const response = await fetch(`/api/crm/leads/${savedLeadId}`, { method: "PATCH",signal:controller.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: contactEmail.trim() || null, phone: contactPhone.trim() || null }) });
                const json = await response.json();
                if (!response.ok || !json.success) throw new Error(json.error?.message || "Contact could not be saved. Please retry.");
                if(controller.signal.aborted||activeContact.current!==savedLeadId)return;
                await fetchProfile(savedLeadId); onLeadUpdated(); setContactOpen(false);
                if (composeAfterContact && contactEmail.trim()) setEmailOpen(true);
              } catch (error) { if(!controller.signal.aborted&&activeContact.current===savedLeadId)setContactError(error instanceof Error ? error.message : "Contact could not be saved."); }
              finally { if(activeContact.current===savedLeadId)setContactBusy(false); }
            }}>
              <label className="block text-xs">Email address<input type="email" value={contactEmail} onChange={event => setContactEmail(event.target.value)} required={composeAfterContact} className="mt-1 block w-full rounded border bg-transparent p-2 text-sm" /></label>
              <label className="block text-xs">Phone number<input type="tel" value={contactPhone} onChange={event => setContactPhone(event.target.value)} className="mt-1 block w-full rounded border bg-transparent p-2 text-sm" /></label>
              {contactError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{contactError}</p>}
              <div className="flex gap-2"><Button size="sm" disabled={contactBusy} type="submit">{contactBusy ? "Saving…" : composeAfterContact ? "Save and compose" : "Save contact"}</Button><Button size="sm" type="button" variant="ghost" disabled={contactBusy} onClick={() => setContactOpen(false)}>Cancel</Button></div>
            </form>}
            {/* Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto text-[11px] pt-1">
              {[
                { id: "overview", label: "Overview" },
                { id: "opportunities", label: `Opportunities (${lead?.leadOpportunities?.length || 0})` },
                { id: "commercial", label: `Commercial (${lead?.commercialOptions?.length || 0})` },
                { id: "meetings_docs", label: `Meetings & Docs (${(lead?.meetings?.length || 0) + (lead?.attachments?.length || 0)})` },
                { id: "followups", label: `Follow-ups (${lead?.followUps?.length || 0})` },
                { id: "timeline", label: `Timeline (${lead?.activities?.length || 0})` },
                { id: "email", label: "Email conversation" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                    activeTab === t.id
                      ? "bg-[#1c1917] dark:bg-white text-white dark:text-[#1c1917]"
                      : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
            {profileError ? <div role="alert" className="py-12 text-center space-y-3"><p>{profileError}</p><Button variant="outline" onClick={() => leadId && fetchProfile(leadId)}>Retry lead details</Button></div> : isLoading || !lead ? (
              <div className="py-12 text-center text-stone-400">
                {isLoading ? "Loading contact profile..." : "Contact not found."}
              </div>
            ) : (
              <>
                {activeTab === "email" && <EmailInbox leadId={lead.id} />}
                {activeTab === "overview" && (
                  <div className="space-y-4">
                    {lead.blocker && (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold">Status / Blocker: </span>
                          {lead.blocker}
                        </div>
                      </div>
                    )}

                    {/* Quick Stage / Classification / Owner Editors */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800">
                      <div>
                        <label className="text-[11px] text-stone-400 block mb-1">Sales Stage</label>
                        <select
                          value={lead.salesStage}
                          onChange={(e) => patchLead({ salesStage: e.target.value })}
                          className={`w-full px-2 py-1.5 rounded-lg border font-semibold ${getSalesStageBadgeClass(lead.salesStage)}`}
                        >
                          {ALL_SALES_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {SALES_STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-stone-400 block mb-1">Contact Type</label>
                        <select
                          value={lead.contactType}
                          onChange={(e) => patchLead({ contactType: e.target.value as ContactType })}
                          className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 font-semibold"
                        >
                          {CONTACT_TYPE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-stone-400 block mb-1">Assigned Owner</label>
                        <select
                          value={lead.assignedTo?.id || ""}
                          onChange={(e) => patchLead({ assignedToId: e.target.value || null })}
                          className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 font-semibold"
                        >
                          {owners.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Requirements, Current Status & Next Action */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-800 dark:text-stone-200">
                          Scope, Prototype &amp; Next Action
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!isEditingDetails) {
                              setEditReq(lead.requirement || "");
                              setEditNextAction(lead.nextAction || "");
                              setEditLastContactDate(lead.lastContactDate || "");
                              setEditLastContactDetail(lead.lastContactDetail || "");
                              setEditProtoStatus(lead.prototypeStatus || "");
                              setEditProtoUrl(lead.prototypeUrl || "");
                              setEditQuoteStatus(lead.quotationStatus || "");
                            }
                            setIsEditingDetails(!isEditingDetails);
                          }}
                        >
                          {isEditingDetails ? "Cancel" : "Edit Details"}
                        </Button>
                      </div>

                      {isEditingDetails ? (
                        <div className="space-y-2.5 pt-2 border-t border-[#ede8df] dark:border-stone-800">
                          <div>
                            <label className="text-[11px] text-stone-500 block mb-1">Project Requirement</label>
                            <textarea
                              rows={2}
                              value={editReq}
                              onChange={(e) => setEditReq(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[11px] text-stone-500 block mb-1">Next Action</label>
                              <input
                                value={editNextAction}
                                onChange={(e) => setEditNextAction(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-stone-500 block mb-1">Last Contact Date (YYYY-MM-DD)</label>
                              <input
                                type="date"
                                value={editLastContactDate}
                                onChange={(e) => setEditLastContactDate(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-stone-500 block mb-1">Prototype Status</label>
                              <input
                                value={editProtoStatus}
                                onChange={(e) => setEditProtoStatus(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-stone-500 block mb-1">Quotation Status</label>
                              <input
                                value={editQuoteStatus}
                                onChange={(e) => setEditQuoteStatus(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="text-[11px] text-stone-500 block mb-1">Prototype URL</label>
                            <input
                              value={editProtoUrl}
                              onChange={(e) => setEditProtoUrl(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] text-stone-500 block mb-1">Latest Communication</label>
                            <textarea
                              rows={2}
                              value={editLastContactDetail}
                              onChange={(e) => setEditLastContactDetail(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                            />
                          </div>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={async () => {
                                await patchLead({
                                  requirement: editReq.trim() || null,
                                  nextAction: editNextAction.trim() || null,
                                  lastContactDate: editLastContactDate || null,
                                  lastContactDetail: editLastContactDetail.trim() || null,
                                  prototypeStatus: editProtoStatus.trim() || null,
                                  prototypeUrl: editProtoUrl.trim() || null,
                                  quotationStatus: editQuoteStatus.trim() || null,
                                });
                                setIsEditingDetails(false);
                              }}
                            >
                              Save Changes
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <span className="text-[11px] text-stone-400 block">Project Requirement</span>
                            <p className="text-stone-600 dark:text-stone-400 mt-1">
                              {lead.requirement || "Not established yet."}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-[#ede8df] dark:border-stone-800 grid grid-cols-2 gap-3">
                            <div>
                              <span className="text-[11px] text-stone-400 block">Next Recommended Action</span>
                              <span className="font-semibold text-stone-900 dark:text-white">
                                {lead.nextAction || "None recorded"}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-stone-400 block">Last Contact</span>
                              <span className="font-medium text-stone-700 dark:text-stone-300">
                                {lead.lastContactDate || lead.lastContactDateNote || "Not recorded"}
                              </span>
                            </div>
                          </div>
                          {lead.lastContactDetail && (
                            <div className="pt-2 border-t border-[#ede8df] dark:border-stone-800">
                              <span className="text-[11px] text-stone-400 block">Latest Communication Summary</span>
                              <p className="text-stone-700 dark:text-stone-300 mt-0.5">{lead.lastContactDetail}</p>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Campaign History + Multi-Campaign Attachment */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5">
                      <span className="font-bold text-stone-800 dark:text-stone-200 block">
                        Campaign History ({lead.campaignLeads?.length || 0})
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(lead.campaignLeads || []).map((cl: any) => (
                          <Badge key={cl.id} variant="outline" className="text-[11px]">
                            [{cl.campaign.code}] {cl.campaign.name} ({cl.sourceEntry || 1}x)
                          </Badge>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 pt-2">
                        <select
                          value={linkCampaignId}
                          onChange={(e) => setLinkCampaignId(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 text-xs"
                        >
                          <option value="">Associate contact with another campaign...</option>
                          {campaigns.map((c) => (
                            <option key={c.id} value={c.id}>
                              [{c.code}] {c.name}
                            </option>
                          ))}
                        </select>
                        <Button size="sm" variant="outline" disabled={!linkCampaignId} onClick={handleLinkCampaign}>
                          Attach
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "opportunities" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-stone-500">
                        Separate opportunities allow B2B partners and multi-brand contacts to hold independent scopes and values.
                      </p>
                      <Button size="sm" variant="outline" onClick={() => setShowAddOpp(true)}>
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Opportunity
                      </Button>
                    </div>

                    {showAddOpp && (
                      <form
                        onSubmit={handleAddOpportunity}
                        className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#c2410c]/40 space-y-3"
                      >
                        <select
                          value={oppServiceItemId}
                          onChange={(e) => {
                            const sid = e.target.value;
                            setOppServiceItemId(sid);
                            const matched = serviceCatalogue.find((s) => s.id === sid);
                            if (matched && !oppTitle.trim()) setOppTitle(matched.name);
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 text-xs"
                        >
                          <option value="">Select Evolix Service Catalogue Item (optional)</option>
                          {serviceCatalogue.map((s) => (
                            <option key={s.id} value={s.id}>
                              [{s.primaryDepartment?.name}] {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          required
                          placeholder="Opportunity / Brand Name"
                          value={oppTitle}
                          onChange={(e) => setOppTitle(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                        />
                        <textarea
                          rows={2}
                          placeholder="Specific project requirements..."
                          value={oppReq}
                          onChange={(e) => setOppReq(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="number"
                            placeholder="Estimated / Quoted INR (optional)"
                            value={oppQuoted}
                            onChange={(e) => setOppQuoted(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          />
                          <input
                            type="date"
                            value={oppNextFollowUpDate}
                            onChange={(e) => setOppNextFollowUpDate(e.target.value)}
                            title="Opportunity follow-up date"
                            className="w-full px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          />
                        </div>
                        {thirdPartyCatalogue.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-stone-500 block">
                              Third-Party Requirements (Domain, Hosting, Email, Ad Funds)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {thirdPartyCatalogue.slice(0, 10).map((tp) => {
                                const selected = oppThirdPartyIds.includes(tp.id);
                                return (
                                  <button
                                    key={tp.id}
                                    type="button"
                                    onClick={() =>
                                      setOppThirdPartyIds((prev) =>
                                        selected ? prev.filter((x) => x !== tp.id) : [...prev, tp.id]
                                      )
                                    }
                                    className={`px-2 py-0.5 rounded-full text-[10px] border transition ${
                                      selected
                                        ? "bg-[#2f2a24] text-white border-[#2f2a24]"
                                        : "bg-[#faf9f5] dark:bg-stone-900 text-stone-600 border-stone-200 dark:border-stone-700"
                                    }`}
                                  >
                                    {tp.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddOpp(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" variant="primary">
                            Save Opportunity
                          </Button>
                        </div>
                      </form>
                    )}

                    {(lead.leadOpportunities || []).length === 0 ? (
                      <div className="p-6 text-center text-stone-400 bg-white dark:bg-[#171412] rounded-xl border border-[#ede8df] dark:border-stone-800">
                        No linked opportunities recorded yet.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {lead.leadOpportunities.map((op: any) => (
                          <div
                            key={op.id}
                            className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-1.5"
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <span className="font-mono text-[10px] text-stone-400 block">
                                  {op.opportunityNumber}
                                  {op.serviceItem ? ` · ${op.serviceItem.name}` : ""}
                                </span>
                                <h4 className="font-bold text-stone-900 dark:text-white">
                                  {op.businessLabel || op.title}
                                </h4>
                              </div>
                              <Badge variant="outline" className="text-[10px]">
                                {SALES_STAGE_LABELS[op.salesStage as SalesStage] || op.status}
                              </Badge>
                            </div>
                            {op.description && <p className="text-stone-600 dark:text-stone-400">{op.description}</p>}
                            {op.thirdPartyRequirements && op.thirdPartyRequirements.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1">
                                {op.thirdPartyRequirements.map((tp: any) => (
                                  <Badge key={tp.id} variant="default" className="text-[10px]">
                                    + {tp.thirdPartyItem?.name || tp.customName}
                                  </Badge>
                                ))}
                              </div>
                            )}
                            <div className="text-[11px] text-stone-500 flex gap-4 pt-1">
                              <span>Quotation: {op.quotationStatus || "Not shared"}</span>
                              {(op.quotedValueInr || op.estimatedValue) && (
                                <span className="font-bold text-[#c2410c]">
                                  ₹{Number(op.quotedValueInr || op.estimatedValue).toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "commercial" && (
                  <div className="space-y-4">
                    {/* Commercial Lifecycle Ledger */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-800 dark:text-stone-200">
                          Commercial Lifecycle Values
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!isEditingLedger) {
                              setLedgerEst(lead.estimatedValue != null ? String(lead.estimatedValue) : "");
                              setLedgerQuoted(lead.quotedValueInr != null ? String(lead.quotedValueInr) : "");
                              setLedgerNeg(lead.negotiatedValueInr != null ? String(lead.negotiatedValueInr) : "");
                              setLedgerAgreed(lead.agreedValueInr != null ? String(lead.agreedValueInr) : "");
                              setLedgerReceived(String(lead.receivedAmountInr || 0));
                            }
                            setIsEditingLedger(!isEditingLedger);
                          }}
                        >
                          {isEditingLedger ? "Cancel" : "Update Pricing"}
                        </Button>
                      </div>

                      {isEditingLedger ? (
                        <div className="space-y-3 pt-2 border-t border-[#ede8df] dark:border-stone-800">
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="text-[10px] text-stone-400 block mb-1">Estimated (INR)</label>
                              <input
                                type="number"
                                min="0"
                                value={ledgerEst}
                                onChange={(e) => setLedgerEst(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-stone-400 block mb-1">Quotation Value (INR)</label>
                              <input
                                type="number"
                                min="0"
                                value={ledgerQuoted}
                                onChange={(e) => setLedgerQuoted(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-stone-400 block mb-1">Negotiated (INR)</label>
                              <input
                                type="number"
                                min="0"
                                value={ledgerNeg}
                                onChange={(e) => setLedgerNeg(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-stone-400 block mb-1">Agreed Contract (INR)</label>
                              <input
                                type="number"
                                min="0"
                                value={ledgerAgreed}
                                onChange={(e) => setLedgerAgreed(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-stone-400 block mb-1">Received Payment (INR)</label>
                              <input
                                type="number"
                                min="0"
                                value={ledgerReceived}
                                onChange={(e) => setLedgerReceived(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={async () => {
                                const agreedNum = ledgerAgreed ? Number(ledgerAgreed) : null;
                                const receivedNum = ledgerReceived ? Number(ledgerReceived) : 0;
                                await patchLead({
                                  estimatedValue: ledgerEst ? Number(ledgerEst) : null,
                                  quotedValueInr: ledgerQuoted ? Number(ledgerQuoted) : null,
                                  negotiatedValueInr: ledgerNeg ? Number(ledgerNeg) : null,
                                  agreedValueInr: agreedNum,
                                  receivedAmountInr: receivedNum,
                                  outstandingAmountInr:
                                    agreedNum && agreedNum > receivedNum ? agreedNum - receivedNum : 0,
                                });
                                setIsEditingLedger(false);
                              }}
                            >
                              Save Commercial Ledger
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <span className="text-[10px] text-stone-400 block">Estimated Pricing</span>
                            <span className="font-bold">
                              {lead.estimatedValue != null ? `₹${lead.estimatedValue.toLocaleString("en-IN")}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block">Quotation Value</span>
                            <span className="font-bold">
                              {lead.quotedValueInr != null ? `₹${lead.quotedValueInr.toLocaleString("en-IN")}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block">Negotiated Amount</span>
                            <span className="font-bold">
                              {lead.negotiatedValueInr != null ? `₹${lead.negotiatedValueInr.toLocaleString("en-IN")}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block">Agreed Contract Value</span>
                            <span className="font-bold">
                              {lead.agreedValueInr != null ? `₹${lead.agreedValueInr.toLocaleString("en-IN")}` : "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block">Received Payments</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              ₹{(lead.receivedAmountInr || 0).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block">Outstanding Payments</span>
                            <span className="font-bold text-amber-700 dark:text-amber-400">
                              ₹{(lead.outstandingAmountInr || 0).toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-stone-500">
                        Alternative commercial options are tracked separately and never summed together.
                      </span>
                      <Button size="sm" variant="outline" onClick={() => setShowAddOffer(true)}>
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Offer
                      </Button>
                    </div>

                    {showAddOffer && (
                      <form
                        onSubmit={handleAddCommercialOffer}
                        className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#c2410c]/40 space-y-3"
                      >
                        <div className="grid grid-cols-2 gap-3">
                          <select
                            value={offerModel}
                            onChange={(e) => setOfferModel(e.target.value as CommercialModel)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          >
                            {Object.entries(COMMERCIAL_MODEL_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                          <input
                            placeholder="Plan / Option name (optional)"
                            value={offerPlan}
                            onChange={(e) => setOfferPlan(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          />
                          <input
                            type="number"
                            required
                            placeholder="Min INR *"
                            value={offerMin}
                            onChange={(e) => setOfferMin(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          />
                          <input
                            type="number"
                            placeholder="Max INR (if range)"
                            value={offerMax}
                            onChange={(e) => setOfferMax(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddOffer(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" variant="primary">
                            Save Offer
                          </Button>
                        </div>
                      </form>
                    )}

                    {(lead.commercialOptions || []).map((opt: any) => (
                      <div
                        key={opt.id}
                        className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 flex items-center justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold">
                              {opt.plan ? `${opt.plan} Plan` : COMMERCIAL_MODEL_LABELS[opt.billingModel as CommercialModel]}
                            </span>
                            {opt.illustrativeDefault && <Badge variant="orange" className="text-[10px]">Default Active</Badge>}
                            {opt.isAccepted && <Badge variant="success" className="text-[10px]">Accepted</Badge>}
                          </div>
                          <span className="text-[11px] text-stone-500">Status: {opt.status || "Indicative"}</span>
                        </div>
                        <div className="text-right font-extrabold text-stone-900 dark:text-white">
                          ₹{opt.minInr.toLocaleString("en-IN")}
                          {opt.maxInr > opt.minInr ? ` – ₹${opt.maxInr.toLocaleString("en-IN")}` : ""}
                          <span className="text-[10px] font-normal text-stone-400 block">
                            {opt.billingModel === "ANNUAL" ? "/year" : opt.billingModel === "MONTHLY" ? "/month" : "one-time"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeTab === "meetings_docs" && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">Prototype &amp; Reference</span>
                        <Badge variant="outline" className="text-[10px]">
                          {lead.prototypeStatus || "Not shared"}
                        </Badge>
                      </div>
                      {lead.prototypeUrl && (
                        <a
                          href={lead.prototypeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[#c2410c] hover:underline font-medium"
                        >
                          {lead.prototypeUrl} <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {/* Documents / File Attachments */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800">
                      <NoteAttachments entityType="LEAD" entityId={lead.id} />
                    </div>

                    {/* Meetings History */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">
                          Meetings ({lead.meetingStatus || "Status unrecorded"})
                        </span>
                        <Button size="sm" variant="outline" onClick={() => setShowAddMeeting(true)}>
                          <Plus className="w-3.5 h-3.5 mr-1" /> Schedule Meeting
                        </Button>
                      </div>

                      {showAddMeeting && (
                        <form onSubmit={handleAddMeeting} className="p-3 rounded-lg bg-[#faf9f5] dark:bg-stone-900 space-y-2">
                          <input
                            required
                            placeholder="Meeting title"
                            value={meetingTitle}
                            onChange={(e) => setMeetingTitle(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="date"
                              required
                              value={meetingDate}
                              onChange={(e) => setMeetingDate(e.target.value)}
                              className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                            />
                            <input
                              type="time"
                              required
                              value={meetingTime}
                              onChange={(e) => setMeetingTime(e.target.value)}
                              className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddMeeting(false)}>
                              Cancel
                            </Button>
                            <Button type="submit" size="sm" variant="primary">
                              Save Meeting
                            </Button>
                          </div>
                        </form>
                      )}

                      {(lead.meetings || []).map((m: any) => (
                        <div key={m.id} className="p-2.5 rounded-lg border border-stone-100 dark:border-stone-800 flex justify-between">
                          <div>
                            <span className="font-semibold block">{m.title}</span>
                            <span className="text-[11px] text-stone-500">
                              {String(m.meetingDate).slice(0, 10)} {m.startTime}
                            </span>
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            {m.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "followups" && (
                  <div className="space-y-4">
                    <form
                      onSubmit={handleScheduleFollowUp}
                      className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5"
                    >
                      <span className="font-bold block">Schedule Follow-Up</span>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="date"
                          required
                          value={fuDate}
                          onChange={(e) => setFuDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                        />
                        <input
                          required
                          placeholder="Recommended next action..."
                          value={fuAction}
                          onChange={(e) => setFuAction(e.target.value)}
                          className="col-span-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                        />
                      </div>
                      <Button type="submit" size="sm" variant="primary">
                        Add Reminder
                      </Button>
                    </form>

                    <div className="space-y-2.5">
                      {(lead.followUps || []).map((fu: any) => (
                        <div
                          key={fu.id}
                          className="p-3.5 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#c2410c]" />
                              {String(fu.dueDate).slice(0, 10)} {fu.timeIST ? `@ ${fu.timeIST} IST` : ""}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {fu.isCompleted ? "COMPLETED" : fu.taskStatus}
                            </Badge>
                          </div>
                          <p className="text-stone-700 dark:text-stone-300">{fu.action || fu.notes}</p>
                          {fu.dependsOnTaskId && (
                            <span className="text-[10px] text-amber-700 block">
                              Conditional on: {fu.dependsOnTaskId}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "timeline" && (
                  <div className="space-y-4">
                    <form
                      onSubmit={handleAddNote}
                      className="p-4 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">Log Communication / Note</span>
                        <select
                          value={noteType}
                          onChange={(e) => setNoteType(e.target.value as any)}
                          className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900 text-[11px]"
                        >
                          <option value="NOTE">Conversation Note</option>
                          <option value="CALL">Phone Call Log</option>
                          <option value="WHATSAPP">WhatsApp Exchange</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        required
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                        placeholder="Record summary of conversation, pricing discussed, or objection..."
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-900"
                      />
                      <Button type="submit" size="sm" variant="primary">
                        <Send className="w-3 h-3 mr-1" /> Save Entry
                      </Button>
                    </form>

                    <div className="relative pl-5 border-l-2 border-[#ede8df] dark:border-stone-800 space-y-3">
                      {(lead.activities || []).map((act: any) => (
                        <div key={act.id} className="relative">
                          <div className="w-2.5 h-2.5 rounded-full bg-[#c2410c] absolute -left-[27px] top-1" />
                          <span className="text-[10px] text-stone-400 block">
                            {new Date(act.createdAt).toLocaleString()} • {act.type} • {act.user?.name || "System"}
                          </span>
                          <p className="text-stone-800 dark:text-stone-200 mt-0.5">{act.content}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
    <LeadEmailModal isOpen={emailOpen} onClose={() => setEmailOpen(false)} lead={lead} onSuccess={() => { setEmailOpen(false); if (leadId) fetchProfile(leadId); onLeadUpdated(); }} />
    </>, document.body);
}

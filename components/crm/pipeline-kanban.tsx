"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { getWhatsAppLink, getTelLink } from "@/lib/utils/phone";
import {
  ALL_SALES_STAGES,
  SALES_STAGE_LABELS,
  getPriorityBadgeClass,
  getSalesStageBadgeClass,
} from "@/lib/crm/constants";
import { SalesStage } from "@prisma/client";
import { Phone, MessageSquare, Building2, ShieldAlert } from "lucide-react";

interface PipelineKanbanProps {
  leads: any[];
  onSelectLead: (id: string) => void;
  onStageChange: (leadId: string, newStage: SalesStage) => void;
}

const PIPELINE_COLUMNS: { id: string; title: string; stages: SalesStage[] }[] = [
  {
    id: "inbound",
    title: "1. Inbound & Qualification",
    stages: [SalesStage.NEW, SalesStage.QUALIFICATION_PENDING, SalesStage.REQUIREMENT_GATHERING],
  },
  {
    id: "meetings",
    title: "2. Meetings & Prototype",
    stages: [SalesStage.MEETING_SCHEDULED, SalesStage.MEETING_COMPLETED, SalesStage.PROTOTYPE_SHARED],
  },
  {
    id: "proposal",
    title: "3. Proposal & Negotiation",
    stages: [SalesStage.QUOTATION_SENT, SalesStage.PROPOSAL_DISCUSSION, SalesStage.NEGOTIATION, SalesStage.AWAITING_RESPONSE],
  },
  {
    id: "partnerships",
    title: "4. Partners & Vendors",
    stages: [SalesStage.AWAITING_REFERRALS, SalesStage.PARTNERSHIP_DEVELOPMENT, SalesStage.VENDOR_RELATIONSHIP],
  },
  {
    id: "holds",
    title: "5. Holds & Unresponsive",
    stages: [SalesStage.FUNDING_HOLD, SalesStage.COMPLIANCE_HOLD, SalesStage.UNRESPONSIVE, SalesStage.DORMANT],
  },
  {
    id: "closed",
    title: "6. Won / Lost / Disqualified",
    stages: [SalesStage.WON, SalesStage.LOST, SalesStage.DISQUALIFIED],
  },
];

export function PipelineKanban({ leads, onSelectLead, onStageChange }: PipelineKanbanProps) {
  return (
    <div className="flex gap-3.5 overflow-x-auto pb-4 min-h-[560px]">
      {PIPELINE_COLUMNS.map((col) => {
        const columnLeads = leads.filter((l) => col.stages.includes(l.salesStage));

        return (
          <div
            key={col.id}
            className="flex flex-col rounded-2xl border border-[#ede8df] dark:border-stone-800 bg-[#f5f2eb]/60 dark:bg-stone-900/40 p-3 min-w-[275px] w-[275px] shrink-0"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#ede8df] dark:border-stone-800">
              <h3 className="text-xs font-bold text-stone-900 dark:text-white truncate">{col.title}</h3>
              <Badge variant="outline" className="text-[10px] font-bold h-5 px-1.5 bg-white dark:bg-stone-900">
                {columnLeads.length}
              </Badge>
            </div>

            <div className="flex-1 space-y-2.5 pt-2.5 overflow-y-auto max-h-[70vh]">
              {columnLeads.length === 0 ? (
                <div className="text-center py-8 text-[11px] text-stone-400">No leads</div>
              ) : (
                columnLeads.map((lead) => {
                  const isCompliance = lead.salesStage === SalesStage.COMPLIANCE_HOLD;
                  const whatsAppLink = isCompliance ? null : getWhatsAppLink(lead.phoneNormalized || lead.phone);
                  const telLink = isCompliance ? null : getTelLink(lead.phoneNormalized || lead.phone);

                  return (
                    <div
                      key={lead.id}
                      className="p-3 rounded-xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 hover:border-[#c2410c]/50 transition-all cursor-pointer space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-stone-500">
                          {lead.externalId || `LEAD-${lead.id.slice(0,8)}`}
                        </span>
                        <Badge className={`text-[9px] px-1.5 py-0 border-none font-bold ${getPriorityBadgeClass(lead.priority)}`}>
                          {lead.priority}
                        </Badge>
                      </div>

                      <div>
                        <h4 className="text-xs font-bold text-stone-900 dark:text-white truncate"><button type="button" className="text-left underline-offset-2 hover:underline focus-visible:underline" onClick={() => onSelectLead(lead.id)}>
                          {lead.displayName || lead.name}
                        </button></h4>
                        {lead.companyName && (
                          <p className="text-[11px] text-stone-500 truncate flex items-center gap-1 mt-0.5">
                            <Building2 className="w-3 h-3 shrink-0" />
                            {lead.companyName}
                          </p>
                        )}
                      </div>

                      <p className="text-[11px] text-stone-700 dark:text-stone-300"><strong>Next:</strong> {lead.nextAction || 'Record the next action'}{lead.nextFollowUpAt && <span className="block">Due {new Date(lead.nextFollowUpAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</span>}</p>
                      {/* Stage Quick Selector */}
                      <div onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label="Move sales stage"
                          value={lead.salesStage}
                          onChange={(e) => onStageChange(lead.id, e.target.value as SalesStage)}
                          className={`w-full text-[10px] font-semibold px-2 py-1 rounded-md border cursor-pointer ${getSalesStageBadgeClass(
                            lead.salesStage
                          )}`}
                        >
                          {ALL_SALES_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {SALES_STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {lead.requirement && (
                        <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2">
                          {lead.requirement}
                        </p>
                      )}

                      {lead.commercialNotes && (
                        <p className="text-[10px] font-semibold text-[#c2410c] dark:text-orange-400 truncate">
                          {lead.commercialNotes}
                        </p>
                      )}

                      <div
                        className="flex items-center justify-between pt-2 border-t border-[#ede8df] dark:border-stone-800"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[10px] font-mono text-stone-500">
                          {lead.phoneDisplay || lead.phone}
                        </span>

                        {isCompliance ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400 font-semibold">
                            <ShieldAlert className="w-3 h-3" /> Hold
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            {whatsAppLink && (
                              <a
                                href={whatsAppLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="WhatsApp"
                                className="w-6 h-6 rounded flex items-center justify-center text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {telLink && (
                              <a
                                href={telLink}
                                title="Call"
                                className="w-6 h-6 rounded flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

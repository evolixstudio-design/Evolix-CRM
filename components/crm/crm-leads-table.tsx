"use client";

import * as React from "react";
import { Phone, MessageSquare, Search, RotateCcw, Calendar, ShieldAlert, Briefcase } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getWhatsAppLink, getTelLink } from "@/lib/utils/phone";
import {
  ALL_SALES_STAGES,
  CONTACT_TYPE_LABELS,
  CONTACT_TYPE_OPTIONS,
  PRIORITY_OPTIONS,
  SALES_STAGE_LABELS,
  getPriorityBadgeClass,
  getSalesStageBadgeClass,
} from "@/lib/crm/constants";
import { ContactType, LeadPriority, SalesStage } from "@prisma/client";

interface CrmLeadsTableProps {
  leads: any[];
  isLoading: boolean;
  campaigns: { id: string; code: string; name: string }[];
  owners: { id: string; name: string }[];
  filters: {
    search: string;
    campaignId: string;
    ownerId: string;
    contactType: string;
    salesStage: string;
    priority: string;
    dateFrom: string;
    dateTo: string;
  };
  onFiltersChange: (next: Partial<CrmLeadsTableProps["filters"]>) => void;
  onResetFilters: () => void;
  onSelectLead: (leadId: string) => void;
  onStageChange: (leadId: string, stage: SalesStage) => void;
  showContactTypeFilter?: boolean;
  showStageFilter?: boolean;
}

export function CrmLeadsTable({
  leads,
  isLoading,
  campaigns,
  owners,
  filters,
  onFiltersChange,
  onResetFilters,
  onSelectLead,
  onStageChange,
  showContactTypeFilter = true,
  showStageFilter = true,
}: CrmLeadsTableProps) {
  return (
    <div className="space-y-4">
      {/* Enterprise Filter Bar */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 text-xs">
          <div className="relative xl:col-span-2">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onFiltersChange({ search: e.target.value })}
              placeholder="Search name, phone, ID, requirement..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-600/30"
            />
          </div>

        </div><details><summary className="cursor-pointer text-xs text-stone-500">Filters · campaign, owner, stage & dates</summary><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">          <select
            aria-label="Filter by campaign"
            value={filters.campaignId}
            onChange={(e) => onFiltersChange({ campaignId: e.target.value })}
            className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-800 dark:text-stone-200"
          >
            <option value="">All Campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                [{c.code}] {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by owner"
            value={filters.ownerId}
            onChange={(e) => onFiltersChange({ ownerId: e.target.value })}
            className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-800 dark:text-stone-200"
          >
            <option value="">All Owners</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          {showContactTypeFilter && (
            <select
              aria-label="Filter by contact type"
              value={filters.contactType}
              onChange={(e) => onFiltersChange({ contactType: e.target.value })}
              className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-800 dark:text-stone-200"
            >
              <option value="">All Contact Types</option>
              {CONTACT_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          )}

          {showStageFilter && (
            <select
              aria-label="Filter by sales stage"
              value={filters.salesStage}
              onChange={(e) => onFiltersChange({ salesStage: e.target.value })}
              className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-800 dark:text-stone-200"
            >
              <option value="">All Sales Stages</option>
              {ALL_SALES_STAGES.map((st) => (
                <option key={st} value={st}>
                  {SALES_STAGE_LABELS[st]}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by priority"
            value={filters.priority}
            onChange={(e) => onFiltersChange({ priority: e.target.value })}
            className="px-2.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-stone-800 dark:text-stone-200"
          >
            <option value="">All Priorities</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-stone-500">Created Date:</span>
            <input
              type="date"
              aria-label="Filter date from"
              value={filters.dateFrom}
              onChange={(e) => onFiltersChange({ dateFrom: e.target.value })}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-[11px]"
            />
            <span className="text-stone-400">–</span>
            <input
              type="date"
              aria-label="Filter date to"
              value={filters.dateTo}
              onChange={(e) => onFiltersChange({ dateTo: e.target.value })}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900 text-[11px]"
            />
          </div>

          <Button type="button" size="sm" variant="ghost" onClick={onResetFilters} className="h-7 text-xs">
            <RotateCcw className="w-3 h-3 mr-1" /> Reset Filters
          </Button>
        </div>
        </details>
      </div>

      {/* Data Table */}
      <div className="rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-stone-500">Loading leads...</div>
        ) : leads.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-400">
            No contacts match the active filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900/40 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  <th className="py-2.5 px-4">ID / Contact</th>
                  <th className="py-2.5 px-3">Phone / Direct</th>
                  <th className="py-2.5 px-3">Campaign &amp; Type</th>
                  <th className="py-2.5 px-3">Sales Stage</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3">Requirement / Pricing</th>
                  <th className="py-2.5 px-3">Next Follow-Up</th>
                  <th className="py-2.5 px-4 text-right">Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {leads.map((lead) => {
                  const isCompliance = lead.salesStage === SalesStage.COMPLIANCE_HOLD;
                  const waLink = isCompliance ? null : getWhatsAppLink(lead.phoneNormalized || lead.phone);
                  const telLink = isCompliance ? null : getTelLink(lead.phoneNormalized || lead.phone);

                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onSelectLead(lead.id)}
                      className="hover:bg-[#faf9f5] dark:hover:bg-stone-900/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          {lead.externalId && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                              {lead.externalId}
                            </span>
                          )}
                          <button type="button" onClick={(event) => { event.stopPropagation(); onSelectLead(lead.id); }} className="font-bold text-left text-stone-900 dark:text-white hover:text-[#c2410c] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">
                            {lead.displayName || lead.name}
                          </button>
                        </div>
                        {lead.companyName && (
                          <span className="text-[11px] text-stone-500 block mt-0.5">{lead.companyName}</span>
                        )}
                        {lead.opportunitiesCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#c2410c] dark:text-orange-400 mt-1">
                            <Briefcase className="w-3 h-3" /> {lead.opportunitiesCount} Linked Opportunities
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top" onClick={(e) => e.stopPropagation()}>
                        <div className="font-mono text-[11px] font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap">
                          {lead.phoneDisplay || lead.phone || "No phone"}
                        </div>
                        {isCompliance ? (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-400 mt-1 font-medium">
                            <ShieldAlert className="w-3 h-3" /> Internal Review Only
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 mt-1">
                            {telLink && (
                              <a
                                href={telLink}
                                title="Call contact"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-200 text-[10px] font-medium"
                              >
                                <Phone className="w-2.5 h-2.5" /> Call
                              </a>
                            )}
                            {waLink && (
                              <a
                                href={waLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open WhatsApp"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium"
                              >
                                <MessageSquare className="w-2.5 h-2.5" /> WhatsApp
                              </a>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <span className="font-semibold text-stone-800 dark:text-stone-200 block">
                          {lead.campaign?.name || "Legacy CRM"}
                        </span>
                        <span className="text-[10px] text-stone-500 block mt-0.5">
                          {CONTACT_TYPE_LABELS[lead.contactType as ContactType] || lead.contactType}
                        </span>
                      </td>

                      <td className="py-3 px-3 align-top" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Change stage for ${lead.name}`}
                          value={lead.salesStage}
                          onChange={(e) => onStageChange(lead.id, e.target.value as SalesStage)}
                          className={`text-[10px] font-semibold px-2 py-1 rounded-lg border cursor-pointer focus:outline-none ${getSalesStageBadgeClass(
                            lead.salesStage
                          )}`}
                        >
                          {ALL_SALES_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {SALES_STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <Badge className={`text-[10px] border-none ${getPriorityBadgeClass(lead.priority as LeadPriority)}`}>
                          {lead.priority}
                        </Badge>
                      </td>

                      <td className="py-3 px-3 align-top max-w-[260px]">
                        <p className="text-[11px] text-stone-700 dark:text-stone-300 line-clamp-2">
                          {lead.requirement || "Not established"}
                        </p>
                        {lead.commercialNotes && (
                          <p className="text-[10px] font-semibold text-[#c2410c] dark:text-orange-400 truncate mt-0.5">
                            {lead.commercialNotes}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        {lead.nextFollowUp ? (
                          <div className="text-[11px] font-medium text-stone-800 dark:text-stone-200 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#c2410c]" />
                            {lead.nextFollowUp.dueDate}
                          </div>
                        ) : lead.nextFollowUpAt ? (
                          <div className="text-[11px] text-stone-600 dark:text-stone-400">
                            {lead.nextFollowUpAt}
                          </div>
                        ) : (
                          <span className="text-[10px] text-stone-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <span className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                          {lead.assignedTo?.name || "Qusai"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

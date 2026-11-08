"use client";

import * as React from "react";
import { Eye, Edit2, ArrowRightLeft, Calendar, Trash2, Sparkles } from "lucide-react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LeadItem } from "@/types/lead";
import { formatCurrency, formatDate } from "@/lib/utils";
import { LeadStatus, LeadPriority } from "@prisma/client";
import { getSourceConfig } from "@/lib/lead-source-utils";

export interface LeadListTableProps {
  leads: LeadItem[];
  onViewDetails: (lead: LeadItem) => void;
  onEditLead: (lead: LeadItem) => void;
  onConvertLead: (lead: LeadItem) => void;
  onDeleteLead?: (lead: LeadItem) => void;
}

export function LeadListTable({
  leads,
  onViewDetails,
  onEditLead,
  onConvertLead,
  onDeleteLead,
}: LeadListTableProps) {
  const getStatusBadge = (status: LeadStatus) => {
    switch (status) {
      case "WON":
        return <Badge variant="success">WON</Badge>;
      case "LOST":
        return <Badge variant="destructive">LOST</Badge>;
      case "NEW":
        return <Badge variant="default">NEW</Badge>;
      case "NEGOTIATION":
      case "PROPOSAL_SENT":
        return <Badge variant="orange">{status.replace("_", " ")}</Badge>;
      case "QUALIFIED":
      case "CONTACTED":
      case "MEETING":
        return <Badge variant="peach">{status.replace("_", " ")}</Badge>;
      default:
        return <Badge variant="secondary">{String(status).replace("_", " ")}</Badge>;
    }
  };

  const getPriorityBadge = (priority: LeadPriority) => {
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
        <TableRow>
          <TableHead>Lead & Company</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Est. Value</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Assigned Founder</TableHead>
          <TableHead>Next Follow-up</TableHead>
          <TableHead className="text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {leads.map((lead) => (
          <TableRow key={lead.id} className="hover:bg-[#faf9f5] dark:hover:bg-stone-800/40">
            <TableCell>
              <div>
                <button
                  onClick={() => onViewDetails(lead)}
                  className="font-bold text-stone-900 dark:text-stone-100 hover:text-[#c2410c] dark:hover:text-orange-400 transition-colors text-left"
                >
                  {lead.name}
                </button>
                {lead.companyName && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">{lead.companyName}</p>
                )}
                {lead.email && <p className="text-[11px] text-stone-400 dark:text-stone-500">{lead.email}</p>}
              </div>
            </TableCell>

            <TableCell>{getStatusBadge(lead.status)}</TableCell>
            <TableCell>{getPriorityBadge(lead.priority)}</TableCell>

            <TableCell className="font-bold text-stone-900 dark:text-stone-100">
              {formatCurrency(lead.estimatedValue)}
            </TableCell>

            <TableCell>
              {(() => {
                const cfg = getSourceConfig(lead.source);
                return (
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cfg.badgeClass}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} />
                    {cfg.emoji} {cfg.label}
                  </span>
                );
              })()}
            </TableCell>

            <TableCell>
              {lead.assignedTo ? (
                <div className="flex items-center space-x-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1c1917] dark:bg-stone-100 text-[10px] font-bold text-white dark:text-stone-900 shadow-sm shrink-0">
                    {lead.assignedTo.name.charAt(0)}
                  </div>
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 truncate max-w-[100px]">
                    {lead.assignedTo.name}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-400 italic">Unassigned</span>
              )}
            </TableCell>

            <TableCell>
              {lead.nextFollowUpAt ? (
                <div className="flex items-center space-x-1.5 text-xs text-stone-600 dark:text-stone-300">
                  <Calendar className="h-3.5 w-3.5 text-stone-400" />
                  <span>{formatDate(lead.nextFollowUpAt)}</span>
                </div>
              ) : (
                <span className="text-xs text-stone-400 font-mono">—</span>
              )}
            </TableCell>

            <TableCell className="text-right">
              <div className="flex items-center justify-end space-x-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onViewDetails(lead)}
                  className="text-[11px] h-8 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 font-semibold"
                  title="Generate or View AI Summary"
                >
                  <Sparkles className="h-3 w-3 mr-1 text-indigo-600 dark:text-indigo-400" />
                  AI Summary
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onViewDetails(lead)}
                  title="View Details"
                >
                  <Eye className="h-4 w-4 text-stone-500 hover:text-stone-900 dark:text-stone-400" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditLead(lead)}
                  title="Edit Lead"
                >
                  <Edit2 className="h-4 w-4 text-stone-500 hover:text-stone-900 dark:text-stone-400" />
                </Button>
                {onDeleteLead && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeleteLead(lead)}
                    title="Delete Lead"
                    className="hover:bg-rose-50 text-rose-500 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
                {lead.convertedClient ? (
                  <Badge variant="success" className="text-[10px] ml-1">
                    Client
                  </Badge>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onConvertLead(lead)}
                    className="text-xs text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 ml-1 font-semibold"
                    title="Convert Lead to Client"
                  >
                    <ArrowRightLeft className="h-3 w-3 mr-1" />
                    Convert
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

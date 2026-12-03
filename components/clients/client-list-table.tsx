"use client";

import * as React from "react";
import { Eye, Edit2, Trash2, Building, Mail, Phone, Sparkles, MessageSquare } from "lucide-react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClientItem } from "@/types/client";
import { ClientStatus } from "@prisma/client";
import { formatCurrency } from "@/lib/utils";

export interface ClientListTableProps {
  clients: ClientItem[];
  userRole?: string;
  onViewProfile: (client: ClientItem) => void;
  onEditClient: (client: ClientItem) => void;
  onDeleteClient?: (client: ClientItem) => void;
  onNewOpportunity?: (client: ClientItem) => void;
  onWhatsAppMessage?: (client: ClientItem) => void;
}

export function ClientListTable({
  clients,
  userRole = "CO_FOUNDER",
  onViewProfile,
  onEditClient,
  onDeleteClient,
  onNewOpportunity,
  onWhatsAppMessage,
}: ClientListTableProps) {
  const getStatusBadge = (status: ClientStatus) => {
    switch (status) {
      case "ACTIVE":
        return <Badge variant="success">ACTIVE</Badge>;
      case "ONBOARDING":
        return <Badge variant="info">ONBOARDING</Badge>;
      case "ON_HOLD":
        return <Badge variant="warning">ON HOLD</Badge>;
      case "COMPLETED":
        return <Badge variant="default">COMPLETED</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <Table>
      <TableHeader>
        <TableRow className="border-b border-[#ede8df] bg-[#faf8f5]">
          <TableHead className="text-xs font-semibold text-stone-600">Client & Company</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Status</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Industry</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Contact</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Team Leader & Intern</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Task Progress</TableHead>
          <TableHead className="text-xs font-semibold text-stone-600">Onboarding Status</TableHead>
          {userRole === "CO_FOUNDER" && <TableHead className="text-xs font-semibold text-stone-600">Paid Total</TableHead>}
          <TableHead className="text-right text-xs font-semibold text-stone-600">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {clients.map((client) => (
          <TableRow key={client.id} className="hover:bg-[#faf8f5] transition-colors border-b border-[#ede8df]">
            <TableCell>
              <div>
                <button
                  onClick={() => onViewProfile(client)}
                  className="font-bold text-stone-900 hover:text-[#c2410c] transition-colors text-left"
                >
                  {client.name}
                </button>
                {userRole==='CO_FOUNDER'&&<button className="block text-xs text-stone-600 underline" onClick={()=>onViewProfile(client)}>{client.openRequestCount??0} open requests · review business</button>}
                {client.companyName && (
                  <p className="text-xs text-stone-500 font-medium flex items-center mt-0.5">
                    <Building className="h-3 w-3 mr-1 text-stone-400" />
                    {client.companyName}
                  </p>
                )}
              </div>
            </TableCell>

            <TableCell>{getStatusBadge(client.status)}</TableCell>

            <TableCell>
              <span className="text-xs font-medium text-stone-600">
                {client.industry || "—"}
              </span>
            </TableCell>

            <TableCell>
              <div className="space-y-0.5 text-xs">
                {client.email && (
                  <p className="text-stone-600 flex items-center">
                    <Mail className="h-3 w-3 mr-1 text-stone-400" />
                    {client.email}
                  </p>
                )}
                {client.phone && (
                  <p className="text-stone-500 flex items-center">
                    <Phone className="h-3 w-3 mr-1 text-stone-400" />
                    {client.phone}
                  </p>
                )}
              </div>
            </TableCell>

            <TableCell>
              <div className="space-y-1">
                {client.assignedTo ? (
                  <div className="flex items-center space-x-1.5" title={`Team Leader: ${client.assignedTo.name}`}>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-[#c2410c] bg-[#fff7ed] border border-[#fed7aa] px-1.5 py-0.5 rounded-md">TL</span>
                    <span className="text-xs font-medium text-stone-700 truncate max-w-[110px]">
                      {client.assignedTo.name}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-stone-400 italic block">No TL</span>
                )}
                {client.assignedIntern && (
                  <div className="flex items-center space-x-1.5" title={`Intern: ${client.assignedIntern.name}`}>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-stone-700 bg-stone-100 border border-[#ede8df] px-1.5 py-0.5 rounded-md">Intern</span>
                    <span className="text-xs font-medium text-stone-600 truncate max-w-[110px]">
                      {client.assignedIntern.name}
                    </span>
                  </div>
                )}
              </div>
            </TableCell>

            {/* Task Progress Bar */}
            <TableCell>
              <div className="w-28 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-stone-600">Progress</span>
                  <span className="text-[#c2410c]">{client.progressPercentage ?? 0}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-300 rounded-full"
                    style={{ width: `${client.progressPercentage ?? 0}%` }}
                  />
                </div>
              </div>
            </TableCell>

            <TableCell>
              {client.onboarding ? (
                <Badge variant="outline" className="text-[10px] border-[#ede8df]">
                  {client.onboarding.status.replace("_", " ")}
                </Badge>
              ) : (
                <span className="text-xs text-stone-400">—</span>
              )}
            </TableCell>

            {userRole === "CO_FOUNDER" && (
              <TableCell className="font-semibold text-stone-900">
                {client.financials ? formatCurrency(client.financials.totalPayments) : "—"}
              </TableCell>
            )}

            <TableCell className="text-right">
              <div className="flex items-center justify-end space-x-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onViewProfile(client)}
                  title="View Client Profile"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Eye className="h-4 w-4" />
                </Button>

                {onNewOpportunity && userRole === "CO_FOUNDER" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onNewOpportunity(client)}
                    title="New Opportunity / Request"
                    className="text-[#c2410c] hover:text-[#9a3412] hover:bg-[#fff7ed] rounded-xl"
                  >
                    <Sparkles className="h-4 w-4" />
                  </Button>
                )}

                {onWhatsAppMessage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onWhatsAppMessage(client)}
                    title="Send WhatsApp Message"
                    className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl"
                  >
                    <MessageSquare className="h-4 w-4" />
                  </Button>
                )}

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEditClient(client)}
                  title="Edit Client"
                  className="rounded-xl text-stone-500 hover:text-stone-800"
                >
                  <Edit2 className="h-4 w-4" />
                </Button>
                {userRole === "CO_FOUNDER" && onDeleteClient && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDeleteClient(client)}
                    title="Delete Client"
                    className="hover:bg-rose-50 text-rose-500 hover:text-rose-700 rounded-xl"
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

"use client";

import * as React from "react";
import {ClientWorkspace} from './client-workspace';
import {
  Building,
  Mail,
  Phone,
  Globe,
  FolderKanban,
  CheckSquare,
  IndianRupee,
  CreditCard,
  Calendar,
  Server,
  ExternalLink,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClientItem } from "@/types/client";
import { formatCurrency } from "@/lib/utils";
import { NoteAttachments } from "@/components/ui/note-attachments";

export interface ClientProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: ClientItem | null;
  userRole?: string;
  onScheduleMeeting?: (client: { id: string; name: string }) => void;
}

export function ClientProfileModal({
  isOpen,
  onClose,
  client,
  userRole = "CO_FOUNDER",
  onScheduleMeeting,
}: ClientProfileModalProps) {
  const [clientSites, setClientSites] = React.useState<any[]>([]);

  React.useEffect(() => {
    if (isOpen && client?.id) {
      fetch(`/api/sites?clientId=${client.id}`)
        .then((res) => res.json())
        .then((data) => setClientSites(Array.isArray(data.data)?data.data:[]))
        .catch(() => setClientSites([]));
    }
  }, [isOpen, client?.id]);

  if (!client) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#ede8df] pb-4 gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-xl font-bold text-stone-900">{client.name}</h3>
              <Badge variant={client.status === "ACTIVE" ? "success" : "default"}>
                {client.status}
              </Badge>
            </div>
            {client.companyName && (
              <p className="text-xs text-stone-500 font-medium flex items-center mt-1">
                <Building className="h-3.5 w-3.5 mr-1 text-stone-400" />
                {client.companyName}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onScheduleMeeting && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onScheduleMeeting(client)}
                className="text-xs text-[#c2410c] border-[#fed7aa] bg-[#fff7ed] hover:bg-[#ffedd5] rounded-xl"
              >
                <Calendar className="h-3.5 w-3.5 mr-1.5" />
                Schedule Meeting
              </Button>
            )}

            {client.assignedTo && (
              <div className="flex items-center space-x-1.5 bg-[#fff7ed] px-2.5 py-1.5 rounded-xl border border-[#fed7aa]">
                <span className="text-[10px] text-[#c2410c] font-bold">Team Leader:</span>
                <span className="text-xs font-bold text-stone-900">{client.assignedTo.name}</span>
              </div>
            )}
            {client.assignedIntern && (
              <div className="flex items-center space-x-1.5 bg-stone-100 px-2.5 py-1.5 rounded-xl border border-[#ede8df]">
                <span className="text-[10px] text-stone-600 font-bold">Intern:</span>
                <span className="text-xs font-bold text-stone-900">{client.assignedIntern.name}</span>
              </div>
            )}
          </div>
        </div>

        <ClientWorkspace clientId={client.id}/>
        {/* Overall Client Progress Bar */}
        <div className="rounded-2xl border border-[#fed7aa] bg-[#fff7ed] p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <span className="text-xs font-bold text-stone-900 uppercase tracking-wider">Overall Client Task Progress</span>
              <p className="text-xs text-stone-500 mt-0.5">Calculated from task completion status and subtasks</p>
            </div>
            <span className="text-lg font-black text-[#c2410c]">{client.progressPercentage ?? 0}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-stone-200/80 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] transition-all duration-500 rounded-full"
              style={{ width: `${client.progressPercentage ?? 0}%` }}
            />
          </div>
        </div>

        {/* Financial Summary Cards (CO_FOUNDER ONLY) */}
        {userRole === "CO_FOUNDER" && client.financials && (
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-emerald-800">Total Payments Paid</span>
                  <p className="text-xl font-black text-emerald-950 mt-0.5">
                    {formatCurrency(client.financials.totalPayments)}
                  </p>
                </div>
                <IndianRupee className="h-5 w-5 text-emerald-600" />
              </div>
            </div>

            <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-rose-800">Direct Project Expenses</span>
                  <p className="text-xl font-black text-rose-950 mt-0.5">
                    {formatCurrency(client.financials.totalExpenses)}
                  </p>
                </div>
                <CreditCard className="h-5 w-5 text-rose-600" />
              </div>
            </div>
          </div>
        )}

        {/* Contact Info & Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#faf8f5] border border-[#ede8df] p-4 rounded-2xl text-xs">
          {client.email && (
            <div>
              <span className="text-stone-400 font-medium block">Email</span>
              <span className="font-semibold text-stone-800 mt-0.5 flex items-center">
                <Mail className="h-3 w-3 mr-1 text-stone-400" />
                {client.email}
              </span>
            </div>
          )}
          {client.phone && (
            <div>
              <span className="text-stone-400 font-medium block">Phone</span>
              <span className="font-semibold text-stone-800 mt-0.5 flex items-center">
                <Phone className="h-3 w-3 mr-1 text-stone-400" />
                {client.phone}
              </span>
            </div>
          )}
          {client.website && (
            <div>
              <span className="text-stone-400 font-medium block">Website</span>
              <a
                href={client.website}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#c2410c] hover:underline mt-0.5 flex items-center truncate"
              >
                <Globe className="h-3 w-3 mr-1" />
                {client.website}
              </a>
            </div>
          )}
          {client.industry && (
            <div>
              <span className="text-stone-400 font-medium block">Industry</span>
              <span className="font-semibold text-stone-800 mt-0.5 block">{client.industry}</span>
            </div>
          )}
          {client.onboarding && (
            <div>
              <span className="text-stone-400 font-medium block">Onboarding Workflow</span>
              <Badge variant="outline" className="mt-0.5 text-[10px] border-[#ede8df]">
                {client.onboarding.status.replace("_", " ")}
              </Badge>
            </div>
          )}
        </div>

        {/* Infrastructure & Sites Section */}
        <div className="space-y-2">
          <div className="flex items-center space-x-2">
            <Server className="h-4 w-4 text-[#c2410c]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
              Infrastructure & Sites ({clientSites.length})
            </h4>
          </div>

          <div className="space-y-1.5">
            {clientSites.length > 0 ? (
              clientSites.map((site) => (
                <div key={site.id} className="flex items-center justify-between rounded-xl border border-[#ede8df] p-3 bg-white text-xs">
                  <div>
                    <span className="font-bold text-stone-900">{site.name}</span>
                    <a
                      href={site.primaryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-[#c2410c] hover:underline inline-flex items-center gap-1"
                    >
                      <span>{site.primaryUrl}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={site.healthStatus === "HEALTHY" ? "success" : "warning"}>
                      {site.healthStatus}
                    </Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-stone-400 italic">No sites or infrastructure registered for this client.</p>
            )}
          </div>
        </div>

        {/* Projects Section */}
        <div className="space-y-2">
          <div className="flex items-center space-x-2">
            <FolderKanban className="h-4 w-4 text-[#c2410c]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
              Client Projects ({client.projects ? client.projects.length : 0})
            </h4>
          </div>

          <div className="space-y-1.5">
            {client.projects && client.projects.length > 0 ? (
              client.projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl border border-[#ede8df] p-3 bg-white text-xs">
                  <div>
                    <span className="font-bold text-stone-900">{p.name}</span>
                    <span className="ml-2 text-stone-400">({p.serviceType})</span>
                  </div>
                  <Badge variant="outline" className="border-[#ede8df]">{p.status}</Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-stone-400 italic">No projects found for this client.</p>
            )}
          </div>
        </div>

        {/* Tasks Section */}
        <div className="space-y-2">
          <div className="flex items-center space-x-2">
            <CheckSquare className="h-4 w-4 text-[#c2410c]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">
              Active Client Tasks ({client.tasks ? client.tasks.length : 0})
            </h4>
          </div>

          <div className="space-y-1.5">
            {client.tasks && client.tasks.length > 0 ? (
              client.tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-xl border border-[#ede8df] p-3 bg-white text-xs">
                  <span className="font-medium text-stone-900">{t.title}</span>
                  <Badge variant="info">{t.status}</Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-stone-400 italic">No active tasks found for this client.</p>
            )}
          </div>
        </div>

        {/* File Attachments */}
        <NoteAttachments entityType="CLIENT" entityId={client.id} />
      </div>
    </Modal>
  );
}

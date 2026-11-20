"use client";

import * as React from "react";
import { Download, Database, RefreshCw, AlertTriangle, FileJson, Users, Target, FolderKanban, CheckSquare, CreditCard, FileText, Calendar, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { InspectionSummary } from "@/lib/services/backup.service";
import { NativeBackupPanel } from "@/components/backup/native-backup-panel";

interface ModuleOption {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  tables: string[];
}

const MODULE_OPTIONS: ModuleOption[] = [
  {
    id: "leads",
    label: "Leads & Follow-ups",
    description: "Leads, pipeline status, lead activities, and scheduled follow-ups",
    icon: Target,
    tables: ["leads", "leadActivities", "leadFollowUps"],
  },
  {
    id: "clients",
    label: "Clients & Onboarding",
    description: "Client profiles, business contacts, and onboarding records",
    icon: Users,
    tables: ["clients", "onboardings"],
  },
  {
    id: "projects",
    label: "Projects & Phases",
    description: "Client projects, project milestones, phases, and team assignments",
    icon: FolderKanban,
    tables: ["projects", "projectMembers", "projectPhases"],
  },
  {
    id: "tasks",
    label: "Tasks & Workboard",
    description: "Tasks, subtasks, activity comments, proofs, and file attachments",
    icon: CheckSquare,
    tables: ["tasks", "subtasks", "taskComments", "taskAttachments"],
  },
  {
    id: "quotations",
    label: "Quotations & Proposals",
    description: "Proposals, pricing tables, itemized services, and discount terms",
    icon: FileText,
    tables: ["quotations", "quotationItems"],
  },
  {
    id: "invoices",
    label: "Invoices & Billing",
    description: "Invoices, invoice line items, due dates, and payment terms",
    icon: CreditCard,
    tables: ["invoices", "invoiceItems"],
  },
  {
    id: "recurring",
    label: "Recurring Retainers",
    description: "Recurring contracts, monthly retainers, and billing cycles",
    icon: RefreshCw,
    tables: ["recurringContracts", "recurringBillingPeriods"],
  },
  {
    id: "finance",
    label: "Finance, Payments & Expenses",
    description: "Payment transactions, operational expenses, and expense categories",
    icon: CreditCard,
    tables: ["payments", "expenses", "expenseCategories"],
  },
  {
    id: "meetings",
    label: "Meetings & Reminders",
    description: "Scheduled client & team meetings, Google Meet links, and reminders",
    icon: Calendar,
    tables: ["meetings", "meetingReminders"],
  },
  {
    id: "team",
    label: "Team Profiles",
    description: "Team profiles without password hashes or authentication material",
    icon: Users,
    tables: ["users"],
  },
  {
    id: "attendance",
    label: "Attendance Records",
    description: "Attendance punches; excludes NFC tags, scan logs, leave and payroll",
    icon: Calendar,
    tables: ["attendance"],
  },
  {
    id: "activity",
    label: "Audit & Lead Activity",
    description: "Historical audit logs and lead activity records",
    icon: Sparkles,
    tables: ["activityLogs", "leadActivities"],
  },
];

export function BackupDashboard() {
  const [stats, setStats] = React.useState<Record<string, number> | null>(null);
  const [isLoadingStats, setIsLoadingStats] = React.useState(true);
  const [selectedModules, setSelectedModules] = React.useState<string[]>(["all"]);
  const [isExporting, setIsExporting] = React.useState(false);
  const [isInspecting, setIsInspecting] = React.useState(false);
  const [inspection, setInspection] = React.useState<InspectionSummary | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const fetchStats = React.useCallback(async () => {
    setIsLoadingStats(true);
    setError(null);
    try {
      const response = await fetch("/api/backup/stats");
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("Could not load exportable record counts.");
      setStats(result.data.tableCounts);
    } catch (err) {
      setStats(null);
      setError(err instanceof Error ? err.message : "Could not load record counts.");
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  React.useEffect(() => { void fetchStats(); }, [fetchStats]);

  const toggleModule = (id: string) => {
    setSelectedModules((current) => {
      const next = current.filter((module) => module !== "all");
      return next.includes(id) ? next.filter((module) => module !== id) : [...next, id];
    });
  };

  const handleExport = async () => {
    setIsExporting(true);
    setError(null);
    try {
      const response = await fetch(`/api/backup?modules=${encodeURIComponent(selectedModules.join(","))}`);
      if (!response.ok) throw new Error("Could not create the partial data export. Please retry.");
      const downloadUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `evolix-crm-partial-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setIsExporting(false);
    }
  };

  const inspectFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setInspection(null);
    setError(null);
    if (file.size > 5 * 1024 * 1024) {
      setError("Choose a JSON export smaller than 5 MB for inspection.");
      return;
    }
    setIsInspecting(true);
    try {
      const payload: unknown = JSON.parse(await file.text());
      const response = await fetch("/api/backup/inspect", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backup: payload }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error("Could not inspect this export.");
      setInspection(result.data);
    } catch {
      setError("Could not inspect this file. Check the JSON format and try again.");
    } finally {
      setIsInspecting(false);
    }
  };

  const total = stats ? Object.values(stats).reduce((sum, count) => sum + count, 0) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900"><Database className="h-6 w-6" /> Backup & Restore</h1>
          <p className="mt-1 text-sm text-slate-600">Founder access · native recovery points and partial CRM exports</p>
        </div>
        <Button variant="outline" onClick={() => void fetchStats()} disabled={isLoadingStats}>
          <RefreshCw className={`mr-2 h-4 w-4 ${isLoadingStats ? "animate-spin" : ""}`} /> Refresh counts
        </Button>
      </div>

      <NativeBackupPanel />

      <Card className="border-amber-300 bg-amber-50 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-amber-950"><AlertTriangle className="h-5 w-5" /> Production cutover and legacy JSON restore are disabled</h2>
        <p className="mt-2 text-sm text-amber-950">Legacy JSON exports cannot recover the complete current database. Clean restore and merge are blocked in the application and CLI to prevent data loss.</p>
        <p className="mt-2 text-sm text-amber-950">An authorized recovery administrator must restore a verified Neon recovery point into an isolated branch, validate schema, data and application health, and obtain explicit founder approval before a production cutover. Reconcile newer records before any replacement.</p>
        <p className="mt-2 text-sm text-amber-950">Native branch status does not establish catalog validation, scheduled backups, retention or an accepted restore rehearsal. Those checks require external evidence.</p>
      </Card>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}

      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold text-slate-900">Partial CRM data export</h2>
          <p className="mt-1 text-sm text-slate-600">Exports supported legacy CRM tables. Payroll, leave, NFC configuration, sites, credentials, AI jobs and WhatsApp platform data are excluded. Password hashes and authentication fields are omitted.</p>
          <p className="mt-2 text-sm font-medium text-slate-700">JSON downloads are unencrypted and may contain confidential business data. Store them in approved encrypted storage. They are not a disaster recovery backup.</p>
          <p className="mt-2 text-sm text-slate-600">Exportable records: {isLoadingStats ? "Loading…" : total === null ? "Unavailable" : total.toLocaleString()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSelectedModules(["all"])}>Select supported tables</Button>
          <Button onClick={() => void handleExport()} disabled={isExporting || !selectedModules.length}>
            <Download className="mr-2 h-4 w-4" /> {isExporting ? "Exporting…" : "Download partial JSON export"}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {MODULE_OPTIONS.map((module) => {
            const selected = selectedModules.includes("all") || selectedModules.includes(module.id);
            return (
              <label key={module.id} className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                <input type="checkbox" checked={selected} onChange={() => toggleModule(module.id)} className="mt-1 h-4 w-4" />
                <span><span className="font-medium text-slate-900">{module.label}</span><span className="mt-1 block text-xs text-slate-600">{module.description}</span></span>
              </label>
            );
          })}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><FileJson className="h-5 w-5" /> Inspect an existing JSON export</h2>
        <p className="text-sm text-slate-600">Inspection checks format and checksum without restoring records. A matching checksum does not prove database recoverability.</p>
        <label className="block text-sm font-medium text-slate-700" htmlFor="backup-inspection">JSON export (up to 5 MB)</label>
        <input id="backup-inspection" type="file" accept=".json,application/json" disabled={isInspecting} onChange={(event) => void inspectFile(event)} className="block w-full min-w-0 text-sm text-slate-600" />
        {isInspecting && <p role="status" className="text-sm text-slate-600">Inspecting export…</p>}
        {inspection && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-4" role="status">
            <Badge variant={inspection.isValid ? "warning" : "destructive"}>{inspection.isValid ? "Partial export · checksum matches" : "Invalid export"}</Badge>
            <p className="text-sm text-slate-700">{inspection.totalRecords.toLocaleString()} records across {inspection.tablesPresent.length} legacy tables.</p>
            {inspection.notes.map((note) => <p key={note} className="text-sm text-slate-600">{note}</p>)}
          </div>
        )}
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import {
  Download,
  Upload,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileJson,
  Layers,
  ArrowRight,
  ShieldCheck,
  HardDrive,
  Users,
  Target,
  FolderKanban,
  CheckSquare,
  CreditCard,
  FileText,
  Calendar,
  Sparkles,
  Copy,
  Check,
  Info,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { InspectionSummary, RestoreResult } from "@/lib/services/backup.service";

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
    description: "Client profiles, documents, contracts, and onboarding progress",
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
    label: "Team & Attendance",
    description: "Co-Founders, Interns, user accounts, and daily attendance logs",
    icon: Users,
    tables: ["users", "attendance"],
  },
  {
    id: "activity",
    label: "Audit Logs & Notifications",
    description: "System notifications, historical audit logs, and note attachments",
    icon: Sparkles,
    tables: ["notifications", "activityLogs", "noteAttachments"],
  },
];

export function BackupDashboard() {
  const [activeTab, setActiveTab] = React.useState<"export" | "import" | "cli">("export");
  const [stats, setStats] = React.useState<Record<string, number>>({});
  const [isLoadingStats, setIsLoadingStats] = React.useState(true);
  const [statsTimestamp, setStatsTimestamp] = React.useState<string>("");

  // Export State
  const [selectedModules, setSelectedModules] = React.useState<string[]>(["all"]);
  const [isExporting, setIsExporting] = React.useState(false);

  // Import State
  const [uploadedFile, setUploadedFile] = React.useState<File | null>(null);
  const [parsedPayload, setParsedPayload] = React.useState<any>(null);
  const [inspection, setInspection] = React.useState<InspectionSummary | null>(null);
  const [isInspecting, setIsInspecting] = React.useState(false);
  const [importMode, setImportMode] = React.useState<"CLEAN_RESTORE" | "MERGE">("CLEAN_RESTORE");
  const [confirmText, setConfirmText] = React.useState("");
  const [isRestoring, setIsRestoring] = React.useState(false);
  const [restoreResult, setRestoreResult] = React.useState<RestoreResult | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);

  // CLI tab copied state
  const [copiedIndex, setCopiedIndex] = React.useState<number | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Fetch Database Live Stats
  const fetchStats = React.useCallback(async () => {
    try {
      setIsLoadingStats(true);
      const res = await fetch("/api/backup/stats");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setStats(json.data.tableCounts || {});
          setStatsTimestamp(json.data.timestamp);
        }
      }
    } catch (err) {
      console.error("Failed to load DB stats:", err);
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  React.useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const totalDbRecords = Object.values(stats).reduce((acc, curr) => acc + curr, 0);

  // Toggle Module Selection
  const toggleModule = (id: string) => {
    if (id === "all") {
      setSelectedModules(["all"]);
      return;
    }

    let next = selectedModules.filter((m) => m !== "all");
    if (next.includes(id)) {
      next = next.filter((m) => m !== id);
      if (next.length === 0) next = ["all"];
    } else {
      next.push(id);
    }
    setSelectedModules(next);
  };

  // Handle Export Trigger
  const handleExport = async (all = false) => {
    try {
      setIsExporting(true);
      const modulesParam = all ? "all" : selectedModules.join(",");
      const url = `/api/backup?modules=${encodeURIComponent(modulesParam)}`;

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to generate backup");
      }

      const blob = await response.blob();
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `evolix-crm-backup-${timestamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert("Export failed: " + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  // Handle File Upload & Pre-Flight Inspection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFile(file);
    setRestoreResult(null);
    setImportError(null);
    setInspection(null);

    try {
      setIsInspecting(true);
      const text = await file.text();
      const json = JSON.parse(text);
      setParsedPayload(json);

      // Call Inspect API
      const res = await fetch("/api/backup/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backup: json }),
      });

      const resJson = await res.json();
      if (resJson.success && resJson.data) {
        setInspection(resJson.data);
      } else {
        setImportError(resJson.error?.message || "Invalid backup payload format");
      }
    } catch (err: any) {
      setImportError("Failed to parse JSON file: " + err.message);
    } finally {
      setIsInspecting(false);
    }
  };

  // Handle Restore Execution
  const handleExecuteRestore = async () => {
    if (!parsedPayload) return;
    if (importMode === "CLEAN_RESTORE" && confirmText.trim().toUpperCase() !== "RESTORE") {
      alert('Please type "RESTORE" to confirm complete database replacement.');
      return;
    }

    try {
      setIsRestoring(true);
      setImportError(null);
      setRestoreResult(null);

      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          backup: parsedPayload,
          mode: importMode,
        }),
      });

      const resJson = await res.json();
      if (!res.ok || !resJson.success) {
        throw new Error(resJson.error?.message || "Restore operation failed");
      }

      setRestoreResult(resJson.data);
      fetchStats();
      setConfirmText("");
    } catch (err: any) {
      setImportError(err.message);
    } finally {
      setIsRestoring(false);
    }
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#1e3452] bg-gradient-to-r from-[#122238] via-[#162b48] to-[#122238] p-6 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center space-x-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/30">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                  Data Backup & Migration System
                  <Badge variant="default" className="bg-teal-500/20 text-teal-300 border-teal-500/30 text-[10px]">
                    v1.0
                  </Badge>
                </h1>
                <p className="text-xs text-slate-300">
                  Safely export, backup, transfer, and migrate real CRM data between environments with 100% relational integrity.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchStats}
              disabled={isLoadingStats}
              className="border-slate-700 bg-[#1a2f4c] text-xs text-slate-200 hover:bg-[#223d63] hover:text-white"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoadingStats ? "animate-spin" : ""}`} />
              Refresh Stats
            </Button>
            <Button
              size="sm"
              onClick={() => handleExport(true)}
              disabled={isExporting}
              className="bg-teal-500 hover:bg-teal-600 text-slate-950 font-semibold text-xs shadow-lg shadow-teal-500/20"
            >
              <Download className={`mr-1.5 h-3.5 w-3.5 ${isExporting ? "animate-bounce" : ""}`} />
              {isExporting ? "Generating..." : "Quick Full Backup"}
            </Button>
          </div>
        </div>

        {/* Live Summary Bar */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 border-t border-[#1e3452]/80 pt-4">
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Total Records</p>
            <p className="text-base font-bold text-teal-400 mt-0.5">{totalDbRecords.toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Leads</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.leads || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Clients</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.clients || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Projects</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.projects || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Tasks</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.tasks || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Invoices</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.invoices || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Payments</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.payments || 0).toLocaleString()}</p>
          </div>
          <div className="rounded-xl bg-[#0e1b2e]/60 p-2.5 border border-[#1e3452]/50">
            <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">Team Users</p>
            <p className="text-base font-bold text-white mt-0.5">{(stats.users || 0).toLocaleString()}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: "export", label: "Export Data & Backups" },
          { id: "import", label: "Import & Migrate Data" },
          { id: "cli", label: "CLI & Direct Database Sync" },
        ]}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as any)}
      />

      {/* TAB 1: EXPORT */}
      {activeTab === "export" && (
        <div className="space-y-6">
          {/* Quick Export Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="p-5 border-teal-200/60 bg-gradient-to-br from-teal-50/50 to-white shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <div className="p-2 bg-teal-100 rounded-lg text-teal-700">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">Complete System Backup</h3>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Exports all 28 database tables (Leads, Clients, Tasks, Projects, Invoices, Payments, Attendance, etc.) into a single encrypted JSON archive.
                </p>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-teal-700">{totalDbRecords} records</span>
                <Button
                  size="sm"
                  onClick={() => handleExport(true)}
                  disabled={isExporting}
                  className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  {isExporting ? "Exporting..." : "Download Backup"}
                </Button>
              </div>
            </Card>

            <Card className="p-5 border-indigo-200/60 bg-gradient-to-br from-indigo-50/50 to-white shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <div className="p-2 bg-indigo-100 rounded-lg text-indigo-700">
                    <Target className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">CRM & Sales Leads Backup</h3>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Exports all sales leads, communication history, follow-up schedules, meeting links, and conversion activities.
                </p>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-700">
                  {(stats.leads || 0) + (stats.leadActivities || 0) + (stats.leadFollowUps || 0)} records
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExport(false)}
                  disabled={isExporting}
                  className="border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export CRM
                </Button>
              </div>
            </Card>

            <Card className="p-5 border-emerald-200/60 bg-gradient-to-br from-emerald-50/50 to-white shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2">
                  <div className="p-2 bg-emerald-100 rounded-lg text-emerald-700">
                    <CreditCard className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">Finance & Invoices Backup</h3>
                </div>
                <p className="text-xs text-slate-600 mt-2">
                  Exports all invoices, quotations, payments recorded, expense receipts, recurring contracts, and billing periods.
                </p>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-700">
                  {(stats.invoices || 0) + (stats.payments || 0) + (stats.expenses || 0) + (stats.quotations || 0)} records
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExport(false)}
                  disabled={isExporting}
                  className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export Finance
                </Button>
              </div>
            </Card>
          </div>

          {/* Modular Export Selector */}
          <Card className="p-6 border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Custom Module Export</h3>
                <p className="text-xs text-slate-500">
                  Select specific domains to include in your customized backup archive.
                </p>
              </div>
              <div className="flex items-center space-x-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedModules(["all"])}
                  className="text-xs text-slate-600"
                >
                  Select All
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleExport(false)}
                  disabled={isExporting}
                  className="bg-slate-900 text-white hover:bg-slate-800 text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export Selected ({selectedModules.includes("all") ? "All 11 Modules" : `${selectedModules.length} Modules`})
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {MODULE_OPTIONS.map((mod) => {
                const isSelected = selectedModules.includes("all") || selectedModules.includes(mod.id);
                const Icon = mod.icon;
                const moduleRecordCount = mod.tables.reduce((acc, t) => acc + (stats[t] || 0), 0);

                return (
                  <div
                    key={mod.id}
                    onClick={() => toggleModule(mod.id)}
                    className={`flex items-start space-x-3 rounded-xl p-3.5 border transition-all cursor-pointer ${
                      isSelected
                        ? "border-teal-500/80 bg-teal-50/40 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <Icon className={`h-4 w-4 ${isSelected ? "text-teal-600" : "text-slate-400"}`} />
                          <p className="text-xs font-bold text-slate-900">{mod.label}</p>
                        </div>
                        <Badge variant={moduleRecordCount > 0 ? "secondary" : "outline"} className="text-[10px]">
                          {moduleRecordCount}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{mod.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: IMPORT & RESTORE */}
      {activeTab === "import" && (
        <div className="space-y-6">
          {/* File Upload Dropzone */}
          <Card className="p-8 border-dashed border-2 border-slate-300 bg-slate-50/50 text-center hover:bg-slate-50 transition-colors">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json,application/json"
              className="hidden"
            />
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 border border-teal-200/60 shadow-xs">
              <FileJson className="h-7 w-7" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900">
              {uploadedFile ? uploadedFile.name : "Select or Drop a Backup File (.json)"}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Upload any Evolix CRM JSON backup file to inspect its contents and migrate your real data.
            </p>
            <div className="mt-4 flex items-center justify-center space-x-3">
              <Button
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isInspecting || isRestoring}
                className="bg-slate-900 text-white hover:bg-slate-800 text-xs"
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                {uploadedFile ? "Choose Different File" : "Browse Backup File"}
              </Button>
              {uploadedFile && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setUploadedFile(null);
                    setParsedPayload(null);
                    setInspection(null);
                    setRestoreResult(null);
                  }}
                  className="text-xs text-slate-600"
                >
                  Clear File
                </Button>
              )}
            </div>
          </Card>

          {/* Inspection Details */}
          {isInspecting && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
              <RefreshCw className="mx-auto h-6 w-6 animate-spin text-teal-600 mb-2" />
              <p className="text-xs font-semibold text-slate-700">Verifying backup schema & integrity...</p>
            </div>
          )}

          {importError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 text-xs flex items-start space-x-3">
              <AlertTriangle className="h-5 w-5 flex-shrink-0 text-rose-600 mt-0.5" />
              <div>
                <p className="font-bold">Inspection / Restore Error</p>
                <p className="mt-0.5">{importError}</p>
              </div>
            </div>
          )}

          {inspection && inspection.isValid && (
            <Card className="p-6 border-slate-200 space-y-6">
              {/* Inspection Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Backup File Verified</h3>
                    <p className="text-xs text-slate-500">
                      Generated on {new Date(inspection.generatedAt).toLocaleString()} • {inspection.totalRecords.toLocaleString()} total records found
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Badge variant={inspection.compatibility === "FULL" ? "default" : "warning"}>
                    {inspection.compatibility === "FULL" ? "Full System Backup" : "Modular Backup"}
                  </Badge>
                  {inspection.checksumValid && (
                    <Badge variant="info" className="text-[10px]">
                      Checksum Verified
                    </Badge>
                  )}
                </div>
              </div>

              {/* Records Breakdown Grid */}
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
                  Records Contained in Backup
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {Object.entries(inspection.tableCounts).map(([table, count]) => (
                    <div key={table} className="rounded-lg bg-slate-50 border border-slate-200/80 p-2 text-center">
                      <p className="text-[10px] text-slate-500 capitalize truncate">{table.replace(/([A-Z])/g, " $1")}</p>
                      <p className="text-sm font-bold text-slate-900 mt-0.5">{count.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mode Selection */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Select Migration / Restore Mode
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div
                    onClick={() => setImportMode("CLEAN_RESTORE")}
                    className={`rounded-xl p-4 border transition-all cursor-pointer ${
                      importMode === "CLEAN_RESTORE"
                        ? "border-teal-500 bg-teal-50/40 ring-1 ring-teal-500 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <input
                          type="radio"
                          checked={importMode === "CLEAN_RESTORE"}
                          onChange={() => setImportMode("CLEAN_RESTORE")}
                          className="h-4 w-4 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="text-xs font-bold text-slate-900">⚡ Clean Restore & Replace (Recommended)</span>
                      </div>
                      <Badge variant="default" className="text-[10px]">
                        Exact Mirror
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-2 pl-6">
                      Resets database cleanly and populates all tables exactly as captured in the backup file. Preserves exact UUIDs and co-founder logins. Best for migrating real data into a co-founder&apos;s CRM.
                    </p>
                  </div>

                  <div
                    onClick={() => setImportMode("MERGE")}
                    className={`rounded-xl p-4 border transition-all cursor-pointer ${
                      importMode === "MERGE"
                        ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <input
                          type="radio"
                          checked={importMode === "MERGE"}
                          onChange={() => setImportMode("MERGE")}
                          className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-xs font-bold text-slate-900">🔄 Smart Merge / Upsert</span>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        Sync
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-2 pl-6">
                      Inserts new records and updates existing ones matching primary/unique keys. Does not delete any unrelated existing data in the target database.
                    </p>
                  </div>
                </div>
              </div>

              {/* Execution & Safety Confirmation */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 space-y-3">
                <div className="flex items-start space-x-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900">
                    <p className="font-bold">Confirmation Required</p>
                    <p className="mt-0.5">
                      {importMode === "CLEAN_RESTORE"
                        ? 'Clean Restore will replace current records with this backup. To execute, type "RESTORE" below.'
                        : "Merge mode will upsert records into your database. Click execute to begin."}
                    </p>
                  </div>
                </div>

                {importMode === "CLEAN_RESTORE" && (
                  <div className="flex items-center space-x-3 pt-1">
                    <input
                      type="text"
                      placeholder='Type "RESTORE" to confirm'
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      className="h-9 w-64 rounded-lg border border-amber-300 bg-white px-3 text-xs uppercase placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}

                <div className="pt-2 flex items-center space-x-3">
                  <Button
                    onClick={handleExecuteRestore}
                    disabled={
                      isRestoring ||
                      (importMode === "CLEAN_RESTORE" && confirmText.trim().toUpperCase() !== "RESTORE")
                    }
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isRestoring ? "animate-spin" : ""}`} />
                    {isRestoring
                      ? "Executing Data Restore..."
                      : importMode === "CLEAN_RESTORE"
                      ? "Execute Clean Restore"
                      : "Execute Smart Merge"}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Restore Results Summary */}
          {restoreResult && (
            <Card className="p-6 border-emerald-200 bg-emerald-50/30 space-y-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Database Restore Completed Successfully!</h3>
                  <p className="text-xs text-slate-600">
                    Restored in {(restoreResult.durationMs / 1000).toFixed(2)}s • {restoreResult.totalInserted} records inserted, {restoreResult.totalUpdated} updated.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {Object.entries(restoreResult.recordsProcessed)
                  .filter(([_, stats]) => stats.inserted > 0 || stats.updated > 0)
                  .map(([table, stats]) => (
                    <div key={table} className="rounded-lg bg-white border border-emerald-200/80 p-2.5 text-center shadow-xs">
                      <p className="text-[10px] font-semibold text-slate-500 capitalize truncate">{table.replace(/([A-Z])/g, " $1")}</p>
                      <p className="text-xs font-bold text-emerald-700 mt-0.5">
                        +{stats.inserted} new {stats.updated > 0 && `(${stats.updated} upd)`}
                      </p>
                    </div>
                  ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: CLI & DIRECT DATABASE SYNC */}
      {activeTab === "cli" && (
        <div className="space-y-6">
          <Card className="p-6 border-slate-200 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">CLI Data Migration Commands</h3>
              <p className="text-xs text-slate-500">
                You can also export and import backups directly from the terminal or automate database replication.
              </p>
            </div>

            <div className="space-y-4">
              {/* Command 1 */}
              <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-teal-400">1. Export Full Database to File</span>
                  <button
                    onClick={() => copyToClipboard("npm run db:backup", 1)}
                    className="flex items-center space-x-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    {copiedIndex === 1 ? <Check className="h-3 w-3 text-teal-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedIndex === 1 ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <code className="text-xs font-mono text-slate-200">npm run db:backup</code>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Generates a full snapshot in <code>./backups/evolix-backup-[timestamp].json</code>.
                </p>
              </div>

              {/* Command 2 */}
              <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-teal-400">2. Restore / Migrate on Co-Founder CRM</span>
                  <button
                    onClick={() => copyToClipboard("npm run db:restore -- --file=backups/my-backup.json --mode=clean", 2)}
                    className="flex items-center space-x-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    {copiedIndex === 2 ? <Check className="h-3 w-3 text-teal-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedIndex === 2 ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <code className="text-xs font-mono text-slate-200">
                  npm run db:restore -- --file=backups/my-backup.json --mode=clean
                </code>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Restores the backup file onto the target database with 100% integrity.
                </p>
              </div>

              {/* Command 3 */}
              <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-slate-100">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-teal-400">3. Direct Database-to-Database Sync</span>
                  <button
                    onClick={() => copyToClipboard('npx tsx scripts/backup-cli.ts sync --source="SOURCE_DATABASE_URL" --target="TARGET_DATABASE_URL"', 3)}
                    className="flex items-center space-x-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    {copiedIndex === 3 ? <Check className="h-3 w-3 text-teal-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedIndex === 3 ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <code className="text-xs font-mono text-slate-200">
                  npx tsx scripts/backup-cli.ts sync --source=&quot;SOURCE_DATABASE_URL&quot; --target=&quot;TARGET_DATABASE_URL&quot;
                </code>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Streams all data directly from your live database to your co-founder&apos;s database without creating manual files.
                </p>
              </div>
            </div>
          </Card>

          {/* Guide Steps */}
          <Card className="p-6 border-slate-200 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">How to Migrate Your Live Data to Your Co-Founder</h3>
            <div className="space-y-3 text-xs text-slate-600">
              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  1
                </div>
                <p>
                  <strong>Export your data:</strong> On your current CRM where real data is uploaded, open this page (<code>/backup</code>) and click <strong>Quick Full Backup</strong>. Save the <code>.json</code> file.
                </p>
              </div>
              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  2
                </div>
                <p>
                  <strong>Share the file:</strong> Send the <code>.json</code> file to your co-founder.
                </p>
              </div>
              <div className="flex items-start space-x-3">
                <div className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                  3
                </div>
                <p>
                  <strong>Import on co-founder CRM:</strong> Your co-founder opens the <strong>Import & Migrate Data</strong> tab on their version of the CRM, drops the <code>.json</code> file, and clicks <strong>Execute Clean Restore</strong>. All real leads, projects, tasks, invoices, and attendance will appear instantly!
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

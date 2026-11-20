"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import {
  Receipt,
  DollarSign,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  ShieldCheck,
  Plus,
  RefreshCw,
  Lock,
  Download,
  Users,
  Eye,
  Check,
  Building,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";

interface SalarySetting {
  id: string;
  userId: string;
  baseSalary: string | number;
  hra: string | number;
  specialAllowance: string | number;
  otherAllowances: string | number;
  effectiveDate: string;
  calculationBasis: string;
  scheduledDaysBasis: number;
  pfDeduction: boolean;
  pfEmployeeRate: string | number;
  ptDeduction: boolean;
  ptMonthlyAmount: string | number;
  tdsMonthlyAmount: string | number;
  isShadowMode: boolean;
  notes: string | null;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string | null;
  };
}

interface PayrollRun {
  id: string;
  month: number;
  year: number;
  periodStart: string;
  periodEnd: string;
  status: "DRAFT" | "UNDER_REVIEW" | "APPROVED" | "LOCKED" | "PAID";
  isShadowMode: boolean;
  totalGross: string | number;
  totalDeductions: string | number;
  totalNet: string | number;
  totalEmployees: number;
  notes?: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string };
  approvedBy?: { id: string; name: string } | null;
  lockedBy?: { id: string; name: string } | null;
  payslips?: Payslip[];
}

interface Payslip {
  id: string;
  payrollRunId: string;
  userId: string;
  baseSalary: string | number;
  hra: string | number;
  specialAllowance: string | number;
  otherAllowances: string | number;
  grossEarnings: string | number;
  scheduledDays: number;
  presentDays: string | number;
  halfDays: string | number;
  paidLeaveDays: string | number;
  unpaidLeaveDays: string | number;
  payableDays: string | number;
  unpaidAbsenceDeduction: string | number;
  pfDeduction: string | number;
  ptDeduction: string | number;
  tdsDeduction: string | number;
  otherDeductions: string | number;
  totalDeductions: string | number;
  netSalary: string | number;
  paymentStatus: "UNPAID" | "PROCESSING" | "PAID";
  paymentMethod?: string | null;
  paymentReference?: string | null;
  payrollRun?: { month: number; year: number };
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string | null;
  };
}

export default function PayrollPage() {
  const [currentUser, setCurrentUser] = React.useState<any>(null);
  const [activeTab, setActiveTab] = React.useState<"RUNS" | "SETTINGS" | "RECONCILIATION" | "MY_PAYSLIPS">("RUNS");
  const [runs, setRuns] = React.useState<PayrollRun[]>([]);
  const [selectedRun, setSelectedRun] = React.useState<PayrollRun | null>(null);
  const [salarySettings, setSalarySettings] = React.useState<SalarySetting[]>([]);
  const [myPayslips, setMyPayslips] = React.useState<Payslip[]>([]);
  const [teamUsers, setTeamUsers] = React.useState<any[]>([]);
  const [reconciliation, setReconciliation] = React.useState<any>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isActionLoading, setIsActionLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Modal States
  const [isSalaryModalOpen, setIsSalaryModalOpen] = React.useState(false);
  const [selectedSettingUser, setSelectedSettingUser] = React.useState<string>("");
  const [formBaseSalary, setFormBaseSalary] = React.useState<string>("15000");
  const [formHra, setFormHra] = React.useState<string>("0");
  const [formSpecialAllowance, setFormSpecialAllowance] = React.useState<string>("0");
  const [formScheduledDays, setFormScheduledDays] = React.useState<number>(26);
  const [formCalculationBasis, setFormCalculationBasis] = React.useState("FIXED_26_DAYS");
  const [formEffectiveDate, setFormEffectiveDate] = React.useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  const [formPfDeduction, setFormPfDeduction] = React.useState<boolean>(false);
  const [formPfRate, setFormPfRate] = React.useState("12");
  const [formPtAmount, setFormPtAmount] = React.useState("200");
  const [formPtDeduction, setFormPtDeduction] = React.useState<boolean>(false);
  const [formTdsDeduction, setFormTdsDeduction] = React.useState<string>("0");
  const [formReason, setFormReason] = React.useState<string>("");

  const openNewSalarySetting = () => {
    setSelectedSettingUser(""); setFormBaseSalary("0"); setFormHra("0"); setFormSpecialAllowance("0");
    setFormScheduledDays(26); setFormCalculationBasis("FIXED_26_DAYS");
    setFormEffectiveDate(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
    setFormPfDeduction(false); setFormPtDeduction(false); setFormPfRate("12"); setFormPtAmount("200");
    setFormTdsDeduction("0"); setFormReason(""); setIsSalaryModalOpen(true);
  };

  // Detailed Payslip Modal
  const [inspectPayslip, setInspectPayslip] = React.useState<Payslip | null>(null);

  const fetchAuthUser = async () => {
    try {
      const res = await fetch("/api/auth/me");
      const json = await res.json();
      if (res.ok && json.success) {
        setCurrentUser(json.data);
        if (json.data.role !== "CO_FOUNDER") {
          setActiveTab("MY_PAYSLIPS");
        }
      }
    } catch {
      console.error("Failed to fetch user");
    }
  };

  const loadPayrollRuns = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/payroll");
      const json = await res.json();
      if (json.success && json.data) {
        setRuns(json.data);
        if (json.data.length > 0 && !selectedRun) {
          loadRunDetails(json.data[0].id);
        }
      }
    } catch (err: any) {
      setErrorMsg("Failed to load payroll runs.");
    } finally {
      setIsLoading(false);
    }
  }, [selectedRun]);

  const loadRunDetails = async (runId: string) => {
    try {
      const res = await fetch(`/api/payroll/${runId}`);
      const json = await res.json();
      if (json.success && json.data) {
        setSelectedRun(json.data);
      }
    } catch {
      console.error("Failed to load run details");
    }
  };

  const loadSalarySettings = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/payroll/settings");
      const json = await res.json();
      if (json.success && json.data) {
        setSalarySettings(json.data);
      }
    } catch {
      setErrorMsg("Failed to load salary settings.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadTeamUsers = async () => {
    try {
      const res = await fetch("/api/team");
      const json = await res.json();
      if (json.success && json.data) {
        setTeamUsers(json.data);
      }
    } catch {
      console.error("Failed to load team");
    }
  };

  const loadReconciliation = async (month = 12, year = 2026) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/payroll/reconciliation?month=${month}&year=${year}`);
      const json = await res.json();
      if (json.success && json.data) {
        setReconciliation(json.data);
      }
    } catch {
      setErrorMsg("Failed to load attendance reconciliation.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadMyPayslips = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/payroll/my-payslips");
      const json = await res.json();
      if (json.success && json.data) {
        setMyPayslips(json.data);
      }
    } catch {
      setErrorMsg("Failed to load your payslips.");
    } finally {
      setIsLoading(false);
    }
  };

  React.useEffect(() => {
    fetchAuthUser();
    loadTeamUsers();
  }, []);

  React.useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role === "CO_FOUNDER") {
      if (activeTab === "RUNS") loadPayrollRuns();
      if (activeTab === "SETTINGS") loadSalarySettings();
      if (activeTab === "RECONCILIATION") loadReconciliation(12, 2026);
    }
    if (activeTab === "MY_PAYSLIPS") loadMyPayslips();
  }, [activeTab, currentUser, loadPayrollRuns]);

  const handleGenerateRun = async (month = 12, year = 2026) => {
    setIsActionLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          year,
          notes: `Automated draft calculation for ${month}/${year}`,
          isShadowMode: true,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setSuccessMsg(`Draft payroll for ${month}/${year} generated successfully.`);
        setSelectedRun(json.data);
        await loadPayrollRuns();
      } else {
        setErrorMsg(json.error?.message || "Failed to generate payroll run.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Network error.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleUpdateStatus = async (runId: string, status: "UNDER_REVIEW" | "APPROVED" | "LOCKED" | "PAID") => {
    setIsActionLoading(true);
    try {
      const res = await fetch(`/api/payroll/${runId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (json.success) {
        setSuccessMsg(`Payroll status transitioned to ${status}.`);
        await loadRunDetails(runId);
        await loadPayrollRuns();
      } else {
        setErrorMsg(json.error?.message || "Failed to update run status.");
      }
    } catch (e: any) {
      setErrorMsg(e.message || "Network error.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleSaveSalarySetting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSettingUser) return;
    setIsActionLoading(true);
    try {
      const res = await fetch("/api/payroll/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedSettingUser,
          baseSalary: formBaseSalary,
          hra: formHra,
          specialAllowance: formSpecialAllowance,
          scheduledDaysBasis: formScheduledDays,
          calculationBasis: formCalculationBasis,
          effectiveDate: `${formEffectiveDate}T00:00:00+05:30`,
          pfDeduction: formPfDeduction,
          pfEmployeeRate: Number(formPfRate),
          ptMonthlyAmount: formPtAmount,
          ptDeduction: formPtDeduction,
          tdsMonthlyAmount: formTdsDeduction,
          reason: formReason || "Founder compensation update",
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsSalaryModalOpen(false);
        setSuccessMsg("Salary structure configured successfully.");
        await loadSalarySettings();
      } else {
        setErrorMsg(json.error?.message || "Failed to save salary structure.");
      }
    } catch (e: any) {
      setErrorMsg(e.message || "Network error.");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (!selectedRun || !selectedRun.payslips) return;
    const headers = [
      "Employee",
      "Email",
      "Gross Earnings",
      "Scheduled Days",
      "Present Days",
      "Half Days",
      "Unpaid Absence",
      "Unpaid Deduction",
      "PF Deduction",
      "PT Deduction",
      "TDS Deduction",
      "Total Deductions",
      "Net Salary",
      "Payment Status",
    ];

    const rows = selectedRun.payslips.map((p) => [
      `"${p.user?.name || ""}"`,
      `"${p.user?.email || ""}"`,
      p.grossEarnings,
      p.scheduledDays,
      p.presentDays,
      p.halfDays,
      p.unpaidLeaveDays,
      p.unpaidAbsenceDeduction,
      p.pfDeduction,
      p.ptDeduction,
      p.tdsDeduction,
      p.totalDeductions,
      p.netSalary,
      p.paymentStatus,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `payroll_${selectedRun.month}_${selectedRun.year}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold">
            <Receipt className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-stone-900 flex items-center gap-2">
              HR &amp; Automated Payroll
              <Badge variant="outline" className="text-[10px] border-amber-200 text-amber-800 bg-amber-50">
                Effective Dec 1, 2026
              </Badge>
            </h1>
            <p className="text-xs text-stone-500">
              Attendance-linked compensation engine with decimal precision and audited draft workflows.
            </p>
          </div>
        </div>

        {currentUser?.role === "CO_FOUNDER" && (
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={openNewSalarySetting}
              className="text-xs rounded-xl font-semibold border-stone-300"
            >
              <Plus className="h-3.5 w-3.5 mr-1 text-stone-600" />
              Configure Salary
            </Button>
            <Button
              size="sm"
              onClick={() => handleGenerateRun(12, 2026)}
              disabled={isActionLoading}
              className="text-xs rounded-xl font-bold bg-stone-900 hover:bg-stone-800 text-white shadow-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1 ${isActionLoading ? "animate-spin" : ""}`} />
              Generate Dec 2026 Draft
            </Button>
          </div>
        )}
      </div>

      {/* December 2026 Pilot Shadow Mode Banner */}
      <div className="p-4 rounded-3xl bg-amber-50/70 border border-amber-200/80 text-amber-950 flex items-start space-x-3.5">
        <ShieldCheck className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <p className="font-bold text-amber-900">
            December 1, 2026 Payroll Activation (Shadow / Draft Mode)
          </p>
          <p className="text-amber-800 leading-relaxed">
            The November 19–30 NFC attendance pilot serves as the reconciliation basis. December payroll calculations operate
            in audited shadow mode. All mathematical formulas strictly adhere to exact decimal precision (₹15,000 / 26 days × 2 unpaid absence = ₹1,153.85 deduction) with zero autonomous financial transfers.
          </p>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl flex items-center space-x-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-2xl flex items-center space-x-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      {currentUser?.role === "CO_FOUNDER" && (
        <div className="flex items-center space-x-2 border-b border-stone-200 pb-2">
          <button
            onClick={() => setActiveTab("RUNS")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "RUNS"
                ? "bg-stone-900 text-white shadow-xs"
                : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
            }`}
          >
            Payroll Runs &amp; Slips
          </button>
          <button
            onClick={() => setActiveTab("SETTINGS")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "SETTINGS"
                ? "bg-stone-900 text-white shadow-xs"
                : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
            }`}
          >
            Employee Salary Settings
          </button>
          <button
            onClick={() => setActiveTab("RECONCILIATION")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "RECONCILIATION"
                ? "bg-stone-900 text-white shadow-xs"
                : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
            }`}
          >
            Attendance Reconciliation
          </button>
          <button
            onClick={() => setActiveTab("MY_PAYSLIPS")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "MY_PAYSLIPS"
                ? "bg-stone-900 text-white shadow-xs"
                : "text-stone-600 hover:text-stone-900 hover:bg-stone-100"
            }`}
          >
            My Payslips
          </button>
        </div>
      )}

      {/* TAB 1: PAYROLL RUNS & REVIEW (FOUNDERS) */}
      {activeTab === "RUNS" && currentUser?.role === "CO_FOUNDER" && (
        <div className="space-y-6">
          {isLoading ? (
            <LoadingState label="Loading payroll runs..." />
          ) : runs.length === 0 ? (
            <EmptyState
              title="No Payroll Runs Found"
              description="Click 'Generate Dec 2026 Draft' to initiate the first attendance-linked draft run."
              icon="calendar"
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Runs List (Left Column) */}
              <div className="lg:col-span-4 space-y-3">
                <h3 className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                  Monthly Runs
                </h3>
                {runs.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => loadRunDetails(r.id)}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      selectedRun?.id === r.id
                        ? "bg-stone-900 text-white border-stone-900 shadow-md"
                        : "bg-white text-stone-900 border-stone-200 hover:border-amber-300 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm">
                        {new Date(r.year, r.month - 1).toLocaleDateString("en-US", {
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                      <Badge
                        variant={r.status === "LOCKED" ? "default" : r.status === "APPROVED" ? "success" : "secondary"}
                        className="text-[10px]"
                      >
                        {r.status}
                      </Badge>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs opacity-90">
                      <span>Employees: <strong>{r.totalEmployees}</strong></span>
                      <span>Net: <strong>₹{Number(r.totalNet).toLocaleString("en-IN")}</strong></span>
                    </div>

                    {r.isShadowMode && (
                      <span className="mt-2 block text-[10px] text-amber-400 font-medium">
                        ★ Shadow Mode Simulation
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {/* Selected Run Details (Right Column) */}
              <div className="lg:col-span-8">
                {selectedRun ? (
                  <div className="bg-white rounded-3xl p-6 border border-stone-200 shadow-xs space-y-6">
                    {/* Header Details */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
                      <div>
                        <h2 className="text-lg font-extrabold text-stone-900">
                          {new Date(selectedRun.year, selectedRun.month - 1).toLocaleDateString("en-US", {
                            month: "long",
                            year: "numeric",
                          })}{" "}
                          Payroll Run
                        </h2>
                        <p className="text-xs text-stone-500">
                          Period: {new Date(selectedRun.periodStart).toLocaleDateString("en-IN")} – {new Date(selectedRun.periodEnd).toLocaleDateString("en-IN")}
                        </p>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleExportCSV}
                          className="text-xs rounded-xl font-semibold border-stone-300"
                        >
                          <Download className="h-3.5 w-3.5 mr-1 text-stone-600" />
                          Export CSV
                        </Button>

                        {selectedRun.status === "DRAFT" && (
                          <Button
                            size="sm"
                            onClick={() => handleUpdateStatus(selectedRun.id, "UNDER_REVIEW")}
                            className="text-xs rounded-xl font-bold bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            Submit for Review
                          </Button>
                        )}
                        {selectedRun.status === "UNDER_REVIEW" && (
                          <Button
                            size="sm"
                            onClick={() => handleUpdateStatus(selectedRun.id, "APPROVED")}
                            className="text-xs rounded-xl font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <Check className="h-3.5 w-3.5 mr-1" />
                            Approve Run
                          </Button>
                        )}
                        {selectedRun.status === "APPROVED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleUpdateStatus(selectedRun.id, "UNDER_REVIEW")}
                            className="text-xs rounded-xl font-semibold"
                          >
                            Return to review (clears approval)
                          </Button>
                        )}
                        {selectedRun.status === "APPROVED" && (
                          <Button
                            size="sm"
                            onClick={() => handleUpdateStatus(selectedRun.id, "LOCKED")}
                            className="text-xs rounded-xl font-bold bg-stone-900 hover:bg-stone-800 text-white"
                          >
                            <Lock className="h-3.5 w-3.5 mr-1" />
                            Lock Run
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Summary KPI Cards */}
                    <div className="grid grid-cols-3 gap-4">
                      <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                        <span className="text-[11px] text-stone-500 font-semibold block">Gross Earnings</span>
                        <span className="text-base font-black text-stone-900">
                          ₹{Number(selectedRun.totalGross).toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200">
                        <span className="text-[11px] text-rose-700 font-semibold block">Total Deductions</span>
                        <span className="text-base font-black text-rose-800">
                          ₹{Number(selectedRun.totalDeductions).toLocaleString("en-IN")}
                        </span>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                        <span className="text-[11px] text-emerald-700 font-semibold block">Net Payable</span>
                        <span className="text-base font-black text-emerald-800">
                          ₹{Number(selectedRun.totalNet).toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>

                    {/* Payslips Table */}
                    <div className="overflow-x-auto border border-stone-200 rounded-2xl">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-stone-50 text-stone-600 font-semibold border-b border-stone-200">
                            <th className="py-3 px-4">Employee</th>
                            <th className="py-3 px-4">Gross</th>
                            <th className="py-3 px-4">Payable Days</th>
                            <th className="py-3 px-4">Absence Ded.</th>
                            <th className="py-3 px-4">Net Salary</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {selectedRun.payslips?.map((slip) => (
                            <tr key={slip.id} className="hover:bg-stone-50/70 transition-colors">
                              <td className="py-3 px-4 font-bold text-stone-900">
                                {slip.user?.name}
                                <span className="block text-[10px] text-stone-400 font-normal">
                                  {slip.user?.email}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-medium text-stone-700">
                                ₹{Number(slip.grossEarnings).toLocaleString("en-IN")}
                              </td>
                              <td className="py-3 px-4 text-stone-600">
                                {Number(slip.payableDays)} / {slip.scheduledDays}
                              </td>
                              <td className="py-3 px-4 text-rose-600 font-medium">
                                ₹{Number(slip.unpaidAbsenceDeduction).toLocaleString("en-IN")}
                              </td>
                              <td className="py-3 px-4 font-extrabold text-emerald-700">
                                ₹{Number(slip.netSalary).toLocaleString("en-IN")}
                              </td>
                              <td className="py-3 px-4">
                                <Badge
                                  variant={slip.paymentStatus === "PAID" ? "success" : "secondary"}
                                  className="text-[10px]"
                                >
                                  {slip.paymentStatus}
                                </Badge>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setInspectPayslip({ ...slip, payrollRun: { month: selectedRun.month, year: selectedRun.year } })}
                                  className="text-xs h-7 px-2 font-medium text-stone-600 hover:text-stone-900"
                                >
                                  <Eye className="h-3.5 w-3.5 mr-1" />
                                  View
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <EmptyState title="Select a run to view details" icon="calendar" />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EMPLOYEE SALARY SETTINGS */}
      {activeTab === "SETTINGS" && currentUser?.role === "CO_FOUNDER" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">
              Configured Employee Compensation Structures
            </h3>
            <Button
              size="sm"
              onClick={openNewSalarySetting}
              className="text-xs rounded-xl bg-stone-900 text-white font-bold"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Structure
            </Button>
          </div>

          <div className="overflow-x-auto border border-stone-200 rounded-3xl bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-stone-50 text-stone-600 font-semibold border-b border-stone-200">
                  <th className="py-3.5 px-4">Employee</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Base Salary</th>
                  <th className="py-3.5 px-4">Allowances</th>
                  <th className="py-3.5 px-4">Gross</th>
                  <th className="py-3.5 px-4">Basis</th>
                  <th className="py-3.5 px-4">Statutory (PF/PT/TDS)</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {salarySettings.map((s) => {
                  const gross = Number(s.baseSalary) + Number(s.hra) + Number(s.specialAllowance) + Number(s.otherAllowances);
                  return (
                    <tr key={s.id} className="hover:bg-stone-50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-stone-900">
                        {s.user.name}
                        <span className="block text-[10px] text-stone-400 font-normal">{s.user.email}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge variant={s.user.role === "CO_FOUNDER" ? "peach" : "secondary"} className="text-[10px]">
                          {s.user.role}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-stone-800">
                        ₹{Number(s.baseSalary).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3.5 px-4 text-stone-600">
                        ₹{(Number(s.hra) + Number(s.specialAllowance) + Number(s.otherAllowances)).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3.5 px-4 font-extrabold text-stone-900">
                        ₹{gross.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3.5 px-4 text-stone-600">
                        {s.calculationBasis === "CALENDAR_DAYS" ? "Calendar Days" : `${s.scheduledDaysBasis} approved days${s.calculationBasis === "WORKING_DAYS" ? " (calendar pending)" : ""}`}
                      </td>
                      <td className="py-3.5 px-4 text-stone-600">
                        {s.pfDeduction ? `PF (${s.pfEmployeeRate}%) ` : ""}
                        {s.ptDeduction ? `PT (${s.ptMonthlyAmount}) ` : ""}
                        {Number(s.tdsMonthlyAmount) > 0 ? `TDS (₹${s.tdsMonthlyAmount})` : ""}
                        {!s.pfDeduction && !s.ptDeduction && Number(s.tdsMonthlyAmount) === 0 ? "None" : ""}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedSettingUser(s.userId);
                            setFormBaseSalary(s.baseSalary.toString());
                            setFormHra(s.hra.toString());
                            setFormSpecialAllowance(s.specialAllowance.toString());
                            setFormScheduledDays(s.scheduledDaysBasis);
                            setFormCalculationBasis(s.calculationBasis);
                            setFormEffectiveDate(new Date(s.effectiveDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
                            setFormPfDeduction(s.pfDeduction);
                            setFormPfRate(String(s.pfEmployeeRate));
                            setFormPtAmount(String(s.ptMonthlyAmount));
                            setFormPtDeduction(s.ptDeduction);
                            setFormTdsDeduction(s.tdsMonthlyAmount.toString());
                            setIsSalaryModalOpen(true);
                          }}
                          className="text-xs h-7 rounded-xl font-semibold border-stone-300"
                        >
                          Revise
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ATTENDANCE RECONCILIATION */}
      {activeTab === "RECONCILIATION" && currentUser?.role === "CO_FOUNDER" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">
              December 2026 Attendance Reconciliation
            </h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadReconciliation(12, 2026)}
              className="text-xs rounded-xl font-semibold border-stone-300"
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1" />
              Refresh Attendance
            </Button>
          </div>

          <div className="overflow-x-auto border border-stone-200 rounded-3xl bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-stone-50 text-stone-600 font-semibold border-b border-stone-200">
                  <th className="py-3.5 px-4">Employee</th>
                  <th className="py-3.5 px-4">Present</th>
                  <th className="py-3.5 px-4">Half Days</th>
                  <th className="py-3.5 px-4">Paid Leaves</th>
                  <th className="py-3.5 px-4">Unpaid Absences</th>
                  <th className="py-3.5 px-4">Missing Punches</th>
                  <th className="py-3.5 px-4">Effective Payable</th>
                  <th className="py-3.5 px-4">Status &amp; Exceptions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {reconciliation?.reconciliations?.map((recon: any) => (
                  <tr key={recon.userId} className="hover:bg-stone-50 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-stone-900">
                      {recon.userName}
                      <span className="block text-[10px] text-stone-400 font-normal">{recon.email}</span>
                    </td>
                    <td className="py-3.5 px-4 text-emerald-700 font-bold">{recon.presentDays}</td>
                    <td className="py-3.5 px-4 text-amber-700 font-medium">{recon.halfDays}</td>
                    <td className="py-3.5 px-4 text-stone-700">{recon.paidLeaveDays}</td>
                    <td className="py-3.5 px-4 text-rose-600 font-bold">{recon.unpaidLeaveDays}</td>
                    <td className="py-3.5 px-4 text-stone-600">{recon.missingPunches}</td>
                    <td className="py-3.5 px-4 font-extrabold text-stone-900">
                      {recon.effectivePayableDays} / {recon.scheduledDays}
                    </td>
                    <td className="py-3.5 px-4 text-stone-500 text-[11px]">
                      {recon.unresolvedExceptions.length > 0 ? (
                        <span className="text-amber-700 font-medium">
                          ⚠ {recon.unresolvedExceptions.join(", ")}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">✓ Clean reconciliation</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MY PAYSLIPS (EMPLOYEE / INTERN / FOUNDER VIEW) */}
      {activeTab === "MY_PAYSLIPS" && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-stone-900">
            Personal Payslips &amp; Compensation Slips
          </h3>

          {isLoading ? (
            <LoadingState label="Loading payslips..." />
          ) : myPayslips.length === 0 ? (
            <EmptyState
              title="No Payslips Issued Yet"
              description="Your monthly attendance-linked salary slips will appear here once approved by founders."
              icon="calendar"
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myPayslips.map((slip: any) => (
                <div
                  key={slip.id}
                  className="p-5 rounded-3xl bg-white border border-stone-200 shadow-xs space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sm text-stone-900">
                        {new Date(slip.payrollRun.year, slip.payrollRun.month - 1).toLocaleDateString("en-US", {
                          month: "long",
                          year: "numeric",
                        })}{" "}
                        Payslip
                      </h4>
                      <p className="text-[11px] text-stone-400">
                        Status: <strong>{slip.payrollRun.status}</strong>
                      </p>
                    </div>
                    <Badge variant={slip.paymentStatus === "PAID" ? "success" : "secondary"}>
                      {slip.paymentStatus}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-stone-100">
                    <div>
                      <span className="text-stone-400 block text-[10px]">Gross Salary</span>
                      <span className="font-semibold text-stone-800">₹{Number(slip.grossEarnings).toLocaleString("en-IN")}</span>
                    </div>
                    <div>
                      <span className="text-stone-400 block text-[10px]">Total Deductions</span>
                      <span className="font-semibold text-rose-600">₹{Number(slip.totalDeductions).toLocaleString("en-IN")}</span>
                    </div>
                  </div>

                  <div className="p-3 bg-emerald-50 rounded-2xl flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900">Net Take-Home:</span>
                    <span className="text-sm font-black text-emerald-800">₹{Number(slip.netSalary).toLocaleString("en-IN")}</span>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setInspectPayslip(slip)}
                    className="w-full rounded-xl text-xs font-bold border-stone-300"
                  >
                    <Eye className="h-3.5 w-3.5 mr-1" />
                    View &amp; Print Payslip
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CONFIGURE SALARY SETTING */}
      <Modal
        isOpen={isSalaryModalOpen}
        onClose={() => setIsSalaryModalOpen(false)}
        title="Configure Employee Salary Structure"
      >
        <form onSubmit={handleSaveSalarySetting} className="space-y-4">
          <div>
            <label className="text-xs font-bold text-stone-700 block mb-1">Select Employee *</label>
            <Select
              value={selectedSettingUser}
              onChange={(e) => setSelectedSettingUser(e.target.value)}
              options={teamUsers.map((u) => ({ label: `${u.name} (${u.role})`, value: u.id }))}
              className="text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-stone-700 block mb-1">Base Monthly Salary (₹) *</label>
              <Input
                type="number"
                value={formBaseSalary}
                onChange={(e) => setFormBaseSalary(e.target.value)}
                required
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-700 block mb-1">Scheduled Days Basis</label>
              <Select
                value={formScheduledDays.toString()}
                onChange={(e) => setFormScheduledDays(parseInt(e.target.value, 10))}
                options={[
                  ...Array.from({ length: 31 }, (_, index) => ({ label: `${index + 1} approved days`, value: String(index + 1) })),
                ]}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-stone-700 block mb-1">HRA (₹)</label>
              <Input
                type="number"
                value={formHra}
                onChange={(e) => setFormHra(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-700 block mb-1">Special / Other Allowance (₹)</label>
              <Input
                type="number"
                value={formSpecialAllowance}
                onChange={(e) => setFormSpecialAllowance(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="salary-effective-date" className="text-xs font-bold text-stone-700 block mb-1">Effective date *</label>
              <Input id="salary-effective-date" type="date" value={formEffectiveDate} onChange={(event) => setFormEffectiveDate(event.target.value)} required className="text-xs" />
            </div>
            <div>
              <label htmlFor="salary-basis" className="text-xs font-bold text-stone-700 block mb-1">Calculation policy</label>
              <Select id="salary-basis" value={formCalculationBasis} onChange={(event) => setFormCalculationBasis(event.target.value)} options={[
                { label: "Approved fixed divisor", value: "FIXED_26_DAYS" },
                { label: "Actual calendar days", value: "CALENDAR_DAYS" },
                { label: "Working days (calendar pending)", value: "WORKING_DAYS" },
              ]} className="text-xs" />
            </div>
          </div>
          <p className="text-xs text-stone-500">Mid-month salary changes require separate proration review. Working-day calendars must be configured before payroll can be finalized.</p>
          <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200 space-y-2">
            <span className="text-xs font-bold text-stone-900 block">Statutory Deductions</span>
            <p className="text-xs text-stone-500">Enable deductions only under an approved employee salary policy. Defaults do not establish applicability.</p>
            <div className="flex items-center space-x-4 text-xs text-stone-700">
              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formPfDeduction}
                  onChange={(e) => setFormPfDeduction(e.target.checked)}
                  className="rounded text-stone-900"
                />
                <span>PF (configured rate)</span>
              </label>

              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formPtDeduction}
                  onChange={(e) => setFormPtDeduction(e.target.checked)}
                  className="rounded text-stone-900"
                />
                <span>PT (configured amount)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label htmlFor="salary-pf-rate" className="text-xs font-bold text-stone-700 block mb-1">PF rate (%)</label><Input id="salary-pf-rate" type="number" min="0" max="100" step="0.01" value={formPfRate} onChange={(event) => setFormPfRate(event.target.value)} className="text-xs" /></div>
            <div><label htmlFor="salary-pt" className="text-xs font-bold text-stone-700 block mb-1">Monthly PT amount</label><Input id="salary-pt" type="number" min="0" step="0.01" value={formPtAmount} onChange={(event) => setFormPtAmount(event.target.value)} className="text-xs" /></div>
            <div><label htmlFor="salary-tds" className="text-xs font-bold text-stone-700 block mb-1">Monthly TDS amount</label><Input id="salary-tds" type="number" min="0" step="0.01" value={formTdsDeduction} onChange={(event) => setFormTdsDeduction(event.target.value)} className="text-xs" /></div>
          </div>
          <div>
            <label className="text-xs font-bold text-stone-700 block mb-1">Revision Reason / Note</label>
            <Input
              placeholder="e.g. Initial salary agreement or annual review"
              value={formReason}
              onChange={(e) => setFormReason(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-stone-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSalaryModalOpen(false)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isActionLoading || !selectedSettingUser}
              className="text-xs rounded-xl bg-stone-900 text-white font-bold"
            >
              {isActionLoading ? "Saving..." : "Save Compensation"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: DETAILED PAYSLIP INSPECTION & PRINT */}
      <Modal
        isOpen={!!inspectPayslip}
        onClose={() => setInspectPayslip(null)}
        title="Official Payslip Record"
      >
        {inspectPayslip && (
          <div className="space-y-5 print:p-0">
            {/* Payslip Header */}
            <div className="flex items-start justify-between border-b pb-4 border-stone-200">
              <div>
                <h3 className="text-base font-black text-stone-900">EVOLIX STUDIO DESIGN</h3>
                <p className="text-[11px] text-stone-500">Digital Agency &amp; Product Studio</p>
                <p className="text-[11px] text-stone-400">Payroll Period: {inspectPayslip.payrollRun ? new Date(inspectPayslip.payrollRun.year, inspectPayslip.payrollRun.month - 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : "Period unavailable"}</p>
              </div>
              <div className="text-right">
                <Badge variant="outline" className="text-[10px] font-bold border-stone-300">
                  {inspectPayslip.paymentStatus}
                </Badge>
                <p className="text-[10px] text-stone-400 mt-1">IST (Asia/Kolkata)</p>
              </div>
            </div>

            {/* Employee Particulars */}
            <div className="grid grid-cols-2 gap-3 text-xs bg-stone-50 p-3.5 rounded-2xl border border-stone-200">
              <div>
                <span className="text-stone-400 block text-[10px]">Employee Name:</span>
                <span className="font-bold text-stone-900">{inspectPayslip.user?.name}</span>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">Role / Dept:</span>
                <span className="font-semibold text-stone-800">{inspectPayslip.user?.role}</span>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">Scheduled Days:</span>
                <span className="font-semibold text-stone-800">{inspectPayslip.scheduledDays} days</span>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">Payable Days:</span>
                <span className="font-bold text-emerald-700">{Number(inspectPayslip.payableDays)} days</span>
              </div>
            </div>

            {/* Earnings & Deductions Breakdown */}
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <span className="font-bold text-stone-900 block border-b pb-1 text-[11px]">EARNINGS</span>
                <div className="flex justify-between text-stone-600">
                  <span>Base Salary</span>
                  <span>₹{Number(inspectPayslip.baseSalary).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>HRA</span>
                  <span>₹{Number(inspectPayslip.hra).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Special Allowance</span>
                  <span>₹{Number(inspectPayslip.specialAllowance).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between font-bold text-stone-900 pt-1 border-t border-stone-100">
                  <span>Gross Earnings</span>
                  <span>₹{Number(inspectPayslip.grossEarnings).toLocaleString("en-IN")}</span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="font-bold text-stone-900 block border-b pb-1 text-[11px]">DEDUCTIONS</span>
                <div className="flex justify-between text-rose-600">
                  <span>Unpaid Absence ({Number(inspectPayslip.unpaidLeaveDays)}d)</span>
                  <span>₹{Number(inspectPayslip.unpaidAbsenceDeduction).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Provident Fund (PF)</span>
                  <span>₹{Number(inspectPayslip.pfDeduction).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Professional Tax (PT)</span>
                  <span>₹{Number(inspectPayslip.ptDeduction).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>TDS</span>
                  <span>₹{Number(inspectPayslip.tdsDeduction).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between font-bold text-rose-700 pt-1 border-t border-stone-100">
                  <span>Total Deductions</span>
                  <span>₹{Number(inspectPayslip.totalDeductions).toLocaleString("en-IN")}</span>
                </div>
              </div>
            </div>

            {/* Net Salary Total */}
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-900 uppercase tracking-wider block">Net Take-Home Salary</span>
                <span className="text-[10px] text-emerald-700">Calculated via Decimal precision arithmetic</span>
              </div>
              <span className="text-xl font-black text-emerald-800">
                ₹{Number(inspectPayslip.netSalary).toLocaleString("en-IN")}
              </span>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="text-xs rounded-xl"
              >
                Print / Save PDF
              </Button>
              <Button
                size="sm"
                onClick={() => setInspectPayslip(null)}
                className="text-xs rounded-xl bg-stone-900 text-white"
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

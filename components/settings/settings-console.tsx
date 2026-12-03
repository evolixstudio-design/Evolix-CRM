"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  ShieldCheck,
  Users,
  Layers,
  Globe,
  Plus,
  Save,
  HardDriveDownload,
  Edit3,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Toast } from "@/components/ui/toast";
import { CoFounderTrack, ServiceBillingModel, TaxClassification } from "@prisma/client";

type SettingsTab = "company" | "cofounders" | "departments" | "services" | "third_party";

const TRACK_LABELS: Record<CoFounderTrack, string> = {
  BUSINESS_FINANCE: "Business, Sales & Finance (Qusai)",
  TECH_DELIVERY: "Technology & Development (Taikhum)",
  CREATIVE_MARKETING: "Creative & Marketing (Saifuddin)",
  GENERAL_OPERATIONS: "General Operations",
};

const TAX_CLASS_LABELS: Record<TaxClassification, string> = {
  EXEMPT_NONE: "Exempt / Pre-GSTIN (0%)",
  STANDARD_GST_18: "Standard GST (18%)",
  REDUCED_GST_12: "Reduced GST (12%)",
  REDUCED_GST_5: "Reduced GST (5%)",
  PASS_THROUGH_NON_TAXABLE: "Pass-Through / Ad Fund (0%)",
  CUSTOM: "Custom Rate",
};

const BILLING_MODEL_LABELS: Record<ServiceBillingModel, string> = {
  ONE_TIME: "One-Time",
  MILESTONE: "Milestone-Based",
  MONTHLY_SUBSCRIPTION: "Monthly Subscription",
  ANNUAL_SUBSCRIPTION: "Annual Subscription",
  RETAINER: "Retainer",
  THIRD_PARTY_PASS_THROUGH: "3rd-Party Pass-Through",
  THIRD_PARTY_MANAGED: "3rd-Party Managed",
  AD_FUND_RECHARGE: "Ad Fund Recharge",
};

export function SettingsConsole() {
  const [activeTab, setActiveTab] = React.useState<SettingsTab>("company");
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [toast, setToast] = React.useState<{ type: "success" | "error"; title: string; message: string } | null>(null);

  const [settings, setSettings] = React.useState<any>(null);
  const [directory, setDirectory] = React.useState<any>(null);
  const [departments, setDepartments] = React.useState<any[]>([]);
  const [services, setServices] = React.useState<any[]>([]);
  const [thirdPartyServices, setThirdPartyServices] = React.useState<any[]>([]);
  const [users, setUsers] = React.useState<any[]>([]);

  // Company Policy Form state
  const [companyForm, setCompanyForm] = React.useState<any>({});

  // Department Modal state
  const [deptModalOpen, setDeptModalOpen] = React.useState(false);
  const [deptForm, setDeptForm] = React.useState<any>({
    id: null,
    code: "",
    name: "",
    description: "",
    defaultTrack: CoFounderTrack.TECH_DELIVERY,
    leadOwnerId: "",
    isActive: true,
    sortOrder: 0,
  });

  // Service Catalogue Modal state
  const [serviceModalOpen, setServiceModalOpen] = React.useState(false);
  const [serviceForm, setServiceForm] = React.useState<any>({
    id: null,
    code: "",
    name: "",
    category: "Engineering",
    description: "",
    primaryDepartmentId: "",
    projectTemplateCode: "DEV_STANDARD",
    supportedBillingModels: [ServiceBillingModel.ONE_TIME],
    defaultAdvancePercent: 50,
    defaultTaxClassification: TaxClassification.EXEMPT_NONE,
    defaultTaxRate: 0,
    defaultBasePriceInr: "",
    defaultEstimatedDays: "",
    suggestedFollowUpDays: 3,
    isActive: true,
  });

  // Third-Party Modal state
  const [tpModalOpen, setTpModalOpen] = React.useState(false);
  const [tpForm, setTpForm] = React.useState<any>({
    id: null,
    code: "",
    name: "",
    category: "Hosting & Compute",
    providerExamples: "",
    responsibleTrack: CoFounderTrack.TECH_DELIVERY,
    defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
    isClientBilledDirectly: false,
    requiresAdvancePurchase: true,
    defaultTaxClassification: TaxClassification.PASS_THROUGH_NON_TAXABLE,
    defaultTaxRate: 0,
    defaultEstimatedCostInr: "",
    defaultClientChargeInr: "",
    notes: "",
    isActive: true,
  });

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings?includeInactive=true");
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to load settings");
      }
      const d = json.data;
      setSettings(d.settings);
      setCompanyForm(d.settings);
      setDirectory(d.coFounderDirectory);
      setDepartments(d.departments || []);
      setServices(d.services || []);
      setThirdPartyServices(d.thirdPartyServices || []);
      setUsers(d.users || []);
    } catch (err: any) {
      setToast({ type: "error", title: "Load Error", message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(companyForm),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || "Failed to update settings");
      }
      setToast({
        type: "success",
        title: "Settings Saved",
        message: "Company policies, tax controls & thresholds updated cleanly.",
      });
      await loadData();
    } catch (err: any) {
      setToast({ type: "error", title: "Save Failed", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUserTrack = async (targetUserId: string, operatingTrack: CoFounderTrack) => {
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId, operatingTrack }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Failed updating track");
      setToast({ type: "success", title: "Track Updated", message: "Operating track assignment updated." });
      await loadData();
    } catch (err: any) {
      setToast({ type: "error", title: "Error", message: err.message });
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...deptForm,
          leadOwnerId: deptForm.leadOwnerId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Failed saving department");
      setDeptModalOpen(false);
      setToast({ type: "success", title: "Department Saved", message: `${json.data.name} updated.` });
      await loadData();
    } catch (err: any) {
      setToast({ type: "error", title: "Save Failed", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...serviceForm,
          defaultBasePriceInr: serviceForm.defaultBasePriceInr === "" ? null : Number(serviceForm.defaultBasePriceInr),
          defaultEstimatedDays: serviceForm.defaultEstimatedDays === "" ? null : Number(serviceForm.defaultEstimatedDays),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Failed saving service");
      setServiceModalOpen(false);
      setToast({ type: "success", title: "Service Catalogue Updated", message: `${json.data.name} saved.` });
      await loadData();
    } catch (err: any) {
      setToast({ type: "error", title: "Save Failed", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveThirdParty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/third-party-services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...tpForm,
          providerExamples: typeof tpForm.providerExamples === "string"
            ? tpForm.providerExamples.split(",").map((s: string) => s.trim()).filter(Boolean)
            : tpForm.providerExamples,
          defaultEstimatedCostInr: tpForm.defaultEstimatedCostInr === "" ? null : Number(tpForm.defaultEstimatedCostInr),
          defaultClientChargeInr: tpForm.defaultClientChargeInr === "" ? null : Number(tpForm.defaultClientChargeInr),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || "Failed saving 3rd-party service");
      setTpModalOpen(false);
      setToast({ type: "success", title: "Third-Party Catalogue Updated", message: `${json.data.name} saved.` });
      await loadData();
    } catch (err: any) {
      setToast({ type: "error", title: "Save Failed", message: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="p-6 text-sm text-stone-500">Loading Evolix Studio configuration...</div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#ede8df] dark:border-stone-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#2f2a24] dark:text-stone-100">
            Company Settings & Catalogues
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Evolix Studio governance, co-founder domains, departments, agency service templates, and third-party catalogues.
          </p>
        </div>
        <Link
          href="/backup"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3ddd3] dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs font-medium text-[#2f2a24] dark:text-stone-200 hover:bg-[#faf8f4]"
        >
          <HardDriveDownload className="w-3.5 h-3.5" />
          Backups & Recovery
        </Link>
      </div>

      <details className="space-y-3 rounded-xl border p-4"><summary className="cursor-pointer font-medium">Staff roles and separate access grants</summary><table className="w-full text-left text-sm"><thead><tr><th>Role</th><th>Workspace capabilities</th><th>Separate grants</th></tr></thead><tbody><tr><td>Founder</td><td>Agency sales, delivery, finance, payroll and settings</td><td>Founder account operations remain password-verified and audited</td></tr><tr><td>Employee</td><td>Assigned delivery, own attendance and permitted payslips</td><td>Email sending requires a sender grant. Accounts require an explicit metadata/Operator grant</td></tr><tr><td>Intern</td><td>Assigned tasks, own attendance and permitted views</td><td>No credential registry or secret access; no staff email sender grant</td></tr></tbody></table><p className="text-xs">Project membership does not grant account secrets. A metadata Viewer cannot reveal/copy a secret. Provider connectivity requires a verified event, not merely a saved key.</p><nav className="flex flex-wrap gap-3 text-sm"><Link className="underline" href="/team">Review staff profiles and roles</Link><Link className="underline" href="/email">Review email sender grants</Link><Link className="underline" href="/credentials">Review account grants</Link><Link className="underline" href="/backup">Review recovery evidence</Link></nav></details>
      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#ede8df] dark:border-stone-800 pb-2">
        {[
          { id: "company", label: "Company & Policies", icon: Building2 },
          { id: "cofounders", label: "Co-Founders & Tracks", icon: ShieldCheck },
          { id: "departments", label: `Departments (${departments.length})`, icon: Users },
          { id: "services", label: `Service Catalogue (${services.length})`, icon: Layers },
          { id: "third_party", label: `Third-Party Items (${thirdPartyServices.length})`, icon: Globe },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as SettingsTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                active
                  ? "bg-[#2f2a24] text-white dark:bg-stone-100 dark:text-stone-900"
                  : "text-stone-600 dark:text-stone-400 hover:bg-[#f3efe7] dark:hover:bg-stone-800"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Company Profile, Financial Thresholds & Tax Controls */}
      {activeTab === "company" && (
        <form onSubmit={handleSaveCompanySettings} className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#2f2a24] dark:text-stone-100">
                Studio Profile & Documents Branding
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Company Name</label>
                  <input
                    value={companyForm.companyName || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Legal Entity Name</label>
                  <input
                    value={companyForm.legalName || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, legalName: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Website</label>
                  <input
                    value={companyForm.website || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Official Email</label>
                  <input
                    value={companyForm.email || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Authorized Signatory</label>
                  <input
                    value={companyForm.authorizedSignatoryName || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, authorizedSignatoryName: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">UPI ID / Payment Handle</label>
                  <input
                    value={companyForm.upiId || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, upiId: e.target.value })}
                    placeholder="evolix@bank"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Bank Name</label>
                  <input
                    value={companyForm.bankName || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, bankName: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">Account / IFSC</label>
                  <input
                    value={companyForm.bankIfsc || ""}
                    onChange={(e) => setCompanyForm({ ...companyForm, bankIfsc: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#2f2a24] dark:text-stone-100">
                Financial Governance, Amendments & Tax Rules
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-stone-600 mb-1">
                    Solo Amendment Max % (Whichever is Lower)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={companyForm.soloAmendmentMaxPercent ?? 10}
                    onChange={(e) => setCompanyForm({ ...companyForm, soloAmendmentMaxPercent: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">
                    Solo Amendment Max INR (Whichever is Lower)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={companyForm.soloAmendmentMaxAmountInr ?? 15000}
                    onChange={(e) => setCompanyForm({ ...companyForm, soloAmendmentMaxAmountInr: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">
                    Procurement Variance Tolerance %
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={companyForm.procurementOverrunTolerancePercent ?? 0}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, procurementOverrunTolerancePercent: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                  <span className="text-[11px] text-stone-400">
                    0% strict means any overrun requires Finance Co-Founder approval.
                  </span>
                </div>
                <div>
                  <label className="block font-medium text-stone-600 mb-1">
                    Daily Morning Digest Time (IST)
                  </label>
                  <input
                    value={companyForm.dailyDigestTimeIst || "09:00"}
                    onChange={(e) => setCompanyForm({ ...companyForm, dailyDigestTimeIst: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <label className="font-medium text-stone-700 dark:text-stone-300">
                    GSTIN Registered Mode
                  </label>
                  <input
                    type="checkbox"
                    checked={Boolean(companyForm.isGstRegistered)}
                    onChange={(e) => setCompanyForm({ ...companyForm, isGstRegistered: e.target.checked })}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">GSTIN Number</label>
                    <input
                      value={companyForm.gstin || ""}
                      onChange={(e) => setCompanyForm({ ...companyForm, gstin: e.target.value })}
                      placeholder="Optional until registered"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Default Line Tax Class</label>
                    <select
                      value={companyForm.defaultTaxClassification || TaxClassification.EXEMPT_NONE}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, defaultTaxClassification: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    >
                      {Object.entries(TAX_CLASS_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Default Tax Rate %</label>
                    <input
                      type="number"
                      min="0"
                      max="28"
                      step="0.5"
                      value={companyForm.defaultTaxRate ?? 0}
                      onChange={(e) => setCompanyForm({ ...companyForm, defaultTaxRate: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-stone-500">
                  Policy Note: Enabling GSTIN does not auto-force 18% on all lines; each agency service, pass-through expense, or ad fund carries its configurable tax rate.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <Save className="w-3.5 h-3.5 mr-1.5" />
              {saving ? "Saving..." : "Save Governance Policies"}
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: Three-Co-Founder Operating Tracks */}
      {activeTab === "cofounders" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                title: "Qusai — Business, Sales & Finance",
                entry: directory?.qusai,
                scope: "Lead management, Evolix marketing, client communication, quotations, onboarding coordination, invoicing, collections, reconciliation & renewals.",
              },
              {
                title: "Taikhum — Technology & Development",
                entry: directory?.taikhum,
                scope: "Custom software, websites, e-commerce, mobile apps, ERP/CRM, AI automation, hosting, domains, business email & tech procurement.",
              },
              {
                title: "Saifuddin — Creative & Marketing",
                entry: directory?.saifuddin,
                scope: "Client digital & performance marketing, social media retainers, branding, graphics, packaging, labels, animation & ad spend.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#2f2a24] dark:text-stone-100">{card.title}</span>
                  <Badge variant="default">Equal Standing</Badge>
                </div>
                <div className="text-xs text-stone-600 dark:text-stone-300">
                  Account:{" "}
                  <span className="font-mono font-medium">
                    {card.entry ? `${card.entry.name} (${card.entry.email})` : "Unmapped"}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 leading-relaxed">{card.scope}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#faf8f4] dark:bg-stone-800/50 border-b border-[#ede8df] dark:border-stone-800">
                <tr className="text-left text-stone-500">
                  <th className="py-2.5 px-3 font-medium">User</th>
                  <th className="py-2.5 px-3 font-medium">Role</th>
                  <th className="py-2.5 px-3 font-medium">Designation</th>
                  <th className="py-2.5 px-3 font-medium">Operating Track</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f2eee7] dark:divide-stone-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 px-3">
                      <div className="font-medium text-stone-800 dark:text-stone-200">{u.name}</div>
                      <div className="text-[11px] text-stone-500">{u.email}</div>
                    </td>
                    <td className="py-2 px-3">{u.role}</td>
                    <td className="py-2 px-3 text-stone-500">{u.designation || u.department || "—"}</td>
                    <td className="py-2 px-3">
                      <select
                        value={u.operatingTrack || CoFounderTrack.GENERAL_OPERATIONS}
                        onChange={(e) => handleUpdateUserTrack(u.id, e.target.value as CoFounderTrack)}
                        className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 bg-[#faf9f5] dark:bg-stone-800"
                      >
                        {Object.entries(TRACK_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Departments */}
      {activeTab === "departments" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setDeptForm({
                  id: null,
                  code: "",
                  name: "",
                  description: "",
                  defaultTrack: CoFounderTrack.TECH_DELIVERY,
                  leadOwnerId: "",
                  isActive: true,
                  sortOrder: departments.length + 1,
                });
                setDeptModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add Department
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {departments.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-stone-400">{d.code}</div>
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">{d.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeptForm({
                        id: d.id,
                        code: d.code,
                        name: d.name,
                        description: d.description || "",
                        defaultTrack: d.defaultTrack,
                        leadOwnerId: d.leadOwnerId || "",
                        isActive: d.isActive,
                        sortOrder: d.sortOrder,
                      });
                      setDeptModalOpen(true);
                    }}
                    className="p-1 text-stone-400 hover:text-stone-700"
                    title="Edit Department"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-stone-500">{d.description || "Operational unit"}</p>
                <div className="text-[11px] text-stone-600 dark:text-stone-300 pt-1">
                  Lead: <span className="font-medium">{d.leadOwner?.name || "Unassigned"}</span> · Services:{" "}
                  <span className="font-medium">{d._count?.primaryServices ?? 0}</span> · Members:{" "}
                  <span className="font-medium">{d.members?.length ?? 0}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Evolix Service Catalogue */}
      {activeTab === "services" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-stone-500">
              Configurable agency service catalogue controlling department allocation, project templates, onboarding checklists, and billing defaults.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setServiceForm({
                  id: null,
                  code: "",
                  name: "",
                  category: "Engineering",
                  description: "",
                  primaryDepartmentId: departments[0]?.id || "",
                  projectTemplateCode: "DEV_STANDARD",
                  supportedBillingModels: [ServiceBillingModel.ONE_TIME],
                  defaultAdvancePercent: 50,
                  defaultTaxClassification: TaxClassification.EXEMPT_NONE,
                  defaultTaxRate: 0,
                  defaultBasePriceInr: "",
                  defaultEstimatedDays: "",
                  suggestedFollowUpDays: 3,
                  isActive: true,
                });
                setServiceModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add Service
            </Button>
          </div>
          <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#faf8f4] dark:bg-stone-800/50 border-b border-[#ede8df] dark:border-stone-800">
                <tr className="text-left text-stone-500">
                  <th className="py-2.5 px-3 font-medium">Service</th>
                  <th className="py-2.5 px-3 font-medium">Primary Dept & Track Lead</th>
                  <th className="py-2.5 px-3 font-medium">Template</th>
                  <th className="py-2.5 px-3 font-medium">Advance / Tax</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f2eee7] dark:divide-stone-800">
                {services.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-stone-900 dark:text-stone-100">{s.name}</div>
                      <div className="text-[11px] text-stone-400">
                        {s.code} · {s.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-stone-800 dark:text-stone-200">{s.primaryDepartment?.name}</div>
                      <div className="text-[11px] text-stone-500">
                        Lead: {s.primaryDepartment?.leadOwner?.name || "Co-Founder"}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{s.projectTemplateCode}</td>
                    <td className="py-2.5 px-3">
                      {s.defaultAdvancePercent}% adv · {s.defaultTaxRate}% tax
                    </td>
                    <td className="py-2.5 px-3">
                      {s.isActive ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-stone-400">
                          <XCircle className="w-3.5 h-3.5" /> Inactive
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setServiceForm({
                            id: s.id,
                            code: s.code,
                            name: s.name,
                            category: s.category,
                            description: s.description || "",
                            primaryDepartmentId: s.primaryDepartmentId,
                            projectTemplateCode: s.projectTemplateCode,
                            supportedBillingModels: s.supportedBillingModels,
                            defaultAdvancePercent: s.defaultAdvancePercent,
                            defaultTaxClassification: s.defaultTaxClassification,
                            defaultTaxRate: s.defaultTaxRate,
                            defaultBasePriceInr: s.defaultBasePriceInr ?? "",
                            defaultEstimatedDays: s.defaultEstimatedDays ?? "",
                            suggestedFollowUpDays: s.suggestedFollowUpDays,
                            isActive: s.isActive,
                          });
                          setServiceModalOpen(true);
                        }}
                        className="p-1 text-stone-500 hover:text-stone-900"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Third-Party Service Catalogue */}
      {activeTab === "third_party" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-stone-500">
              Vendor pass-throughs, hosting/domain procurement, APIs, and client ad fund categories separated from Evolix service fees.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setTpForm({
                  id: null,
                  code: "",
                  name: "",
                  category: "Hosting & Compute",
                  providerExamples: "",
                  responsibleTrack: CoFounderTrack.TECH_DELIVERY,
                  defaultBillingMode: ServiceBillingModel.THIRD_PARTY_PASS_THROUGH,
                  isClientBilledDirectly: false,
                  requiresAdvancePurchase: true,
                  defaultTaxClassification: TaxClassification.PASS_THROUGH_NON_TAXABLE,
                  defaultTaxRate: 0,
                  defaultEstimatedCostInr: "",
                  defaultClientChargeInr: "",
                  notes: "",
                  isActive: true,
                });
                setTpModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add 3rd-Party Item
            </Button>
          </div>
          <div className="rounded-xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-stone-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#faf8f4] dark:bg-stone-800/50 border-b border-[#ede8df] dark:border-stone-800">
                <tr className="text-left text-stone-500">
                  <th className="py-2.5 px-3 font-medium">Item / Providers</th>
                  <th className="py-2.5 px-3 font-medium">Owner Track</th>
                  <th className="py-2.5 px-3 font-medium">Billing Mode</th>
                  <th className="py-2.5 px-3 font-medium">Est. Cost / Charge</th>
                  <th className="py-2.5 px-3 font-medium text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f2eee7] dark:divide-stone-800">
                {thirdPartyServices.map((tp) => (
                  <tr key={tp.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-stone-900 dark:text-stone-100">{tp.name}</div>
                      <div className="text-[11px] text-stone-400">
                        {tp.category} · {(tp.providerExamples || []).join(", ")}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">{TRACK_LABELS[tp.responsibleTrack as CoFounderTrack]}</td>
                    <td className="py-2.5 px-3">
                      {BILLING_MODEL_LABELS[tp.defaultBillingMode as ServiceBillingModel]}
                    </td>
                    <td className="py-2.5 px-3">
                      ₹{Number(tp.defaultEstimatedCostInr || 0).toLocaleString("en-IN")} / ₹
                      {Number(tp.defaultClientChargeInr || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setTpForm({
                            id: tp.id,
                            code: tp.code,
                            name: tp.name,
                            category: tp.category,
                            providerExamples: (tp.providerExamples || []).join(", "),
                            responsibleTrack: tp.responsibleTrack,
                            defaultBillingMode: tp.defaultBillingMode,
                            isClientBilledDirectly: tp.isClientBilledDirectly,
                            requiresAdvancePurchase: tp.requiresAdvancePurchase,
                            defaultTaxClassification: tp.defaultTaxClassification,
                            defaultTaxRate: tp.defaultTaxRate,
                            defaultEstimatedCostInr: tp.defaultEstimatedCostInr ?? "",
                            defaultClientChargeInr: tp.defaultClientChargeInr ?? "",
                            notes: tp.notes || "",
                            isActive: tp.isActive,
                          });
                          setTpModalOpen(true);
                        }}
                        className="p-1 text-stone-500 hover:text-stone-900"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Simple Modal for Department Add/Edit */}
      {deptModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDepartment}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">{deptForm.id ? "Edit Department" : "New Department"}</h3>
            <input
              required
              placeholder="Code (e.g. DATA_ENG)"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <input
              required
              placeholder="Department Name"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <select
              value={deptForm.defaultTrack}
              onChange={(e) => setDeptForm({ ...deptForm, defaultTrack: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            >
              {Object.entries(TRACK_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              value={deptForm.leadOwnerId || ""}
              onChange={(e) => setDeptForm({ ...deptForm, leadOwnerId: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            >
              <option value="">-- Select Lead Owner --</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              placeholder="Operational responsibility"
              value={deptForm.description}
              onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDeptModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                Save
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Simple Modal for Service Catalogue Item Add/Edit */}
      {serviceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveService}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">{serviceForm.id ? "Edit Service" : "Add Service"}</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                placeholder="Code (e.g. CUSTOM_APP)"
                value={serviceForm.code}
                onChange={(e) => setServiceForm({ ...serviceForm, code: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
              <input
                required
                placeholder="Category"
                value={serviceForm.category}
                onChange={(e) => setServiceForm({ ...serviceForm, category: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
            </div>
            <input
              required
              placeholder="Service Name"
              value={serviceForm.name}
              onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                required
                value={serviceForm.primaryDepartmentId}
                onChange={(e) => setServiceForm({ ...serviceForm, primaryDepartmentId: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                placeholder="Template Code"
                value={serviceForm.projectTemplateCode}
                onChange={(e) => setServiceForm({ ...serviceForm, projectTemplateCode: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="number"
                placeholder="Advance %"
                value={serviceForm.defaultAdvancePercent}
                onChange={(e) => setServiceForm({ ...serviceForm, defaultAdvancePercent: Number(e.target.value) })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
              <select
                value={serviceForm.defaultTaxClassification}
                onChange={(e) => setServiceForm({ ...serviceForm, defaultTaxClassification: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              >
                {Object.entries(TAX_CLASS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                placeholder="Tax %"
                value={serviceForm.defaultTaxRate}
                onChange={(e) => setServiceForm({ ...serviceForm, defaultTaxRate: Number(e.target.value) })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(serviceForm.isActive)}
                  onChange={(e) => setServiceForm({ ...serviceForm, isActive: e.target.checked })}
                />
                Active in Catalogue
              </label>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setServiceModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  Save
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Simple Modal for 3rd-Party Item */}
      {tpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveThirdParty}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-stone-900 border border-[#ede8df] dark:border-stone-800 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold">{tpForm.id ? "Edit Third-Party Item" : "Add Third-Party Item"}</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                placeholder="Code"
                value={tpForm.code}
                onChange={(e) => setTpForm({ ...tpForm, code: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
              <input
                required
                placeholder="Category"
                value={tpForm.category}
                onChange={(e) => setTpForm({ ...tpForm, category: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
            </div>
            <input
              required
              placeholder="Service Name"
              value={tpForm.name}
              onChange={(e) => setTpForm({ ...tpForm, name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <input
              placeholder="Providers (comma separated)"
              value={tpForm.providerExamples}
              onChange={(e) => setTpForm({ ...tpForm, providerExamples: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={tpForm.responsibleTrack}
                onChange={(e) => setTpForm({ ...tpForm, responsibleTrack: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              >
                {Object.entries(TRACK_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <select
                value={tpForm.defaultBillingMode}
                onChange={(e) => setTpForm({ ...tpForm, defaultBillingMode: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              >
                {Object.entries(BILLING_MODEL_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                placeholder="Est. Cost INR"
                value={tpForm.defaultEstimatedCostInr}
                onChange={(e) => setTpForm({ ...tpForm, defaultEstimatedCostInr: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
              <input
                type="number"
                placeholder="Client Charge INR"
                value={tpForm.defaultClientChargeInr}
                onChange={(e) => setTpForm({ ...tpForm, defaultClientChargeInr: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-700"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setTpModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                Save
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

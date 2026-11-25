"use client";

import * as React from "react";
import { Plus, Edit2, Target, Calendar, Users, DollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CAMPAIGN_STATUS_LABELS } from "@/lib/crm/constants";
import { CampaignStatus } from "@prisma/client";

interface CrmCampaignsViewProps {
  campaigns: any[];
  onRefresh: () => void;
  onViewCampaignLeads: (campaignId: string) => void;
}

export function CrmCampaignsView({
  campaigns,
  onRefresh,
  onViewCampaignLeads,
}: CrmCampaignsViewProps) {
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<any | null>(null);

  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [platform, setPlatform] = React.useState("Meta Ads");
  const [serviceCategory, setServiceCategory] = React.useState("");
  const [status, setStatus] = React.useState<CampaignStatus>(CampaignStatus.ACTIVE);
  const [budget, setBudget] = React.useState("");
  const [actualSpend, setActualSpend] = React.useState("");
  const [startDate, setStartDate] = React.useState("");
  const [endDate, setEndDate] = React.useState("");
  const [assignedTeam, setAssignedTeam] = React.useState("Qusai & Founders");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setCode("");
    setName("");
    setPlatform("Meta Ads");
    setServiceCategory("");
    setStatus(CampaignStatus.ACTIVE);
    setBudget("");
    setActualSpend("");
    setStartDate("");
    setEndDate("");
    setAssignedTeam("Qusai & Founders");
    setNotes("");
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (c: any) => {
    setEditing(c);
    setCode(c.code || "");
    setName(c.name || "");
    setPlatform(c.platform || "Meta Ads");
    setServiceCategory(c.serviceCategory || "");
    setStatus(c.status || CampaignStatus.ACTIVE);
    setBudget(c.budget > 0 ? String(c.budget) : "");
    setActualSpend(c.actualSpend > 0 ? String(c.actualSpend) : "");
    setStartDate(c.startDate || "");
    setEndDate(c.endDate || "");
    setAssignedTeam(c.assignedTeam || "");
    setNotes(c.notes || "");
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/crm/campaigns/${editing.id}` : "/api/crm/campaigns";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          name,
          platform,
          serviceCategory: serviceCategory || null,
          status,
          budget: budget ? Number(budget) : null,
          actualSpend: actualSpend ? Number(actualSpend) : null,
          startDate: startDate || null,
          endDate: endDate || null,
          assignedTeam: assignedTeam || null,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || json.error || "Failed to save campaign");
      }
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-[#171412] p-4 rounded-2xl border border-[#ede8df] dark:border-stone-800">
        <div>
          <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-[#c2410c]" />
            Marketing Campaigns &amp; Spend Analytics
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
            Track unlimited advertising campaigns, budgets, ad spend, CPL, CPQL, CAC, and ROAS without duplicating contacts.
          </p>
        </div>
        <Button size="sm" variant="primary" onClick={openCreate}>
          <Plus className="w-4 h-4 mr-1" /> New Campaign
        </Button>
      </div>

      {campaigns.length === 0 ? (
        <div className="p-8 text-center text-xs text-stone-400 bg-white dark:bg-[#171412] rounded-2xl border border-[#ede8df] dark:border-stone-800">
          No campaigns found. Click &ldquo;New Campaign&rdquo; to launch your first campaign.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {campaigns.map((c) => (
            <div
              key={c.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-stone-900 dark:text-white">{c.name}</h4>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {c.code}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {CAMPAIGN_STATUS_LABELS[c.status as keyof typeof CAMPAIGN_STATUS_LABELS] || c.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Platform: <span className="font-medium text-stone-700 dark:text-stone-200">{c.platform}</span>
                    {c.serviceCategory ? ` • Service: ${c.serviceCategory}` : ""}
                    {c.assignedTeam ? ` • Team: ${c.assignedTeam}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(c)} title="Edit Campaign">
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onViewCampaignLeads(c.id)}>
                    View Leads
                  </Button>
                </div>
              </div>

              {/* Metrics Row */}
              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#ede8df] dark:border-stone-800 text-xs">
                <div>
                  <span className="text-[10px] text-stone-400 block">Enquiries / Unique</span>
                  <span className="font-bold text-stone-900 dark:text-white">
                    {c.totalEnquiries} / {c.uniqueContacts}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block">Qualified / Disq.</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {c.qualifiedCount} <span className="text-stone-400 font-normal">/ {c.disqualifiedCount}</span>
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block">Qual. Rate / Win %</span>
                  <span className="font-bold text-stone-900 dark:text-white">
                    {c.qualifiedRate}% <span className="text-stone-400 font-normal">/ {c.conversionRate}%</span>
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block">Confirmed Sales</span>
                  <span className="font-bold text-stone-900 dark:text-white">
                    ₹{(c.confirmedSalesRevenue || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Financials Row */}
              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-dashed border-[#ede8df] dark:border-stone-800 text-[11px]">
                <div>
                  <span className="text-stone-400 block">Budget / Spend</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {c.budget > 0 ? `₹${c.budget.toLocaleString("en-IN")}` : "—"} /{" "}
                    {c.actualSpend > 0 ? `₹${c.actualSpend.toLocaleString("en-IN")}` : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block">Cost Per Lead</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {c.costPerLead != null ? `₹${c.costPerLead.toLocaleString("en-IN")}` : "Insufficient data"}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block">CPQL / CAC</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {c.costPerQualifiedLead != null ? `₹${c.costPerQualifiedLead.toLocaleString("en-IN")}` : "—"} /{" "}
                    {c.customerAcquisitionCost != null ? `₹${c.customerAcquisitionCost.toLocaleString("en-IN")}` : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block">ROAS</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {c.returnOnAdSpend != null ? `${c.returnOnAdSpend}x` : "Insufficient data"}
                  </span>
                </div>
              </div>

              {(c.startDate || c.endDate || c.notes) && (
                <div className="text-[11px] text-stone-500 dark:text-stone-400 bg-[#faf9f5] dark:bg-stone-900/50 rounded-xl p-2.5 flex flex-wrap gap-3">
                  {(c.startDate || c.endDate) && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {c.startDate || "—"} to {c.endDate || "Ongoing"}
                    </span>
                  )}
                  {c.notes && <span className="truncate max-w-full">{c.notes}</span>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Campaign Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-[#faf9f5] dark:bg-[#141210] border border-[#ede8df] dark:border-stone-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">
              {editing ? `Edit Campaign: ${editing.name}` : "Create Marketing Campaign"}
            </h3>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Campaign Name *</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. App Development Meta Dec 2026"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Code *</label>
                  <input
                    required
                    disabled={Boolean(editing)}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="APP26"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 font-mono uppercase disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Platform</label>
                  <input
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    placeholder="Meta Ads"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Service Category</label>
                  <input
                    value={serviceCategory}
                    onChange={(e) => setServiceCategory(e.target.value)}
                    placeholder="App Development"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as CampaignStatus)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  >
                    {Object.entries(CAMPAIGN_STATUS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Advertising Budget (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="25000"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Actual Ad Spend (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={actualSpend}
                    onChange={(e) => setActualSpend(e.target.value)}
                    placeholder="18500"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Assigned Team</label>
                  <input
                    value={assignedTeam}
                    onChange={(e) => setAssignedTeam(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Campaign Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Update Campaign" : "Create Campaign"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

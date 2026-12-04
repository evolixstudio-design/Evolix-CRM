"use client";

import * as React from "react";
import { CountUpValue } from "@/components/ui/count-up-value";
import { CAMPAIGN_STATUS_LABELS } from "@/lib/crm/constants";
import { Badge } from "@/components/ui/badge";
import { ArrowUpRight, AlertCircle, ShieldAlert } from "lucide-react";

const forecastInr = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;
const receiptInr = (value: number) => `₹${value.toLocaleString("en-IN")}`;

interface CrmOverviewViewProps {
  metrics: any;
  onNavigateTab: (tab: any, extra?: { campaignId?: string; salesStage?: string }) => void;
}

export function CrmOverviewView({ metrics, onNavigateTab }: CrmOverviewViewProps) {
  if (!metrics) {
    return (
      <div className="p-8 text-center text-xs text-stone-500 bg-white dark:bg-[#171412] rounded-2xl border border-[#ede8df] dark:border-stone-800">
        Loading CRM overview metrics from database...
      </div>
    );
  }

  const kpis = [
    { label: "Total Enquiries", value: metrics.totalEnquiries, onClick: () => onNavigateTab("all") },
    { label: "Unique Leads", value: metrics.uniqueLeads, onClick: () => onNavigateTab("all") },
    { label: "Qualified Leads", value: metrics.qualifiedLeads, onClick: () => onNavigateTab("pipeline") },
    { label: "Hot Opportunities", value: metrics.hotOpportunities, onClick: () => onNavigateTab("pipeline"), accent: "text-orange-600" },
    { label: "Pending Follow-ups", value: metrics.pendingFollowUps, onClick: () => onNavigateTab("today_followups") },
    {
      label: "Overdue Follow-ups",
      value: metrics.overdueFollowUps,
      onClick: () => onNavigateTab("today_followups"),
      accent: metrics.overdueFollowUps > 0 ? "text-rose-600" : undefined,
    },
    { label: "Proposals Shared", value: metrics.proposalsShared, onClick: () => onNavigateTab("pipeline") },
    { label: "Negotiations", value: metrics.negotiations, onClick: () => onNavigateTab("pipeline") },
    {
      label: "Confirmed Sales",
      value: metrics.confirmedSales,
      onClick: () => onNavigateTab("closed"),
      accent: metrics.confirmedSales > 0 ? "text-emerald-600" : undefined,
    },
  ];

  const campaigns = metrics.campaignPerformance || [];

  return (
    <div className="space-y-5">
      {/* Primary KPI Grid - Tight Enterprise Metric Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 border border-[#ede8df] dark:border-stone-800 rounded-2xl bg-white dark:bg-[#171412] divide-y sm:divide-y-0 sm:divide-x divide-[#ede8df] dark:divide-stone-800 overflow-hidden">
        {kpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            className="p-4 text-left hover:bg-[#faf9f5] dark:hover:bg-stone-900/60 transition-colors focus:outline-none"
          >
            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 block truncate">
              {item.label}
            </span>
            <span className={`text-xl font-extrabold tracking-tight mt-1 block ${item.accent || "text-stone-900 dark:text-white"}`}>
              <CountUpValue value={item.value} />
            </span>
          </button>
        ))}
      </div>

      {/* Isolated Commercial Forecasts (Strict Non-Additive Rule) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Potential One-Time Revenue
            </span>
            <Badge variant="outline" className="text-[10px]">
              {metrics.potentialOneTimeRevenue?.includedCount || 0} active quotes
            </Badge>
          </div>
          <div className="text-lg font-extrabold text-stone-900 dark:text-white">
            <CountUpValue value={metrics.potentialOneTimeRevenue?.min} format={forecastInr} />{metrics.potentialOneTimeRevenue?.min !== metrics.potentialOneTimeRevenue?.max && <> – <CountUpValue value={metrics.potentialOneTimeRevenue?.max} format={forecastInr} /></>}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Excludes funding holds, compliance holds, vendors, and alternative rental options.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Potential Annual Recurring Revenue
            </span>
            <Badge variant="outline" className="text-[10px]">
              {metrics.potentialArr?.includedCount || 0} active annual quotes
            </Badge>
          </div>
          <div className="text-lg font-extrabold text-stone-900 dark:text-white">
            <CountUpValue value={metrics.potentialArr?.min} format={forecastInr} />{metrics.potentialArr?.min !== metrics.potentialArr?.max && <> – <CountUpValue value={metrics.potentialArr?.max} format={forecastInr} /></>}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Isolated ARR only; uses selected illustrative tier when multiple options exist.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Confirmed Sales Revenue
            </span>
            <Badge variant="success" className="text-[10px]">
              Booked Receipts
            </Badge>
          </div>
          <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
            <CountUpValue value={metrics.confirmedRevenue} format={receiptInr} />
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <ShieldAlert className="w-3 h-3 text-amber-600 shrink-0" />
            {metrics.excludedHoldOrPartnerCount || 0} non-sales / hold / partner records isolated from revenue.
          </p>
        </div>
      </div>

      {/* Campaign Conversion Performance Table */}
      <div className="rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ede8df] dark:border-stone-800 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
              Campaign Conversion Performance
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              Aggregated from live database records. Financial CPL/CAC/ROAS appear when ad spend &amp; revenue exist.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("campaigns")}
            className="text-xs font-semibold text-[#c2410c] dark:text-orange-400 hover:underline flex items-center gap-1"
          >
            Manage Campaigns <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {campaigns.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-400">
            No marketing campaigns created yet. Go to Campaigns or Import Leads to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900/40 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  <th className="py-2.5 px-4">Campaign</th>
                  <th className="py-2.5 px-3">Platform</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Enquiries</th>
                  <th className="py-2.5 px-3 text-right">Unique</th>
                  <th className="py-2.5 px-3 text-right">Qualified</th>
                  <th className="py-2.5 px-3 text-right">Disq.</th>
                  <th className="py-2.5 px-3 text-right">Qual. Rate</th>
                  <th className="py-2.5 px-3 text-right">Win Conv.</th>
                  <th className="py-2.5 px-3 text-right">Ad Spend</th>
                  <th className="py-2.5 px-3 text-right">CPL / CPQL</th>
                  <th className="py-2.5 px-4 text-right">ROAS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
                {campaigns.map((c: any) => (
                  <tr
                    key={c.id}
                    onClick={() => onNavigateTab("all", { campaignId: c.id })}
                    className="hover:bg-[#faf9f5] dark:hover:bg-stone-900/50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <span className="font-bold text-stone-900 dark:text-white">{c.name}</span>
                      <span className="ml-2 font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500">
                        {c.code}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-stone-600 dark:text-stone-300">{c.platform}</td>
                    <td className="py-3 px-3">
                      <Badge variant="outline" className="text-[10px]">
                        {CAMPAIGN_STATUS_LABELS[c.status as keyof typeof CAMPAIGN_STATUS_LABELS] || c.status}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold">{c.totalEnquiries}</td>
                    <td className="py-3 px-3 text-right font-semibold">{c.uniqueContacts}</td>
                    <td className="py-3 px-3 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                      {c.qualifiedCount}
                    </td>
                    <td className="py-3 px-3 text-right text-stone-500">{c.disqualifiedCount}</td>
                    <td className="py-3 px-3 text-right font-semibold">{c.qualifiedRate}%</td>
                    <td className="py-3 px-3 text-right">{c.conversionRate}%</td>
                    <td className="py-3 px-3 text-right text-stone-600 dark:text-stone-300">
                      {c.actualSpend > 0 ? `₹${c.actualSpend.toLocaleString("en-IN")}` : "—"}
                    </td>
                    <td className="py-3 px-3 text-right text-stone-500">
                      {c.costPerLead != null
                        ? `₹${c.costPerLead.toLocaleString("en-IN")} / ₹${(c.costPerQualifiedLead || 0).toLocaleString("en-IN")}`
                        : "Need spend"}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-stone-700 dark:text-stone-300">
                      {c.returnOnAdSpend != null ? `${c.returnOnAdSpend}x` : "Insufficient data"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400 px-1">
        <AlertCircle className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        <span>
          Click any KPI tile or campaign row above to filter matching contacts immediately.
        </span>
      </div>
    </div>
  );
}

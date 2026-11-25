"use client";

import * as React from "react";
import { CONTACT_TYPE_LABELS, SALES_STAGE_LABELS } from "@/lib/crm/constants";
import { ContactType, SalesStage } from "@prisma/client";

export function CrmAnalyticsView({ analytics }: { analytics: any }) {
  if (!analytics) {
    return (
      <div className="p-8 text-center text-xs text-stone-400 bg-white dark:bg-[#171412] rounded-2xl border border-[#ede8df] dark:border-stone-800">
        Loading CRM analytics...
      </div>
    );
  }

  const maxStage = Math.max(1, ...(analytics.stageBreakdown || []).map((s: any) => s.count));
  const maxType = Math.max(1, ...(analytics.contactTypeBreakdown || []).map((c: any) => c.count));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pipeline Stage Distribution */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
            Sales Stage Distribution
          </h3>
          <div className="space-y-2">
            {(analytics.stageBreakdown || []).map((item: any) => (
              <div key={item.stage} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-stone-700 dark:text-stone-300">
                    {SALES_STAGE_LABELS[item.stage as SalesStage] || item.stage}
                  </span>
                  <span className="font-bold text-stone-900 dark:text-white">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-[#f5f2eb] dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#c2410c]"
                    style={{ width: `${Math.round((item.count / maxStage) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Contact Type Mix & Task Queue Health */}
        <div className="space-y-5">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
              Contact Classification Mix
            </h3>
            <div className="space-y-2">
              {(analytics.contactTypeBreakdown || []).map((item: any) => (
                <div key={item.contactType} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      {CONTACT_TYPE_LABELS[item.contactType as ContactType] || item.contactType}
                    </span>
                    <span className="font-bold text-stone-900 dark:text-white">{item.count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#f5f2eb] dark:bg-stone-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-stone-800 dark:bg-stone-300"
                      style={{ width: `${Math.round((item.count / maxType) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
              Follow-Up Automation Health
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <span className="text-stone-400 block">Total Tasks</span>
                <span className="text-base font-extrabold">{analytics.taskBreakdown?.total || 0}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Open Active</span>
                <span className="text-base font-extrabold text-[#c2410c]">{analytics.taskBreakdown?.open || 0}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Conditional</span>
                <span className="text-base font-extrabold text-amber-600">{analytics.taskBreakdown?.conditional || 0}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Completed</span>
                <span className="text-base font-extrabold text-emerald-600">{analytics.taskBreakdown?.completed || 0}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Compliance</span>
                <span className="text-base font-extrabold">{analytics.taskBreakdown?.internalCompliance || 0}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Owner Workload Table */}
      <div className="rounded-2xl bg-white dark:bg-[#171412] border border-[#ede8df] dark:border-stone-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ede8df] dark:border-stone-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
            Assigned Owner Pipeline Distribution
          </h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-stone-900/40 text-stone-500">
              <th className="py-2.5 px-4">Owner</th>
              <th className="py-2.5 px-4 text-right">Assigned Leads</th>
              <th className="py-2.5 px-4 text-right">Active / Qualified</th>
              <th className="py-2.5 px-4 text-right">High / Urgent Priority</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ede8df] dark:divide-stone-800">
            {(analytics.ownerBreakdown || []).map((o: any) => (
              <tr key={o.name}>
                <td className="py-2.5 px-4 font-bold text-stone-900 dark:text-white">{o.name}</td>
                <td className="py-2.5 px-4 text-right font-semibold">{o.total}</td>
                <td className="py-2.5 px-4 text-right text-emerald-700 dark:text-emerald-400 font-semibold">{o.qualified}</td>
                <td className="py-2.5 px-4 text-right text-orange-600 font-semibold">{o.hot}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

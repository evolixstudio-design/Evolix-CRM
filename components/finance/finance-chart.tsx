"use client";

import * as React from "react";
import { FinanceChartPoint } from "@/types/finance";
import { formatCurrency } from "@/lib/utils";

export interface FinanceChartProps {
  chartData: FinanceChartPoint[];
}

export function FinanceChart({ chartData }: FinanceChartProps) {
  if (!chartData || chartData.length === 0) {
    return (
      <div className="rounded-3xl border border-[#ede8df] bg-white p-6 text-center shadow-xs">
        <p className="text-xs text-stone-400 italic">No financial trend data available yet.</p>
      </div>
    );
  }

  const maxVal = Math.max(
    ...chartData.map((d) => Math.max(d.revenue, d.expenses, d.profit)),
    1000
  );

  return (
    <div className="rounded-3xl border border-[#ede8df] bg-white p-6 shadow-xs">
      <div className="pb-4 border-b border-[#ede8df]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h3 className="text-base font-bold text-stone-900">
            Recorded receipts, expenses and net cash flow (INR)
          </h3>
          <div className="flex items-center space-x-4 text-xs">
            <div className="flex items-center space-x-1.5">
              <div className="h-3 w-3 rounded-full bg-emerald-500" />
              <span className="text-stone-600 font-medium">Receipts</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="h-3 w-3 rounded-full bg-rose-500" />
              <span className="text-stone-600 font-medium">Expenses</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <div className="h-3 w-3 rounded-full bg-[#c2410c]" />
              <span className="text-[#c2410c] font-semibold">Net Profit</span>
            </div>
          </div>
        </div>
      </div>

      <div className="pt-5">
        <div className="space-y-4">
          {chartData.map((pt) => {
            const revPct = Math.min(100, Math.max(2, Math.round((pt.revenue / maxVal) * 100)));
            const expPct = Math.min(100, Math.max(2, Math.round((pt.expenses / maxVal) * 100)));
            const prfPct = Math.min(100, Math.max(2, Math.round((Math.max(0, pt.profit) / maxVal) * 100)));

            return (
              <div key={pt.month} className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold text-stone-700">
                  <span>{pt.month}</span>
                  <div className="flex space-x-3 text-[11px]">
                    <span className="text-emerald-700">Rev: {formatCurrency(pt.revenue)}</span>
                    <span className="text-rose-700">Exp: {formatCurrency(pt.expenses)}</span>
                    <span className="text-[#c2410c]">Prof: {formatCurrency(pt.profit)}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  {/* Revenue Bar */}
                  <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${revPct}%` }}
                    />
                  </div>
                  {/* Expenses Bar */}
                  <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-rose-500 rounded-full transition-all duration-300"
                      style={{ width: `${expPct}%` }}
                    />
                  </div>
                  {/* Profit Bar */}
                  <div className="h-2 w-full bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#ea580c] to-[#c2410c] rounded-full transition-all duration-300"
                      style={{ width: `${prfPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

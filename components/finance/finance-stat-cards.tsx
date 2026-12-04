"use client";

import { CountUpValue } from '@/components/ui/count-up-value';

import * as React from "react";
import { IndianRupee, CreditCard, TrendingUp, Clock } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { FinanceSummary } from "@/types/finance";

export interface FinanceStatCardsProps {
  summary: FinanceSummary;
}

export function FinanceStatCards({ summary }: FinanceStatCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {/* Paid Revenue */}
      <div className="rounded-3xl border border-[#ede8df] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Total Paid Revenue
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <IndianRupee className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3">
          <h3 className="text-2xl font-black text-stone-900">
            <CountUpValue value={summary.totalPaidRevenue} format={formatCurrency} />
          </h3>
          <p className="text-[11px] text-stone-400 mt-1">Confirmed client payments</p>
        </div>
      </div>

      {/* Total Expenses */}
      <div className="rounded-3xl border border-[#ede8df] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Total Operational Expenses
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <CreditCard className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3">
          <h3 className="text-2xl font-black text-stone-900">
            <CountUpValue value={summary.totalExpenses} format={formatCurrency} />
          </h3>
          <p className="text-[11px] text-stone-400 mt-1">Software, team & utilities</p>
        </div>
      </div>

      {/* Net Profit */}
      <div className="rounded-3xl border border-[#fed7aa] bg-[#fff7ed] p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#c2410c] uppercase tracking-wider">
            Net Profit
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#c2410c] shadow-xs">
            <TrendingUp className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3">
          <h3 className={`text-2xl font-black ${summary.netProfit >= 0 ? "text-[#c2410c]" : "text-rose-600"}`}>
            <CountUpValue value={summary.netProfit} format={formatCurrency} />
          </h3>
          <p className="text-[11px] text-[#c2410c] mt-1 font-medium">
            Margin: {summary.totalPaidRevenue > 0 ? Math.round((summary.netProfit / summary.totalPaidRevenue) * 100) : 0}%
          </p>
        </div>
      </div>

      {/* Pending / Overdue Revenue */}
      <div className="rounded-3xl border border-[#ede8df] bg-[#faf8f5] p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
            Issued invoices · INR
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-stone-700 shadow-xs">
            <Clock className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3">
          <h3 className="text-2xl font-black text-stone-900">
            <CountUpValue value={summary.totalPendingPayments} format={formatCurrency} />
          </h3>
          <p className="text-[11px] text-stone-500 mt-1">Awaiting client clearance</p>
        </div>
      </div>
    </div>
  );
}

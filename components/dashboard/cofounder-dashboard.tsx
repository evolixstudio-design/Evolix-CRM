"use client";

import { DashboardCharts } from "./dashboard-charts";
import { CountUpValue } from '@/components/ui/count-up-value';

import * as React from "react";
import Link from "next/link";
import {
  Target,
  Users,
  FolderKanban,
  CheckSquare,
  IndianRupee,
  TrendingUp,
  CreditCard,
  Clock,
  AlertCircle,
  Award,
  Calendar,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import { BentoCard, BentoStatCard } from "@/components/ui/bento-card";
import { Badge } from "@/components/ui/badge";
import { Button,buttonVariants } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { CoFounderDashboardData } from "@/types/dashboard";
import { formatCurrency } from "@/lib/utils";

export interface CoFounderDashboardProps {
  data: CoFounderDashboardData;
}

export function CoFounderDashboard({ data }: CoFounderDashboardProps) {
  const { business, finance, teamWorkload } = data;

  return (
    <div className="space-y-8 dashboard-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#ede8df] dark:border-stone-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-white">
              Agency overview
            </h1>

          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 font-medium">
            Recorded business performance and team workload.
          </p>
        </div>
        <div className="flex items-center space-x-2.5">
          <Badge variant="default" className="text-xs px-3 py-1 font-bold">
            CO_FOUNDER
          </Badge>
          <Link href="/finance" className={buttonVariants({variant:"primary",size:"sm"})}>
              <span>Finance Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
        </div>
      </div>

      {/* Hero Bento Banner: Monthly Financial Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <BentoCard variant="hero" span={2} className="p-6 sm:p-8">
          <div className="flex flex-col justify-between h-full space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-9 h-9 rounded-full bg-white/80 dark:bg-stone-800/80 flex items-center justify-center text-[#c2410c] dark:text-orange-400 shadow-xs">
                  <Sparkles className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#9a3412] dark:text-orange-300">
                  Month to date
                </span>
              </div>
              <Badge variant="peach" className="text-[11px] font-bold">
                Current Cycle
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              <div>
                <p className="text-xs text-stone-600 dark:text-stone-300 font-semibold">Monthly Revenue</p>
                <div className="text-3xl sm:text-4xl font-black text-stone-950 dark:text-white tracking-tight mt-1">
                  <CountUpValue value={finance.monthlyRevenue} format={formatCurrency} />
                </div>
                <p className="text-[11px] text-[#c2410c] dark:text-orange-400 font-semibold mt-1">
                  Received client payments
                </p>
              </div>

              <div>
                <p className="text-xs text-stone-600 dark:text-stone-300 font-semibold">Monthly Net Profit</p>
                <div className="text-3xl sm:text-4xl font-black text-emerald-800 dark:text-emerald-400 tracking-tight mt-1">
                  <CountUpValue value={finance.monthlyProfit} format={formatCurrency} />
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 font-medium mt-1">
                  Rev minus monthly expenses (<CountUpValue value={finance.monthlyExpenses} format={formatCurrency} />)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-orange-200/60 dark:border-orange-950/60">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                Lead Conversion: <strong className="text-stone-900 dark:text-white"><CountUpValue value={business.leadConversionRate} format={value => `${value}%`} /></strong>
              </span>
              <div className="flex items-center space-x-2">
                <Link href="/quotations" className={buttonVariants({variant:"peach",size:"sm"})}>
                    Open quotations
                  </Link>
                <Link href="/leads" className={buttonVariants({variant:"outline",size:"sm"})}>
                    Review Inbound Leads
                  </Link>
              </div>
            </div>
          </div>
        </BentoCard>

        {/* Pending Receivables Bento Tile */}
        <BentoCard variant="default" span={1} className="p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Outstanding Inflow
            </span>
            <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="my-4">
            <div className="text-3xl font-extrabold text-stone-900 dark:text-stone-50 tracking-tight">
              <CountUpValue value={finance.pendingPayments} format={formatCurrency} />
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold mt-1">
              Unpaid pending invoices
            </p>
          </div>

          <div className="pt-3 border-t border-[#ede8df] dark:border-stone-800 flex items-center justify-between">
            <span className="text-xs text-stone-500 dark:text-stone-400 font-medium">
              {finance.pendingPayments > 0 ? "Ready for follow-up" : "All invoices settled"}
            </span>
            <Link href="/invoices" className={buttonVariants({variant:"ghost",size:"sm"})}>
                Open Invoices →
              </Link>
          </div>
        </BentoCard>
      </div>

      {/* 1. Business Overview Bento Grid */}
      <section className="space-y-4">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Agency Operations
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <BentoStatCard
            title="Total Leads"
            value={business.totalLeads}
            icon={Target}
            iconBg="bg-teal-50 dark:bg-teal-950/50"
            iconColor="text-teal-700 dark:text-teal-400"
            delta={{ value: `${business.newLeads} new`, isPositive: true }}
            trendLabel="inbound inquiries"
          />

          <BentoStatCard
            title="Active Clients"
            value={business.activeClients}
            icon={Users}
            iconBg="bg-sky-50 dark:bg-sky-950/50"
            iconColor="text-sky-700 dark:text-sky-400"
            subtitle="Corporate client accounts"
          />

          <BentoStatCard
            title="Active Projects"
            value={business.activeProjects}
            icon={FolderKanban}
            iconBg="bg-indigo-50 dark:bg-indigo-950/50"
            iconColor="text-indigo-700 dark:text-indigo-400"
            subtitle="Live project deliverables"
          />

          <BentoStatCard
            title="Pending Tasks"
            value={business.pendingTasks}
            icon={CheckSquare}
            iconBg="bg-amber-50 dark:bg-amber-950/50"
            iconColor="text-amber-700 dark:text-amber-400"
            delta={{ value: `${business.overdueTasks} overdue`, isPositive: false }}
            trendLabel="requiring action"
          />
        </div>
      </section>

      <DashboardCharts pipeline={data.leadPipeline} tasks={data.taskDistribution} finance={finance} />

      {/* 2. All-Time Financial Metrics */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Cumulative Financial Health
          </h2>
          <Badge variant="outline" className="text-[10px]">
            Recorded INR totals
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <BentoCard variant="default" className="p-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                All-Time Revenue
              </span>
              <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white mt-3">
              <CountUpValue value={finance.revenue} format={formatCurrency} />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
              All settled client receipts
            </p>
          </BentoCard>

          <BentoCard variant="default" className="p-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                All-Time Expenses
              </span>
              <div className="w-9 h-9 rounded-full bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-700 dark:text-rose-400">
                <CreditCard className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white mt-3">
              <CountUpValue value={finance.expenses} format={formatCurrency} />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
              Documented agency costs
            </p>
          </BentoCard>

          <BentoCard variant="default" className="p-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Net Profit
              </span>
              <div className="w-9 h-9 rounded-full bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-teal-700 dark:text-teal-400">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-[#c2410c] dark:text-orange-400 mt-3">
              <CountUpValue value={finance.profit} format={formatCurrency} />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
              Cumulative retained margin
            </p>
          </BentoCard>
        </div>
      </section>

      {/* 3. Conversion & Operational Alerts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <BentoCard variant="default" className="p-6">
          <div className="flex items-center space-x-2.5 pb-2">
            <div className="w-8 h-8 rounded-full bg-[#fff7ed] dark:bg-orange-950/50 flex items-center justify-center text-[#c2410c] dark:text-orange-400">
              <Award className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">Lead Conversion Velocity</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">Inquiry-to-client conversion efficiency</p>
            </div>
          </div>
          <div className="mt-4 flex items-baseline space-x-3">
            <span className="text-4xl font-extrabold text-stone-900 dark:text-white">
              <CountUpValue value={business.leadConversionRate} format={value => `${value}%`} />
            </span>
            <span className="text-xs text-stone-500 dark:text-stone-400 font-medium">overall closed won</span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#f5f2eb] dark:bg-stone-800">
            <div
              className="h-full bg-gradient-to-r from-[#c2410c] to-[#ea580c] rounded-full metric-grow"
              style={{ width: `${Math.min(business.leadConversionRate, 100)}%` }}
            />
          </div>
        </BentoCard>

        <BentoCard variant="default" className="p-6">
          <div className="flex items-center space-x-2.5 pb-2">
            <div className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-700 dark:text-rose-400">
              <AlertCircle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">Operational Items</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">Immediate attention across agency pipeline</p>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 p-3 border border-rose-100 dark:border-rose-900/40">
              <span className="text-xs font-semibold text-rose-900 dark:text-rose-200">Overdue Deliverables</span>
              <Badge variant="destructive"><CountUpValue value={business.overdueTasks} /> Tasks</Badge>
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-[#fff7ed]/80 dark:bg-orange-950/30 p-3 border border-orange-100 dark:border-orange-900/40">
              <span className="text-xs font-semibold text-stone-900 dark:text-stone-200">New Inquiries</span>
              <Badge variant="peach"><CountUpValue value={business.newLeads} /> Leads</Badge>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* 4. Team Workload Summary */}
      <details className="rounded-2xl border border-stone-200 p-4 dark:border-stone-800"><summary className="cursor-pointer text-sm font-semibold">Team workload</summary><section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Team Workload & Capacity
          </h2>
          <Link href="/team" className={buttonVariants({variant:"ghost",size:"sm"})}>
              Manage Staff →
            </Link>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Team Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Active Tasks</TableHead>
              <TableHead>Overdue Tasks</TableHead>
              <TableHead>Active Projects</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {teamWorkload.map((member) => (
              <TableRow key={member.userId}>
                <TableCell className="font-semibold text-stone-900 dark:text-stone-100 flex items-center space-x-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1c1917] dark:bg-stone-100 text-xs font-bold text-white dark:text-stone-900 shadow-sm shrink-0">
                    {member.name.charAt(0)}
                  </div>
                  <span>{member.name}</span>
                </TableCell>
                <TableCell>
                  <Badge variant={member.role === "CO_FOUNDER" ? "default" : "peach"}>
                    {member.role}
                  </Badge>
                </TableCell>
                <TableCell className="font-semibold">{member.activeTasks}</TableCell>
                <TableCell>
                  {member.overdueTasks > 0 ? (
                    <Badge variant="destructive">{member.overdueTasks}</Badge>
                  ) : (
                    <span className="text-stone-400 text-xs font-medium">0</span>
                  )}
                </TableCell>
                <TableCell className="font-semibold">{member.activeProjects}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section></details>
    </div>
  );
}
